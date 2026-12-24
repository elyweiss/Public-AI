# Pub avatar et vidéo réelle

Onglet `Actions` > `Pub avatar et vidéo réelle` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-avatar-video/`, et en bas de la page du lancement, sous `Artifacts`.

L'avatar est le dessin d'origine, animé image par image (tête, bouche, bras). La vidéo et les photos réelles du produit s'affichent derrière lui.

Tout le contenu est dans le dépôt privé, dossier `pub-avatar-video/` :

- `script.json` : les 8 phrases, en anglais. Changer un mot peut décaler un geste ; ajouter ou retirer une phrase demande de modifier `src/Film.tsx`.
- `avatar/face.png` : l'avatar de face, détouré. Un autre avatar demande de régler les articulations dans `src/Avatar.tsx`.
- `video/source.mp4` et `video/extraits.json` : la vidéo du produit, et les passages utilisés (début, fin, cadre).
- `photos/` : les photos du produit préparées. `originaux/` : les images telles que reçues, le workflow ne s'en sert pas.

Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.
