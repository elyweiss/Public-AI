#!/usr/bin/env bash
# Choisit la miniature : l'image la plus colorée et la plus lumineuse de la première boucle.
# La vidéo n'est pas modifiée. Pour TikTok, Buffer n'accepte pas d'image à part, seulement un instant
# de la vidéo : un texte sur la miniature se verrait donc aussi dans la vidéo.
# Écrit cet instant sur la sortie standard, en millisecondes.
# Usage : miniature.sh <vidéo>
set -euo pipefail
stats=$(mktemp)
trap 'rm -f "$stats"' EXIT
ffmpeg -v error -y -t 5 -i "$1" -vf "fps=5,scale=270:-2,signalstats,metadata=print:file=$stats" -an -f null -
awk -F= '
  /pts_time/ {split($0, a, "pts_time:"); t = a[2] + 0}
  /YAVG/ {y = $2}
  /SATAVG/ {if (y + $2 > m) {m = y + $2; b = t}}
  END {printf "%d\n", b * 1000}' "$stats"
