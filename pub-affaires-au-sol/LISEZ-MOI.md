# Pub affaires au sol

Onglet `Actions` > `Pub affaires au sol` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-affaires-au-sol/`, et en bas de la page du lancement, sous `Artifacts`.

Pour refaire les images sans changer la voix, mettre dans `reprise` le numéro d'un lancement de moins de 7 jours.

Les affaires traînent par terre à la salle, une chaussure écrase le téléphone, puis l'avatar dessiné arrive avec la sacoche. Le style suit la vidéo de référence de `pub-avatar-video`. La voix est clonée à partir de l'extrait rangé sur MEGA.

Tout le contenu est dans le dépôt privé, dossier `pub-affaires-au-sol/` :

- `script.json` : les 9 phrases, en anglais, et la pause après chacune. Changer un mot peut décaler un geste ; ajouter ou retirer une phrase demande de modifier `src/Film.tsx`.
- `reglages.json` : la voix clonée, et son jeu : `hauteur` (0.96 : un peu plus grave et plus lent) et `silence` (secondes entre deux phrases courtes).
- `objets/` : la gourde, le téléphone, les écouteurs et la clé, sur le sol de la salle ou découpés.
- `avatar/`, `photos/`, `plans/` : l'avatar, les photos du produit et les décors filmés.

`preparation/objets.py` fabrique les images de `objets/` avec Blender. Le workflow ne le lance pas.

Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.
