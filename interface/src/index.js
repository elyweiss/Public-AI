// Serveur de l'interface : connexion, dépôt des fichiers, lancement et suivi.
import { MODES, TAILLE_MAX, erreurNom, lireProjet, scenesChangees, verifierDepot } from "../public/regles.js";
import * as gh from "./github.js";
import { apercus, resumer } from "./suivi.js";

const DUREE_SESSION = 30 * 24 * 3600;
const COOKIE = "__Host-session";
const encodeur = new TextEncoder();

class Refus extends Error {
  constructor(statut, message, plus = {}) { super(message); this.statut = statut; this.plus = plus; }
}

const json = (donnees, statut = 200, entetes = {}) =>
  new Response(JSON.stringify(donnees), { status: statut, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...entetes } });

/* Connexion : un mot de passe, puis un cookie signé. Changer le mot de passe ferme toutes les sessions. */

async function cle(env) {
  const graine = await crypto.subtle.digest("SHA-256", encodeur.encode(`session:${env.MOT_DE_PASSE}`));
  return crypto.subtle.importKey("raw", graine, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const hex = (tampon) => [...new Uint8Array(tampon)].map((o) => o.toString(16).padStart(2, "0")).join("");

async function creerCookie(env) {
  const fin = Math.floor(Date.now() / 1000) + DUREE_SESSION;
  const signature = hex(await crypto.subtle.sign("HMAC", await cle(env), encodeur.encode(String(fin))));
  return `${COOKIE}=${fin}.${signature}; Path=/; Max-Age=${DUREE_SESSION}; HttpOnly; Secure; SameSite=Strict`;
}

async function connecte(requete, env) {
  const m = (requete.headers.get("Cookie") || "").match(/(?:^|;\s*)__Host-session=(\d+)\.([0-9a-f]{64})(?:;|$)/);
  if (!m || Number(m[1]) < Date.now() / 1000) return false;
  const signature = Uint8Array.from(m[2].match(/../g), (h) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", await cle(env), signature, encodeur.encode(m[1]));
}

async function connexion(requete, env) {
  const { success } = await env.LIMITE_CONNEXION.limit({ key: requete.headers.get("CF-Connecting-IP") || "local" });
  if (!success) throw new Refus(429, "Trop d'essais. Attendez une minute.");
  const { motDePasse } = await requete.json();
  const [a, b] = await Promise.all([motDePasse, env.MOT_DE_PASSE].map((t) => crypto.subtle.digest("SHA-256", encodeur.encode(String(t)))));
  if (!crypto.subtle.timingSafeEqual(a, b)) throw new Refus(401, "Mot de passe incorrect.");
  return json({ ok: true }, 200, { "Set-Cookie": await creerCookie(env) });
}

/* Dépôts */

const FICHIERS = { texte: "scenario.md", images: "images.md" };
const chemin = (projet, cle) => `projets/${projet}/${FICHIERS[cle]}`;
const memeTexte = (a, b) => a.replace(/\r\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").trim();

const choisirMode = (mode) => (MODES.includes(mode) ? mode : "complet");

/** { texte, images } : les deux fichiers du projet dans le dépôt privé, null s'ils n'existent pas. */
async function lireTextes(env, projet) {
  const [texte, images] = await Promise.all(["texte", "images"].map((cle) => gh.lireFichier(env, chemin(projet, cle))));
  return { texte, images };
}
const contenus = (presents) => ({ texte: presents.texte?.texte || "", images: presents.images?.texte || "" });

/** Fichiers à écrire, ou à retirer (null). Sans images.md, un ancien images.md prendrait la place du scénario pour créer les images. */
function changements(presents, voulus, mode) {
  const liste = [];
  for (const cle of ["texte", "images"]) {
    const present = presents[cle], voulu = mode === "videos" && cle === "images" ? "" : voulus[cle];
    if (voulu ? !present || !memeTexte(present.texte, voulu) : cle === "images" && present && mode !== "videos") liste.push({ cle, present, voulu: voulu || null });
  }
  return liste;
}

async function enregistrer(env, projet, liste) {
  for (const { cle, present, voulu } of liste) {
    if (voulu) await gh.ecrireFichier(env, chemin(projet, cle), voulu, `${present ? "Modifie" : "Ajoute"} ${FICHIERS[cle]} de ${projet}`, present?.sha);
    else await gh.supprimerFichier(env, chemin(projet, cle), `Retire ${FICHIERS[cle]} de ${projet}`, present.sha);
  }
}
const refuserExistant = (projet, liste) => {
  if (liste.some((x) => x.present)) throw new Refus(409, `Le projet ${projet} existe déjà avec un autre texte.`, { existe: true });
};

async function exiger(env, id) {
  const depot = await gh.lireDepot(env, id);
  if (!depot) throw new Refus(404, "Ce dépôt n'existe plus.");
  return depot;
}

async function verifierNom(env, projet) {
  const erreur = erreurNom(projet);
  if (erreur) throw new Refus(400, erreur);
  const { texte, images } = await lireTextes(env, projet);
  return json({ existe: Boolean(texte || images) });
}

async function creer(requete, env) {
  const corps = await requete.json();
  const { projet, texte, images, langue, format, remplacer } = corps;
  const mode = choisirMode(corps.mode);
  // Vidéos seulement : les photos et la voix du projet sont déjà sur MEGA, rien n'est envoyé.
  const fichiers = mode === "videos" ? [] : corps.fichiers;
  const erreurs = verifierDepot({ projet, texte, images, mode, langue, format, fichiers });
  if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });
  if (!remplacer) refuserExistant(projet, changements(await lireTextes(env, projet), { texte, images }, mode));
  const fiche = {
    version: 1, projet, langue, format, remplacer: Boolean(remplacer), cree: new Date().toISOString(), scenario: false,
    mode, scenes: lireProjet({ texte, images, mode }).scenes, animation: Boolean(texte), ...(mode === "videos" ? { surMega: true } : {}),
    fichiers: fichiers.map((f, i) => ({ piece: String(i + 1).padStart(3, "0"), nom: f.nom, taille: f.taille })),
  };
  return json({ id: await gh.creerDepot(env, fiche), fiche });
}

async function recevoir(requete, env, id, piece) {
  const { fiche, pieces } = await exiger(env, id);
  const attendu = fiche.fichiers.find((f) => f.piece === piece);
  if (!attendu || fiche.copie) throw new Refus(400, "Ce fichier n'est pas attendu.");
  const taille = Number(requete.headers.get("Content-Length"));
  if (taille !== attendu.taille || taille > TAILLE_MAX) throw new Refus(400, `${attendu.nom} : taille inattendue.`);
  const ancienne = pieces.find((p) => p.name === piece);
  if (ancienne?.state === "uploaded" && ancienne.size === taille) { await requete.body?.cancel(); return json({ ok: true }); }
  if (ancienne) await gh.supprimerPiece(env, ancienne.id);
  const recue = await gh.envoyerPiece(env, id, piece, requete.body, taille);
  if (recue.size !== taille) throw new Refus(502, `${attendu.nom} est arrivé incomplet.`);
  return json({ ok: true });
}

async function lancer(requete, env, id) {
  const { fiche, pieces } = await exiger(env, id);
  if (fiche.superviseur) throw new Refus(409, "Ce projet est déjà lancé.");
  if (fiche.copie) {
    const copie = await gh.lireExecution(env, fiche.copie);
    if (copie && copie.status !== "completed") throw new Refus(409, "La copie vers MEGA est déjà en cours.");
  }
  for (const f of fiche.fichiers) {
    const p = pieces.find((x) => x.name === f.piece);
    if (p?.state !== "uploaded" || p.size !== f.taille) throw new Refus(409, `${f.nom} n'est pas arrivé en entier. Renvoyez-le.`);
  }

  if (!fiche.scenario) {
    const { texte, images } = await requete.json();
    const erreurs = verifierDepot({ ...fiche, texte, images });
    if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });
    const liste = changements(await lireTextes(env, fiche.projet), { texte, images }, fiche.mode);
    if (!fiche.remplacer) refuserExistant(fiche.projet, liste);
    await enregistrer(env, fiche.projet, liste);
    fiche.scenario = true;
    await gh.ecrireFiche(env, id, fiche);
  }

  delete fiche.erreur;
  if (fiche.mode === "videos") return lancerVideos(env, id, fiche);
  fiche.copie = await gh.lancerWorkflow(env, "importer-projet.yml", { projet: fiche.projet, depot: String(id) });
  if (!fiche.copie) throw new Refus(502, "GitHub n'a pas confirmé le lancement. Regardez l'onglet Actions avant de recommencer.");
  await gh.ecrireFiche(env, id, fiche);
  return json({ ok: true });
}

/** Lance Supervisor pour un projet dont les fichiers sont déjà sur MEGA. */
async function lancerSuperviseur(env, id, fiche, depart, scenes, arret) {
  const lance = await gh.lancerWorkflow(env, "supervisor.yml", {
    project_name: fiche.projet, scenario_path: "", langue: fiche.langue, aspect_ratio: fiche.format,
    start_from_stage: depart, scene_id: scenes, stop_after_stage: arret, depot: String(id),
  });
  if (!lance) throw new Refus(502, "GitHub n'a pas confirmé le lancement. Regardez l'onglet Actions avant de recommencer.");
  fiche.superviseur = lance;
  await gh.ecrireFiche(env, id, fiche);
  return json({ ok: true });
}

/** Refait le plan, puis voix, vidéos et montage avec les images déjà sur MEGA. */
function lancerVideos(env, id, fiche) {
  fiche.mode = "videos";
  return lancerSuperviseur(env, id, fiche, "plan", "aucune", "fin");
}

/** Refait le plan et les images demandées, puis s'arrête. Leurs anciens aperçus sont retirés : ils ne montrent plus la bonne image. */
async function lancerImages(env, id, fiche, pieces, scenes) {
  for (const a of apercus(pieces)) {
    if (scenes.includes(a.scene) || !fiche.scenes.includes(a.scene)) await gh.supprimerPiece(env, a.id);
  }
  fiche.mode = "images";
  return lancerSuperviseur(env, id, fiche, "plan", scenes.length ? scenes.join(" ") : "aucune", "images");
}

const sansApercu = (fiche, pieces) => fiche.scenes.filter((s) => !apercus(pieces).some((a) => a.scene === s));

async function etatSuperviseur(env, fiche, pieces) {
  const [execution, taches] = await Promise.all([gh.lireExecution(env, fiche.superviseur), gh.lireTaches(env, fiche.superviseur)]);
  return resumer(fiche, null, execution, taches, pieces);
}

/** Crée les images qui manquent, sans changer le scénario. */
async function completerImages(env, id) {
  const { fiche, pieces } = await exiger(env, id);
  if (!fiche.superviseur || !fiche.scenes) throw new Refus(409, "Ce projet n'est pas encore lancé.");
  if (!(await etatSuperviseur(env, fiche, pieces)).completable) throw new Refus(409, "Il n'y a pas d'image à refaire pour l'instant.");
  return lancerImages(env, id, fiche, pieces, sansApercu(fiche, pieces));
}

/** Voix, vidéos et montage, à partir des images déjà créées. */
async function animer(env, id) {
  const { fiche, pieces } = await exiger(env, id);
  if (!fiche.superviseur || !(await etatSuperviseur(env, fiche, pieces)).animable) throw new Refus(409, "Les images ne sont pas toutes prêtes.");
  const erreurs = fiche.animation === false ? ["Ajoutez scenario.md pour lancer les vidéos."] : lireProjet({ ...contenus(await lireTextes(env, fiche.projet)), mode: "videos" }).erreurs;
  if (erreurs.length) throw new Refus(409, erreurs[0]);
  return lancerVideos(env, id, fiche);
}

async function lireImage(env, id, scene) {
  const { pieces } = await exiger(env, id);
  const apercu = apercus(pieces).find((a) => a.scene === scene);
  if (!apercu) throw new Refus(404, "Cette image n'existe pas encore.");
  return new Response(await gh.lirePiece(env, apercu.id), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}

async function lireScenarioDepot(env, id) {
  const { fiche } = await exiger(env, id);
  const presents = await lireTextes(env, fiche.projet);
  if (!presents.texte && !presents.images) throw new Refus(404, "Les textes de ce projet ne sont plus dans le dépôt privé.");
  return json({ projet: fiche.projet, langue: fiche.langue, format: fiche.format, mode: choisirMode(fiche.mode), surMega: Boolean(fiche.surMega), ...contenus(presents) });
}

/** Change le scénario d'un projet arrêté ou fini, puis relance. Le nom ne change que si rien n'est encore sur MEGA. */
async function modifier(requete, env, id) {
  const { fiche, pieces } = await exiger(env, id);
  if (!fiche.scenario || !(fiche.copie || fiche.superviseur)) throw new Refus(409, "L'envoi de ce projet n'est pas terminé.");
  const execution = await gh.lireExecution(env, fiche.superviseur || fiche.copie);
  if (execution && execution.status !== "completed") throw new Refus(409, "Ce projet tourne encore. Attendez la fin, ou arrêtez-le sur GitHub.");

  const corps = await requete.json();
  const { projet, texte, images, langue, format } = corps;
  const mode = choisirMode(corps.mode);
  const renomme = projet !== fiche.projet;
  if (renomme && fiche.superviseur) throw new Refus(400, "Ce projet a déjà son dossier sur MEGA : son nom ne peut plus changer.");
  if (fiche.surMega && mode !== "videos") throw new Refus(400, "Ce projet part d'images déjà sur MEGA. Pour en créer d'autres, faites une nouvelle vidéo avec vos photos.");
  if (mode === "videos" && fiche.mode === "images" && fiche.scenes && sansApercu(fiche, pieces).length) {
    throw new Refus(409, `Il manque encore des images : ${sansApercu(fiche, pieces).join(", ")}. Créez-les d'abord.`);
  }
  const erreurs = verifierDepot({ projet, texte, images, mode, langue, format, fichiers: fiche.fichiers });
  if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });

  const presents = await lireTextes(env, projet);
  const liste = changements(presents, { texte, images }, mode);
  if (renomme) refuserExistant(projet, liste);
  await enregistrer(env, projet, liste);

  // Seules les images touchées par le changement sont refaites, plus celles qui manquent.
  const ancien = fiche.projet, avant = contenus(presents);
  const vise = lireProjet({ texte, images, mode: mode === "videos" ? "images" : mode });
  const changees = format !== fiche.format ? vise.scenes : scenesChangees(lireProjet({ ...avant, mode: mode === "videos" ? "images" : mode }), vise);
  // Un changement fait en « vidéos seulement » ne refait pas l'image : il est noté pour la prochaine création d'images.
  const perimees = [...new Set([...(fiche.perimees || []), ...changees])];
  Object.assign(fiche, { projet, langue, format, mode, animation: Boolean(texte), perimees: mode === "videos" ? perimees : [] });
  if (mode !== "videos") fiche.scenes = vise.scenes;
  if (renomme) await gh.ecrireFiche(env, id, fiche);
  if (renomme && !fiche.remplacer && !fiche.surMega) {
    const restes = await lireTextes(env, ancien);
    for (const cle of ["texte", "images"]) if (restes[cle]) await gh.supprimerFichier(env, chemin(ancien, cle), `Renomme ${ancien} en ${projet}`, restes[cle].sha);
  }

  if (!fiche.superviseur) {
    await gh.ecrireFiche(env, id, fiche);
    return lancer(requete, env, id);
  }
  // Les fichiers sont déjà sur MEGA : on repart directement du stage 0.
  if (mode === "videos") return lancerVideos(env, id, fiche);
  if (mode === "images") {
    const manquantes = sansApercu(fiche, pieces);
    return lancerImages(env, id, fiche, pieces, fiche.scenes.filter((s) => perimees.includes(s) || manquantes.includes(s)));
  }
  for (const a of apercus(pieces)) await gh.supprimerPiece(env, a.id);
  return lancerSuperviseur(env, id, fiche, "plan", "all", "fin");
}

async function suivre(env, id) {
  const { fiche, pieces } = await exiger(env, id);
  const [copie, superviseur, taches] = await Promise.all([
    fiche.copie && !fiche.superviseur ? gh.lireExecution(env, fiche.copie) : null,
    fiche.superviseur ? gh.lireExecution(env, fiche.superviseur) : null,
    fiche.superviseur ? gh.lireTaches(env, fiche.superviseur) : [],
  ]);
  return json({ id, projet: fiche.projet, lance: Boolean(fiche.superviseur), ...resumer(fiche, copie, superviseur, taches, pieces) });
}

async function lister(env) {
  const depots = await gh.listerDepots(env);
  return json(depots.map(({ id, fiche }) => ({ id, projet: fiche.projet, cree: fiche.cree, lance: Boolean(fiche.superviseur), envoye: Boolean(fiche.copie) })));
}

async function supprimer(env, id) {
  const { fiche } = await exiger(env, id);
  if (fiche.superviseur) throw new Refus(409, "Ce projet est lancé : son suivi est conservé.");
  if (fiche.copie && (await gh.lireExecution(env, fiche.copie))?.status !== "completed") throw new Refus(409, "La copie vers MEGA est en cours.");
  await gh.supprimerDepot(env, id);
  return json({ ok: true });
}

async function api(requete, env, url) {
  if (!env.JETON_GITHUB || (env.MOT_DE_PASSE || "").length < 12) {
    throw new Refus(503, "Interface non configurée : il manque le jeton GitHub, ou un mot de passe d'au moins 12 caractères.");
  }
  const m = requete.method, chemin = url.pathname.slice(4);
  if (m !== "GET" && requete.headers.get("Origin") !== url.origin) throw new Refus(403, "Requête refusée.");
  if (m === "POST" && chemin === "/connexion") return connexion(requete, env);
  if (!(await connecte(requete, env))) throw new Refus(401, "Connectez-vous.");

  if (m === "GET" && chemin === "/depots") return lister(env);
  if (m === "POST" && chemin === "/depots") return creer(requete, env);
  let r = chemin.match(/^\/projets\/([^/]{1,80})$/);
  if (r && m === "GET") return verifierNom(env, decodeURIComponent(r[1]));
  r = chemin.match(/^\/depots\/(\d{1,15})(?:\/(lancer|scenario|animer|images|images\/([a-z0-9-]{1,120})|fichiers\/(\d{3})))?$/);
  if (r) {
    const id = Number(r[1]);
    if (!r[2] && m === "GET") return suivre(env, id);
    if (!r[2] && m === "DELETE") return supprimer(env, id);
    if (r[2] === "lancer" && m === "POST") return lancer(requete, env, id);
    if (r[2] === "scenario" && m === "GET") return lireScenarioDepot(env, id);
    if (r[2] === "scenario" && m === "PUT") return modifier(requete, env, id);
    if (r[2] === "images" && m === "POST") return completerImages(env, id);
    if (r[2] === "animer" && m === "POST") return animer(env, id);
    if (r[3] && m === "GET") return lireImage(env, id, r[3]);
    if (r[4] && m === "PUT") return recevoir(requete, env, id, r[4]);
  }
  throw new Refus(404, "Adresse inconnue.");
}

export default {
  async fetch(requete, env) {
    const url = new URL(requete.url);
    if (!url.pathname.startsWith("/api/")) return env.PAGE.fetch(requete);
    try {
      return await api(requete, env, url);
    } catch (e) {
      if (e instanceof Refus) return json({ erreur: e.message, ...e.plus }, e.statut);
      if (e instanceof gh.ErreurGitHub) return json({ erreur: e.message }, 502);
      console.log("erreur", e?.name);
      return json({ erreur: "Erreur inattendue. Réessayez." }, 500);
    }
  },
};
