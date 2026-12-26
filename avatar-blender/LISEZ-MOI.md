# avatar-blender

Anime un avatar 3D dans Blender avec de vraies captures de mouvement humain, puis calcule la vidéo avec Cycles.
Workflow : **Avatar Blender** (`.github/workflows/avatar-blender.yml`). Il installe Blender tout seul, sans carte graphique.

Dans le dépôt privé, dossier `avatar-blender/` :

- `scenes/<nom>.json` : ce que fait l'avatar. Pour une nouvelle vidéo, copier `essai.json` sous un autre nom et lancer le workflow avec ce nom.
- `modele/avatar.blend` : l'avatar Yellosco avec son squelette. S'ouvre dans Blender.
- `modele/avatar-muscle.blend` : le même en version musclée, t-shirt rouge avec le logo. Une scène choisit son avatar avec `"avatar": "avatar-muscle"` ; exemple : `scenes/muscle.json`.
- `modele/avatar-homme.blend` : l'homme réaliste (visage d'après photos, cheveux bouclés, lunettes, t-shirt et jogging Yellosco). Exemple : `scenes/homme.json`. Ses vêtements sont simulés avant le rendu (`scripts/tissu.py`), environ 3 minutes de plus.
- `mouvements/*.npz` : les captures.

## Une scène

- `plans` : les captures à enchaîner. `de` et `a` en secondes dans la capture, `fondu` en secondes, `cap` = direction moyenne du corps en degrés (0 = face à la caméra), `vitesse`.
- `visage` : `[seconde, expression]` avec neutre, content, etonne, concentre, ravi. Les clignements sont automatiques.
- `bouche` : `[[début, fin], ...]`, les moments où il parle.
- `mains` : `D` (sa droite) et `G`, avec repos, ouverte, poing, pointe, pouce.
- `camera` : `[seconde, [position], [point visé], focale]`. L'avatar est au centre, haut d'environ 2,1 m, et regarde vers y négatif.
- `decor` : couleur du `fond`, force de la `lumiere`, `exposition`, et `relief` de 0 à 1 pour marquer davantage les muscles.
- `rayons` : qualité. 12 suffit ; plus haut est plus lent.

## Captures fournies

| nom | durée | contenu |
|---|---|---|
| arrivee | 2,8 s | marche puis s'arrête |
| marche | 2,5 s | marche |
| salut | 39 s | salue d'une main (7 à 10 s), des deux bras (10 à 12,5 s), puis gestes variés |
| gestes, gestes2 | 31 et 37 s | parle avec les mains |
| pointe, signes | 34 et 25 s | montre, fait signe |
| saut | 2,8 s | saute sur place |
| attente | 52 s | attend debout |

Source : Carnegie Mellon University Motion Capture Database, http://mocap.cs.cmu.edu (copie, modification et redistribution libres),
version préparée par DeepMind dans `dm_control`. Pour en ajouter : `preparation/extraire.py`.

Pour changer la musculature, le logo ou les couleurs de l'avatar musclé : `preparation/corps_muscle.py`, puis `construire.py`.

L'homme réaliste se refabrique depuis le dossier privé `avatar-blender/preparation-homme/` : `python construire_homme.py ../modele/avatar-homme.blend`
(scripts dans `preparation/homme/`). Corps, peau et chaussures : MakeHuman, CC0, via le paquet npm `ara3d-data`. Muscles et proportions en haut de
`construire_homme.py`, t-shirt et logo dans `habits.py`, cheveux et lunettes dans `tete.py`.
Pour refaire le visage d'après d'autres photos : `corps.py`, `tete_neutre.py`, `reperes.py`, `ajuste.py`, puis `peau.py`.

`preparation/` contient ce qui a servi à fabriquer l'avatar ; le workflow ne s'en sert pas.
