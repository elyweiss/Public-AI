// Traduit l'état des workflows GitHub en étapes lisibles.

const STAGES = [
  ["plan", "Stage 0 : découpage du scénario"],
  ["images", "Stage 1 : images"],
  ["voix", "Stage 2 : voix et vidéos"],
  ["montage", "Stage 3 : synchronisation"],
  ["render", "Stage 4 : montage final"],
];
const RATES = ["failure", "cancelled", "timed_out", "startup_failure", "action_required"];

export function etapesSuperviseur(taches, execution) {
  const finie = execution?.status === "completed";
  return STAGES.map(([cle, nom]) => {
    const siennes = taches.filter((t) => t.name === cle || t.name.startsWith(`${cle} / `));
    const videos = siennes.filter((t) => /\/ Video /.test(t.name));
    const pretes = videos.filter((t) => t.conclusion === "success").length;
    let etat = "attente";
    if (siennes.some((t) => RATES.includes(t.conclusion))) etat = "echec";
    else if (siennes.length && siennes.every((t) => t.conclusion === "skipped")) etat = finie ? "saute" : "attente";
    else if (siennes.some((t) => t.status === "in_progress" || t.conclusion === "success")) {
      // Un stage n'est terminé que si l'étape suivante a commencé ou si tout est fini.
      etat = siennes.every((t) => t.status === "completed") ? "ok" : "encours";
    }
    return { nom, etat, detail: videos.length ? `${pretes} vidéo${pretes > 1 ? "s" : ""} sur ${videos.length}` : "" };
  }).map((e, i, toutes) => {
    // Entre deux tâches d'un même stage, rien ne tourne : le stage suivant n'a pas démarré, il reste en cours.
    const suivante = toutes[i + 1];
    if (e.etat === "ok" && !finie && suivante?.etat === "attente" && !commence(taches, STAGES[i + 1][0])) return { ...e, etat: "encours" };
    return e;
  });
}

const commence = (taches, cle) => taches.some((t) => (t.name === cle || t.name.startsWith(`${cle} / `)) && t.conclusion !== "skipped");

/** Aperçus joints à la fiche par le stage 1 : image-001-entree-salle.jpg. */
export const apercus = (pieces) => (pieces || []).flatMap((p) => {
  const scene = p.state === "uploaded" && p.name.match(/^image-(\d{3}-[a-z0-9-]+)\.jpg$/)?.[1];
  return scene ? [{ id: p.id, scene }] : [];
});

/** Les étapes d'un lancement partiel : images seules, ou vidéos à partir d'images déjà prêtes. */
function etapesDuMode(mode, taches, superviseur) {
  const etapes = etapesSuperviseur(taches, superviseur);
  if (mode === "videos") {
    // Aucune image n'est créée : le début du stage 2 vérifie que chaque scène a la sienne sur MEGA.
    const [plan, , ...suite] = etapes;
    const controle = taches.find((t) => t.name === "voix / plan")?.conclusion;
    if (plan.etat === "encours" && taches.filter((t) => t.name.startsWith("plan / ")).every((t) => t.conclusion === "success")) plan.etat = "ok";
    const images = controle === "success" ? "ok" : controle === "failure" ? "echec" : "attente";
    if (images === "echec") suite[0].etat = "attente";
    return [plan, { nom: "Images déjà sur MEGA", etat: images, detail: "" }, ...suite];
  }
  if (mode !== "images") return etapes;
  const [plan, images] = etapes;
  // Aucune image à refaire : le stage 1 est sauté, les images déjà créées restent bonnes.
  if (images.etat === "saute" && plan.etat === "ok") images.etat = "ok";
  return [plan, images];
}

/** etat global : depot, copie, encours, images (prêtes, en attente d'accord), fini, echec */
export function resumer(fiche, copie, superviseur, taches, pieces = []) {
  const etapes = [
    { nom: "Textes enregistrés sur GitHub", etat: fiche.scenario ? "ok" : "attente" },
    { nom: "Fichiers copiés sur MEGA et vérifiés", etat: "attente", detail: "" },
    ...etapesDuMode(fiche.mode, taches, superviseur),
  ];
  if (fiche.surMega) etapes[1].nom = "Dossier du projet déjà sur MEGA";
  const lien = (e) => e?.html_url || "";
  if (fiche.superviseur) {
    etapes[1].etat = "ok";
    const fini = superviseur?.status === "completed";
    const prets = apercus(pieces);
    const images = (fiche.scenes || []).map((scene) => ({ scene, version: prets.find((a) => a.scene === scene)?.id || null }));
    const manquantes = images.filter((i) => !i.version).map((i) => i.scene);
    const planPret = etapes[2].etat === "ok", completes = images.length > 0 && !manquantes.length;
    const reussi = superviseur?.conclusion === "success";
    const etat = !fini ? "encours" : fiche.mode === "images" ? (reussi && completes ? "images" : "echec") : reussi ? "fini" : "echec";
    const commun = {
      etat, etapes, images, lien: lien(superviseur), modifiable: fini,
      sansScenario: fiche.animation === false,
      animable: fini && etat !== "fini" && planPret && completes,
      // En mode complet, un aperçu perdu n'explique pas un échec venu après le stage 1.
      completable: fini && etat === "echec" && planPret && images.length > 0 && !completes && (fiche.mode === "images" || etapes[3].etat === "echec"),
    };
    if (fiche.mode === "videos" && etapes[3].etat === "echec") {
      return { ...commun, erreur: `Une image manque dans ${fiche.projet}/stage1_images sur MEGA, ou MEGA ne répond pas. Chaque scène a besoin d'une image PNG avec son numéro, par exemple 001-nom-de-scene.png. Vérifiez le dossier et le nom du projet, puis relancez.` };
    }
    if (commun.completable) {
      if (reussi) return { ...commun, erreur: `Aperçu non reçu : ${manquantes.join(", ")}. Réessayez les images manquantes.` };
      return { ...commun, erreur: `Image manquante : ${manquantes.join(", ")}. Le filtre de Cloudflare refuse parfois une image à tort. Réessayez, ou changez le « visuel » de cette scène. Les autres images sont gardées.` };
    }
    return { ...commun, erreur: etat === "echec" ? "Une étape de la chaîne a échoué. Ouvrez le détail sur GitHub, puis « Re-run failed jobs » pour reprendre à cette étape. Si le scénario est en cause, modifiez-le ici." : "" };
  }
  if (!fiche.copie) return { etat: "depot", etapes, lien: "", erreur: "" };
  if (copie?.status !== "completed") {
    etapes[1].etat = "encours";
    return { etat: "copie", etapes, lien: lien(copie), erreur: "" };
  }
  etapes[1].etat = "echec";
  return { etat: "echec", etapes, lien: lien(copie), relance: true, modifiable: true, erreur: fiche.erreur || "La copie vers MEGA s'est arrêtée. La chaîne n'a pas été lancée." };
}
