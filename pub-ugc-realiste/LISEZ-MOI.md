# Pub UGC réaliste

Onglet `Actions` > `Pub UGC réaliste` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-ugc-realiste/`, et en bas de la page du lancement, sous `Artifacts`.

Pour refaire les images sans changer la voix, mettre dans `reprise` le numéro d'un lancement de moins de 7 jours.

Le contenu est dans le dépôt privé, dossier `pub-ugc-realiste/` :

- `script.json` : les 7 phrases, en anglais, et la pause après chacune. Changer un mot peut décaler une coupe ; ajouter ou retirer une phrase demande de modifier `src/Film.tsx`.
- `reglages.json` : la voix clonée et son jeu.
- `photos/` : le sac gris, le montant et la salle, préparés par `preparation/photos.py` à partir des vraies photos du produit.
- `objets/` : la gourde, le téléphone, les écouteurs et la clé au sol, images de synthèse reprises de `pub-affaires-au-sol`.

Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.
