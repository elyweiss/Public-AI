#!/usr/bin/env bash
# Assemble les images de toutes les parties et contrôle le résultat : montage.sh <images> <sortie.mp4> <nombre attendu>
set -euo pipefail
n=$(find "$1" -name '*.jpg' | wc -l)
[ "$n" -eq "$3" ] || { echo "::error::$n images reçues, $3 attendues"; exit 1; }
ffmpeg -y -v error -framerate 30 -i "$1/%05d.jpg" -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 16 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart "$2"
v=$(ffprobe -v error -select_streams v -count_packets -show_entries stream=width,height,nb_read_packets -of csv=p=0 "$2")
echo "Vidéo : $v (largeur, hauteur, images)"
[ "${v##*,}" -eq "$3" ] || { echo "::error::la vidéo n'a pas toutes ses images"; exit 1; }
