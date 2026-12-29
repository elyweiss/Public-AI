# Interface de lancement des vidéos

Une page protégée par mot de passe. On donne le nom du projet une fois, on colle `scenario.md`, on choisit une image par scène et, si l'on veut, une voix à cloner, puis « Vérifier et lancer ».

## Ce qui se passe

1. **Vérification**, avant tout envoi : titres de scènes, champs `visuel` et `voix`, une image par scène, transcription de l'audio.
2. **Dépôt temporaire** : les fichiers sont joints à un brouillon de release dans `Private-Ai`, invisible du public.
3. **GitHub** : `projets/<projet>/scenario.md` est créé dans `Private-Ai`.
4. **MEGA** : le workflow `importer-projet.yml` copie les fichiers dans `<projet>/inputs/`, puis compare les noms et les tailles.
5. **Lancement** : ce workflow lance `Supervisor` depuis le stage 0, puis vide le dépôt temporaire. Le brouillon reste, il sert de fiche de suivi pour « Mes vidéos ».

Si une étape échoue, la suite n'est pas lancée et la page dit laquelle.

## Installation

À faire une fois, après la fusion de la PR 8 (Supervisor et stages 0 à 4) :

1. **Jeton GitHub** `AI_WORKFLOW_TOKEN` : sur GitHub, Settings, Developer settings, Fine-grained tokens. Ajouter le dépôt `Public-AI` et la permission **Actions : Read and write**. Garder `Private-Ai` et **Contents : Read and write**. La valeur du jeton ne change pas.
2. **Jeton Cloudflare** `CF_API_TOKEN` : sur Cloudflare, My Profile, API Tokens, Edit. Ajouter **Account, Workers Scripts, Edit**. La valeur ne change pas.
3. **Mot de passe** : dans `Public-AI`, Settings, Secrets and variables, Actions, créer `INTERFACE_MOT_DE_PASSE`, 12 caractères au moins.
4. **Adresse Cloudflare** : ouvrir une fois Workers & Pages sur Cloudflare, pour que le compte ait son adresse `workers.dev`.
5. **Mise en ligne** : `Public-AI`, Actions, « Déployer l'interface », Run workflow. L'adresse `https://lancer-videos.….workers.dev` est à la fin du journal.

Relancer ce workflow après un changement de mot de passe, de jeton ou de code. Changer le mot de passe déconnecte tout le monde.

### Sans le workflow de mise en ligne

`node outils/fichier-unique.mjs worker.js` fabrique un seul fichier à coller dans l'éditeur Cloudflare (Workers & Pages, Create Worker, Edit code). Les étapes 2 et 3 sont alors inutiles : ajouter dans Settings, Variables and Secrets, deux secrets `JETON_GITHUB` (la valeur de `AI_WORKFLOW_TOKEN`) et `MOT_DE_PASSE`. Recoller le fichier après chaque changement de code.

## Une image et un texte par scène

Chaque scène part d'une image que l'on choisit dans la page. Wan 2.2 l'anime en suivant `visuel`, et la voix dit `voix`. Rien n'est propre à un produit, et aucune image n'est créée : Cloudflare ne sert plus qu'à héberger la page.

```text
projet: mon-projet
langue: fr
format: 9:16

## 01 - arrivee
visuel: L'avatar marche lentement vers la caméra.
voix: J'arrive à la salle.
```

- « Choisir toutes les images » les range par le numéro ou le nom de scène écrit dans le nom du fichier, puis dans l'ordre pour les scènes libres.
- La page renomme chaque image (`001-arrivee.png`) et écrit `image:` dans la scène. Le stage 1 la recadre au format de la vidéo, sans la redessiner.
- Le lancement est bloqué tant qu'une scène n'a pas d'image.
- Caméra fixe par défaut. Un mouvement écrit dans `visuel` (zoom, travelling, panoramique, « la caméra recule ») lève cette consigne.

## Voix

Français, anglais, ou arabe. L'audio à cloner est facultatif, avec sa transcription exacte ; sinon la voix habituelle est utilisée. L'arabe est un essai : Qwen3-TTS ne le prend pas officiellement en charge, la langue lui est donnée en « Auto ».

Le nouveau `worker.js` se colle **après** la fusion sur `main` : il utilise les nouveaux champs de Supervisor.

## Modifier un projet

- **Avant l'envoi :** « Modifier » sur le nom, « Modifier le texte » sur `scenario.md`.
- **Après :** « Mes vidéos », ouvrir le projet, « Modifier ce projet ». Possible quand rien ne tourne. On peut changer le texte, l'image d'une scène ou la voix. Un nouveau fichier reçoit un nouveau nom : rien n'est remplacé dans `inputs` sur MEGA.
- Seules les vidéos dont l'image ou l'animation a changé sont recalculées.
- Les anciens projets gardent leurs images déjà sur MEGA.
- Le nom peut changer tant que la chaîne n'a pas été lancée. Ensuite, son dossier MEGA existe et le nom est fixe.

Pour Supervisor, `scene_id=fournies` prend les images nommées par `image:` et garde les autres images de MEGA ; `scene_id=aucune` les garde toutes.

## Limites

- 95 Mo par fichier, 100 fichiers par projet.
- Photos en PNG, JPG ou WebP. Les photos HEIC d'iPhone sont refusées, car la chaîne ne les lit pas.
- Un seul mot de passe, partagé par toutes les personnes qui utilisent la page.
- « Mes vidéos » montre les 100 derniers brouillons.

## Développer

```sh
npm ci
npm test
npm run dev   # secrets d'essai dans .dev.vars : JETON_GITHUB, MOT_DE_PASSE
```

`public/regles.js` reprend les règles de `scripts/split_scenario.py` et `scripts/choisir_voix.py` : modifier les deux ensemble.
