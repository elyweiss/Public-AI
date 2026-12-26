#!/usr/bin/env bash
# Compose une musique pour la vidéo et la pose à -14 LUFS, sans toucher à l'image.
# Usage : sonoriser.sh <vidéo> <numéro du morceau> <sortie.mp4>
set -euo pipefail
video=$1 graine=$2 sortie=$3
ici=$(cd "$(dirname "$0")" && pwd)
son=$(mktemp --suffix=.wav)
trap 'rm -f "$son"' EXIT
duree=$(ffprobe -v error -select_streams v -show_entries stream=duration -of csv=p=0 "$video")
python3 "$ici/son.py" --duree "$duree" --graine "$graine" --sortie "$son"
gain=$(ffmpeg -hide_banner -nostats -i "$son" -af ebur128 -f null - 2>&1 | awk '/I:.*LUFS/ {v=$2} END {printf "%.2f", -14 - v}')
ffmpeg -v error -y -i "$video" -i "$son" -map 0:v -map 1:a -c:v copy \
  -af "volume=${gain}dB,alimiter=limit=0.89:level=false" -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$sortie"
