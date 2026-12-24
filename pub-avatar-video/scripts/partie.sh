#!/usr/bin/env bash
# Rend une partie de la vidéo : bash scripts/partie.sh <numéro, à partir de 0> <nombre de parties> <sortie.mp4>
# src/voix.json, src/nombre.json et public/ (avatar, photos, images de la vidéo) doivent être en place.
set -euo pipefail
cd "$(dirname "$0")/.."
images=$(node -p "Math.round(require('./src/voix.json').fin * 30)")
debut=$(( $1 * images / $2 )); fin=$(( ($1 + 1) * images / $2 - 1 ))
echo "Images $debut à $fin sur $images"
npx remotion render src/index.ts Demo "$3" --frames="$debut-$fin" --muted --gl=swangle --concurrency=100% \
  --chrome-mode=headless-shell ${CHROME:+--browser-executable="$CHROME"} --crf=15 --jpeg-quality=94 --timeout=120000 --log=error
