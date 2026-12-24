# Pub avatar en mouvement

Onglet `Actions` > `Pub avatar en mouvement` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-avatar-mouvement/`, et en bas de la page du lancement, sous `Artifacts`.

L'avatar, en vrai volume 3D, remplace la personne filmée en salle et refait ses gestes image par image. Le décor, les machines et la sacoche sont ceux de la vidéo filmée. La voix est clonée à partir de l'extrait rangé sur MEGA.

- `mouvement/` : l'avatar (`corps.py`, `perso.py`, `meches.py`), la lumière et la caméra (`scene.py`, `cinema.py`), l'assemblage avec le décor (`compo.py`) et la vidéo (`film.py`).
- `scripts/` : la voix, la musique et les bruitages, le montage et les contrôles.
- `modele/` : le corps, les vêtements et les textures MakeHuman, libres de droits (CC0), avec leurs licences.
- `polices/` : la police des titres et sa licence.

Le texte, les décors et les gestes sont dans le dépôt privé, dossier `pub-avatar-mouvement/`. Changer les phrases dans `script.json` suffit pour changer la voix et les sous-titres. Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.
