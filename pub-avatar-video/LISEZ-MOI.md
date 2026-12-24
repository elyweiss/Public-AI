# Pub avatar et vidéo réelle

Onglet `Actions` > `Pub avatar et vidéo réelle` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-avatar-video/`, et en bas de la page du lancement, sous `Artifacts`.

L'avatar est le dessin d'origine, animé image par image (tête, bouche, bras). Il remplace la personne de la vidéo du produit : il pose la sacoche, s'entraîne, prend le téléphone, détache la pochette et porte le sac, dans les vrais décors et avec la vraie sacoche.

La voix est clonée à partir de l'extrait rangé sur MEGA. Au lancement, le choix `voix` permet de revenir à la voix de synthèse. La durée de la vidéo suit celle de la voix.

Tout le contenu est dans le dépôt privé, dossier `pub-avatar-video/` :

- `script.json` : les 8 phrases, en anglais. Changer un mot peut décaler un geste ; ajouter ou retirer une phrase demande de modifier `src/Film.tsx`.
- `avatar/face.png` : l'avatar de face, détouré. Un autre avatar demande de régler les articulations dans `src/Avatar.tsx`.
- `avatar/bras-telephone.png` : le bras qui tient le téléphone, découpé dans l'image modèle par `preparation/bras-telephone.py`.
- `reglages.json` : la voix clonée (langue, modèle, extrait sur MEGA et sa transcription), comme pour les vidéos géo.
- `plans/` : les décors de la vidéo sans la personne, et la sacoche découpée dans la vidéo.
- `video/source.mp4` : la vidéo du produit telle que reçue. `video/extraits.json` et `scripts/images.py` servaient à la première version, le workflow ne les utilise plus.
- `photos/` : les photos du produit préparées. `originaux/` : les images telles que reçues, le workflow ne s'en sert pas.

Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.

Le dossier `preparation/` contient les scripts qui ont servi à fabriquer `plans/` (effacement de la personne, découpe de la sacoche). Leurs tracés sont propres à cette vidéo : une autre vidéo demande de nouveaux tracés. Le workflow ne les lance pas.
