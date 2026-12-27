#!/usr/bin/env bash
# usage : preparer.sh <dossier des clips> <dossier de la voix>
set -euo pipefail
ici=$(cd "$(dirname "$0")" && pwd); pub="$ici/public"; mkdir -p "$pub"
cp "$2/voix.wav" "$2/voix.json" "$pub/"
liste=()
for f in $(ls "$1"/scene-*.mp4 | sort); do
  n=$(basename "$f")
  ffmpeg -v error -y -i "$f" -vf fps=30 -an -c:v libx264 -crf 16 -pix_fmt yuv420p "$pub/$n"
  liste+=("$n")
done
images() { ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$1"; }
total=0; for n in "${liste[@]}"; do total=$((total + $(images "$pub/$n"))); done
# Si la voix est plus longue que les clips, la dernière image reste à l'écran.
manque=$(jq -n --argjson f "$(jq .fin "$pub/voix.json")" --argjson t "$total" '[($f * 30 | ceil) - $t, 0] | max')
if [ "$manque" -gt 0 ]; then
  d="${liste[-1]}"
  ffmpeg -v error -y -i "$pub/$d" -vf "tpad=stop_mode=clone:stop=$manque" -c:v libx264 -crf 16 -pix_fmt yuv420p "$pub/long.mp4"
  mv "$pub/long.mp4" "$pub/$d"
fi
clips='[]'
for n in "${liste[@]}"; do clips=$(jq -c --arg s "$n" --argjson i "$(images "$pub/$n")" '. + [{src:$s, images:$i}]' <<<"$clips"); done
jq -n --argjson c "$clips" --slurpfile v "$pub/voix.json" '{clips:$c, phrases:$v[0].phrases}' > "$ici/props.json"
