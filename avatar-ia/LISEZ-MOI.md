# Avatar IA

Anime une photo de l'avatar avec Wan 2.2 TI2V 5B Turbo, une IA vidéo libre (licence Apache 2.0), sans carte graphique et sans abonnement.

- Lancement : onglet Actions, workflow « Avatar IA », puis le nom des scènes.
- Photos et scènes : dépôt privé, dossier `avatar-ia/`.
- `fabriquer.sh` recadre et agrandit la photo (`preparer_photo.dgl`, si la scène a un `cadre`), crée le mouvement (`animer.dgl`) et un aperçu (`decoder.dgl`).
- `decoder_complet.py` refait ensuite la vidéo avec le décodeur complet, plus fidèle sur les mains, le visage et le logo. `stabiliser.py` garde une lumière régulière.
- Durées mesurées en 704 x 1280 pour le mouvement : 2 h pour 2 secondes, 3 h 30 pour 3,4 secondes. GitHub arrête un calcul au bout de 6 h.
- Résultat : MEGA, dossier `videos/avatar-ia/`, et artefact du lancement.
