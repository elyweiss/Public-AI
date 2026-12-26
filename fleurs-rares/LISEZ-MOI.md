# Vidéos fleurs rares

Dans l'onglet Actions, choisir « Vidéos fleurs rares », puis « Run workflow ».

- **Fleur** : `collection` produit les dix vidéos de `collection.json` ; sinon, une fleur : pavot-bleu, orchidee-fantome, reine-de-la-nuit, fleur-chauve-souris, liane-de-jade, camelia-middlemist, lycoris.
- **Couleurs** : une vidéo par couleur, pour un seul calcul de la scène. Les teintes se règlent dans `couleurs.json`.
- **Ambiance** : `champ`, ou `solo` pour une seule fleur sur fond presque noir. Dans la collection, chaque ligne a la sienne.
- **Format** : vertical 9:16 (1080 × 1920) par défaut, ou horizontal (1920 × 1080).
- **Qualité** : 4k (2160 × 3840) ou full-hd (1080 × 1920). Une vidéo 4K de 15 s reste sous 72 Mo.
- **Variation** : un autre numéro donne une autre disposition des fleurs et d'autres pétales.
- **Musique** : composée par `son.py`, jamais deux fois la même. Six styles se suivent : piano-coeur, boite-a-musique, nappe-coeur, harpe, choeur-coeur, piano-lent. Ceux en « -coeur » ont un cœur qui bat.

Les vidéos arrivent sur MEGA dans `videos/fleurs-rares/`.

## Publication sur TikTok

Chaque jour à 0 h GMT, « Vidéos fleurs rares » fabrique 15 vidéos et les range sur MEGA dans `videos/fleurs-rares/a-publier/`, avec leur heure de publication devant le nom : 8 h GMT, puis toutes les 1 h 36. « Publier fleurs rares sur TikTok » les envoie à Buffer, puis les déplace dans `publiees/`. Buffer gratuit n'accepte que 10 publications programmées à la fois : l'envoi se fait donc en quatre passages par jour.

- Secret du dépôt : `BUFFER_API_TOKEN`. Avec plusieurs comptes TikTok dans Buffer, ajouter `BUFFER_CHANNEL_ID`.
- Descriptions, noms et hashtags : `legendes.json`, en anglais, cinq hashtags au plus (limite de TikTok).
- Miniature : Buffer n'accepte pas d'image à part pour TikTok. `titre.sh` affiche donc le nom de la fleur pendant deux secondes à la fin de la vidéo, et cette image devient la miniature. La vidéo rangée sur MEGA reste sans texte.
- Buffer accepte 15 publications TikTok par 24 heures : une vidéo lancée à la main s'ajoute à ce compte.

| Fichier | Rôle |
|---|---|
| `fleurs.py` | modèles 3D des fleurs |
| `scene.py` | champ, vent, pétales, lumière, caméra (Blender Cycles) |
| `couleurs.py` | couleurs, halo et grain |
| `son.py` | musique originale, sans coupure entre la fin et le début |
| `sonoriser.sh` | pose la musique sur la vidéo |
| `titre.sh`, `legendes.json` | miniature, descriptions, hashtags |
| `envoyer.py` | envoi à Buffer |
| `verifier.py` | refuse une vidéo dont la boucle saute |
| `montage.sh` | assemblage final |
