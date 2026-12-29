// Règles communes à la page et au serveur. Elles suivent scripts/split_scenario.py et scripts/choisir_voix.py.

export const LANGUES = ["fr", "en", "ar"];
export const FORMATS = ["9:16", "16:9"];
export const IMAGES = ["png", "jpg", "jpeg", "webp"];
export const AUDIOS = ["wav", "mp3", "m4a", "aac", "ogg", "opus", "flac"];
export const TAILLE_MAX = 95 * 1024 * 1024; // Cloudflare refuse un envoi de plus de 100 Mo.
export const FICHIERS_MAX = 100;

// Dossiers partagés, déjà présents à la racine de MEGA.
const RESERVES = ["voix", "medias", "music", "videos"];

export const extension = (nom) => (nom.includes(".") ? nom.split(".").pop().toLowerCase() : "");
export const racine = (nom) => nom.replace(/\.[^.]*$/, "").toLowerCase();
const nomSeul = (valeur) => valeur.split("/").pop().trim().normalize("NFC");

/** « Ads bag été » devient « Ads-bag-ete ». */
export function nettoyerNom(texte) {
  return texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()
    .replace(/[^A-Za-z0-9_-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

export function erreurNom(nom) {
  if (!/^[A-Za-z0-9_-]{2,60}$/.test(nom)) return "Le nom doit avoir 2 à 60 caractères : lettres sans accent, chiffres, tirets.";
  if (RESERVES.includes(nom.toLowerCase())) return `« ${nom} » est déjà un dossier partagé sur MEGA. Choisissez un autre nom.`;
  return "";
}

export function erreurFichier(nom, taille) {
  if (!/^[^/\\:*?"<>|\u0000-\u001f]{1,120}$/.test(nom) || nom.startsWith(".") || nom !== nom.trim()) return `Nom de fichier refusé : ${nom}`;
  if (![...IMAGES, ...AUDIOS, "txt"].includes(extension(nom))) return `${nom} : ce type de fichier n'est pas lu par la chaîne.`;
  if (!Number.isInteger(taille) || taille < 1) return `${nom} est vide.`;
  if (taille > TAILLE_MAX) return `${nom} dépasse 95 Mo.`;
  return "";
}

/** Nom d'une scène partout dans la chaîne : 001-entree-salle. */
export const nomScene = (s) => `${String(s.ordre).padStart(3, "0")}-${s.id}`;

/** Lit scenario.md comme le stage 0, et signale ce que le stage 0 ignorerait sans rien dire. */
export function lireScenario(texte) {
  const meta = {}, scenes = [], erreurs = [], alertes = [];
  let scene = null;
  texte.replace(/^\ufeff/, "").split(/\r\n|\r|\n/).forEach((brute, i) => {
    const ligne = brute.trim();
    if (!ligne) return;
    const titre = ligne.match(/^##\s*(\d{1,3})\s*-\s*([a-z0-9-]+)\s*$/);
    if (titre) {
      scene = { ordre: Number(titre[1]), id: titre[2], visuel: "", voix: "", image: "" };
      scenes.push(scene);
      return;
    }
    if (ligne.startsWith("##")) {
      erreurs.push(`Ligne ${i + 1} : titre de scène mal écrit. Modèle : « ## 01 - entree-salle », sans accent ni majuscule.`);
      return;
    }
    const deux = ligne.indexOf(":");
    let cle = deux < 0 ? "" : ligne.slice(0, deux).trim().toLowerCase();
    if (cle === "prompt") cle = "visuel";
    const valeur = ligne.slice(deux + 1).trim();
    if (!scene) { if (cle) meta[cle] = valeur; }
    else if (["visuel", "voix"].includes(cle)) scene[cle] = valeur;
    else if (cle === "image") scene.image = nomSeul(valeur);
    // « references » et « photos » viennent des anciens projets : elles ne servent plus.
    else if (!["references", "photos"].includes(cle)) alertes.push(`Ligne ${i + 1} ignorée par la chaîne : chaque champ doit tenir sur une seule ligne.`);
  });

  if (!scenes.length) erreurs.push("Aucune scène trouvée. Chaque scène commence par « ## 01 - nom-de-scene ».");
  const vus = new Set();
  for (const s of scenes) {
    if (vus.has(s.ordre)) erreurs.push(`Le numéro de scène ${s.ordre} est utilisé deux fois.`);
    vus.add(s.ordre);
    for (const champ of ["visuel", "voix"]) if (!s[champ]) erreurs.push(`Scène ${nomScene(s)} : « ${champ}: » manque.`);
  }
  return {
    erreurs, alertes, meta, scenes,
    projet: meta.projet || "",
    langue: LANGUES.includes(meta.langue) ? meta.langue : "",
    format: FORMATS.includes(meta.format) ? meta.format : "",
    voix: meta.voix_ref ? nomSeul(meta.voix_ref) : "",
  };
}

/** Même recherche que le stage 1 : nom exact, sinon même nom avec une autre extension. */
export function trouver(nom, fichiers) {
  return fichiers.find((f) => f.nom.toLowerCase() === nom.toLowerCase())
    || fichiers.find((f) => IMAGES.includes(extension(f.nom)) && racine(f.nom) === racine(nom));
}

/**
 * Tout ce qui bloquerait la chaîne, vérifié avant le moindre envoi.
 * gardees : numéros des scènes dont l'image est déjà sur MEGA. surMega : tout le dossier y est, sans que la page en ait la liste.
 */
export function verifierDepot({ projet, texte, langue, format, fichiers, gardees = [], surMega = false }) {
  const erreurs = [];
  const nom = erreurNom(projet || "");
  if (nom) erreurs.push(nom);
  if (!LANGUES.includes(langue)) erreurs.push("Langue inconnue.");
  if (!FORMATS.includes(format)) erreurs.push("Format inconnu.");
  if (typeof texte !== "string" || !texte.trim()) return [...erreurs, "Il manque scenario.md."];
  if (texte.length > 60000) return [...erreurs, "Texte trop long."];
  if (!Array.isArray(fichiers) || fichiers.length > FICHIERS_MAX) return [...erreurs, "Liste de fichiers refusée."];
  const lu = lireScenario(texte);
  erreurs.push(...lu.erreurs);

  const noms = new Set();
  for (const f of fichiers) {
    const e = erreurFichier(f.nom, f.taille);
    if (e) erreurs.push(e);
    if (noms.has(f.nom.toLowerCase())) erreurs.push(`Deux fichiers portent le nom ${f.nom}.`);
    noms.add(f.nom.toLowerCase());
  }
  const sans = lu.scenes.filter((s) => !surMega && !(s.image ? trouver(s.image, fichiers) : gardees.includes(s.ordre)));
  if (sans.length) erreurs.push(`Image à choisir : scène${sans.length > 1 ? "s" : ""} ${sans.map((s) => s.ordre).join(", ")}.`);
  const audios = fichiers.filter((f) => AUDIOS.includes(extension(f.nom)));
  if (audios.length > 1 && !audios.some((a) => racine(a.nom) === racine(lu.voix))) erreurs.push("Plusieurs voix à cloner : une seule peut servir.");
  for (const a of audios) {
    if (!fichiers.some((f) => extension(f.nom) === "txt" && racine(f.nom) === racine(a.nom))) erreurs.push(`Transcription manquante pour ${a.nom}.`);
  }
  return erreurs;
}

/* Écriture dans le scénario : la page y note l'image de chaque scène et la voix, le reste du texte n'est pas touché. */

const TITRE = /^\s*##\s*(\d{1,3})\s*-/;

/** Bornes des lignes de l'en-tête (ordre null) ou d'une scène, titre non compris. */
function bloc(lignes, ordre) {
  const debut = ordre === null ? 0 : lignes.findIndex((l) => Number(l.match(TITRE)?.[1] ?? NaN) === ordre) + 1;
  let fin = debut;
  while (fin < lignes.length && !lignes[fin].trim().startsWith("##")) fin += 1;
  return [debut, fin];
}

/** Écrit « cle: valeur », ou retire la ligne si la valeur est vide. */
export function ecrireChamp(texte, ordre, cle, valeur) {
  const lignes = texte.replace(/^\ufeff/, "").split(/\r\n|\r|\n/);
  const [debut, fin] = bloc(lignes, ordre);
  const reste = lignes.slice(debut, fin).filter((l) => l.slice(0, Math.max(0, l.indexOf(":"))).trim().toLowerCase() !== cle);
  if (valeur) {
    let place = 0;
    if (ordre === null) while (place < reste.length && reste[place].trim()) place += 1;
    reste.splice(place, 0, `${cle}: ${valeur}`);
    if (ordre === null && place === reste.length - 1 && fin < lignes.length) reste.push("");
  }
  return [...lignes.slice(0, debut), ...reste, ...lignes.slice(fin)].join("\n");
}

/** Un nouveau texte garde les images de l'ancien : même nom de scène d'abord, sinon même numéro. */
export function reprendreImages(ancien, texte) {
  const avant = lireScenario(ancien).scenes;
  for (const s of lireScenario(texte).scenes) {
    const source = avant.find((a) => a.id === s.id) || avant.find((a) => a.ordre === s.ordre);
    if (!s.image && source?.image) texte = ecrireChamp(texte, s.ordre, "image", source.image);
  }
  return texte;
}

/**
 * Répartit des images entre les scènes : { ordre: fichier }.
 * D'abord le numéro ou le nom de la scène écrit dans le nom du fichier, puis les scènes libres, dans l'ordre des noms.
 */
export function repartir(fichiers, scenes, prises = []) {
  const choix = {}, restes = [];
  for (const f of [...fichiers].sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }))) {
    const base = racine(f.name), numero = Number(base.match(/^(?:sc[eè]ne|image)?[\s_-]*0*(\d{1,3})(?!\d)/)?.[1]);
    const s = scenes.find((x) => x.image && racine(x.image) === base) || scenes.find((x) => base.endsWith(x.id)) || scenes.find((x) => x.ordre === numero);
    if (s && !choix[s.ordre]) choix[s.ordre] = f; else restes.push(f);
  }
  const libres = scenes.filter((s) => !choix[s.ordre] && !prises.includes(s.ordre));
  restes.splice(0, libres.length).forEach((f, i) => { choix[libres[i].ordre] = f; });
  return { choix, restes };
}
