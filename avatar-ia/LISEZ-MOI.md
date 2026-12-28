# Avatar IA

Anime une photo de l'avatar avec Wan 2.2 TI2V 5B Turbo, une IA vidéo libre (licence Apache 2.0), sans carte graphique et sans abonnement.

- Lancement : onglet Actions, workflow « Avatar IA », puis le nom des scènes.
- Photos et scènes : dépôt privé, dossier `avatar-ia/`.
- `fabriquer.sh` recadre et agrandit la photo (`preparer_photo.dgl`, si la scène a un `cadre`), crée le mouvement (`animer.dgl`) et un aperçu (`decoder.dgl`).
- `decoder_complet.py` refait ensuite la vidéo avec le décodeur complet, plus fidèle sur les mains, le visage et le logo. `stabiliser.py` garde une lumière régulière.
- Durées mesurées en 704 x 1280 : 2 h à 3 h 30 de mouvement pour 2,7 secondes, puis 1 à 2 h 30 de pleine qualité. GitHub arrête un calcul au bout de 6 h.
- Résultat : MEGA, dossier `videos/avatar-ia/`, et artefact du lancement.
- « Avatar IA scènes » suit la même méthode pour un projet de plusieurs scènes, avec `fabriquer-etapes.sh`. Un résultat brut fait avec l'ancien réglage du mouvement est recalculé.
