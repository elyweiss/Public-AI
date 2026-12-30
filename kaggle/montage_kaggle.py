#!/usr/bin/env python3
"""Assemble les clips calés, la voix et les sous-titres. Usage : montage_kaggle.py <dossier du manifest> <final.mp4>"""
import json
import subprocess
import sys
from pathlib import Path

dossier, final = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
m = json.loads((dossier / "manifest.json").read_text(encoding="utf-8"))
L, H = m["largeur"], m["hauteur"]


def temps(s):
    c = max(0, round(s * 100))
    return f"{c // 360000}:{c // 6000 % 60:02d}:{c // 100 % 60:02d}.{c % 100:02d}"


lignes = []
for s in m["scenes"]:
    g = [s["mots"][i:i + 4] for i in range(0, len(s["mots"]), 4)]  # 4 mots à la fois, comme sur GitHub
    for i, mots in enumerate(g):
        fin = mots[-1]["fin_s"] + .15
        if i + 1 < len(g):
            fin = min(fin, g[i + 1][0]["debut_s"])
        lignes.append(f"Dialogue: 0,{temps(mots[0]['debut_s'])},{temps(fin)},S,,0,0,0,,{' '.join(x['t'] for x in mots)}")
(dossier / "sous-titres.ass").write_text(f"""[Script Info]
ScriptType: v4.00+
PlayResX: {L}
PlayResY: {H}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV
Style: S,DejaVu Sans,{round(min(L, H) * .065)},&H00FFFFFF,&H00000000,&H64000000,-1,1,5,2,2,{round(L * .08)},{round(L * .08)},{round(H * .22)}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + "\n".join(lignes) + "\n", encoding="utf-8")
(dossier / "liste.txt").write_text("".join(f"file '{Path(s['video']).name}'\n" for s in m["scenes"]), encoding="utf-8")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "liste.txt", "-i", "voix.wav",
                "-vf", f"scale={L}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={L}:{H},subtitles=sous-titres.ass",
                "-frames:v", str(m["images"]), "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(final)], check=True, cwd=dossier)
print(f"Vidéo prête : {final.name}, {m['images'] / m['fps']:.1f} s, {L}x{H}")
