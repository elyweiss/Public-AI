# Vidéos fleurs rares

Dans l'onglet Actions, choisir « Vidéos fleurs rares », puis « Run workflow ».

- **Fleur** : `collection` produit les dix vidéos de `collection.json` ; sinon, une fleur : pavot-bleu, orchidee-fantome, reine-de-la-nuit, fleur-chauve-souris, liane-de-jade, camelia-middlemist, lycoris.
- **Couleurs** : une vidéo par couleur, pour un seul calcul de la scène. Les teintes se règlent dans `couleurs.json`.
- **Ambiance** : `champ`, ou `solo` pour une seule fleur sur fond presque noir. Dans la collection, chaque ligne a la sienne.
- **Format** : vertical 9:16 (1080 × 1920) par défaut, ou horizontal (1920 × 1080).
- **Qualité** : 4k (2160 × 3840) ou full-hd (1080 × 1920). Une vidéo 4K de 15 s reste sous 72 Mo.
- **Variation** : un autre numéro donne une autre disposition des fleurs, d'autres pétales et une autre musique.

Les vidéos arrivent sur MEGA dans `videos/fleurs-rares/`.

| Fichier | Rôle |
|---|---|
| `fleurs.py` | modèles 3D des fleurs |
| `scene.py` | champ, vent, pétales, lumière, caméra (Blender Cycles) |
| `couleurs.py` | couleurs, halo et grain |
| `son.py` | musique originale, sans coupure entre la fin et le début |
| `verifier.py` | refuse une vidéo dont la boucle saute |
| `montage.sh` | assemblage final |
