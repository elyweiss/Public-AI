#!/usr/bin/env bash
# Stage 2 : nom de l'image d'une scène parmi celles de stage1_images sur MEGA.
# Usage : image_scene.sh <liste.txt, un nom par ligne> <001-nom-de-scene>
# Le nom exact d'abord ; sinon la seule image qui porte le même numéro (001.png ou 001-autre-nom.png).
set -euo pipefail
liste=$1 scene=$2 numero=${2%%-*}
if grep -qxF "$scene.png" "$liste"; then echo "$scene.png"; exit 0; fi
trouvees=$(grep -E "^$numero(-[^/]*)?\.png$" "$liste" || true)
if [ "$(printf '%s' "$trouvees" | grep -c .)" = 1 ]; then echo "$trouvees"; exit 0; fi
[ -z "$trouvees" ] && raison="image absente" || raison="plusieurs images portent ce numéro"
echo "::error::$scene : $raison dans stage1_images sur MEGA" >&2
exit 1
