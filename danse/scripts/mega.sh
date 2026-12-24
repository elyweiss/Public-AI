#!/usr/bin/env bash
# Installe rclone (site officiel : le paquet Ubuntu n'a pas MEGA) et ouvre l'accès à MEGA pour les étapes suivantes.
set -euo pipefail
[ -n "${MEGA_EMAIL:-}" ] && [ -n "${MEGA_PASSWORD:-}" ] || { echo "::error::secrets MEGA_EMAIL et MEGA_PASSWORD requis"; exit 1; }
curl -fsSL --retry 4 https://rclone.org/install.sh | sudo bash >/dev/null
rclone help backends | grep -qw mega || { echo "::error::rclone sans support MEGA"; exit 1; }
masque=$(rclone obscure "$MEGA_PASSWORD")
# Le mot de passe obscurci dérive du secret : on le masque aussi.
echo "::add-mask::$masque"
{
  echo "RCLONE_CONFIG_MEGA_TYPE=mega"
  echo "RCLONE_CONFIG_MEGA_USER=$MEGA_EMAIL"
  echo "RCLONE_CONFIG_MEGA_PASS=$masque"
} >> "$GITHUB_ENV"
