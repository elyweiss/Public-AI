#!/usr/bin/env bash
# Rend une partie de la vidéo. usage : bash scripts/partie.sh <dossier privé> <voix.json> <numéro, à partir de 0> <nombre de parties> <sortie.mp4>
set -euo pipefail
cd "$(dirname "$0")/../mouvement"
# Blender écrit une ligne par image : seules les lignes utiles sont gardées.
"${PYTHON:-python3}" -u film.py "$@" 2>&1 | grep -v -E '^(Fra:|Saved:|Time:|[0-9:.]+ +(render|\|))|^$' 
