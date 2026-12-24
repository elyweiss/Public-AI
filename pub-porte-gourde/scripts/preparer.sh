#!/usr/bin/env bash
# Voix, musique et bruitages. usage : bash scripts/preparer.sh <dossier privé> <dossier du modèle de voix> <sortie>
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p "$3"
python3 scripts/voix.py "$1/script.json" "$3/voix.json" "$3/voix.wav" "$2"
python3 scripts/son.py "$3/voix.json" "$3/voix.wav" "$3/son.wav"
