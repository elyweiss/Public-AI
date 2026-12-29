// Serveur de l'interface : connexion, dépôt des fichiers, lancement et suivi.
import { FICHIERS_MAX, TAILLE_MAX, erreurFichier, erreurNom, lireScenario, nomScene, verifierDepot } from "../public/regles.js";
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

const chemin = (projet) => `projets/${projet}/scenario.md`;
const memeTexte = (a, b) => a.replace(/\r\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").trim();

/** Écrit scenario.md s'il a changé. Sans accord, un texte différent déjà présent n'est jamais remplacé. */
async function enregistrer(env, projet, texte, remplacer) {
  const present = await gh.lireFichier(env, chemin(projet));
  if (present && memeTexte(present.texte, texte)) return;
  if (present && !remplacer) refuserExistant(projet);
  await gh.ecrireFichier(env, chemin(projet), texte, `${present ? "Modifie" : "Ajoute"} scenario.md de ${projet}`, present?.sha);
}
const refuserExistant = (projet) => { throw new Refus(409, `Le projet ${projet} existe déjà avec un autre texte.`, { existe: true }); };

/** Scènes et origine des images : choisies dans la page (« image: »), ou déjà sur MEGA. Aucune n'est créée. */
function plan(texte) {
  const { scenes } = lireScenario(texte), fournies = scenes.some((s) => s.image);
  return { scenes: scenes.map(nomScene), animation: true, mode: fournies ? "complet" : "videos", images_mega: fournies ? "fournies" : "aucune" };
}

async function exiger(env, id) {
  const depot = await gh.lireDepot(env, id);
  if (!depot) throw new Refus(404, "Ce dépôt n'existe plus.");
  return depot;
}

async function verifierNom(env, projet) {
  const erreur = erreurNom(projet);
  if (erreur) throw new Refus(400, erreur);
  const presents = await Promise.all([chemin(projet), `projets/${projet}/images.md`].map((c) => gh.lireFichier(env, c)));
  return json({ existe: presents.some(Boolean) });
}

async function creer(requete, env) {
  const { projet, texte, langue, format, fichiers, remplacer } = await requete.json();
  const erreurs = verifierDepot({ projet, texte, langue, format, fichiers });
  if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });
  const present = await gh.lireFichier(env, chemin(projet));
  if (present && !remplacer && !memeTexte(present.texte, texte)) refuserExistant(projet);
  const fiche = {
    version: 1, projet, langue, format, remplacer: Boolean(remplacer), cree: new Date().toISOString(), scenario: false, ...plan(texte),
    fichiers: fichiers.map((f, i) => ({ piece: String(i + 1).padStart(3, "0"), nom: f.nom, taille: f.taille })),
  };
  return json({ id: await gh.creerDepot(env, fiche), fiche });
}

async function exigerArret(env, fiche) {
  if (!fiche.scenario || !(fiche.copie || fiche.superviseur)) throw new Refus(409, "L'envoi de ce projet n'est pas terminé.");
  const execution = await gh.lireExecution(env, fiche.superviseur || fiche.copie);
  if (execution && execution.status !== "completed") throw new Refus(409, "Ce projet tourne encore. Attendez la fin, ou arrêtez-le sur GitHub.");
}

const arrivee = (pieces, f) => pieces.some((p) => p.name === f.piece && p.state === "uploaded" && p.size === f.taille);

/** Annonce de nouveaux fichiers pour un projet déjà envoyé. Un envoi abandonné est oublié. */
async function ajouter(requete, env, id) {
  const { fiche, pieces } = await exiger(env, id);
  await exigerArret(env, fiche);
  const { fichiers } = await requete.json();
  if (!Array.isArray(fichiers) || !fichiers.length || fichiers.length > FICHIERS_MAX) throw new Refus(400, "Liste de fichiers refusée.");
  const nouveaux = new Set(fichiers.map((f) => String(f.nom).toLowerCase()));
  for (const f of fichiers) {
    const erreur = erreurFichier(String(f.nom), f.taille);
    if (erreur) throw new Refus(400, erreur);
    if (fiche.fichiers.some((x) => x.nom.toLowerCase() === f.nom.toLowerCase())) throw new Refus(409, `${f.nom} existe déjà dans ce projet.`);
  }
  const gardes = (fiche.ajouts || []).filter((f) => arrivee(pieces, f) && !nouveaux.has(f.nom.toLowerCase()));
  for (const f of fiche.ajouts || []) {
    const piece = !gardes.includes(f) && pieces.find((p) => p.name === f.piece);
    if (piece) await gh.supprimerPiece(env, piece.id);
  }
  const pris = new Set([...gardes, ...fiche.fichiers].map((f) => f.piece));
  let numero = 500;
  const ajouts = fichiers.map((f) => {
    while (pris.has(String(numero))) numero += 1;
    return { piece: String(numero++), nom: f.nom, taille: f.taille };
  });
  fiche.ajouts = [...gardes, ...ajouts];
  await gh.ecrireFiche(env, id, fiche);
  return json({ ajouts });
}

async function recevoir(requete, env, id, piece) {
  const { fiche, pieces } = await exiger(env, id);
  const attendu = (fiche.ajouts || []).find((f) => f.piece === piece) || (!fiche.copie && fiche.fichiers.find((f) => f.piece === piece));
  if (!attendu) throw new Refus(400, "Ce fichier n'est pas attendu.");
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
  // Une fois le dossier créé sur MEGA, seuls les ajouts restent à copier.
  for (const f of [...(fiche.dossier ? [] : fiche.fichiers), ...(fiche.ajouts || [])]) {
    if (!arrivee(pieces, f)) throw new Refus(409, `${f.nom} n'est pas arrivé en entier. Renvoyez-le.`);
  }

  if (!fiche.scenario) {
    const { texte } = await requete.json();
    const erreurs = verifierDepot({ ...fiche, texte });
    if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });
    await enregistrer(env, fiche.projet, texte, fiche.remplacer);
    Object.assign(fiche, { scenario: true }, plan(texte));
    await gh.ecrireFiche(env, id, fiche);
  }
  return copier(env, id, fiche);
}

async function copier(env, id, fiche) {
  delete fiche.erreur;
  fiche.copie = await gh.lancerWorkflow(env, "importer-projet.yml", { projet: fiche.projet, depot: String(id) });
  if (!fiche.copie) throw new Refus(502, "GitHub n'a pas confirmé le lancement. Regardez l'onglet Actions avant de recommencer.");
  await gh.ecrireFiche(env, id, fiche);
  return json({ ok: true });
}

/** Relance un projet dont les fichiers sont déjà sur MEGA. Le stage 2 ne recalcule que les vidéos dont l'image ou le texte a changé. */
async function lancerSuperviseur(env, id, fiche) {
  const lance = await gh.lancerWorkflow(env, "supervisor.yml", {
    project_name: fiche.projet, scenario_path: "", langue: fiche.langue, aspect_ratio: fiche.format,
    start_from_stage: "plan", scene_id: fiche.images_mega, stop_after_stage: "fin", depot: String(id),
  });
  if (!lance) throw new Refus(502, "GitHub n'a pas confirmé le lancement. Regardez l'onglet Actions avant de recommencer.");
  fiche.superviseur = lance;
  await gh.ecrireFiche(env, id, fiche);
  return json({ ok: true });
}

async function etatSuperviseur(env, fiche, pieces) {
  const [execution, taches] = await Promise.all([gh.lireExecution(env, fiche.superviseur), gh.lireTaches(env, fiche.superviseur)]);
  return resumer(fiche, null, execution, taches, pieces);
}

/** Anciens projets arrêtés après les images : voix, vidéos et montage à partir d'elles. */
async function animer(env, id) {
  const { fiche, pieces } = await exiger(env, id);
  if (!fiche.superviseur || !(await etatSuperviseur(env, fiche, pieces)).animable) throw new Refus(409, "Les images ne sont pas toutes prêtes.");
  const present = fiche.animation !== false && await gh.lireFichier(env, chemin(fiche.projet));
  const erreurs = present ? lireScenario(present.texte).erreurs : ["Ajoutez scenario.md pour lancer les vidéos."];
  if (erreurs.length) throw new Refus(409, erreurs[0]);
  Object.assign(fiche, { mode: "videos", images_mega: "aucune" });
  return lancerSuperviseur(env, id, fiche);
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
  const { fiche, pieces } = await exiger(env, id);
  const present = await gh.lireFichier(env, chemin(fiche.projet));
  return json({
    projet: fiche.projet, langue: fiche.langue, format: fiche.format, texte: present?.texte || "", surMega: Boolean(fiche.surMega),
    fichiers: [...fiche.fichiers, ...(fiche.ajouts || []).filter((f) => arrivee(pieces, f))].map(({ nom, taille }) => ({ nom, taille })),
    images: apercus(pieces).map((a) => ({ scene: a.scene, version: a.id })),
  });
}

/** Change un projet arrêté ou fini, puis relance. Le nom ne change que si rien n'est encore sur MEGA. */
async function modifier(requete, env, id) {
  const { fiche, pieces } = await exiger(env, id);
  await exigerArret(env, fiche);
  const { projet, texte, langue, format } = await requete.json();
  const renomme = projet !== fiche.projet, surMega = Boolean(fiche.superviseur || fiche.dossier);
  if (renomme && surMega) throw new Refus(400, "Ce projet a déjà son dossier sur MEGA : son nom ne peut plus changer.");

  const ajouts = (fiche.ajouts || []).filter((f) => arrivee(pieces, f)), prets = apercus(pieces);
  // Une image gardée est déjà à la taille de l'ancien format.
  const memeFormat = format === fiche.format;
  const erreurs = verifierDepot({
    projet, texte, langue, format, fichiers: [...fiche.fichiers, ...ajouts],
    gardees: memeFormat ? prets.map((a) => Number(a.scene.slice(0, 3))) : [], surMega: memeFormat && Boolean(fiche.surMega),
  });
  if (erreurs.length) throw new Refus(400, erreurs[0], { erreurs });

  const ancien = fiche.projet, avant = await gh.lireFichier(env, chemin(ancien));
  await enregistrer(env, projet, texte, !renomme);

  // Un aperçu qui ne montre plus la bonne image est retiré ; le stage 1 le remplace.
  const image = (t) => new Map(lireScenario(t).scenes.map((s) => [nomScene(s), s.image]));
  const vieilles = image(avant?.texte || ""), neuves = image(texte), numeros = [...neuves.keys()].map((s) => s.slice(0, 3));
  for (const a of prets) {
    const garde = neuves.has(a.scene) ? neuves.get(a.scene) === (vieilles.get(a.scene) || "") || !neuves.get(a.scene)
      : numeros.includes(a.scene.slice(0, 3)) && ![...neuves].some(([s, i]) => i && s.slice(0, 3) === a.scene.slice(0, 3));
    if (!garde) await gh.supprimerPiece(env, a.id);
  }

  Object.assign(fiche, { projet, langue, format, ajouts, ...plan(texte) });
  if (renomme) {
    await gh.ecrireFiche(env, id, fiche);
    if (!fiche.remplacer && avant) await gh.supprimerFichier(env, chemin(ancien), `Renomme ${ancien} en ${projet}`, avant.sha);
  }
  if (surMega && !ajouts.length) return lancerSuperviseur(env, id, fiche);
  // De nouveaux fichiers, ou un premier envoi raté : la copie vers MEGA d'abord, elle lance ensuite Supervisor.
  if (surMega) { fiche.dossier = true; delete fiche.superviseur; }
  return copier(env, id, fiche);
}

async function suivre(env, id) {
  const { fiche, pieces } = await exiger(env, id);
  const [copie, superviseur, taches] = await Promise.all([
    fiche.copie && !fiche.superviseur ? gh.lireExecution(env, fiche.copie) : null,
    fiche.superviseur ? gh.lireExecution(env, fiche.superviseur) : null,
    fiche.superviseur ? gh.lireTaches(env, fiche.superviseur) : [],
  ]);
  return json({ id, projet: fiche.projet, dossier: Boolean(fiche.superviseur || fiche.dossier), ...resumer(fiche, copie, superviseur, taches, pieces) });
}

async function lister(env) {
  const depots = await gh.listerDepots(env);
  return json(depots.map(({ id, fiche }) => ({ id, projet: fiche.projet, cree: fiche.cree, lance: Boolean(fiche.superviseur || fiche.dossier), envoye: Boolean(fiche.copie) })));
}

async function supprimer(env, id) {
  const { fiche } = await exiger(env, id);
  if (fiche.superviseur || fiche.dossier) throw new Refus(409, "Ce projet est lancé : son suivi est conservé.");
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
  r = chemin.match(/^\/depots\/(\d{1,15})(?:\/(lancer|scenario|animer|ajouts|images\/([a-z0-9-]{1,120})|fichiers\/(\d{3})))?$/);
  if (r) {
    const id = Number(r[1]);
    if (!r[2] && m === "GET") return suivre(env, id);
    if (!r[2] && m === "DELETE") return supprimer(env, id);
    if (r[2] === "lancer" && m === "POST") return lancer(requete, env, id);
    if (r[2] === "scenario" && m === "GET") return lireScenarioDepot(env, id);
    if (r[2] === "scenario" && m === "PUT") return modifier(requete, env, id);
    if (r[2] === "ajouts" && m === "POST") return ajouter(requete, env, id);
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
