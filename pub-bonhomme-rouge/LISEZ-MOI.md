# Pub bonhomme rouge

Onglet `Actions` > `Pub bonhomme rouge` > `Run workflow`. La vidéo arrive sur MEGA dans `videos/pub-bonhomme-rouge/`, et en bas de la page du lancement, sous `Artifacts`.

Le bonhomme 3D blanc en T-shirt rouge présente la sacoche en 8 scènes, en anglais, avec la voix clonée. Sa bouche suit la voix. La sacoche est toujours la vraie photo, sans retouche.

Le contenu est dans le dépôt privé, dossier `pub-bonhomme-rouge/` :

- `script.json` : les 8 phrases, chacune suivie du silence qui vient après, en secondes. Les gestes sont calés sur ces phrases : changer un mot peut décaler un geste, ajouter ou retirer une phrase demande de modifier `src/plans.ts`.
- `reglages.json` : la voix clonée (langue, modèle, extrait sur MEGA et sa transcription).
- `photos/` : les photos détourées de la sacoche.

Les fichiers du bonhomme, dans `src/` :

- `corps.ts` : le corps et les mains. `visage.ts` : les expressions. `tenues.ts` : les vêtements et leurs couleurs.
- `plans.ts` : les gestes et la caméra de chaque scène. `lieux.ts` et `decor.ts` : la salle et le parc.

Les secrets sont ceux des autres workflows : AI_WORKFLOW_TOKEN, MEGA_EMAIL, MEGA_PASSWORD.
