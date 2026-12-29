// Appels à GitHub. Le jeton reste ici, côté serveur : la page ne le reçoit jamais.

export class ErreurGitHub extends Error {
  constructor(statut, message) { super(message); this.statut = statut; }
}

const MESSAGES = {
  401: "le jeton GitHub est refusé ou expiré",
  403: "le jeton GitHub n'a pas les droits nécessaires",
  404: "introuvable, ou le jeton GitHub n'y a pas accès",
};

export async function github(env, methode, chemin, corps, options = {}) {
  const r = await fetch((options.base || env.API_GITHUB) + chemin, {
    method: methode,
    headers: {
      Authorization: `Bearer ${env.JETON_GITHUB}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "lancer-videos",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(corps && !options.brut ? { "Content-Type": "application/json" } : {}),
      ...options.entetes,
    },
    body: options.brut ? corps : corps && JSON.stringify(corps),
  });
  if (options.absent && r.status === 404) { await r.body?.cancel(); return null; }
  const texte = await r.text();
  if (!r.ok) {
    console.log("github", methode, r.status); // Ni chemin ni texte : rien de privé dans les journaux.
    throw new ErreurGitHub(r.status, `GitHub : ${MESSAGES[r.status] || `erreur ${r.status}`}.`);
  }
  return texte ? JSON.parse(texte) : {};
}

const versBase64 = (texte) => {
  let binaire = "";
  for (const o of new TextEncoder().encode(texte)) binaire += String.fromCharCode(o);
  return btoa(binaire);
};
const depuisBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

export async function lireFichier(env, chemin) {
  const f = await github(env, "GET", `/repos/${env.DEPOT_PRIVE}/contents/${chemin}?ref=${env.BRANCHE}`, null, { absent: true });
  return f && { sha: f.sha, texte: depuisBase64(f.content) };
}

export const ecrireFichier = (env, chemin, texte, message, sha) =>
  github(env, "PUT", `/repos/${env.DEPOT_PRIVE}/contents/${chemin}`, { message, branch: env.BRANCHE, content: versBase64(texte), ...(sha ? { sha } : {}) });

/* Un dépôt = un brouillon de release dans le dépôt privé.
   Ses pièces jointes sont le stockage temporaire ; son texte (JSON) est la fiche de suivi. */

export const lireFiche = (release) => {
  // On ne se fie pas à tag_name : GitHub le remplace par « untagged-… » dès que le brouillon est modifié.
  if (!release?.draft) return null;
  try {
    const fiche = JSON.parse(release.body);
    return fiche?.version === 1 && fiche.projet && Array.isArray(fiche.fichiers) ? { id: release.id, fiche, pieces: release.assets } : null;
  } catch { return null; }
};

export async function lireDepot(env, id) {
  return lireFiche(await github(env, "GET", `/repos/${env.DEPOT_PRIVE}/releases/${id}`, null, { absent: true }));
}

export async function listerDepots(env) {
  const liste = await github(env, "GET", `/repos/${env.DEPOT_PRIVE}/releases?per_page=100`);
  return liste.map(lireFiche).filter(Boolean);
}

export async function creerDepot(env, fiche) {
  const r = await github(env, "POST", `/repos/${env.DEPOT_PRIVE}/releases`, {
    tag_name: `depot-${fiche.projet}-${Date.now()}`, name: `Dépôt ${fiche.projet}`, draft: true, body: JSON.stringify(fiche),
  });
  return r.id;
}

export const supprimerFichier = (env, chemin, message, sha) =>
  github(env, "DELETE", `/repos/${env.DEPOT_PRIVE}/contents/${chemin}`, { message, sha, branch: env.BRANCHE });

export const ecrireFiche = (env, id, fiche) =>
  github(env, "PATCH", `/repos/${env.DEPOT_PRIVE}/releases/${id}`, { name: `Dépôt ${fiche.projet}`, body: JSON.stringify(fiche) });
export const supprimerDepot = (env, id) => github(env, "DELETE", `/repos/${env.DEPOT_PRIVE}/releases/${id}`);
export const supprimerPiece = (env, id) => github(env, "DELETE", `/repos/${env.DEPOT_PRIVE}/releases/assets/${id}`);

/** Contenu d'une pièce jointe. GitHub redirige vers un autre site : le jeton n'y est pas envoyé. */
export async function lirePiece(env, id) {
  const r = await fetch(`${env.API_GITHUB}/repos/${env.DEPOT_PRIVE}/releases/assets/${id}`, {
    redirect: "manual",
    headers: { Authorization: `Bearer ${env.JETON_GITHUB}`, Accept: "application/octet-stream", "User-Agent": "lancer-videos", "X-GitHub-Api-Version": "2022-11-28" },
  });
  const suite = r.headers.get("Location");
  const fichier = suite ? await fetch(suite) : r;
  if (!fichier.ok) throw new ErreurGitHub(fichier.status, "GitHub : image illisible.");
  return fichier.body;
}

export function envoyerPiece(env, id, nom, flux, taille) {
  // GitHub exige la taille exacte : FixedLengthStream la transmet sans garder le fichier en mémoire.
  const { readable, writable } = new FixedLengthStream(taille);
  const copie = flux.pipeTo(writable);
  const envoi = github(env, "POST", `/repos/${env.DEPOT_PRIVE}/releases/${id}/assets?name=${nom}`, readable,
    { base: env.ENVOI_GITHUB, brut: true, entetes: { "Content-Type": "application/octet-stream" } });
  return Promise.all([envoi, copie]).then(([piece]) => piece);
}

export async function lancerWorkflow(env, fichier, inputs) {
  const r = await github(env, "POST", `/repos/${env.DEPOT_PUBLIC}/actions/workflows/${fichier}/dispatches`,
    { ref: env.BRANCHE, inputs, return_run_details: true });
  return r.workflow_run_id || Number(String(r.run_url || "").split("/").pop()) || null;
}

export const lireExecution = (env, id) => github(env, "GET", `/repos/${env.DEPOT_PUBLIC}/actions/runs/${id}`, null, { absent: true });
export const lireTaches = async (env, id) =>
  (await github(env, "GET", `/repos/${env.DEPOT_PUBLIC}/actions/runs/${id}/jobs?per_page=100`, null, { absent: true }))?.jobs || [];
