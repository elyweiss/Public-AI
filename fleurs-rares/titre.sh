#!/usr/bin/env bash
# Affiche en douceur le nom de la vidéo dans la dernière boucle, au plus beau moment : Buffer n'accepte
# pas d'image à part pour TikTok, la miniature est donc choisie dans la vidéo, à cet instant.
# Écrit sur la sortie standard l'instant de la miniature, en millisecondes.
# Usage : titre.sh <vidéo> <couleur> <fleur> <sous-titre> <sortie.mp4>
set -euo pipefail
video=$1 couleur=$2 fleur=$3 sous=$4 sortie=$5
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
duree=$(ffprobe -v error -select_streams v -show_entries stream=duration -of csv=p=0 "$video")
# Le plus beau moment : l'image la plus colorée et la plus lumineuse de la dernière boucle.
ffmpeg -v error -ss "$(awk -v d="$duree" 'BEGIN {print d - 5}')" -i "$video" -vf "fps=5,scale=270:-2,signalstats,metadata=print:file=$tmp/stats.txt" -an -f null -
instant=$(awk -v d="$duree" -F= '
  /pts_time/ {split($0, a, "pts_time:"); t = a[2] + 0}
  /YAVG/ {y = $2}
  /SATAVG/ {if (t >= 1.4 && t <= 3.6 && y + $2 > m) {m = y + $2; b = t}}
  END {printf "%.2f", d - 5 + (b ? b : 2.5)}' "$tmp/stats.txt")
printf '%s' "$couleur" > "$tmp/couleur.txt"
printf '%s' "$fleur" > "$tmp/fleur.txt"
printf '%s' "$sous" > "$tmp/sous.txt"
grand=$(fc-match -f '%{file}' 'EB Garamond:bold')
petit=$(fc-match -f '%{file}' 'Lato:bold')
# Fondu : 0,6 s pour apparaître, 0,6 s pour partir. La boucle finit sans texte.
alpha="clip(min((t-$instant+1.2)/0.6\,($instant+1.2-t)/0.6)\,0\,1)"
ligne() { # fichier, police, taille, hauteur
  printf "drawtext=fontfile='%s':textfile='%s':fontsize=%s:y=h*%s-ascent:x=(w-text_w)/2:fontcolor=white:alpha='%s':shadowcolor=black@0.7:shadowx=4:shadowy=4" "$2" "$tmp/$1.txt" "$3" "$4" "$alpha"
}
# Sur le profil, TikTok ne montre que le centre de la miniature : le texte y reste.
nom="h*0.064*min(1\,15/${#fleur})"
ffmpeg -v error -y -i "$video" -vf "$(ligne couleur "$grand" "$nom" 0.60),$(ligne fleur "$grand" "$nom" 0.66),$(ligne sous "$petit" "h*0.02" 0.705)" \
  -map 0:v -map 0:a -c:v libx264 -preset fast -crf 15 -maxrate 34M -bufsize 34M -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a copy -movflags +faststart "$sortie"
awk -v i="$instant" 'BEGIN {printf "%d\n", i * 1000}'
