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
            }
            continue
        if current is None and ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip().lower()] = v.strip()
        elif current is not None and ":" in line:
            k, v = line.split(":", 1)
            key = k.strip().lower()
            if key in {"visuel", "voix"}:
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

    w, h = (1080, 1920) if args.ratio == "9:16" else (1920, 1080)
    priv = Path(args.private_dir)
    scenes_dir = priv / "scenes"
    briefs_dir = priv / "briefs"
    scenes_dir.mkdir(parents=True, exist_ok=True)
    briefs_dir.mkdir(parents=True, exist_ok=True)

    scene_ids = []
    brief_scenes = []

    for sc in scenes:
        num = f"{sc['ordre']:03d}"
        sid = sc["id"]
        if not sc["visuel"] or not sc["voix"]:
            print(f"ERR_INCOMPLETE_SCENE:{num}-{sid}", file=sys.stderr)
            sys.exit(1)

        try:
            detected = detect(sc["voix"])
            if not detected.startswith(args.langue):
                print(f"WARN_LANG_MISMATCH:{num}-{sid}:expected={args.langue}:got={detected}", file=sys.stderr)
        except Exception:
            pass

        seed_hash = int(hashlib.sha256(f"{args.project}:{sid}:{num}".encode()).hexdigest()[:8], 16) % 2147483647
        scene_obj = {
            "ordre": sc["ordre"],
            "photo": f"images/{sid}-{num}.png",
            "texte": sc["visuel"],
            "graine": seed_hash,
            "largeur": w,
            "hauteur": h,
            "images": 81,
            "images_par_seconde": 24,
        }
        (scenes_dir / f"{sid}.json").write_text(json.dumps(scene_obj, ensure_ascii=False, indent=2), encoding="utf-8")
        brief_scenes.append({"id": num, "scene": sid, "type": "phrase", "texte": sc["voix"]})
        scene_ids.append(f"{num}-{sid}")

    brief_obj = {
        "serie": args.project,
        "langue": args.langue,
        "qwen": {
            "extrait": meta.get("voix_ref", "ressources/voix_ref.wav"),
            "debut_s": 0,
        },
        "scenes": brief_scenes,
    }
    (briefs_dir / f"{args.project}.json").write_text(json.dumps(brief_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(scene_ids))


if __name__ == "__main__":
    main()
