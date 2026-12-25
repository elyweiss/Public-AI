#!/usr/bin/env bash
# Colle les parties d'une couleur, répète la boucle et ajoute le son à -14 LUFS.
# Le débit est plafonné pour qu'une vidéo 4K de 15 secondes reste sous 72 Mo.
# Usage : montage.sh <dossier des parties> <nombre de boucles> <graine> <sortie.mp4>
set -euo pipefail
parties=$1 boucles=$2 graine=$3 sortie=$4
ici=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for f in "$(realpath "$parties")"/*.mp4; do echo "file '$f'"; done > "$tmp/liste.txt"
ffmpeg -v error -f concat -safe 0 -i "$tmp/liste.txt" -c copy "$tmp/boucle.mp4"
n=$(ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 "$tmp/boucle.mp4")
[ "$n" = 150 ] || { echo "::error::$n images au lieu de 150"; exit 1; }
python3 "$ici/verifier.py" "$tmp/boucle.mp4"
duree=$((boucles * 5))
python3 "$ici/son.py" --duree "$duree" --graine "$graine" --sortie "$tmp/son.wav"
gain=$(ffmpeg -hide_banner -nostats -i "$tmp/son.wav" -af ebur128 -f null - 2>&1 | awk '/I:.*LUFS/ {v=$2} END {printf "%.2f", -14 - v}')
# La même scène est réencodée en une fois : la répétition ne se voit pas.
ffmpeg -v error -y -stream_loop $((boucles - 1)) -i "$tmp/boucle.mp4" -i "$tmp/son.wav" -map 0:v -map 1:a -t "$duree" \
  -af "volume=${gain}dB,alimiter=limit=0.89:level=false" -c:v libx264 -preset slow -crf 14 -maxrate 34M -bufsize 34M -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$sortie"
