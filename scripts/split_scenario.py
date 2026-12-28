#!/usr/bin/env python3
"""Decoupe scenario.md en fichiers JSON par scene et brief voix off.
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

# Langues de Qwen3-TTS proposees par le workflow (l'arabe n'en fait pas partie).
LANGUES_VOIX = {"fr": "French", "en": "English"}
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
            }
            continue
        if current is None and ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip().lower()] = v.strip()
        elif current is not None and ":" in line:
            k, v = line.split(":", 1)
            key = k.strip().lower()
            if key in {"visuel", "voix", "image", "references"}:
                current[key] = v.strip()
    if current:
        scenes.append(current)
    return meta, scenes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scenario", required=True)
    ap.add_argument("--private-dir", required=True)
    ap.add_argument("--project", required=True)
    ap.add_argument("--langue", required=True)
    ap.add_argument("--ratio", required=True)
    args = ap.parse_args()

    scenario_path = Path(args.scenario)
    if not scenario_path.is_file():
        print(f"ERR_MISSING_SCENARIO:{scenario_path.name}", file=sys.stderr)
        sys.exit(1)

    meta, scenes = parse_scenario(scenario_path.read_text(encoding="utf-8"))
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
        if not sc["visuel"] or not sc["voix"]:
            print(f"ERR_INCOMPLETE_SCENE:{num}-{sid}", file=sys.stderr)
            sys.exit(1)

        references = references_scene(meta, sc["references"])
        if not sc["image"] and len(references) > PHOTOS_MAX:
            print(f"ERR_TROP_DE_PHOTOS:{num}-{sid}:{len(references)} photos, {PHOTOS_MAX} au plus", file=sys.stderr)
            sys.exit(1)

        try:
            detected = detect(sc["voix"])
            if not detected.startswith(args.langue):
                print(f"WARN_LANG_MISMATCH:{num}-{sid}:expected={args.langue}:got={detected}", file=sys.stderr)
        except Exception:
            pass

        seed_hash = int(hashlib.sha256(f"{args.project}:{sid}:{num}".encode()).hexdigest()[:8], 16) % 2147483647
        consigne = CONSIGNE_VIDEO if set(references) == {"avatar", "produit"} else CONSIGNE_VIDEO_LIBRE
        scene_obj = {
            "ordre": sc["ordre"],
            "photo": f"images/{num}-{sid}.png",
            "visuel": sc["visuel"],
            "texte": consigne.format(visuel=sc["visuel"]),
            "image_fournie": nom_ressource(sc["image"]),
            "references": references,
            "graine": seed_hash,
            "largeur": w,
            "hauteur": h,
            "images": IMAGES,
            "images_par_seconde": 24,
        }
        (scenes_dir / f"{num}-{sid}.json").write_text(json.dumps(scene_obj, ensure_ascii=False, indent=2), encoding="utf-8")
        brief_scenes.append({"numero": num, "scene": f"{num}-{sid}", "texte": sc["voix"]})
        scene_ids.append(f"{num}-{sid}")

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
