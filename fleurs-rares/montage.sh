#!/usr/bin/env bash
# Colle les parties d'une couleur, répète la boucle et ajoute le son à -14 LUFS.
# Le débit est plafonné pour qu'une vidéo 4K de 15 secondes reste sous 72 Mo.
# Usage : montage.sh <dossier des parties> <nombre de boucles> <numéro du morceau> <sortie.mp4>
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
# La même scène est réencodée en une fois : la répétition ne se voit pas.
ffmpeg -v error -y -stream_loop $((boucles - 1)) -i "$tmp/boucle.mp4" -map 0:v -t $((boucles * 5)) \
  -c:v libx264 -preset slow -crf 14 -maxrate 34M -bufsize 34M -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 "$tmp/muette.mp4"
bash "$ici/sonoriser.sh" "$tmp/muette.mp4" "$graine" "$sortie"
