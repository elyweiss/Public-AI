#!/usr/bin/env python3
"""Stage 3 : cale chaque video sur la voix de sa scene et ecrit manifest.json pour Remotion."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

FPS = 30
FIN_S = 0.5  # l'image reste une demi-seconde apres le dernier mot


def ffmpeg(*options):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, options)], check=True)


def duree(p):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--brief", required=True)
    ap.add_argument("--brut", required=True, help="copie de stage2_raw/")
    ap.add_argument("--sortie", required=True)
    args = ap.parse_args()
    brut, sortie = Path(args.brut), Path(args.sortie)
    sortie.mkdir(parents=True, exist_ok=True)
    brief = json.loads(Path(args.brief).read_text(encoding="utf-8"))
    durees = json.loads((brut / "voix" / "durees.json").read_text(encoding="utf-8"))
    pistes = {s["numero"]: s for s in durees["scenes"]}
    absents = [s["scene"] for s in brief["scenes"] if not (brut / f"{s['scene']}.mp4").is_file() or s["numero"] not in pistes]
    if absents:
        print(f"::error::video ou voix manquante : {', '.join(absents)}")
        return 1

    debuts = [round(pistes[s["numero"]]["debut_s"] * FPS) for s in brief["scenes"]]
    total = round((durees["total_s"] + FIN_S) * FPS)
    scenes = []
    for s, a, b in zip(brief["scenes"], debuts, debuts[1:] + [total]):
        source, n = brut / f"{s['scene']}.mp4", b - a
        # Un clip plus court que la voix est ralenti, avec des images intermediaires calculees.
        facteur = max(1.0, n / FPS / duree(source))
        ffmpeg("-i", source, "-an", "-vf",
               f"setpts={facteur:.5f}*PTS,minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,"
               f"tpad=stop_mode=clone:stop={n}", "-frames:v", n, "-c:v", "libx264", "-crf", "16",
               "-pix_fmt", "yuv420p", sortie / source.name)
        scenes.append({"id": s["scene"], "video": f"media/{source.name}", "debut": a, "images": n,
                       "mots": pistes[s["numero"]]["mots"]})
        print(f"{s['scene']} : {n} images, ralenti x{facteur:.2f}")
    ffmpeg("-i", brut / "voix" / "complet.wav", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000",
           "-c:a", "pcm_s16le", sortie / "voix.wav")
    vertical = brief["hauteur"] > brief["largeur"]
    manifest = {"fps": FPS, "largeur": 1080 if vertical else 1920, "hauteur": 1920 if vertical else 1080,
                "images": total, "voix": "media/voix.wav", "scenes": scenes}
    (sortie / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
