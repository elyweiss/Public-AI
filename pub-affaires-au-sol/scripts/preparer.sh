#!/usr/bin/env bash
# Voix clonée, puis musique et bruitages. usage : bash scripts/preparer.sh <dossier privé> <sortie> <extrait.wav>
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p "$2"
"${PYTHON_VOIX:-python3}" scripts/voix_clone.py "$1/script.json" "$1/reglages.json" "$3" "$2/voix.json" "$2/voix.wav"
python3 scripts/son.py "$2/voix.json" "$2/voix.wav" "$2/son.wav"
