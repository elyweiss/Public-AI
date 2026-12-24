# Pub avatar réaliste

Onglet `Actions` > `Pub avatar réaliste` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-avatar-realiste/`, et en bas de la page du lancement, sous `Artifacts`.

L'avatar présente la sacoche grise dans la salle de sport de la photo du produit. Il garde son visage et sa tenue, avec du volume, une lumière de salle et des ombres. La voix est clonée à partir de l'extrait rangé sur MEGA.

Tout le contenu est dans le dépôt privé, dossier `pub-avatar-realiste/` :

- `script.json` : les 8 phrases, en anglais, et la pause après chacune. Garder le même nombre de mots par phrase, sinon les gestes se décalent.
- `reglages.json` : la voix clonée (langue, modèle, extrait et transcription).
- `actifs/` : l'avatar éclairé, ses bras levés, la sacoche découpée et les décors.
- `originaux/` : les photos d'origine, que le workflow n'utilise pas.

Le dossier `preparation/` contient les scripts qui ont fabriqué `actifs/`, dans cet ordre : `fond.py`, `coupes.py`, `bras.py`, `volume.py`. Leurs tracés sont propres à ces photos. Le workflow ne les lance pas.

Le modèle gris du porte-gourde seul est la photo du modèle vert, passée en gris. Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.
