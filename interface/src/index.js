// Serveur de l'interface : connexion, dépôt des fichiers, lancement et suivi.
import { MODES, TAILLE_MAX, erreurNom, lireScenario, nomScene, scenesChangees, verifierDepot } from "../public/regles.js";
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

const cheminScenario = (projet) => `projets/${projet}/scenario.md`;
const memeTexte = (a, b) => a.replace(/\r\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").trim();

const choisirMode = (mode) => (MODES.includes(mode) ? mode : "complet");
const scenesDe = (texte) => lireScenario(texte).scenes.map(nomScene);

async function exiger(env, id) {
  const depot = await gh.lireDepot(env, id);
  if (!depot) throw new Refus(404, "Ce dépôt n'existe plus.");
  return depot;
}

async function verifierNom(env, projet) {
  const erreur = erreurNom(projet);
  if (erreur) throw new Refus(400, erreur);
  return json({ existe: Boolean(await gh.lireFichier(env, cheminScenario(projet))) });
}

async function creer(requete, env) {
  const { projet, texte, langue, format, fichiers, remplacer, mode } = await requete.json();
  const erreurs = verifierDepot({ projet, texte, langue, format, fichiers });
  if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });
  const present = await gh.lireFichier(env, cheminScenario(projet));
  if (present && !remplacer && !memeTexte(present.texte, texte)) {
    throw new Refus(409, `Le projet ${projet} existe déjà avec un autre scénario.`, { existe: true });
  }
  const fiche = {
    version: 1, projet, langue, format, remplacer: Boolean(remplacer), cree: new Date().toISOString(), scenario: false,
    mode: choisirMode(mode), scenes: scenesDe(texte),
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
    const { texte } = await requete.json();
    const erreurs = verifierDepot({ ...fiche, texte });
    if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });
    const chemin = cheminScenario(fiche.projet);
    const present = await gh.lireFichier(env, chemin);
    if (present && !memeTexte(present.texte, texte)) {
      if (!fiche.remplacer) throw new Refus(409, `Le projet ${fiche.projet} existe déjà avec un autre scénario.`, { existe: true });
      await gh.ecrireFichier(env, chemin, texte, `Remplace le scénario ${fiche.projet}`, present.sha);
    } else if (!present) {
      await gh.ecrireFichier(env, chemin, texte, `Ajoute le scénario ${fiche.projet}`);
    }
    fiche.scenario = true;
    await gh.ecrireFiche(env, id, fiche);
  }

  delete fiche.erreur;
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
  fiche.mode = "videos";
  return lancerSuperviseur(env, id, fiche, "voix", "all", "fin");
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
  const present = await gh.lireFichier(env, cheminScenario(fiche.projet));
  if (!present) throw new Refus(404, "scenario.md n'est plus dans le dépôt privé.");
  return json({ projet: fiche.projet, langue: fiche.langue, format: fiche.format, mode: fiche.mode === "complet" || !fiche.mode ? "complet" : "images", texte: present.texte });
}

/** Change le scénario d'un projet arrêté ou fini, puis relance. Le nom ne change que si rien n'est encore sur MEGA. */
async function modifier(requete, env, id) {
  const { fiche, pieces } = await exiger(env, id);
  if (!fiche.scenario || !fiche.copie) throw new Refus(409, "L'envoi de ce projet n'est pas terminé.");
  const execution = await gh.lireExecution(env, fiche.superviseur || fiche.copie);
  if (execution && execution.status !== "completed") throw new Refus(409, "Ce projet tourne encore. Attendez la fin, ou arrêtez-le sur GitHub.");

  const { projet, texte, langue, format, mode } = await requete.json();
  const renomme = projet !== fiche.projet;
  if (renomme && fiche.superviseur) throw new Refus(400, "Ce projet a déjà son dossier sur MEGA : son nom ne peut plus changer.");
  const erreurs = verifierDepot({ projet, texte, langue, format, fichiers: fiche.fichiers });
  if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });

  const present = await gh.lireFichier(env, cheminScenario(projet));
  if (renomme && present && !memeTexte(present.texte, texte)) throw new Refus(409, `Le projet ${projet} existe déjà avec un autre scénario.`);
  if (!present || !memeTexte(present.texte, texte)) await gh.ecrireFichier(env, cheminScenario(projet), texte, `Modifie le scénario ${projet}`, present?.sha);

  // Seules les images touchées par le changement sont refaites, plus celles qui manquent.
  const scenes = scenesDe(texte);
  const perimees = !present || format !== fiche.format ? scenes : scenesChangees(present.texte, texte);
  const ancien = fiche.projet;
  Object.assign(fiche, { projet, langue, format, scenes, mode: choisirMode(mode) });
  if (renomme) await gh.ecrireFiche(env, id, fiche);
  if (renomme && !fiche.remplacer) {
    const reste = await gh.lireFichier(env, cheminScenario(ancien));
    if (reste) await gh.supprimerFichier(env, cheminScenario(ancien), `Renomme ${ancien} en ${projet}`, reste.sha);
  }

  if (!fiche.superviseur) {
    await gh.ecrireFiche(env, id, fiche);
    return lancer(requete, env, id);
  }
  // Les fichiers sont déjà sur MEGA : on repart directement du stage 0.
  if (fiche.mode === "images") {
    const manquantes = sansApercu(fiche, pieces);
    return lancerImages(env, id, fiche, pieces, scenes.filter((s) => perimees.includes(s) || manquantes.includes(s)));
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
