#!/usr/bin/env bash
# Anime la photo d'une scène. Usage : fabriquer.sh <dossier avatar-ia du dépôt privé> <scène> <programme sd-cli> <dossier modeles> <sortie>
# Les journaux sont publics : seules les durées et les erreurs s'affichent, jamais le texte de la scène.
set -euo pipefail
prive=$1 scene=$2 moteur=$3 modeles=$(realpath "$4") sortie=$5
ici=$(cd "$(dirname "$0")" && pwd)
json="$prive/scenes/$scene.json"
lire() { jq -r ".$1" "$json"; }
L=$(lire largeur) H=$(lire hauteur) N=$(lire images) IPS=$(lire images_par_seconde)
mkdir -p "$sortie"; sortie=$(realpath "$sortie")

lancer() { # programme.dgl, puis les réglages
  local programme=$1 code=0; shift
  local debut=$SECONDS
  "$moteur" -M dgl --script "$ici/$programme" "$@" >"$sortie/journal.txt" 2>&1 || code=$?
  tr '\r' '\n' <"$sortie/journal.txt" | grep -E 'completed|s/it|\[E\]' | grep -v 'prompt' | tail -30 || true
  rm -f "$sortie/journal.txt"
  echo "$programme : $((SECONDS - debut)) s"
  [ "$code" = 0 ] || { echo "::error::$programme a échoué (code $code)"; exit 1; }
}
encoder() { # fichier brut, vidéo
  python3 -W ignore "$ici/stabiliser.py" "$1" "$2"
  rm -f "$1"
  local n; n=$(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$2")
  echo "$(basename "$2") : $n images"
  [ "$n" = "$N" ] || { echo "::error::$N images attendues, $n obtenues"; exit 1; }
}

decoder() { # programme, décodeur, vidéo
  lancer "$1" --dgl-arg "vae_path=$modeles/$2" --dgl-arg "latent_path=$sortie/latent.npy" --dgl-arg "output_path=$sortie/brut.avi" --dgl-arg "fps=$IPS"
  encoder "$sortie/brut.avi" "$3"
}
depart="$prive/$(lire photo)"
if [ "$(lire cadre)" != null ]; then
  # Cadrage plus proche : [x, y, largeur, hauteur] dans la photo, puis agrandissement.
  ffmpeg -v error -y -i "$depart" -vf "crop=$(lire 'cadre | "\(.[2]):\(.[3]):\(.[0]):\(.[1])"')" "$sortie/cadre.png"
  lancer preparer_photo.dgl --dgl-arg "upscaler_path=$modeles/agrandir.pth" --dgl-arg "input_path=$sortie/cadre.png" --dgl-arg "output_path=$sortie/agrandie.png"
  depart="$sortie/agrandie.png"
fi
ffmpeg -v error -y -i "$depart" \
  -vf "scale=$L:$H:force_original_aspect_ratio=increase:flags=lanczos,crop=$L:$H" "$sortie/photo.png"
lancer animer.dgl --dgl-arg "model_path=$modeles/wan.gguf" --dgl-arg "text_path=$modeles/umt5.gguf" \
  --dgl-arg "vae_path=$modeles/vae.safetensors" --dgl-arg "photo=$sortie/photo.png" --dgl-arg "latent_path=$sortie/latent.npy" \
  --dgl-arg "prompt=$(lire texte)" --dgl-arg "seed=$(lire graine)" --dgl-arg "width=$L" --dgl-arg "height=$H" --dgl-arg "frames=$N" --dgl-arg "methode=$(lire 'methode // "euler"')"
decoder decoder.dgl petit-vae.safetensors "$sortie/$scene-apercu.mp4"
