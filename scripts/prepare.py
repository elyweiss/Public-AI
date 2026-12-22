#!/usr/bin/env python3
"""Lit le fichier de contenu (briefs/<serie>.json) et le style de la série.

Deux commandes :

  lister   valide toute la série et écrit dans $GITHUB_OUTPUT la liste des
           vidéos à produire (JSON) et le parallélisme à utiliser.
  extraire écrit le script d'une vidéo, texte mot pour mot, plus la langue,
           les réglages Qwen et le style, dans un fichier JSON de travail.

Aucun texte n'est réécrit. Les valeurs affichées doivent être des chaînes,
pour qu'un chiffre comme "89.90" ne perde jamais son zéro.

Les journaux d'un dépôt public sont lisibles par tous : ce script n'affiche
que des identifiants, des nombres et des noms de champs, jamais de texte.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

TYPES_BEAT = {"phrase", "chiffre", "comparaison", "liste"}
RE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
RE_IMAGE = re.compile(r"^(ressources/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)|\d{2}\.(jpg|jpeg|png|webp))$")
RE_MOT = re.compile(r"[\w’']+", re.UNICODE)
MARQUEUR_A_REMPLACER = "A REMPLACER"

CLES_STYLE = {
    "format": {"largeur", "hauteur", "fps"},
    "palette": {"fond", "fond_profond", "texte", "texte_doux", "texte_discret", "accent",
                "gauche", "droite", "gagnant", "carte", "carte_bord", "piste_barre"},
    "typographie": {"famille", "source", "graisses", "tailles", "interligne",
                    "titres_en_majuscules", "espacement_titres"},
    "zones_securite": {"haut", "bas", "gauche", "droite"},
    "animation": {"entree", "sortie", "duree_entree_images", "duree_sortie_images",
                  "decalage_elements_images", "distance_glisse_px", "ressort",
                  "compteur_duree_images", "barre_duree_images", "barre_retard_images",
                  "densite", "duree_min_beat_s"},
    "mises_en_page": {"phrase", "chiffre", "comparaison", "liste"},
    "fonds": {"recadrage", "assombrissement", "flou_px", "degrade_bas", "derive", "repli"},
}


class ErreurContenu(Exception):
    pass


def compter_mots(texte: str) -> int:
    return len(RE_MOT.findall(texte))


def charger_json(chemin: Path) -> dict:
    if not chemin.is_file():
        raise ErreurContenu(f"fichier introuvable : {chemin}")
    try:
        with chemin.open(encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        # La position suffit ; on n'affiche pas la ligne fautive.
        raise ErreurContenu(f"JSON invalide dans {chemin.name}, ligne {e.lineno} colonne {e.colno}") from None


def exiger_chaine(valeur, ou: str, vide_ok: bool = False) -> None:
    if not isinstance(valeur, str):
        raise ErreurContenu(f"{ou} doit être une chaîne de caractères (type reçu : {type(valeur).__name__})")
    if not vide_ok and not valeur.strip():
        raise ErreurContenu(f"{ou} est vide")


def valider_colonne(col, ou: str) -> None:
    if not isinstance(col, dict):
        raise ErreurContenu(f"{ou} doit être un objet")
    exiger_chaine(col.get("nom"), f"{ou}.nom")
    exiger_chaine(col.get("valeur"), f"{ou}.valeur")
    for cle in ("detail", "badge"):
        if cle in col:
            exiger_chaine(col[cle], f"{ou}.{cle}")
    if "barre" in col:
        b = col["barre"]
        if isinstance(b, bool) or not isinstance(b, (int, float)) or not 0 <= b <= 100:
            raise ErreurContenu(f"{ou}.barre doit être un nombre entre 0 et 100")


def valider_beat(beat, ou: str) -> None:
    if not isinstance(beat, dict):
        raise ErreurContenu(f"{ou} doit être un objet")
    t = beat.get("type")
    if t not in TYPES_BEAT:
        raise ErreurContenu(f"{ou}.type doit valoir l'un de {sorted(TYPES_BEAT)}")
    if "image" in beat and "images" in beat:
        raise ErreurContenu(f"{ou} : utiliser 'image' (une seule) ou 'images' (liste), pas les deux")
    noms = [beat["image"]] if "image" in beat else beat.get("images", [])
    if not isinstance(noms, list):
        raise ErreurContenu(f"{ou}.images doit être une liste")
    for i, nom in enumerate(noms):
        exiger_chaine(nom, f"{ou}.images[{i}]")
        if not RE_IMAGE.match(nom):
            raise ErreurContenu(f"{ou}.images[{i}] doit être 'NN.jpg' ou 'ressources/<nom>.jpg'")
    if beat.get("ambiance", "normale") not in ("normale", "sombre"):
        raise ErreurContenu(f"{ou}.ambiance doit valoir 'normale' ou 'sombre'")
    if beat.get("ambiance") == "sombre" and t != "phrase":
        raise ErreurContenu(f"{ou}.ambiance 'sombre' est réservée aux beats de type phrase")
    if "poids" in beat:
        p = beat["poids"]
        if isinstance(p, bool) or not isinstance(p, (int, float)) or p <= 0:
            raise ErreurContenu(f"{ou}.poids doit être un nombre positif")
    if t == "phrase":
        exiger_chaine(beat.get("texte"), f"{ou}.texte")
        acc = beat.get("accent", [])
        if not isinstance(acc, list):
            raise ErreurContenu(f"{ou}.accent doit être une liste")
        for i, a in enumerate(acc):
            exiger_chaine(a, f"{ou}.accent[{i}]")
            if a not in beat["texte"]:
                raise ErreurContenu(f"{ou}.accent[{i}] n'apparaît pas tel quel dans le texte du beat")
    elif t == "chiffre":
        exiger_chaine(beat.get("valeur"), f"{ou}.valeur")
        if not re.search(r"\d", beat["valeur"]):
            raise ErreurContenu(f"{ou}.valeur ne contient aucun chiffre")
        if "libelle" in beat:
            exiger_chaine(beat["libelle"], f"{ou}.libelle")
    elif t == "comparaison":
        valider_colonne(beat.get("gauche"), f"{ou}.gauche")
        valider_colonne(beat.get("droite"), f"{ou}.droite")
        if beat.get("gagnant") not in (None, "gauche", "droite"):
            raise ErreurContenu(f"{ou}.gagnant doit valoir 'gauche', 'droite' ou null")
        if "titre" in beat:
            exiger_chaine(beat["titre"], f"{ou}.titre")
    elif t == "liste":
        el = beat.get("elements")
        if not isinstance(el, list) or not el:
            raise ErreurContenu(f"{ou}.elements doit être une liste non vide")
        cols = beat.get("colonnes")
        if cols is not None:
            if not isinstance(cols, list) or len(cols) != 2:
                raise ErreurContenu(f"{ou}.colonnes doit contenir exactement deux noms")
            for i, c in enumerate(cols):
                exiger_chaine(c, f"{ou}.colonnes[{i}]")
        for i, e in enumerate(el):
            oue = f"{ou}.elements[{i}]"
            if not isinstance(e, dict):
                raise ErreurContenu(f"{oue} doit être un objet")
            exiger_chaine(e.get("libelle"), f"{oue}.libelle")
            if cols is not None:
                exiger_chaine(e.get("gauche"), f"{oue}.gauche")
                exiger_chaine(e.get("droite"), f"{oue}.droite")
            elif "valeur" in e:
                exiger_chaine(e["valeur"], f"{oue}.valeur")
        if "titre" in beat:
            exiger_chaine(beat["titre"], f"{ou}.titre")


def jetons(texte: str) -> list[str]:
    """Mots normalisés (minuscules, lettres et chiffres) pour retrouver une ancre."""
    return [m for m in (re.sub(r"[^\w]", "", x.lower()) for x in texte.split()) if m]


def trouver_ancre(scene: list[str], ancre: list[str], depuis: int = 0) -> int:
    for i in range(depuis, len(scene) - len(ancre) + 1):
        if scene[i:i + len(ancre)] == ancre:
            return i
    return -1


def valider_brief(brief: dict, serie: str, min_mots: int) -> None:
    if not isinstance(brief, dict):
        raise ErreurContenu("le brief doit être un objet JSON")
    # La langue de la voix off est décidée ici, et nulle part ailleurs.
    exiger_chaine(brief.get("langue"), "langue")
    q = brief.get("qwen")
    if not isinstance(q, dict):
        raise ErreurContenu("qwen doit être un objet (modele, extrait, transcription)")
    for cle in ("modele", "extrait", "transcription"):
        exiger_chaine(q.get(cle), f"qwen.{cle}")
    # Chemin depuis la racine du Cloud Drive MEGA, par exemple voix/ma-voix.wav.
    ext = q["extrait"]
    if ext.startswith("/") or ".." in ext.split("/") or not ext.lower().endswith((".wav", ".mp3", ".flac")):
        raise ErreurContenu("qwen.extrait doit être un chemin relatif sur MEGA vers un fichier audio (ex. voix/ma-voix.wav)")
    if "debut_s" in q:
        d = q["debut_s"]
        if isinstance(d, bool) or not isinstance(d, (int, float)) or d < 0:
            raise ErreurContenu("qwen.debut_s doit être un nombre de secondes positif ou nul")
    videos = brief.get("videos")
    if not isinstance(videos, list) or not videos:
        raise ErreurContenu("videos doit être une liste non vide")
    vus: set[str] = set()
    for iv, v in enumerate(videos):
        ou = f"videos[{iv}]"
        if not isinstance(v, dict):
            raise ErreurContenu(f"{ou} doit être un objet")
        vid = v.get("id")
        exiger_chaine(vid, f"{ou}.id")
        if not RE_ID.match(vid):
            raise ErreurContenu(f"{ou}.id doit contenir uniquement a-z, 0-9 et '-' (40 caractères max)")
        if vid in vus:
            raise ErreurContenu(f"id en double : {vid}")
        vus.add(vid)
        exiger_chaine(v.get("titre"), f"{vid}.titre")
        scenes = v.get("scenes")
        if not isinstance(scenes, list) or not scenes:
            raise ErreurContenu(f"{vid}.scenes doit être une liste non vide")
        mots = 0
        for isc, s in enumerate(scenes):
            ous = f"{vid}.scenes[{isc}]"
            if not isinstance(s, dict):
                raise ErreurContenu(f"{ous} doit être un objet")
            exiger_chaine(s.get("texte"), f"{ous}.texte")
            mots += compter_mots(s["texte"])
            beats = s.get("beats")
            if not isinstance(beats, list) or not beats:
                raise ErreurContenu(f"{ous}.beats doit être une liste non vide")
            js = jetons(s["texte"])
            pos = 0
            for ib, b in enumerate(beats):
                valider_beat(b, f"{ous}.beats[{ib}]")
                # "ancre" : les mots prononcés au moment où le beat doit commencer.
                if "ancre" in b:
                    exiger_chaine(b["ancre"], f"{ous}.beats[{ib}].ancre")
                    i = trouver_ancre(js, jetons(b["ancre"]), pos)
                    if i < 0:
                        raise ErreurContenu(f"{ous}.beats[{ib}].ancre introuvable dans le texte de la scène "
                                            "(ou placée avant l'ancre d'un beat précédent)")
                    pos = i + 1
        if mots < min_mots:
            raise ErreurContenu(
                f"{vid} : {mots} mots parlés, il en faut au moins {min_mots} pour dépasser une minute"
            )
    if brief.get("serie") not in (None, serie):
        raise ErreurContenu("le champ 'serie' du brief ne correspond pas au nom du fichier")


def valider_style(style: dict) -> None:
    if not isinstance(style, dict):
        raise ErreurContenu("le style doit être un objet JSON")
    for section, cles in CLES_STYLE.items():
        bloc = style.get(section)
        if not isinstance(bloc, dict):
            raise ErreurContenu(f"style : section manquante '{section}'")
        manque = sorted(cles - set(bloc))
        if manque:
            raise ErreurContenu(f"style.{section} : clés manquantes {manque}")
    f = style["format"]
    if (f["largeur"], f["hauteur"], f["fps"]) != (1080, 1920, 30):
        raise ErreurContenu("style.format doit valoir 1080 x 1920 à 30 images/seconde")
    # Clés facultatives du modèle « carte » et des transitions.
    fonds = style["fonds"]
    if fonds.get("presentation", "plein-ecran") not in ("plein-ecran", "carte"):
        raise ErreurContenu("style.fonds.presentation doit valoir 'plein-ecran' ou 'carte'")
    if fonds.get("presentation") == "carte":
        cles = {"largeur", "hauteur", "centre_vertical", "rayon", "ombre", "inclinaison_deg",
                "coins_viseur", "couleur_viseur", "types", "ecart_texte"}
        carte = fonds.get("carte")
        if not isinstance(carte, dict) or cles - set(carte):
            raise ErreurContenu(f"style.fonds.carte : clés manquantes {sorted(cles - set(carte or {}))}")
        if not set(carte["types"]) <= TYPES_BEAT:
            raise ErreurContenu("style.fonds.carte.types : types de beats inconnus")
    tr = style["animation"].get("transition")
    if tr is not None and (not isinstance(tr, dict) or tr.get("type") not in ("coupe", "fondu-flou", "zoom-flou")
                           or not isinstance(tr.get("duree_images"), int) or tr["duree_images"] < 0):
        raise ErreurContenu("style.animation.transition : type 'coupe', 'fondu-flou' ou 'zoom-flou' et duree_images entier")
    dens = style["animation"]["densite"]
    if set(dens) != TYPES_BEAT:
        raise ErreurContenu(f"style.animation.densite doit couvrir exactement {sorted(TYPES_BEAT)}")


def chemins(depot_prive: Path, serie: str) -> tuple[Path, Path]:
    if not RE_ID.match(serie):
        raise ErreurContenu("nom de série invalide (a-z, 0-9, '-')")
    return depot_prive / "briefs" / f"{serie}.json", depot_prive / "style" / f"{serie}.json"


def ecrire_sortie_github(paires: dict[str, str]) -> None:
    cible = os.environ.get("GITHUB_OUTPUT")
    lignes = [f"{k}={v}" for k, v in paires.items()]
    if cible:
        with open(cible, "a", encoding="utf-8") as f:
            f.write("\n".join(lignes) + "\n")
    else:
        print("\n".join(lignes))


def cmd_lister(args) -> None:
    brief_p, style_p = chemins(Path(args.depot_prive), args.serie)
    brief = charger_json(brief_p)
    valider_brief(brief, args.serie, args.min_mots)
    valider_style(charger_json(style_p))
    tous = [v["id"] for v in brief["videos"]]
    demandes = [x for x in re.split(r"[\s,;]+", args.ids or "") if x]
    if demandes:
        inconnus = [x for x in demandes if x not in tous]
        if inconnus:
            raise ErreurContenu(f"ids absents du brief : {inconnus}")
        ids = [x for x in tous if x in demandes]  # ordre du fichier, sans doublon
    else:
        ids = tous
    paralleles = max(1, min(len(ids), args.max_paralleles))
    print(f"Série {args.serie} : {len(tous)} vidéo(s) dans le brief, {len(ids)} à produire, "
          f"{paralleles} en parallèle.")
    ecrire_sortie_github({
        "ids": json.dumps(ids, separators=(",", ":")),
        "nombre": str(len(ids)),
        "paralleles": str(paralleles),
    })


def cmd_extraire(args) -> None:
    brief_p, style_p = chemins(Path(args.depot_prive), args.serie)
    brief = charger_json(brief_p)
    valider_brief(brief, args.serie, args.min_mots)
    style = charger_json(style_p)
    valider_style(style)
    video = next((v for v in brief["videos"] if v["id"] == args.id), None)
    if video is None:
        raise ErreurContenu(f"id absent du brief : {args.id}")

    scenes = []
    ressources: set[str] = set()
    nb_beats = 0
    for isc, s in enumerate(video["scenes"], start=1):
        beats = []
        for b in s["beats"]:
            beat = {k: v for k, v in b.items() if k not in ("image", "images")}
            # Les noms écrits dans le contenu ne sont que des souhaits : seule
            # attach_media.py déclarera si les images existent vraiment.
            noms = [b["image"]] if "image" in b else list(b.get("images", []))
            beat["images_souhaitees"] = noms
            for nom in noms:
                if nom.startswith("ressources/"):
                    ressources.add(nom.split("/", 1)[1])
            beats.append(beat)
            nb_beats += 1
        scenes.append({"numero": f"{isc:02d}", "texte": s["texte"], "beats": beats})

    script = {
        "serie": args.serie,
        "id": video["id"],
        "titre": video["titre"],
        "langue": brief["langue"],
        "qwen": brief["qwen"],
        "mots": sum(compter_mots(s["texte"]) for s in video["scenes"]),
        "scenes": scenes,
        "style": style,
    }
    sortie = Path(args.sortie)
    sortie.parent.mkdir(parents=True, exist_ok=True)
    with sortie.open("w", encoding="utf-8") as f:
        json.dump(script, f, ensure_ascii=False, indent=2)
    (sortie.parent / "ressources.txt").write_text("".join(f"{r}\n" for r in sorted(ressources)), encoding="utf-8")
    print(f"{video['id']} : {len(scenes)} scène(s), {nb_beats} beat(s), {script['mots']} mots parlés, "
          f"{len(ressources)} photo(s) de ressources.")
    ecrire_sortie_github({"extrait": brief["qwen"]["extrait"], "modele": brief["qwen"]["modele"]})


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sous = ap.add_subparsers(dest="cmd", required=True)
    for nom in ("lister", "extraire"):
        p = sous.add_parser(nom)
        p.add_argument("--depot-prive", required=True, help="chemin du dépôt privé récupéré")
        p.add_argument("--serie", required=True)
        p.add_argument("--min-mots", type=int, default=170)
    sous.choices["lister"].add_argument("--ids", default="", help="ids séparés par des virgules ; vide = toutes")
    sous.choices["lister"].add_argument("--max-paralleles", type=int, default=8)
    sous.choices["extraire"].add_argument("--id", required=True)
    sous.choices["extraire"].add_argument("--sortie", required=True)
    args = ap.parse_args()
    try:
        {"lister": cmd_lister, "extraire": cmd_extraire}[args.cmd](args)
    except ErreurContenu as e:
        print(f"::error::{e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
