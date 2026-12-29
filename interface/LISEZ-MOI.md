# Interface de lancement des vidéos

Une page protégée par mot de passe. On donne le nom du projet une fois, on colle `scenario.md`, on dépose les photos et la voix, puis « Vérifier et lancer ».

## Ce qui se passe

1. **Vérification**, avant tout envoi : titres de scènes, champs `visuel` et `voix`, photos nommées dans le scénario, transcription de l'audio.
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

## Photos : plusieurs, une seule ou aucune

Aucune photo n'est obligatoire. Chaque scène suit la première règle qui lui correspond :

| Dans le scénario | Image de départ de la scène |
|---|---|
| `image: photo.png` dans la scène | votre photo, recadrée |
| `avatar:`, `produit:` ou `references: a.png, b.png` en haut | créée d'après ces photos et le texte `visuel` |
| `references: b.png` dans la scène | créée d'après ces seules photos |
| `references: aucune` dans la scène, ou aucune photo nommée | créée à partir du texte `visuel` seul |

Quatre photos modèles au plus par image. La page écrit ces lignes elle-même quand on donne un rôle à une photo, et « Sans photo » les retire.

## Les images d'abord, puis les vidéos

Au lancement, « Étapes » propose deux choix :

- **Toute la vidéo, sans pause** : les stages 0 à 4 s'enchaînent.
- **Les images d'abord, puis pause** : la chaîne s'arrête après le stage 1. « Mes vidéos » montre les images, puis « Lancer les vidéos » repart du stage 2 avec ces images.

Pour changer une image, modifier le `visuel` de sa scène : seules les scènes modifiées ou manquantes sont refaites. Si Cloudflare refuse une image, les autres sont gardées, et « Réessayer les images manquantes » ne refait que celle-là. « Lancer les vidéos » n'apparaît que si toutes les images sont là.

Les images en taille réelle restent sur MEGA. La page montre des copies réduites, jointes au brouillon de release du projet par `scripts/publier_apercus.py`. Un projet lancé avant cette option n'a pas de copies : le modifier avec « Les images d'abord » les crée.

Le nouveau `worker.js` se colle **après** la fusion sur `main` : il utilise les nouveaux champs de Supervisor.

## Modifier un projet

- **Avant l'envoi :** « Modifier » sur le nom ou sur `scenario.md`.
- **Après :** « Mes vidéos », ouvrir le projet, « Modifier le scénario ». Possible quand rien ne tourne. Les fichiers déjà déposés sont réutilisés, et le projet est relancé depuis le stage 0, entièrement ou jusqu'aux images.
- Le nom peut changer tant que la chaîne n'a pas été lancée. Ensuite, son dossier MEGA existe et le nom est fixe.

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
