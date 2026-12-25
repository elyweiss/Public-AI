#!/usr/bin/env bash
# Musique et bruitages, après la voix. usage : bash scripts/preparer.sh <dossier privé> <sortie> clone <extrait.wav>
#                                       ou : bash scripts/preparer.sh <dossier privé> <sortie> synthese <dossier du modèle>
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p "$2"
if [ "$3" = clone ]; then "${PYTHON_VOIX:-python3}" scripts/voix_clone.py "$1/script.json" "$1/reglages.json" "$4" "$2/voix.json" "$2/voix.wav"
else python3 scripts/voix.py "$1/script.json" "$2/voix.json" "$2/voix.wav" "$4"; fi
python3 scripts/son.py "$2/voix.json" "$2/voix.wav" "$2/son.wav"
