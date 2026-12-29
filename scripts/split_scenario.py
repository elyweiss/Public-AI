#!/usr/bin/env python3
"""Decoupe scenario.md en fichiers JSON par scene et brief voix off.

Deux fichiers possibles par projet :
- images.md, facultatif : le "prompt" de l'image de depart de chaque scene, et ses photos modeles
  ("photo1: nom.png | ce qu'elle montre" en haut, puis "photos: 1, 3" dans une scene) ;
- scenario.md : "visuel" (l'animation) et "voix". Sans images.md, "visuel" sert aussi a creer l'image.
Les scenes des deux fichiers vont ensemble par leur numero.

100% open source, leger, deterministe et discret (zero fuite dans les logs).
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

from langdetect import detect, DetectorFactory

DetectorFactory.seed = 0

# Langues de la voix. L'arabe ne fait pas partie des langues officielles de Qwen3-TTS : "Auto" le laisse essayer.
LANGUES_VOIX = {"ar": "Auto", "fr": "French", "en": "English"}
# Wan 2.2 exige des multiples de 32, et 4 x n + 1 images.
TAILLES = {"9:16": (704, 1280), "16:9": (1280, 704)}
IMAGES = 73
# Voix habituelle, deja transcrite, quand inputs ne contient aucun audio.
REGLAGES_VOIX = "pub-avatar-video/reglages.json"
CONSIGNE_VIDEO = ("Realistic video, slow, smooth and natural motion. {visuel} The face, clothes, logo and bag stay "
                  "identical and stable. The camera stays perfectly still.")
# Sans le couple avatar + produit, rien ne dit qu'il y a un visage ou un sac dans la scene.
CONSIGNE_VIDEO_LIBRE = ("Realistic video, slow, smooth and natural motion. {visuel} Every person, object and logo stays "
                        "identical and stable. The camera stays perfectly still.")
CAMERA_FIXE = " The camera stays perfectly still."
# Un mouvement de camera ecrit dans "visuel" passe avant la consigne de camera fixe.
CAMERA_BOUGE = re.compile(r"\b(zoom|travelling|panoramique|cam[ée]ra (avance|recule|suit|tourne|monte|descend|pivote|glisse|se (rapproche|d[ée]place|recule)|"
                          r"moves|pans|follows|zooms|tilts))", re.I)
PHOTOS_MAX = 4  # limite de FLUX.2 klein


def nom_ressource(valeur: str) -> str:
    """ressources/homme-face.png -> homme-face.png, cherche dans <projet>/inputs sur MEGA."""
    return Path(valeur).name


def references_scene(meta: dict, demande: str) -> dict:
    """Photos modeles d'une scene : {role: nom}. Aucune photo est un choix valable.

    En-tete : avatar, produit, et references (liste separee par des virgules).
    Une scene peut remplacer le tout avec son propre champ references, ou "aucune".
    """
    roles = {c: nom_ressource(meta[c]) for c in ("avatar", "produit") if meta.get(c)}
    if demande.lower() == "aucune":
        return {}
    noms = [n for n in (nom_ressource(x.strip()) for x in (demande or meta.get("references", "")).split(",")) if n]
    if demande:
        roles = {c: n for c, n in roles.items() if n.lower() in {x.lower() for x in noms}}
    autres = []
    for n in noms:
        if n.lower() not in {x.lower() for x in (*roles.values(), *autres)}:
            autres.append(n)
    return {**roles, **{f"modele{i}": n for i, n in enumerate(autres, 1)}}


def photos_numerotees(meta: dict) -> dict:
    """{numero: (nom, ce que la photo montre)}, d'apres les lignes "photo1: nom.png | description"."""
    photos = {}
    for cle, valeur in meta.items():
        m = re.fullmatch(r"photo\s*(\d{1,2})", cle)
        nom, _, description = valeur.partition("|")
        if m and nom.strip():
            photos[int(m.group(1))] = (nom_ressource(nom.strip()), description.strip())
    return dict(sorted(photos.items()))


def photos_scene(photos: dict, demande: str):
    """(references, descriptions) des photos choisies ; toutes si la scene n'en choisit pas."""
    if demande.lower() == "aucune":
        return {}, {}
    choix = [int(x) if x.strip().isdigit() else x.strip() for x in demande.split(",") if x.strip()] or list(photos)
    references, descriptions = {}, {}
    for n in dict.fromkeys(choix):
        if n not in photos:
            raise ValueError(f"photo {n}")
        nom, description = photos[n]
        # L'avatar garde son role : le stage 1 ajoute un gros plan du visage s'il reste de la place.
        avatar = re.match(r"(l')?(avatar|personnage)\b", description.lower()) and "avatar" not in references
        role = "avatar" if avatar else f"photo{n}"
        references[role] = nom
        if description:
            descriptions[role] = description
    return references, descriptions


def parse_scenario(text: str):
    meta = {}
    scenes = []
    current = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        m_scene = re.match(r"^##\s*(\d{1,3})\s*-\s*([a-z0-9-]+)\s*$", line)
        if m_scene:
            if current:
                scenes.append(current)
            current = {
                "ordre": int(m_scene.group(1)),
                "id": m_scene.group(2),
                "visuel": "",
                "voix": "",
                "image": "",
                "references": "",
                "photos": "",
            }
            continue
        if current is None and ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip().lower()] = v.strip()
        elif current is not None and ":" in line:
            k, v = line.split(":", 1)
            key = k.strip().lower()
            key = "visuel" if key == "prompt" else key
            if key in {"visuel", "voix", "image", "references", "photos"}:
                current[key] = v.strip()
    if current:
        scenes.append(current)
    return meta, scenes


def lire_fichier(chemin):
    """(meta, scenes) ; vide si le fichier n'existe pas."""
    return parse_scenario(Path(chemin).read_text(encoding="utf-8-sig")) if chemin and Path(chemin).is_file() else ({}, [])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scenario", required=True)
    ap.add_argument("--images", default="", help="images.md du projet, s'il existe")
    ap.add_argument("--etape", default="complet", choices=["complet", "images", "videos"],
                    help="images : le scenario est facultatif ; videos : les images sont deja sur MEGA")
    ap.add_argument("--private-dir", required=True)
    ap.add_argument("--project", required=True)
    ap.add_argument("--langue", required=True)
    ap.add_argument("--ratio", required=True)
    args = ap.parse_args()

    scenario_path = Path(args.scenario)
    meta_images, scenes_images = lire_fichier(args.images)
    images_seules = args.etape == "images" and bool(scenes_images)
    if not scenario_path.is_file() and not images_seules:
        print(f"ERR_MISSING_SCENARIO:{scenario_path.name}", file=sys.stderr)
        sys.exit(1)

    meta, scenes = lire_fichier(scenario_path)
    animations = {sc["ordre"]: sc["visuel"] for sc in scenes}
    if images_seules:
        scenes = scenes_images
    prompts = {sc["ordre"]: sc for sc in scenes_images}
    if not scenes:
        print("ERR_NO_SCENES_FOUND", file=sys.stderr)
        sys.exit(1)

    if args.langue not in LANGUES_VOIX:
        print(f"ERR_LANGUE_VOIX:{args.langue}:non prise en charge par Qwen3-TTS", file=sys.stderr)
        sys.exit(1)
    if args.ratio not in TAILLES:
        print(f"ERR_RATIO:{args.ratio}", file=sys.stderr)
        sys.exit(1)
    if len({sc["ordre"] for sc in scenes}) != len(scenes):
        print("ERR_DUPLICATE_SCENE_NUMBER", file=sys.stderr)
        sys.exit(1)
    w, h = TAILLES[args.ratio]
    priv = Path(args.private_dir)
    scenes_dir = priv / "scenes" / args.project
    briefs_dir = priv / "briefs"
    scenes_dir.mkdir(parents=True, exist_ok=True)
    briefs_dir.mkdir(parents=True, exist_ok=True)
    # Une scene retiree du scenario ne doit pas rester dans la chaine.
    for ancien in scenes_dir.glob("*.json"):
        ancien.unlink()

    scene_ids = []
    brief_scenes = []

    for sc in scenes:
        num = f"{sc['ordre']:03d}"
        sid = sc["id"]
        # Une image choisie dans scenario.md passe avant celle de images.md.
        source, meta_source = (prompts.get(sc["ordre"]), meta_images) if prompts and not sc["image"] else (sc, meta)
        if source is None:
            if args.etape != "videos":
                print(f"ERR_PROMPT_IMAGE_ABSENT:{num}-{sid}", file=sys.stderr)
                sys.exit(1)
            source, meta_source = sc, meta
        animation = animations.get(sc["ordre"]) or source["visuel"]
        if not source["visuel"] or not sc["visuel"] or not (sc["voix"] or images_seules):
            print(f"ERR_INCOMPLETE_SCENE:{num}-{sid}", file=sys.stderr)
            sys.exit(1)

        references, descriptions = references_scene(meta_source, source["references"]), {}
        photos = photos_numerotees(meta_source)
        if photos and not source["references"]:
            try:
                references, descriptions = photos_scene(photos, source["photos"])
            except ValueError as e:
                print(f"ERR_PHOTO_INCONNUE:{num}-{sid}:{e}", file=sys.stderr)
                sys.exit(1)
        if args.etape != "videos" and not source["image"] and len(references) > PHOTOS_MAX:
            print(f"ERR_TROP_DE_PHOTOS:{num}-{sid}:{len(references)} photos, {PHOTOS_MAX} au plus", file=sys.stderr)
            sys.exit(1)

        try:
            detected = detect(sc["voix"])
            if not detected.startswith(args.langue):
                print(f"WARN_LANG_MISMATCH:{num}-{sid}:expected={args.langue}:got={detected}", file=sys.stderr)
        except Exception:
            pass

        seed_hash = int(hashlib.sha256(f"{args.project}:{sid}:{num}".encode()).hexdigest()[:8], 16) % 2147483647
        # Image choisie par la personne : rien ne dit ce qu'elle montre, la consigne reste generale.
        duo = set(references) == {"avatar", "produit"} and not source["image"]
        consigne = CONSIGNE_VIDEO if duo else CONSIGNE_VIDEO_LIBRE
        if CAMERA_BOUGE.search(animation):
            consigne = consigne.replace(CAMERA_FIXE, "")
        scene_obj = {
            "ordre": sc["ordre"],
            "photo": f"images/{num}-{sid}.png",
            "visuel": source["visuel"],
            "texte": consigne.format(visuel=animation),
            "image_fournie": nom_ressource(source["image"]),
            "references": references,
            **({"descriptions": descriptions} if descriptions else {}),
            "graine": seed_hash,
            "largeur": w,
            "hauteur": h,
            "images": IMAGES,
            "images_par_seconde": 24,
        }
        (scenes_dir / f"{num}-{sid}.json").write_text(json.dumps(scene_obj, ensure_ascii=False, indent=2), encoding="utf-8")
        brief_scenes.append({"numero": num, "scene": f"{num}-{sid}", "texte": sc["voix"]})
        scene_ids.append(f"{num}-{sid}")

    if images_seules:
        # Pas encore de voix : le brief sera ecrit avec scenario.md, au lancement des videos.
        print(json.dumps(scene_ids))
        return

    qwen = dict(json.loads((priv / REGLAGES_VOIX).read_text(encoding="utf-8"))["qwen"])
    brief_obj = {
        "id": args.project,
        "langue": LANGUES_VOIX[args.langue],
        "largeur": w,
        "hauteur": h,
        # Audio a cloner, cherche dans <projet>/inputs avec sa transcription (meme nom, en .txt).
        "voix_ref": nom_ressource(meta.get("voix_ref", "")),
        "qwen": qwen,
        "scenes": brief_scenes,
    }
    (briefs_dir / f"{args.project}.json").write_text(json.dumps(brief_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(scene_ids))


if __name__ == "__main__":
    main()
