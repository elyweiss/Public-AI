#!/usr/bin/env bash
# Rend une partie de la vidéo, sans le son : bash scripts/partie.sh <dossier avec plan.json et le tissu> <numéro, à partir de 0> <sortie.mp4>
set -euo pipefail
dossier=$(realpath "$1"); n=$2
read -r images parties < <(python3 -c 'import json,sys; p=json.load(open(sys.argv[1])); print(p["images"], p["parties"])' "$dossier/plan.json")
debut=$(( n * images / parties )); fin=$(( (n + 1) * images / parties - 1 ))
echo "Images $debut à $fin sur $images"
npx remotion render src/index.ts Danse "$3" --public-dir="$dossier" --props="{\"tissu\":\"tissu-$n.bin\",\"premiere\":$debut}" --frames="$debut-$fin" --muted --gl=swangle --concurrency=2 \
  --chrome-mode=headless-shell ${NAVIGATEUR:+--browser-executable="$NAVIGATEUR"} --crf=17 --jpeg-quality=92 --timeout=180000 --log=${JOURNAL:-error}
obtenu=$(ffprobe -v error -count_packets -select_streams v:0 -show_entries stream=nb_read_packets -of csv=p=0 "$3" | tr -dc 0-9)
[ "$obtenu" = "$(( fin - debut + 1 ))" ] || { echo "::error::partie $n : $obtenu images au lieu de $(( fin - debut + 1 ))"; exit 1; }
