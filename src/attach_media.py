#!/usr/bin/env python3
"""Rattache les médias aux beats et écrit les props de rendu Remotion.

Un nom d'image écrit dans le contenu n'est qu'un SOUHAIT. Ce script est la
seule étape qui déclare qu'une image existe : il vérifie que le fichier a été
récupéré depuis MEGA, qu'il se décode entièrement comme une image, puis le
copie dans public/ pour Remotion. Sinon le beat reçoit "fond": null et
Remotion dessine le fond graphique de repli. Une image manquante ne fait
donc jamais échouer le rendu.

Le minutage vient de la voix off réelle (durees.json) : chaque scène dure
exactement sa piste, et ses beats se partagent ce temps selon leur densité
(style.animation.densite) et leur poids éventuel.

Journaux : identifiants et nombres seulement, jamais de texte.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import sys
from pathlib import Path

CHAMPS_INTERNES = {"images_souhaitees", "poids", "ancre"}


def jetons(texte: str) -> list[str]:
    return [m for m in (re.sub(r"[^\w]", "", x.lower()) for x in texte.split()) if m]


def ancrages(beats: list[dict], mots: list[dict], fps: int, debut: int, fin: int) -> tuple[dict, dict]:
    """Débuts imposés par les ancres (beat -> image), et fins imposées des plans
    sombres (beat -> image) : un plan sombre ne dure que le temps de son ancre."""
    js = [re.sub(r"[^\w]", "", m["t"].lower()) for m in mots]
    # Les mots vides (ponctuation seule) ne comptent pas dans la recherche.
    idx = [i for i, j in enumerate(js) if j]
    seq = [js[i] for i in idx]
    debuts, fins, pos = {}, {}, 0
    for ib, b in enumerate(beats):
        if "ancre" not in b or ib == 0:
            continue
        a = jetons(b["ancre"])
        trouve = -1
        for k in range(pos, len(seq) - len(a) + 1):
            if seq[k:k + len(a)] == a:
                trouve = k
                break
        if trouve < 0:
            continue
        pos = trouve + 1
        d = round(mots[idx[trouve]]["debut_s"] * fps) - 3
        f = round(mots[idx[trouve + len(a) - 1]]["fin_s"] * fps) + 8
        if debut < d < fin:
            debuts[ib] = d
            if b.get("ambiance") == "sombre" and d < f < fin:
                fins[ib] = f
    return debuts, fins


def image_valide(p: Path) -> bool:
    """Vrai si le fichier existe, n'est pas vide et se décode entièrement."""
    if not p.is_file() or p.stat().st_size == 0:
        return False
    try:
        from PIL import Image

        with Image.open(p) as im:
            im.verify()  # structure
        with Image.open(p) as im:
            im.load()  # pixels : détecte un fichier tronqué
            return im.width >= 64 and im.height >= 64
    except Exception:
        return False


def resoudre_image(souhait: str | None, vid: str, medias: Path) -> Path | None:
    if not souhait:
        return None
    if souhait.startswith("ressources/"):
        return medias / "ressources" / souhait.split("/", 1)[1]
    return medias / vid / souhait


def repartir(total: int, poids: list[float], minimum: int) -> list[int]:
    """Répartit `total` images entre les beats, proportionnellement aux poids,
    chaque beat recevant au moins `minimum` images si c'est possible.
    La somme vaut exactement `total`."""
    n = len(poids)
    if n == 0:
        return []
    if minimum * n > total:
        minimum = total // n
    reste = total - minimum * n
    somme = sum(poids)
    parts = [minimum + math.floor(reste * w / somme) for w in poids]
    # Distribue les images restantes aux plus grands restes, dans l'ordre.
    manque = total - sum(parts)
    fractions = sorted(range(n), key=lambda i: -((reste * poids[i] / somme) % 1))
    for i in fractions[:manque]:
        parts[i] += 1
    return parts


def construire(script: dict, durees: dict, medias: Path, public: Path) -> tuple[dict, dict]:
    style = script["style"]
    fps = style["format"]["fps"]
    anim = style["animation"]
    vid = script["id"]

    scenes_voix = {s["numero"]: s for s in durees["scenes"]}
    total_images = math.ceil(durees["total_s"] * fps)

    dossier = public / "media" / vid
    if dossier.exists():
        shutil.rmtree(dossier)
    dossier.mkdir(parents=True)

    beats_sortie: list[dict] = []
    stats = {"beats": 0, "images_trouvees": 0, "images_absentes": 0, "sans_image": 0}
    nb = len(script["scenes"])
    for isc, sc in enumerate(script["scenes"]):
        voix = scenes_voix.get(sc["numero"])
        if voix is None:
            raise SystemExit(f"::error::{vid} : la scène {sc['numero']} n'a pas de piste de voix")
        debut = round(voix["debut_s"] * fps)
        if isc + 1 < nb:
            fin = round(scenes_voix[script["scenes"][isc + 1]["numero"]]["debut_s"] * fps)
        else:
            fin = total_images
        poids = [anim["densite"][b["type"]] * b.get("poids", 1.0) for b in sc["beats"]]
        minimum = math.ceil(anim["duree_min_beat_s"] * fps)
        # Bornes imposées par les ancres : le beat commence quand la voix dit son
        # ancre. Entre deux bornes, les beats se partagent le temps selon leur poids.
        d_imp, f_imp = ancrages(sc["beats"], voix.get("mots", []), fps, debut, fin)
        bornes = {0: debut}
        bornes.update(d_imp)
        for ib, f in f_imp.items():
            if ib + 1 < len(sc["beats"]) and ib + 1 not in bornes:
                bornes[ib + 1] = f
        cles = []
        for k in sorted(bornes):
            # Bornes strictement croissantes et laissant de la place au dernier beat.
            if not cles or (bornes[cles[-1]] < bornes[k] < fin):
                cles.append(k)
        parts = [0] * len(sc["beats"])
        for n, k in enumerate(cles):
            k2 = cles[n + 1] if n + 1 < len(cles) else len(sc["beats"])
            t2 = bornes[k2] if k2 < len(sc["beats"]) else fin
            for j, d in zip(range(k, k2), repartir(max(0, t2 - bornes[k]), poids[k:k2], min(minimum, (t2 - bornes[k]) // max(1, k2 - k)))):
                parts[j] = d

        curseur = debut
        for ib, (b, duree) in enumerate(zip(sc["beats"], parts)):
            stats["beats"] += 1
            sortie = {k: v for k, v in b.items() if k not in CHAMPS_INTERNES}
            sortie["debut"] = curseur
            sortie["duree"] = duree
            sortie["fond"] = None
            sortie["fonds"] = []
            souhaits = b.get("images_souhaitees", [])
            if not souhaits:
                stats["sans_image"] += 1
            for k, souhait in enumerate(souhaits):
                source = resoudre_image(souhait, vid, medias)
                if source is not None and image_valide(source):
                    nom = f"{sc['numero']}-{ib + 1:02d}-{k + 1:02d}{source.suffix.lower()}"
                    shutil.copyfile(source, dossier / nom)
                    sortie["fonds"].append(f"media/{vid}/{nom}")
                    stats["images_trouvees"] += 1
                else:
                    stats["images_absentes"] += 1
                    print(f"::warning::{vid} : image {k + 1} absente ou illisible pour la scène {sc['numero']}, "
                          f"beat {ib + 1} : ignorée (repli graphique si aucune)")
            sortie["fond"] = sortie["fonds"][0] if sortie["fonds"] else None
            beats_sortie.append(sortie)
            curseur += duree

    # Mots de la voix off, minutés en images, pour les sous-titres.
    mots = []
    for sc in durees["scenes"]:
        for m in sc.get("mots", []):
            d = round(m["debut_s"] * fps)
            mots.append({"t": m["t"], "debut": d, "fin": max(d + 1, round(m["fin_s"] * fps))})
    props = {"id": vid, "dureeImages": total_images, "style": style, "beats": beats_sortie, "mots": mots}
    return props, stats


def main() -> int:
    ap = argparse.ArgumentParser(description="Rattache les médias aux beats")
    ap.add_argument("--script", required=True)
    ap.add_argument("--durees", required=True, help="durees.json écrit par generate_audio_qwen.py")
    ap.add_argument("--medias", required=True, help="miroir local de medias/images/ (contient <id>/ et ressources/)")
    ap.add_argument("--public", required=True, help="dossier public/ de Remotion")
    ap.add_argument("--sortie", required=True, help="fichier props.json à écrire")
    args = ap.parse_args()

    script = json.loads(Path(args.script).read_text(encoding="utf-8"))
    durees = json.loads(Path(args.durees).read_text(encoding="utf-8"))
    if durees.get("id") != script["id"]:
        print("::error::durees.json ne correspond pas à cette vidéo", file=sys.stderr)
        return 2
    props, stats = construire(script, durees, Path(args.medias), Path(args.public))
    Path(args.sortie).write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
    fps = script["style"]["format"]["fps"]
    print(f"{script['id']} : {stats['beats']} beat(s), {stats['images_trouvees']} image(s) rattachée(s), "
          f"{stats['images_absentes']} absente(s) remplacée(s) par le repli, "
          f"{props['dureeImages']} images soit {props['dureeImages'] / fps:.2f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
