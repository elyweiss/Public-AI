# Vidéos fleurs rares

Dans l'onglet Actions, choisir « Vidéos fleurs rares », puis « Run workflow ».

- **Fleur** : `collection` produit les dix vidéos de `collection.json` ; sinon, une fleur : pavot-bleu, orchidee-fantome, reine-de-la-nuit, fleur-chauve-souris, liane-de-jade, camelia-middlemist, lycoris.
- **Décors de nature** : pluie, neige, tornade, desert, mer, aurore-boreale, volcan, meduses, foret, automne.
- **Essai** : `essai`, avec la qualité `essai`, dépose une vidéo courte par décor sur MEGA, dans `videos/teste videos de la semaine/`.
- **Couleurs** : une vidéo par couleur, pour un seul calcul de la scène. Les teintes se règlent dans `couleurs.json`.
- **Ambiance** : `champ`, ou `solo` pour une seule fleur sur fond presque noir. Dans la collection, chaque ligne a la sienne.
- **Format** : vertical 9:16 (1080 × 1920) par défaut, ou horizontal (1920 × 1080).
- **Qualité** : 4k (2160 × 3840) ou full-hd (1080 × 1920). Une vidéo 4K de 15 s reste sous 72 Mo.
- **Variation** : un autre numéro donne une autre disposition des fleurs et d'autres pétales.
- **Musique** : composée par `son.py`, jamais deux fois la même. Six styles se suivent : piano-coeur, boite-a-musique, nappe-coeur, harpe, choeur-coeur, piano-lent. Ceux en « -coeur » ont un cœur qui bat.

Les vidéos arrivent sur MEGA dans `videos/fleurs-rares/`.

## Publication sur TikTok

La semaine compte 100 vidéos 4K. « Vidéos fleurs rares », lancé avec le choix `semaine`, les fabrique toutes dans une matrice, trois vidéos à la fois sur six machines chacune, et les range sur MEGA dans `videos/fleurs-rares/a-publier/`. Relancer `semaine` ne refait que les vidéos manquantes.

Le choix `fetes` fabrique dix vidéos du Nouvel An 2027 (`nouvel_an.py` : feux d'artifice, chiffres, lanternes) et les range dans `a-publier/priorite/`.

« Publier fleurs rares sur TikTok » passe chaque heure. Une place s'ouvre toutes les 1 h 40 min 48 s depuis le 28 décembre à 19 h 05 GMT : les vidéos de `priorite/` prennent les premières places libres, puis les autres suivent dans l'ordre de leur nom. Une vidéo envoyée à Buffer passe dans `publiees/`. La date écrite dans le nom sert seulement à les ranger.

Le programme est écrit dans `regie.py` : première publication, nombre de vidéos, couleurs de chaque décor. Deux vidéos de suite n'ont jamais le même style.

- Secret du dépôt : `BUFFER_API_TOKEN`. Avec plusieurs comptes TikTok dans Buffer, ajouter `BUFFER_CHANNEL_ID`.
- Descriptions, noms et hashtags : `legendes.json`, en anglais, cinq hashtags au plus (limite de TikTok).
- Miniature : `miniature.sh` choisit l'image la plus colorée de la vidéo. Aucun texte n'est ajouté : pour TikTok, Buffer n'accepte pas d'image à part, le texte se verrait donc dans la vidéo.
- TikTok accepte 15 publications par 24 heures. Le calendrier s'arrête à 14 : une place reste pour une vidéo publiée à la main. Si une vidéo est refusée quand même, `action` = `remettre` avec un morceau de son nom la replace en tête de file.

| Fichier | Rôle |
|---|---|
| `fleurs.py` | modèles 3D des fleurs |
| `nature.py` | décors de nature |
| `nouvel_an.py` | décors du Nouvel An |
| `regie.py` | programme de la semaine, partage entre les machines |
| `scene.py` | champ, vent, pétales, lumière, caméra (Blender Cycles) |
| `couleurs.py` | couleurs, halo et grain |
| `son.py` | musique originale, sans coupure entre la fin et le début |
| `sonoriser.sh` | pose la musique sur la vidéo |
| `miniature.sh`, `legendes.json` | miniature, descriptions, hashtags |
| `envoyer.py` | envoi à Buffer |
| `verifier.py` | refuse une vidéo dont la boucle saute |
| `montage.sh` | assemblage final |
