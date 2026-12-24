#!/usr/bin/env bash
# Colle les parties, règle le volume et vérifie la vidéo : bash scripts/montage.sh <plan.json> <dossier des parties> <musique.wav> <sortie.mp4>
set -euo pipefail
read -r images parties < <(python3 -c 'import json,sys; p=json.load(open(sys.argv[1])); print(p["images"], p["parties"])' "$1")
liste=$(mktemp); for ((k = 0; k < parties; k++)); do
  f=$(realpath -m "$2/partie-$(printf %02d "$k").mp4"); [ -s "$f" ] || { echo "::error::la partie $k manque"; exit 1; }; echo "file '$f'" >> "$liste"
done
cible=${LUFS_CIBLE:--14}
mesure() { ffmpeg -hide_banner -nostats -i "$1" -vn -af "loudnorm=I=$cible:TP=-1.5:LRA=11:print_format=json" -f null - 2>&1; }
# volume calé en deux passes ; une musique silencieuse reste telle quelle
filtre=$(mesure "$3" | python3 -c '
import json, re, sys
m = json.loads(re.findall(r"\{[^{}]*\}", sys.stdin.read())[-1])
cles = (("measured_I", "input_i"), ("measured_TP", "input_tp"), ("measured_LRA", "input_lra"), ("measured_thresh", "input_thresh"), ("offset", "target_offset"))
print("anull" if "inf" in m["input_i"] else f"loudnorm=I={sys.argv[1]}:TP=-1.5:LRA=11:" + ":".join(a + "=" + m[b] for a, b in cles) + ":linear=true")' "$cible")
ffmpeg -v error -y -f concat -safe 0 -i "$liste" -i "$3" -map 0:v:0 -map 1:a:0 -vf 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p' -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:v libx264 -preset medium -crf 18 -af "$filtre,aresample=48000" -c:a aac -b:a 192k -movflags +faststart "$4"
python3 - "$4" "$images" "$(mesure "$4" | grep -oP '"input_i"\s*:\s*"\K[^"]+')" "$cible" <<'PY'
import json, subprocess, sys
f, images, lufs, cible = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4])
i = json.loads(subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate,nb_read_packets,duration", "-of", "json", f], check=True, capture_output=True, text=True).stdout)
v = next(s for s in i["streams"] if s["codec_type"] == "video"); a = next(s for s in i["streams"] if s["codec_type"] == "audio"); n = int(v["nb_read_packets"])
print(f"{v['width']}x{v['height']}, {n} images sur {images}, vidéo {float(v['duration']):.2f} s, son {float(a['duration']):.2f} s, volume {lufs} LUFS")
e = []
if (v["width"], v["height"]) != (1080, 1920): e.append("format différent de 1080x1920")
if n != images: e.append("il manque des images")
if abs(float(v["duration"]) - float(a["duration"])) > 0.15: e.append("le son et l'image n'ont pas la même durée")
if abs(lufs - cible) > 1.5: print("::warning::volume éloigné de la cible (musique très contrastée ou silencieuse)")
for x in e: print("::error::" + x)
sys.exit(bool(e))
PY
