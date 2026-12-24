# Pub sacoche avatar dessiné

Onglet `Actions` > `Pub sacoche avatar dessiné` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-sacoche-avatar-dessine/`, et en bas de la page du lancement, sous `Artifacts`.

Pour refaire les images sans changer la voix, mettre dans `reprise` le numéro d'un lancement de moins de 7 jours.

L'avatar dessiné (t-shirt bleu et vert) présente la sacoche noire en 8 scènes, en anglais, avec la voix clonée : mains pleines, téléphone cassé, sacoche, gourde et téléphone rangés, montant de la salle, pochette détachée, bandoulière, choix de la couleur. Les photos de la sacoche ne sont pas retouchées.

Tout le contenu est dans le dépôt privé, dossier `pub-sacoche-avatar-dessine/` :

- `script.json` : les 8 phrases et la pause après chacune. Changer un mot peut décaler un geste ; ajouter ou retirer une phrase demande de modifier `src/Film.tsx`.
- `reglages.json` : la voix clonée, et son jeu (`hauteur`, `silence`).
- `avatar/`, `objets/`, `photos/`, `plans/` : l'avatar, les objets, les photos du produit et les décors.

Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.
