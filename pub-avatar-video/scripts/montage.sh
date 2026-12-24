#!/usr/bin/env bash
# Colle les parties dans l'ordre, ajoute le son et contrôle le résultat.
# usage : bash scripts/montage.sh <dossier des parties> <dossier voix.json + son.wav> <sortie.mp4>
set -euo pipefail
liste=$(mktemp); find "$(realpath "$1")" -name 'partie-*.mp4' | sort | sed "s/.*/file '&'/" > "$liste"
ffmpeg -v error -y -f concat -safe 0 -i "$liste" -i "$2/son.wav" -map 0:v:0 -map 1:a:0 -vf "scale=in_range=full:out_range=tv,format=yuv420p" -af apad \
  -c:v libx264 -preset medium -crf 17 -r 30 -color_range tv -colorspace bt709 -c:a aac -b:a 192k -shortest -movflags +faststart "$3"
attendu=$(jq '.fin * 30 | round' "$2/voix.json")
obtenu=$(ffprobe -v error -count_packets -select_streams v:0 -show_entries stream=nb_read_packets -of csv=p=0 "$3" | tr -dc 0-9)
echo "Images : $obtenu sur $attendu"
[ "$obtenu" = "$attendu" ] || { echo "::error::il manque des images"; exit 1; }
python3 "$(dirname "$0")/mesure.py" "$3"
