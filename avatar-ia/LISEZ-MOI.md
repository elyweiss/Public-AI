# Avatar IA

Anime une photo de l'avatar avec Wan 2.2 TI2V 5B Turbo, une IA vidéo libre (licence Apache 2.0), sans carte graphique et sans abonnement.

- Lancement : onglet Actions, workflow « Avatar IA », puis le nom des scènes.
- Photos et scènes : dépôt privé, dossier `avatar-ia/`.
- `fabriquer.sh` enchaîne `animer.dgl` (le mouvement), `decoder.dgl` (les images) et `stabiliser.py` (lumière régulière). Le décodeur complet de Wan n'est pas utilisé : il dépasse 30 minutes pour 1,4 seconde de vidéo.
- Durées mesurées en 704 x 1280 : 2 h pour 2 secondes, 3 h 30 pour 3,4 secondes. GitHub arrête un calcul au bout de 6 h.
- Résultat : MEGA, dossier `videos/avatar-ia/`, et artefact du lancement.
