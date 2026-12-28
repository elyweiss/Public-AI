// Règles communes à la page et au serveur. Elles suivent scripts/split_scenario.py et scripts/choisir_voix.py.

export const LANGUES = ["fr", "en"];
export const FORMATS = ["9:16", "16:9"];
export const IMAGES = ["png", "jpg", "jpeg", "webp"];
export const AUDIOS = ["wav", "mp3", "m4a", "aac", "ogg", "opus", "flac"];
export const TAILLE_MAX = 95 * 1024 * 1024; // Cloudflare refuse un envoi de plus de 100 Mo.
export const FICHIERS_MAX = 40;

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
    const cle = deux < 0 ? "" : ligne.slice(0, deux).trim().toLowerCase();
    const valeur = ligne.slice(deux + 1).trim();
    if (!scene) { if (cle) meta[cle] = valeur; }
    else if (["visuel", "voix", "image"].includes(cle)) scene[cle] = valeur;
    else alertes.push(`Ligne ${i + 1} ignorée par la chaîne : chaque champ doit tenir sur une seule ligne.`);
  });

  if (!scenes.length) erreurs.push("Aucune scène trouvée. Chaque scène commence par « ## 01 - nom-de-scene ».");
  const vus = new Set();
  for (const s of scenes) {
    const nom = `${String(s.ordre).padStart(3, "0")}-${s.id}`;
    if (vus.has(s.ordre)) erreurs.push(`Le numéro de scène ${s.ordre} est utilisé deux fois.`);
    vus.add(s.ordre);
    for (const champ of ["visuel", "voix"]) if (!s[champ]) erreurs.push(`Scène ${nom} : « ${champ}: » manque.`);
  }

  // Photos que le stage 1 ira chercher dans inputs.
  const photos = [];
  const demander = (valeur, role) => {
    const nom = valeur ? nomSeul(valeur) : "";
    if (nom && !photos.some((p) => p.nom.toLowerCase() === nom.toLowerCase())) photos.push({ nom, role });
  };
  // L'avatar et le produit ne servent que si au moins une image est à créer.
  if (scenes.some((s) => !s.image)) {
    demander(meta.avatar, "avatar");
    demander(meta.produit, "produit");
    if (scenes.length && !photos.length) erreurs.push("Indiquez « avatar: » ou « produit: » en haut du scénario : l'image est créée à partir de ces photos.");
  }
  for (const s of scenes) demander(s.image, `scène ${s.ordre}`);

  return {
    erreurs, alertes, scenes, photos,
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

/** Tout ce qui bloquerait la chaîne, vérifié avant le moindre envoi. */
export function verifierDepot({ projet, texte, langue, format, fichiers }) {
  const erreurs = [];
  const nom = erreurNom(projet || "");
  if (nom) erreurs.push(nom);
  if (!LANGUES.includes(langue)) erreurs.push("Langue inconnue.");
  if (!FORMATS.includes(format)) erreurs.push("Format inconnu.");
  if (!texte || texte.length > 60000) erreurs.push("Scénario vide ou trop long.");
  if (!Array.isArray(fichiers) || fichiers.length > FICHIERS_MAX) return [...erreurs, "Liste de fichiers refusée."];
  const scenario = lireScenario(texte || "");
  erreurs.push(...scenario.erreurs);

  const noms = new Set();
  for (const f of fichiers) {
    const e = erreurFichier(f.nom, f.taille);
    if (e) erreurs.push(e);
    if (noms.has(f.nom.toLowerCase())) erreurs.push(`Deux fichiers portent le nom ${f.nom}.`);
    noms.add(f.nom.toLowerCase());
  }
  for (const p of scenario.photos) if (!trouver(p.nom, fichiers)) erreurs.push(`Photo manquante : ${p.nom} (${p.role}).`);
  const audios = fichiers.filter((f) => AUDIOS.includes(extension(f.nom)));
  if (audios.length > 1) erreurs.push("Un seul audio à cloner par projet.");
  for (const a of audios) {
    if (!fichiers.some((f) => extension(f.nom) === "txt" && racine(f.nom) === racine(a.nom))) erreurs.push(`Transcription manquante pour ${a.nom}.`);
  }
  return erreurs;
}
