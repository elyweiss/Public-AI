# Vidéos fleurs rares

Dans l'onglet Actions, choisir « Vidéos fleurs rares », puis « Run workflow ».

- **Fleur** : pavot-bleu, orchidee-fantome, reine-de-la-nuit, fleur-chauve-souris, liane-de-jade, camelia-middlemist, lycoris.
- **Couleurs** : une vidéo par couleur, pour un seul calcul de la scène. Les teintes se règlent dans `couleurs.json`.
- **Format** : vertical 9:16 (1080 × 1920) par défaut, ou horizontal (1920 × 1080).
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
