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

/** etat global : depot, copie, encours, fini, echec */
export function resumer(fiche, copie, superviseur, taches) {
  const etapes = [
    { nom: "Scénario enregistré sur GitHub", etat: fiche.scenario ? "ok" : "attente" },
    { nom: "Fichiers copiés sur MEGA et vérifiés", etat: "attente", detail: "" },
    ...etapesSuperviseur(taches, superviseur),
  ];
  const lien = (e) => e?.html_url || "";
  if (fiche.superviseur) {
    etapes[1].etat = "ok";
    const fini = superviseur?.status === "completed";
    const etat = !fini ? "encours" : superviseur.conclusion === "success" ? "fini" : "echec";
    return { etat, etapes, lien: lien(superviseur), modifiable: fini, erreur: etat === "echec" ? "Une étape de la chaîne a échoué. Ouvrez le détail sur GitHub, puis « Re-run failed jobs » pour reprendre à cette étape. Si le scénario est en cause, modifiez-le ici." : "" };
  }
  if (!fiche.copie) return { etat: "depot", etapes, lien: "", erreur: "" };
  if (copie?.status !== "completed") {
    etapes[1].etat = "encours";
    return { etat: "copie", etapes, lien: lien(copie), erreur: "" };
  }
  etapes[1].etat = "echec";
  return { etat: "echec", etapes, lien: lien(copie), relance: true, modifiable: true, erreur: fiche.erreur || "La copie vers MEGA s'est arrêtée. La chaîne n'a pas été lancée." };
}
