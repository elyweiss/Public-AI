// Règles communes à la page et au serveur. Elles suivent scripts/split_scenario.py et scripts/choisir_voix.py.

export const LANGUES = ["fr", "en"];
export const FORMATS = ["9:16", "16:9"];
export const IMAGES = ["png", "jpg", "jpeg", "webp"];
export const AUDIOS = ["wav", "mp3", "m4a", "aac", "ogg", "opus", "flac"];
export const TAILLE_MAX = 95 * 1024 * 1024; // Cloudflare refuse un envoi de plus de 100 Mo.
export const FICHIERS_MAX = 100;
export const MODELES_MAX = 4; // photos modèles par image, limite de FLUX.2

// Dossiers partagés, déjà présents à la racine de MEGA.
const RESERVES = ["voix", "medias", "music", "videos"];

export const extension = (nom) => (nom.includes(".") ? nom.split(".").pop().toLowerCase() : "");
export const racine = (nom) => nom.replace(/\.[^.]*$/, "").toLowerCase();
const egal = (a, b) => a.toLowerCase() === b.toLowerCase();
const lister = (valeur) => (valeur || "").split(",").map(nomSeul).filter(Boolean);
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

/** Ce que la chaîne doit faire : les images seulement, les vidéos à partir des images déjà sur MEGA, ou tout. */
export const MODES = ["images", "videos", "complet"];

/** Un texte avec des scènes mais sans aucune voix est un images.md : il ne sert qu'à créer les images. */
export const estImages = (texte) => /^\s*##/m.test(texte) && !/^\s*voix\s*:/im.test(texte);

/** Nom d'une scène partout dans la chaîne : 001-entree-salle. */
export const nomScene = (s) => `${String(s.ordre).padStart(3, "0")}-${s.id}`;

/** Scènes dont l'image n'est plus la bonne quand le projet passe d'« avant » à « apres » (deux résultats de lireProjet). */
export function scenesChangees(avant, apres) {
  const recettes = (lu) => new Map(lu.scenes.map((nom) => {
    const s = lu[lu.source]?.scenes.find((x) => x.ordre === Number(nom.slice(0, 3)));
    return [nom, s && JSON.stringify([s.visuel, s.image, s.modeles, s.descriptions])];
  }));
  const anciennes = recettes(avant);
  return [...recettes(apres)].filter(([nom, recette]) => anciennes.get(nom) !== recette).map(([nom]) => nom);
}

/** Lignes « photo1: nom.png | ce qu'elle montre » : [{ numero, nom, description }]. */
export function photosNumerotees(meta) {
  return Object.entries(meta).flatMap(([cle, valeur]) => {
    const m = cle.match(/^photo\s*(\d{1,2})$/), [nom, ...suite] = valeur.split("|");
    return m && nom.trim() ? [{ numero: Number(m[1]), nom: nomSeul(nom), description: suite.join("|").trim() }] : [];
  }).sort((a, b) => a.numero - b.numero);
}

/** Photos choisies par « photos: 1, 3 », comme photos_scene de split_scenario.py ; toutes si la scène ne choisit pas. */
function photosScene(photos, demande) {
  if (demande.toLowerCase() === "aucune") return { roles: {}, inconnues: [] };
  const choix = demande.split(",").map((x) => x.trim()).filter(Boolean);
  const voulus = choix.length ? [...new Set(choix.map((x) => (/^\d+$/.test(x) ? Number(x) : x)))] : photos.map((x) => x.numero);
  const roles = {}, inconnues = [];
  for (const n of voulus) {
    const photo = photos.find((x) => x.numero === n);
    if (!photo) inconnues.push(n);
    else roles[!roles.avatar && /^(l')?(avatar|personnage)(?![\p{L}\p{N}_])/iu.test(photo.description) ? "avatar" : `photo${n}`] = photo.nom;
  }
  return { roles, inconnues };
}

/** Photos modèles d'une scène, comme references_scene de split_scenario.py. Aucune photo est un choix valable. */
export function modelesScene(meta, demande) {
  if (demande.toLowerCase() === "aucune") return {};
  const noms = lister(demande || meta.references);
  const roles = {};
  for (const role of ["avatar", "produit"]) {
    const nom = meta[role] && nomSeul(meta[role]);
    if (nom && (!demande || noms.some((n) => egal(n, nom)))) roles[role] = nom;
  }
  const autres = [];
  for (const n of noms) if (![...Object.values(roles), ...autres].some((x) => egal(x, n))) autres.push(n);
  autres.forEach((n, i) => { roles[`modele${i + 1}`] = n; });
  return roles;
}

/**
 * Lit scenario.md comme le stage 0, et signale ce que le stage 0 ignorerait sans rien dire.
 * genre "images" : images.md, sans voix. genre "animation" : scenario.md dont les images viennent d'ailleurs, sans photo.
 */
export function lireScenario(texte, genre = "") {
  const meta = {}, scenes = [], erreurs = [], alertes = [];
  let scene = null;
  texte.replace(/^\ufeff/, "").split(/\r\n|\r|\n/).forEach((brute, i) => {
    const ligne = brute.trim();
    if (!ligne) return;
    const titre = ligne.match(/^##\s*(\d{1,3})\s*-\s*([a-z0-9-]+)\s*$/);
    if (titre) {
      scene = { ordre: Number(titre[1]), id: titre[2], visuel: "", voix: "", image: "", references: "", photos: "" };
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
    else if (["visuel", "voix", "image", "references", "photos"].includes(cle)) scene[cle] = valeur;
    else alertes.push(`Ligne ${i + 1} ignorée par la chaîne : chaque champ doit tenir sur une seule ligne.`);
  });

  if (!scenes.length) erreurs.push("Aucune scène trouvée. Chaque scène commence par « ## 01 - nom-de-scene ».");
  const vus = new Set();
  for (const s of scenes) {
    const nom = nomScene(s);
    if (vus.has(s.ordre)) erreurs.push(`Le numéro de scène ${s.ordre} est utilisé deux fois.`);
    vus.add(s.ordre);
    for (const champ of genre === "images" ? ["visuel"] : ["visuel", "voix"]) {
      if (!s[champ]) erreurs.push(`Scène ${nom} : « ${genre === "images" ? "prompt" : champ}: » manque.`);
    }
  }

  // Photos que le stage 1 ira chercher dans inputs.
  const photos = [];
  const demander = (nom, role) => {
    if (nom && !photos.some((p) => egal(p.nom, nom))) photos.push({ nom, role });
  };
  const ROLES = { avatar: "personnage", produit: "produit" };
  const numerotees = photosNumerotees(meta);
  for (const s of scenes) {
    if (s.image || genre === "animation") { s.modeles = {}; continue; }
    if (numerotees.length && !s.references) {
      const { roles, inconnues } = photosScene(numerotees, s.photos);
      s.modeles = roles;
      s.descriptions = numerotees.filter((x) => Object.values(roles).includes(x.nom)).map((x) => x.description);
      for (const n of inconnues) erreurs.push(`Scène ${s.ordre} : la photo ${n} n'est pas décrite en haut. Modèle : « photo1: avatar.png | l'avatar ».`);
    } else s.modeles = modelesScene(meta, s.references);
    const noms = Object.entries(s.modeles);
    if (noms.length > MODELES_MAX) erreurs.push(`Scène ${s.ordre} : ${noms.length} photos modèles, ${MODELES_MAX} au plus par image.`);
    for (const [role, nom] of noms) demander(nom, ROLES[role] || numerotees.find((x) => x.nom === nom)?.description || (s.references ? `modèle, scène ${s.ordre}` : "modèle"));
  }
  if (genre !== "animation") for (const s of scenes) demander(s.image ? nomSeul(s.image) : "", `image de départ, scène ${s.ordre}`);

  return {
    erreurs, alertes, meta, scenes, photos,
    projet: meta.projet || "",
    langue: LANGUES.includes(meta.langue) ? meta.langue : "",
    format: FORMATS.includes(meta.format) ? meta.format : "",
    voix: meta.voix_ref ? nomSeul(meta.voix_ref) : "",
  };
}

/**
 * Réunit les deux fichiers d'un projet selon ce qui est lancé.
 * source : le texte qui décrit les images et nomme les photos ("images", "texte", ou "" quand elles sont déjà sur MEGA).
 */
export function lireProjet({ texte, images, mode }) {
  const source = mode === "videos" ? "" : images ? "images" : "texte";
  const fichiers = {
    images: images && mode !== "videos" ? lireScenario(images, "images") : null,
    texte: texte ? lireScenario(texte, source === "texte" ? "" : "animation") : null,
  };
  const erreurs = [];
  if (mode === "images" && !images && !texte) erreurs.push("Il manque images.md.");
  if (mode !== "images" && !texte) erreurs.push("Il manque scenario.md.");
  for (const [cle, nom] of [["images", "images.md"], ["texte", "scenario.md"]]) {
    if (fichiers[cle]) erreurs.push(...fichiers[cle].erreurs.map((e) => (fichiers.images && fichiers.texte ? `${nom} : ${e}` : e)));
  }
  if (mode === "complet" && fichiers.images && fichiers.texte) {
    const prompts = new Set(fichiers.images.scenes.map((s) => s.ordre));
    const sans = fichiers.texte.scenes.filter((s) => !prompts.has(s.ordre)).map(nomScene);
    if (sans.length) erreurs.push(`Pas de prompt d'image avec le même numéro dans images.md pour : ${sans.join(", ")}.`);
  }
  // Les images portent le nom des scènes de images.md quand elles sont créées seules, sinon celui de scenario.md.
  const liste = mode === "videos" ? null : mode === "images" ? fichiers[source] : fichiers.texte;
  return { ...fichiers, source, erreurs, photos: fichiers[source]?.photos || [], scenes: (liste?.scenes || []).map(nomScene) };
}

/** Même recherche que le stage 1 : nom exact, sinon même nom avec une autre extension. */
export function trouver(nom, fichiers) {
  return fichiers.find((f) => f.nom.toLowerCase() === nom.toLowerCase())
    || fichiers.find((f) => IMAGES.includes(extension(f.nom)) && racine(f.nom) === racine(nom));
}

/** Tout ce qui bloquerait la chaîne, vérifié avant le moindre envoi. */
export function verifierDepot({ projet, texte, images, mode = "complet", langue, format, fichiers }) {
  const erreurs = [];
  const nom = erreurNom(projet || "");
  if (nom) erreurs.push(nom);
  if (!LANGUES.includes(langue)) erreurs.push("Langue inconnue.");
  if (!FORMATS.includes(format)) erreurs.push("Format inconnu.");
  if ([texte, images].some((t) => t && (typeof t !== "string" || t.length > 60000))) return [...erreurs, "Texte trop long."];
  if (!Array.isArray(fichiers) || fichiers.length > FICHIERS_MAX) return [...erreurs, "Liste de fichiers refusée."];
  const lu = lireProjet({ texte, images, mode });
  erreurs.push(...lu.erreurs);

  const noms = new Set();
  for (const f of fichiers) {
    const e = erreurFichier(f.nom, f.taille);
    if (e) erreurs.push(e);
    if (noms.has(f.nom.toLowerCase())) erreurs.push(`Deux fichiers portent le nom ${f.nom}.`);
    noms.add(f.nom.toLowerCase());
  }
  for (const p of lu.photos) if (!trouver(p.nom, fichiers)) erreurs.push(`Photo manquante : ${p.nom} (${p.role}).`);
  const audios = fichiers.filter((f) => AUDIOS.includes(extension(f.nom)));
  if (audios.length > 1) erreurs.push("Un seul audio à cloner par projet.");
  for (const a of audios) {
    if (!fichiers.some((f) => extension(f.nom) === "txt" && racine(f.nom) === racine(a.nom))) erreurs.push(`Transcription manquante pour ${a.nom}.`);
  }
  return erreurs;
}

/* Écriture dans le scénario : la page y note le rôle de chaque photo, le reste du texte n'est pas touché. */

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

/** role : "avatar", "produit", "modele" (toutes les scènes), ou le numéro d'une scène pour son image de départ. */
export function ajouterPhoto(texte, role, nom) {
  if (typeof role === "number") return ecrireChamp(texte, role, "image", nom);
  const numerotees = photosNumerotees(lireScenario(texte).meta);
  if (numerotees.length) {
    const montre = { avatar: " | l'avatar", produit: " | le produit" }[role] || "";
    return ecrireChamp(texte, null, `photo${numerotees.at(-1).numero + 1}`, `${nom}${montre}`);
  }
  if (role !== "modele") return ecrireChamp(texte, null, role, nom);
  return ecrireChamp(texte, null, "references", [...lister(lireScenario(texte).meta.references), nom].join(", "));
}

/** Retire une photo partout où le scénario la nomme. */
export function retirerPhoto(texte, nom) {
  const { meta, scenes } = lireScenario(texte);
  for (const { numero } of photosNumerotees(meta).filter((x) => egal(x.nom, nom))) {
    for (const cle of Object.keys(meta).filter((c) => c.replace(/\s/g, "") === `photo${numero}`)) texte = ecrireChamp(texte, null, cle, "");
    for (const s of scenes.filter((x) => x.photos)) {
      const choix = s.photos.split(",").map((x) => x.trim()).filter(Boolean);
      const reste = choix.filter((x) => Number(x) !== numero);
      if (reste.length !== choix.length) { s.photos = reste.join(", ") || "aucune"; texte = ecrireChamp(texte, s.ordre, "photos", s.photos); }
    }
  }
  const sans = (valeur) => lister(valeur).filter((n) => !egal(n, nom)).join(", ");
  for (const [ordre, champs] of [[null, meta], ...scenes.map((s) => [s.ordre, s])]) {
    for (const cle of ["avatar", "produit", "references", "image"]) {
      if (champs[cle] && lister(champs[cle]).some((n) => egal(n, nom))) texte = ecrireChamp(texte, ordre, cle, sans(champs[cle]));
    }
  }
  return texte;
}

/** Nom sûr pour le scénario et pour MEGA : sans virgule, sans doublon. */
export function nomLibre(nom, pris) {
  const ext = extension(nom);
  const base = nettoyerNom(nom.replace(/\.[^.]*$/, "")) || "photo";
  let essai = base;
  for (let i = 2; pris.some((p) => racine(p) === essai.toLowerCase()); i += 1) essai = `${base}-${i}`;
  return `${essai}.${ext}`;
}
