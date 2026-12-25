# Avatar IA

Anime une photo de l'avatar avec Wan 2.2 TI2V 5B Turbo, une IA vidéo libre (licence Apache 2.0), sans carte graphique et sans abonnement.

- Lancement : onglet Actions, workflow « Avatar IA », puis le nom des scènes.
- Photos et scènes : dépôt privé, dossier `avatar-ia/`.
- `fabriquer.sh` enchaîne `animer.dgl` (le mouvement) et `decoder.dgl` (les images). Le décodeur complet de Wan n'est pas utilisé : il dépasse 30 minutes pour 1,4 seconde de vidéo.
- Durée mesurée : 2 h pour 2 secondes en 704 x 1280.
- Résultat : MEGA, dossier `videos/avatar-ia/`, et artefact du lancement.
