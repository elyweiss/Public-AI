import {
  AUDIOS, IMAGES, LANGUES, FORMATS, MODES, ajouterPhoto, erreurFichier, erreurNom, estImages, extension, lireProjet, lireScenario, nettoyerNom, nomLibre, racine, retirerPhoto,
  trouver, verifierDepot,
} from "./regles.js";

const $ = (id) => document.getElementById(id);

/** Crée un élément. Les textes passent par textContent : rien de saisi n'est interprété comme du HTML. */
function el(balise, attributs = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(attributs)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== "list") e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ""));
  return e;
}

/* Échanges avec le serveur */

async function api(methode, chemin, corps) {
  let r;
  try {
    r = await fetch(`/api${chemin}`, { method: methode, headers: corps ? { "Content-Type": "application/json" } : {}, body: corps && JSON.stringify(corps) });
  } catch {
    throw Object.assign(new Error("Pas de connexion au serveur. Réessayez."), { reseau: true });
  }
  const donnees = await r.json().catch(() => ({}));
  if (r.status === 401 && chemin !== "/connexion") montrerConnexion();
  if (!r.ok) throw Object.assign(new Error(donnees.erreur || "Le serveur ne répond pas correctement."), donnees, { statut: r.status });
  return donnees;
}

function envoyerFichier(chemin, fichier, progres) {
  return new Promise((ok, rate) => {
    const x = new XMLHttpRequest();
    x.open("PUT", `/api${chemin}`);
    x.upload.onprogress = (e) => progres(e.loaded / e.total);
    x.onload = () => {
      if (x.status === 200) return ok();
      let message = "Envoi refusé.";
      try { message = JSON.parse(x.responseText).erreur || message; } catch { /* réponse illisible */ }
      rate(new Error(message));
    };
    x.onerror = () => rate(new Error("La connexion a été coupée pendant l'envoi."));
    x.send(fichier);
  });
}

/* État du projet en préparation */

const vierge = () => ({
  nom: "", existe: false, remplacer: false, texte: "", images: "", lu: null, langue: "fr", format: "9:16", mode: "complet",
  photos: [], inconnues: [], audio: null, transcription: "", messages: [], occupe: false, envoi: null, depot: null, edition: null,
});
let etat = vierge();
/** Le texte qui nomme les photos, lu par lireProjet : images.md s'il existe, sinon scenario.md, sinon rien. */
const source = () => etat.lu?.[etat.lu.source] || null;
const NOMS = { texte: "scenario.md", images: "images.md" };

let suivi = null; // { id, donnees, erreur, edition }
let vue = "nouvelle";
let minuterie = 0;

const BROUILLON = "brouillon-video";
function garder() {
  const { nom, texte, images, transcription, langue, format, mode } = etat;
  try { localStorage.setItem(BROUILLON, JSON.stringify({ nom, texte, images, transcription, langue, format, mode })); } catch { /* stockage indisponible */ }
}
function oublier() { try { localStorage.removeItem(BROUILLON); } catch { /* stockage indisponible */ } }

const audioNom = () => {
  const voix = etat.lu?.texte?.voix;
  const base = voix ? voix.replace(/\.[^.]*$/, "") : "voix_ref";
  return { audio: `${base}.${extension(etat.audio.name)}`, texte: `${base}.txt` };
};

/** Liste finale : { nom, taille, fichier }. */
function fichiersAEnvoyer() {
  if (etat.mode === "videos") return []; // Tout est déjà sur MEGA.
  const liste = etat.photos.map((p) => ({ nom: p.nom, taille: p.fichier.size, fichier: p.fichier }));
  if (etat.audio) {
    const n = audioNom();
    liste.push({ nom: n.audio, taille: etat.audio.size, fichier: etat.audio });
    if (etat.transcription.trim()) {
      const f = new Blob([etat.transcription.trim()], { type: "text/plain" });
      liste.push({ nom: n.texte, taille: f.size, fichier: f });
    }
  }
  return liste;
}

/* Ce que la personne envoie */

function repondre(texte) { etat.messages = [texte]; }

async function choisirNom(texte) {
  const nom = nettoyerNom(texte);
  const erreur = erreurNom(nom);
  if (erreur) return repondre(erreur);
  etat.occupe = true; dessiner();
  try {
    const { existe } = await api("GET", `/projets/${nom}`);
    Object.assign(etat, { nom, existe, remplacer: false, messages: [] });
    garder();
  } catch (e) { repondre(e.message); }
  etat.occupe = false;
}

/** Change les photos nommées dans le texte source, sans toucher à la langue ni au format choisis dans la page. */
function reecrire(action) {
  etat[etat.lu.source] = action(etat[etat.lu.source]);
  relire();
}

/** Donne un rôle à une photo déposée : la page l'écrit dans le scénario. */
function donnerRole(x, role) {
  const attendue = etat.lu.photos.find((a) => a.nom === role);
  etat.inconnues = etat.inconnues.filter((y) => y !== x);
  liberer([x]);
  if (role === "retirer") return;
  if (attendue) { placerPhoto(x.fichier, attendue.nom); return; }
  const nom = nomLibre(x.fichier.name, [...etat.lu.photos, ...etat.photos].map((a) => a.nom));
  etat.photos.push({ nom, fichier: x.fichier, apercu: URL.createObjectURL(x.fichier) });
  reecrire((t) => ajouterPhoto(t, /^\d+$/.test(role) ? Number(role) : role, nom));
}

/** Les photos sans rôle deviennent les images de départ des scènes libres, dans l'ordre de leurs noms. */
function uneParScene() {
  const libres = source().scenes.filter((s) => !s.image).map((s) => s.ordre);
  const photos = [...etat.inconnues].sort((a, b) => a.fichier.name.localeCompare(b.fichier.name, "fr", { numeric: true }));
  photos.slice(0, libres.length).forEach((x, i) => donnerRole(x, String(libres[i])));
}

/** cle : "texte" (scenario.md) ou "images" (images.md). */
function choisirTexte(cle, texte) {
  etat[cle] = texte;
  etat.edition = null;
  const { langue, format } = lireScenario(texte);
  etat.langue = langue || etat.langue;
  etat.format = format || etat.format;
  etat.messages = [];
  if (cle === "images" && etat.mode === "videos") repondre("images.md sert à créer des images. Pour « Les vidéos seulement », il faut scenario.md.");
  relire();
}
const recevoirProjet = (texte) => choisirTexte(estImages(texte) ? "images" : "texte", texte);

function relire() {
  etat.lu = etat.texte || etat.images ? lireProjet(etat) : null;
  // Les photos déjà déposées sont replacées d'après le nouveau texte.
  const deja = [...etat.photos, ...etat.inconnues];
  liberer([...etat.photos, ...etat.inconnues]);
  etat.photos = []; etat.inconnues = [];
  deja.forEach((x) => deposerPhoto(x.fichier, x.nom));
  garder();
}

const liberer = (photos) => photos.forEach((p) => URL.revokeObjectURL(p.apercu));

function deposerPhoto(fichier, nom = fichier.name.normalize("NFC")) {
  const attendue = etat.lu?.photos.find((p) => trouver(p.nom, [{ nom }]));
  if (attendue) placerPhoto(fichier, attendue.nom);
  else etat.inconnues.push({ fichier, apercu: URL.createObjectURL(fichier) });
}

/** La photo prend le nom écrit dans le scénario, et garde sa vraie extension. */
function placerPhoto(fichier, attendu) {
  const nom = `${attendu.replace(/\.[^.]*$/, "")}.${extension(fichier.name)}`;
  liberer(etat.photos.filter((p) => racine(p.nom) === racine(nom)));
  etat.photos = etat.photos.filter((p) => racine(p.nom) !== racine(nom));
  etat.photos.push({ nom, fichier, apercu: URL.createObjectURL(fichier) });
}

async function recevoirFichiers(fichiers, attendu) {
  if (etat.envoi) return;
  etat.messages = [];
  for (const f of fichiers) {
    const type = extension(f.name);
    if (type === "md" || (type === "txt" && /^##\s*\d/m.test(await f.text()))) { recevoirProjet(await f.text()); continue; }
    const erreur = erreurFichier(f.name.replace(/[/\\:*?"<>|]/g, "-"), f.size);
    if (erreur) etat.messages.push(erreur);
    else if (type === "txt") etat.transcription = (await f.text()).replace(/^\ufeff/, "").trim();
    else if (AUDIOS.includes(type)) etat.audio = f;
    else if (IMAGES.includes(type)) { if (attendu) placerPhoto(f, attendu); else deposerPhoto(f); }
  }
  garder();
  dessiner();
}

async function recevoirTexte(texte) {
  if (etat.envoi) return;
  if (/^\s*##/m.test(texte)) recevoirProjet(texte);
  else if (!etat.nom) await choisirNom(texte);
  else if (!etat.lu) repondre("Je n'y trouve aucune scène. Collez le texte entier du fichier, avec les lignes « ## 01 - nom-de-scene ».");
  else if (etat.audio && !etat.transcription) { etat.transcription = texte.trim(); garder(); }
  else repondre("Utilisez les boutons des cartes ci-dessus pour modifier le nom, le scénario ou les fichiers.");
  dessiner();
}

/* Envoi puis lancement */

async function lancer() {
  const { nom: projet, texte, images, langue, format, remplacer, mode } = etat;
  const fichiers = fichiersAEnvoyer();
  etat.messages = [];
  etat.envoi = { nom: "Vérification", part: 0 };
  dessiner();
  try {
    if (!etat.depot) etat.depot = await api("POST", "/depots", { projet, texte, images, langue, format, remplacer, mode, fichiers: fichiers.map(({ nom, taille }) => ({ nom, taille })) });
    const { id, fiche } = etat.depot;
    const total = fichiers.reduce((s, f) => s + f.taille, 0) || 1;
    let faits = 0;
    for (const f of fiche.fichiers) {
      const local = fichiers.find((x) => x.nom === f.nom);
      const progres = (part) => { etat.envoi = { nom: `Envoi de ${f.nom}`, part: (faits + part * f.taille) / total }; dessinerEnvoi(); };
      progres(0);
      await envoyerFichier(`/depots/${id}/fichiers/${f.piece}`, local.fichier, progres);
      faits += f.taille;
    }
    etat.envoi = { nom: "Lancement", part: 1 }; dessinerEnvoi();
    await api("POST", `/depots/${id}/lancer`, { texte, images });
    liberer([...etat.photos, ...etat.inconnues]);
    etat = vierge();
    oublier();
    ouvrirSuivi(id);
  } catch (e) {
    etat.envoi = null;
    if (e.existe) { etat.existe = true; await abandonner(); }
    etat.messages = [`${e.message} La chaîne n'a pas été lancée.`, ...(e.erreurs || []).slice(1)];
    dessiner();
  }
}

/** Un changement après un envoi raté : le dépôt temporaire ne correspond plus, on repart d'un neuf. */
async function abandonner() {
  const depot = etat.depot;
  etat.depot = null;
  if (depot) await api("DELETE", `/depots/${depot.id}`).catch(() => {});
}
const modifier = (action) => async (...args) => { await abandonner(); await action(...args); dessiner(); };

/* Suivi */

async function ouvrirSuivi(id) {
  suivi = { id, donnees: null, erreur: "" };
  vue = "suivi";
  dessiner();
  await actualiser();
}

async function actualiser() {
  clearTimeout(minuterie);
  const courant = suivi;
  if (vue !== "suivi" || !courant) return;
  try { courant.donnees = await api("GET", `/depots/${courant.id}`); courant.erreur = ""; } catch (e) { courant.erreur = e.message; }
  if (suivi !== courant || vue !== "suivi") return;
  dessiner();
  const e = courant.donnees?.etat;
  if (!["fini", "echec", "depot", "images"].includes(e)) minuterie = setTimeout(actualiser, e === "copie" ? 5000 : 30000);
}

/* Affichage */

const bot = (...contenu) => el("div", { className: "bulle" }, ...contenu);
const moi = (...contenu) => el("div", { className: "bulle moi" }, ...contenu);
const carte = (...contenu) => el("section", { className: "bulle carte" }, ...contenu);
const p = (texte, classe = "") => el("p", { className: classe }, texte);
const bouton = (texte, onclick, plus = {}) => el("button", { type: "button", onclick, ...plus }, texte);

function choisirFichier(accept, multiple, attendu) {
  const c = $("fichiers");
  c.accept = accept; c.multiple = multiple; c.value = "";
  c.onchange = () => { const choisis = [...c.files]; modifier(() => recevoirFichiers(choisis, attendu))(); };
  c.click();
}
const OPTIONS_LANGUE = LANGUES.map((l) => [l, { fr: "Français", en: "Anglais" }[l]]);
const OPTIONS_FORMAT = FORMATS.map((f) => [f, { "9:16": "9:16 vertical", "16:9": "16:9 horizontal" }[f]]);
const TITRES_MODE = { images: "Les images seulement", videos: "Les vidéos, avec les images déjà sur MEGA", complet: "Tout, des images à la vidéo finale" };
const AIDES_MODE = {
  images: "Avec images.md et vos photos. La chaîne s'arrête après les images : vous les regardez, puis vous lancez les vidéos.",
  videos: "Avec scenario.md et le même nom de projet. Animation, voix et montage.",
  complet: "Avec scenario.md, vos photos et, si vous voulez, images.md. Aucune pause.",
};
const OPTIONS_MODE = MODES.map((m) => [m, TITRES_MODE[m]]);
const TYPES_PHOTO = "image/png,image/jpeg,image/webp";
const TYPES_AUDIO = AUDIOS.map((a) => `.${a}`).join(",") + ",audio/*";

function vueNouvelle() {
  const fil = [bot(p("Quel est le nom du projet ? Il servira pour le dossier GitHub et pour le dossier MEGA."))];
  if (etat.nom) fil.push(moi(el("strong", {}, etat.nom), !etat.envoi && bouton("Modifier", modifier(() => { etat.nom = ""; etat.existe = false; }), { className: "lien" })));

  if (etat.nom || etat.lu) fil.push(carteMode(), bot(p({
    images: "Collez images.md : un « prompt » par scène. Vous pouvez aussi joindre le fichier.",
    videos: `Collez scenario.md : « visuel » décrit l'animation, « voix » le texte dit. Chaque scène utilise l'image de MEGA qui porte son numéro.`,
    complet: "Collez scenario.md. Pour décrire les images à part, collez aussi images.md.",
  }[etat.mode])));
  if (etat.images && etat.mode !== "videos") fil.push(carteTexte("images"));
  if (etat.texte) fil.push(carteTexte("texte"));
  const pret = etat.mode === "images" ? source() : etat.lu?.texte;
  if (pret && !etat.lu.erreurs.length && !etat.edition) {
    if (etat.mode !== "videos") fil.push(carteFichiers());
    if (etat.nom) fil.push(carteLancement());
    else fil.push(bot(p("Il manque encore le nom du projet.")));
  }
  if (etat.occupe) fil.push(bot(p("Vérification du nom…", "doux")));
  if (etat.messages.length) fil.push(el("div", { className: "bulle", role: "alert" }, etat.messages.map((m) => p(m, "erreur"))));
  return fil;
}

function carteMode() {
  return carte(el("h2", {}, "Que voulez-vous lancer ?"), MODES.map((m) => el("label", { className: "coche" },
    el("input", { type: "radio", name: "mode", checked: etat.mode === m, disabled: Boolean(etat.envoi), onchange: modifier(() => { etat.mode = m; etat.messages = []; relire(); }) }),
    el("span", {}, TITRES_MODE[m], el("small", { className: "doux" }, AIDES_MODE[m])))));
}

/** Zone de texte d'un fichier, avec les erreurs mises à jour pendant la frappe. */
function editeur(edition, cle, changement) {
  const retour = el("div", { className: "champ" });
  const verifier = () => {
    const lu = lireProjet(edition), s = lu[cle];
    changement?.(lu);
    if (!s) { retour.replaceChildren(p(cle === "images" ? "Facultatif : sans images.md, « visuel » sert aussi à créer l'image." : "Vide.", "doux")); return; }
    retour.replaceChildren(
      s.erreurs.length ? el("ul", { className: "erreur" }, s.erreurs.map((e) => el("li", {}, e))) : p(`${s.scenes.length} scène${s.scenes.length > 1 ? "s" : ""}, aucune erreur.`, "doux"),
      ...(s.alertes.length ? [el("ul", { className: "alerte" }, s.alertes.map((e) => el("li", {}, e)))] : []));
  };
  const zone = el("textarea", { className: "scenario", ariaLabel: `Texte de ${NOMS[cle]}`, spellcheck: false, value: edition[cle],
    oninput: (e) => { edition[cle] = e.target.value; verifier(); } });
  verifier();
  return [zone, retour];
}

function carteTexte(cle) {
  const s = etat.lu[cle], nom = NOMS[cle], croises = etat.lu.erreurs.filter((e) => cle === "texte" && !["texte", "images"].some((c) => etat.lu[c]?.erreurs.some((x) => e.endsWith(x))));
  if (etat.edition?.cle === cle) {
    return carte(el("h2", {}, `Modifier ${nom}`), editeur(etat.edition, cle),
      el("div", { className: "actions" },
        bouton("Valider", modifier(() => choisirTexte(cle, etat.edition[cle])), { className: "principal" }),
        bouton("Annuler", () => { etat.edition = null; dessiner(); })));
  }
  return carte(
    el("h2", {}, s.erreurs.length ? `${nom} : à corriger` : `${nom} : ${s.scenes.length} scène${s.scenes.length > 1 ? "s" : ""}`),
    s.erreurs.length ? el("ul", { className: "erreur" }, s.erreurs.map((e) => el("li", {}, e))) : p(s.scenes.map((x) => x.id).join(", "), "doux"),
    s.alertes.length > 0 && el("ul", { className: "alerte" }, s.alertes.map((e) => el("li", {}, e))),
    croises.length > 0 && el("ul", { className: "erreur" }, croises.map((e) => el("li", {}, e))),
    s.projet && etat.nom && s.projet !== etat.nom && p(`Le fichier indique « ${s.projet} ». C'est « ${etat.nom} » qui sera utilisé.`, "doux"),
    !etat.envoi && el("div", { className: "actions" },
      bouton("Modifier", () => { etat.edition = { cle, texte: etat.texte, images: etat.images, mode: etat.mode }; dessiner(); }),
      bouton("Retirer", modifier(() => { etat[cle] = ""; relire(); }), { ariaLabel: `Retirer ${nom}` })),
  );
}

function resumePhotos(s) {
  const n = s.scenes.length, fournies = s.scenes.filter((x) => x.image).length, inspirees = s.scenes.filter((x) => Object.keys(x.modeles).length).length;
  const morceaux = [
    fournies && `${fournies} avec votre photo comme image de départ`,
    inspirees && `${inspirees} avec une image créée d'après vos photos modèles`,
    n - fournies - inspirees && `${n - fournies - inspirees} avec une image créée à partir du texte seul`,
  ].filter(Boolean);
  return `Les photos sont facultatives. ${n} scène${n > 1 ? "s" : ""} : ${morceaux.join(", ")}.`;
}

function carteFichiers() {
  const s = source();
  const lignes = s.photos.map((attendue) => {
    const photo = trouver(attendue.nom, etat.photos) && etat.photos.find((x) => x.nom === trouver(attendue.nom, etat.photos).nom);
    return el("div", { className: "ligne" },
      photo ? el("img", { src: photo.apercu, alt: "" }) : el("span", { className: "vide" }),
      el("div", { className: "corps" }, photo ? photo.nom : attendue.nom, el("small", {}, photo ? attendue.role : `${attendue.role}, à ajouter`)),
      !etat.envoi && el("div", { className: "actions" },
        bouton(photo ? "Changer" : "Choisir", () => choisirFichier(TYPES_PHOTO, false, attendue.nom)),
        bouton(photo ? "Retirer" : "Sans photo", modifier(() => {
          liberer(etat.photos.filter((x) => x === photo));
          etat.photos = etat.photos.filter((x) => x !== photo);
          reecrire((t) => retirerPhoto(t, attendue.nom));
        }), { ariaLabel: `${photo ? "Retirer" : "Se passer de"} ${attendue.nom}` })));
  });
  const manquantes = s.photos.filter((a) => !trouver(a.nom, etat.photos));
  const inconnues = etat.inconnues.map((x) => el("div", { className: "ligne" },
    el("img", { src: x.apercu, alt: "" }),
    el("div", { className: "corps" }, x.fichier.name, el("small", {}, "À quoi sert cette photo ?")),
    el("select", { ariaLabel: `Rôle de ${x.fichier.name}`, onchange: modifier((e) => {
      donnerRole(x, e.target.value);
    }) },
    el("option", { value: "", disabled: true, selected: true }, "C'est…"),
    manquantes.map((a) => el("option", { value: a.nom }, a.nom)),
    !Object.values(s.scenes).some((x) => x.modeles.avatar) && el("option", { value: "avatar" }, "Le personnage"),
    !s.meta.produit && el("option", { value: "produit" }, "Le produit"),
    el("option", { value: "modele" }, "Un modèle, toutes les scènes"),
    s.scenes.filter((sc) => !sc.image).map((sc) => el("option", { value: String(sc.ordre) }, `Image de départ, scène ${sc.ordre}`)),
    el("option", { value: "retirer" }, "Retirer"))));

  return carte(
    el("h2", {}, "Fichiers"),
    p(resumePhotos(s), "doux"),
    lignes, inconnues,
    !etat.envoi && el("div", { className: "actions" },
      bouton("Ajouter des photos", () => choisirFichier(TYPES_PHOTO, true)),
      etat.inconnues.length > 1 && bouton("Une photo par scène, dans l'ordre", modifier(uneParScene))),
    el("div", { className: "ligne" },
      el("div", { className: "corps" }, etat.audio ? etat.audio.name : "Voix à cloner",
        el("small", {}, etat.audio ? "Voix à cloner" : "Facultatif. Sans audio, votre voix habituelle est utilisée.")),
      !etat.envoi && etat.audio && bouton("Retirer", modifier(() => { etat.audio = null; })),
      !etat.envoi && bouton(etat.audio ? "Changer" : "Choisir", () => choisirFichier(TYPES_AUDIO, false))),
    etat.audio && el("div", { className: "champ" },
      el("label", { htmlFor: "transcription" }, "Transcription : les mots exacts de l'audio"),
      el("textarea", { id: "transcription", value: etat.transcription, disabled: Boolean(etat.envoi), oninput: (e) => { etat.transcription = e.target.value; garder(); majLancement(); }, onchange: abandonner })));
}

function blocages() {
  const { nom: projet, texte, images, mode, langue, format } = etat;
  const erreurs = verifierDepot({ projet, texte, images, mode, langue, format, fichiers: fichiersAEnvoyer().map(({ nom, taille }) => ({ nom, taille })) });
  if (etat.existe && !etat.remplacer) erreurs.push("Ce projet existe déjà : changez le nom, ou cochez la case de remplacement.");
  return erreurs;
}

function carteLancement() {
  const choix = (nom, cle, valeurs) => el("label", { className: "champ" }, nom,
    el("select", { disabled: Boolean(etat.envoi), onchange: modifier((e) => { etat[cle] = e.target.value; garder(); }) },
      valeurs.map(([v, t]) => el("option", { value: v, selected: etat[cle] === v }, t))));
  const c = carte(
    el("h2", {}, "Lancer la chaîne"),
    el("div", { className: "choix" },
      choix("Langue de la voix", "langue", OPTIONS_LANGUE),
      choix("Format", "format", OPTIONS_FORMAT)),
    etat.existe && el("label", { className: "coche" },
      el("input", { type: "checkbox", checked: etat.remplacer, disabled: Boolean(etat.envoi), onchange: modifier((e) => { etat.remplacer = e.target.checked; }) }),
      el("span", {}, etat.mode === "videos" ? `Le projet ${etat.nom} existe déjà. Remplacer son scénario. Ses images sur MEGA sont gardées.`
        : `Le projet ${etat.nom} existe déjà. Remplacer ses textes, et les fichiers du même nom sur MEGA.`)),
    el("div", { id: "lancement" }));
  remplirLancement(c.querySelector("#lancement"));
  return c;
}

function remplirLancement(zone) {
  if (etat.envoi) {
    zone.replaceChildren(el("div", { className: "champ" }, el("span", { id: "envoi-nom" }), el("progress", { id: "envoi-part", max: 1, style: "width:100%" })));
    zone.querySelector("#envoi-nom").textContent = etat.envoi.nom;
    zone.querySelector("#envoi-part").value = etat.envoi.part;
    return;
  }
  const erreurs = blocages();
  zone.replaceChildren(el("div", { className: "champ" },
    erreurs.length > 0 && el("ul", { className: "doux" }, erreurs.map((e) => el("li", {}, e))),
    el("div", { className: "actions" }, bouton(etat.depot ? "Réessayer" : "Vérifier et lancer", lancer, { className: "principal", disabled: erreurs.length > 0 }))));
}
const majLancement = () => { const z = $("lancement"); if (z) remplirLancement(z); };
const dessinerEnvoi = majLancement;

const SIGNES = { ok: "✓", echec: "✕", attente: "○", saute: "–", encours: "" };
const LUS = { ok: "terminé", echec: "échec", attente: "en attente", saute: "non lancé", encours: "en cours" };

function vueSuivi() {
  const d = suivi.donnees;
  if (!d) return [bot(p(suivi.erreur || "Chargement…", suivi.erreur ? "erreur" : "doux"))];
  if (suivi.edition) return [carteModification(d)];
  const titres = {
    depot: "L'envoi n'est pas terminé.", copie: "Copie vers MEGA en cours.", echec: "Arrêté.",
    encours: "La chaîne tourne. Vous pouvez fermer cette page, elle continue sans vous.", fini: "La vidéo est prête.",
    images: "Les images sont prêtes, ici et sur MEGA. Regardez-les, puis lancez les vidéos.",
  };
  const editer = (mode) => async (e) => {
    e.target.disabled = true;
    const courant = suivi;
    try { courant.edition = await api("GET", `/depots/${courant.id}/scenario`); if (mode) courant.edition.mode = mode; courant.erreur = ""; } catch (x) { courant.erreur = x.message; }
    dessiner();
  };
  const agir = (chemin) => async (e) => {
    e.target.disabled = true;
    const courant = suivi;
    try { await api("POST", `/depots/${courant.id}/${chemin}`, {}); courant.erreur = ""; } catch (x) { courant.erreur = x.message; dessiner(); return; }
    actualiser();
  };
  return [carte(
    el("h2", {}, d.projet),
    p(titres[d.etat]),
    el("ul", { className: "etapes" }, d.etapes.map((e) => el("li", { className: e.etat },
      el("span", { className: "signe", role: "img", ariaLabel: LUS[e.etat] }, SIGNES[e.etat]),
      el("span", {}, e.nom, e.detail && el("small", {}, e.detail))))),
    d.erreur && p(d.erreur, "erreur"),
    suivi.erreur && p(suivi.erreur, "erreur"),
    d.images?.some((i) => i.version) && el("div", { className: "apercus" }, d.images.map((i) => {
      const adresse = `/api/depots/${suivi.id}/images/${i.scene}?v=${i.version}`;
      return el("figure", {},
        i.version ? el("a", { href: adresse, target: "_blank", rel: "noreferrer" }, el("img", { src: adresse, alt: `Image de la scène ${i.scene}`, loading: "lazy" }))
          : el("span", { className: "vide" }, d.etat === "encours" ? "En attente" : "Manquante"),
        el("figcaption", {}, i.scene));
    })),
    d.animable && p("Pour changer une image, modifiez son texte : seules les scènes modifiées sont refaites.", "doux"),
    d.etat === "fini" && p(`Sur MEGA : ${d.projet}/stage4_output/final.mp4`),
    el("div", { className: "actions" },
      d.animable && bouton(d.sansScenario ? "Ajouter le scénario et lancer les vidéos" : "Lancer les vidéos", d.sansScenario ? editer("videos") : agir("animer"), { className: "principal" }),
      d.completable && bouton("Réessayer les images manquantes", agir("images"), { className: "principal" }),
      d.relance && bouton("Réessayer la copie", async (e) => {
        e.target.disabled = true;
        try { await api("POST", `/depots/${suivi.id}/lancer`, {}); } catch (x) { suivi.erreur = x.message; dessiner(); return; }
        actualiser();
      }, { className: "principal" }),
      d.modifiable && bouton("Modifier et relancer", editer()),
      (d.relance || d.etat === "depot") && bouton("Supprimer ce dépôt", async () => {
        try { await api("DELETE", `/depots/${suivi.id}`); ouvrirListe(); } catch (x) { suivi.erreur = x.message; dessiner(); }
      }),
      d.lien && el("a", { href: d.lien, target: "_blank", rel: "noreferrer" }, "Voir le détail sur GitHub"),
    ))];
}

function carteModification(d) {
  const e = suivi.edition, courant = suivi;
  const choix = (nom, cle, valeurs) => el("label", { className: "champ" }, nom,
    el("select", { onchange: (x) => { e[cle] = x.target.value; dessiner(); } }, valeurs.map(([v, t]) => el("option", { value: v, selected: e[cle] === v }, t))));
  const envoyer = bouton("Enregistrer et relancer", async () => {
    envoyer.disabled = true;
    e.projet = nettoyerNom(e.projet);
    try {
      await api("PUT", `/depots/${courant.id}/scenario`, e);
      Object.assign(courant, { edition: null, erreur: "", donnees: null });
      dessiner();
      await actualiser();
    } catch (x) { courant.erreur = [x.message, ...(x.erreurs || []).slice(1)].join(" "); dessiner(); }
  }, { className: "principal" });
  const surveiller = (lu) => { envoyer.disabled = lu.erreurs.length > 0; };
  return carte(
    el("h2", {}, `Modifier ${d.projet}`),
    el("label", { className: "champ" }, "Nom du projet",
      el("input", { value: e.projet, disabled: d.lance, oninput: (x) => { e.projet = x.target.value; } })),
    d.lance && p("Le nom ne change plus : le dossier de ce projet existe déjà sur MEGA.", "doux"),
    el("div", { className: "choix" },
      choix("Langue de la voix", "langue", OPTIONS_LANGUE), choix("Format", "format", OPTIONS_FORMAT),
      choix("Lancer", "mode", OPTIONS_MODE.filter(([m]) => !e.surMega || m === "videos"))),
    p({
      images: "Seules les images des scènes modifiées ou manquantes sont refaites.",
      videos: "Aucune image n'est refaite : celles de MEGA sont animées avec ce scénario.",
      complet: "Toutes les images et toutes les vidéos sont refaites.",
    }[e.mode], "doux"),
    e.mode !== "videos" && el("h2", {}, "images.md : les prompts des images"),
    e.mode !== "videos" && editeur(e, "images", surveiller),
    (e.mode !== "images" || !e.images) && el("h2", {}, "scenario.md : l'animation et les voix"),
    (e.mode !== "images" || !e.images) && editeur(e, "texte", surveiller),
    e.mode !== "videos" && p("Les photos et la voix déjà déposées sont réutilisées. Vous pouvez retirer une photo du texte, mais pas en ajouter une nouvelle : pour cela, créez un nouveau projet.", "doux"),
    courant.erreur && el("p", { className: "erreur", role: "alert" }, courant.erreur),
    el("div", { className: "actions" }, envoyer, bouton("Annuler", () => { courant.edition = null; courant.erreur = ""; dessiner(); })));
}

let liste = null, erreurListe = "";
async function ouvrirListe() {
  vue = "liste"; liste = null; erreurListe = "";
  dessiner();
  try { liste = await api("GET", "/depots"); } catch (e) { erreurListe = e.message; }
  if (vue === "liste") dessiner();
}
function vueListe() {
  if (erreurListe) return [bot(p(erreurListe, "erreur"))];
  if (!liste) return [bot(p("Chargement…", "doux"))];
  if (!liste.length) return [bot(p("Aucune vidéo lancée depuis cette page pour l'instant."))];
  const date = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return liste.map((d) => el("button", { type: "button", className: "projet", onclick: () => ouvrirSuivi(d.id) },
    el("span", {}, el("strong", {}, d.projet), el("br"), el("small", { className: "doux" }, date.format(new Date(d.cree)))),
    el("span", { className: "doux" }, d.lance ? "Lancée" : d.envoye ? "Copie" : "Envoi incomplet")));
}

let derniereVue = "";
function dessiner() {
  const fil = $("fil"), actif = document.activeElement?.id;
  const bas = fil.scrollTop;
  fil.replaceChildren(...(vue === "nouvelle" ? vueNouvelle() : vue === "liste" ? vueListe() : vueSuivi()));
  $("onglet-nouvelle").setAttribute("aria-pressed", String(vue === "nouvelle"));
  $("onglet-liste").setAttribute("aria-pressed", String(vue !== "nouvelle"));
  $("saisie").hidden = vue !== "nouvelle";
  $("envoyer").disabled = etat.occupe || Boolean(etat.envoi);
  $("joindre").disabled = Boolean(etat.envoi);
  $("texte").placeholder = !etat.nom ? "Nom du projet" : !etat.lu ? `Collez ${etat.mode === "images" ? "images.md" : "scenario.md"} ici`
    : etat.lu.erreurs.length ? "Collez le texte manquant ou corrigé" : etat.audio && !etat.transcription ? "Collez la transcription" : "Votre message";
  // On descend seulement quand une nouvelle étape apparaît, pas à chaque petit changement.
  const etape = `${vue}|${etat.nom}|${etat.texte.length}|${etat.images.length}|${etat.messages.join()}`;
  fil.scrollTop = etape !== derniereVue && vue === "nouvelle" ? fil.scrollHeight : bas;
  derniereVue = etape;
  if (actif === "transcription") $("transcription")?.focus();
}

/* Démarrage */

function montrerConnexion() {
  clearTimeout(minuterie);
  $("application").hidden = true;
  $("connexion").hidden = false;
  $("mdp").focus();
}
function montrerApplication() {
  $("connexion").hidden = true;
  $("application").hidden = false;
  dessiner();
}

$("connexion").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("mdp-erreur").textContent = "";
  try {
    await api("POST", "/connexion", { motDePasse: $("mdp").value });
    $("mdp").value = "";
    montrerApplication();
  } catch (x) { $("mdp-erreur").textContent = x.message; }
});

const champ = $("texte");
const ajuster = () => { champ.style.height = "auto"; champ.style.height = `${Math.min(champ.scrollHeight + 2, 160)}px`; };
champ.addEventListener("input", ajuster);
champ.addEventListener("keydown", (e) => {
  // Entrée valide un nom ; dans un scénario de plusieurs lignes, elle va à la ligne.
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !champ.value.includes("\n") && !etat.nom) { e.preventDefault(); $("saisie").requestSubmit(); }
});
$("saisie").addEventListener("submit", async (e) => {
  e.preventDefault();
  const texte = champ.value;
  if (!texte.trim() || etat.occupe || etat.envoi) return;
  champ.value = ""; ajuster();
  await modifier(recevoirTexte)(texte);
});
$("joindre").addEventListener("click", () => choisirFichier(`${TYPES_PHOTO},${TYPES_AUDIO},.txt,.md`, true));
$("onglet-nouvelle").addEventListener("click", () => { clearTimeout(minuterie); vue = "nouvelle"; dessiner(); });
$("onglet-liste").addEventListener("click", () => { clearTimeout(minuterie); ouvrirListe(); });

const zone = $("application");
zone.addEventListener("dragover", (e) => { e.preventDefault(); $("fil").classList.add("survol"); });
zone.addEventListener("dragleave", () => $("fil").classList.remove("survol"));
zone.addEventListener("drop", (e) => {
  e.preventDefault();
  $("fil").classList.remove("survol");
  const deposes = [...e.dataTransfer.files]; // à lire tout de suite : la liste est vidée après l'événement
  if (vue === "nouvelle" && deposes.length && !etat.envoi) modifier(() => recevoirFichiers(deposes))();
});
addEventListener("beforeunload", (e) => { if (etat.envoi) e.preventDefault(); });

try {
  const b = JSON.parse(localStorage.getItem(BROUILLON) || "null");
  if (b) {
    etat.transcription = b.transcription || "";
    if (MODES.includes(b.mode)) etat.mode = b.mode;
    if (b.texte) choisirTexte("texte", b.texte);
    if (b.images && etat.mode !== "videos") choisirTexte("images", b.images);
    if (LANGUES.includes(b.langue)) etat.langue = b.langue;
    if (FORMATS.includes(b.format)) etat.format = b.format;
    if (b.nom) etat.nomBrouillon = b.nom;
  }
} catch { /* brouillon illisible : on repart de zéro */ }

api("GET", "/depots").then(async () => {
  montrerApplication();
  if (etat.nomBrouillon) { await choisirNom(etat.nomBrouillon); dessiner(); }
}, (e) => {
  if (e.statut === 401) return;
  $("connexion").hidden = false;
  $("mdp-erreur").textContent = e.message;
});
