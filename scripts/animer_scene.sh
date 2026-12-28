#!/usr/bin/env bash
# Stage 2 : anime l'image d'une scène avec Wan 2.2, ou décode un résultat brut.
# Usage : animer_scene.sh animer|decoder <scene.json> <image.png> <sd-cli> <modeles> <latent.npy> <clip.mp4>
# Les journaux sont publics : seules les durées et les erreurs s'affichent, jamais le texte de la scène.
set -euo pipefail
etape=$1 json=$2 image=$3 moteur=$4 modeles=$5 latent=$6 clip=$7
programmes="$(cd "$(dirname "$0")/../avatar-ia" && pwd)"
lire() { jq -r ".$1" "$json"; }

lancer() {
  local programme=$1 code=0 journal debut=$SECONDS; shift
  journal=$(mktemp)
  "$moteur" -M dgl --script "$programmes/$programme" "$@" >"$journal" 2>&1 || code=$?
  tr '\r' '\n' <"$journal" | grep -E 'completed|s/it|\[E\]' | grep -v 'prompt' | tail -20 || true
  rm -f "$journal"
  echo "$programme : $((SECONDS - debut)) s"
  [ "$code" = 0 ] || { echo "::error::$programme a échoué (code $code)"; exit 1; }
}

if [ "$etape" = animer ]; then
  lancer animer.dgl --dgl-arg "model_path=$modeles/wan.gguf" --dgl-arg "text_path=$modeles/umt5.gguf" \
    --dgl-arg "vae_path=$modeles/vae.safetensors" --dgl-arg "photo=$image" --dgl-arg "latent_path=$latent" \
    --dgl-arg "prompt=$(lire texte)" --dgl-arg "seed=$(lire graine)" --dgl-arg "width=$(lire largeur)" \
    --dgl-arg "height=$(lire hauteur)" --dgl-arg "frames=$(lire images)" --dgl-arg "methode=euler"
else
  brut="$(dirname "$clip")/brut.avi"
  lancer decoder.dgl --dgl-arg "vae_path=$modeles/petit-vae.safetensors" --dgl-arg "latent_path=$latent" \
    --dgl-arg "output_path=$brut" --dgl-arg "fps=$(lire images_par_seconde)"
  ffmpeg -v error -y -i "$brut" -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p "$clip"
  rm -f "$brut"
  n=$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$clip")
  [ "$n" = "$(lire images)" ] || { echo "::error::$(lire images) images attendues, $n obtenues"; exit 1; }
fi
