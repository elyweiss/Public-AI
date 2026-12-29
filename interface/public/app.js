import {
  AUDIOS, IMAGES, LANGUES, FORMATS, ecrireChamp, erreurFichier, erreurNom, extension, lireScenario, nettoyerNom, nomScene, repartir, reprendreImages,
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

/* « etat » prépare un nouveau projet, « suivi.edition » en modifie un. Les deux ont la même forme. */

const vierge = () => ({
  nom: "", existe: false, remplacer: false, texte: "", lu: null, langue: "fr", format: "9:16", choisies: {}, attente: [],
  audio: null, transcription: "", messages: [], occupe: false, envoi: null, depot: null, correction: null,
});
let etat = vierge();
let suivi = null; // { id, donnees, erreur, edition }
let vue = "nouvelle";
let minuterie = 0;

const BROUILLON = "brouillon-video";
function garder() {
  const { nom, texte, transcription, langue, format } = etat;
  try { localStorage.setItem(BROUILLON, JSON.stringify({ nom, texte, transcription, langue, format })); } catch { /* stockage indisponible */ }
}
function oublier() { try { localStorage.removeItem(BROUILLON); } catch { /* stockage indisponible */ } }

/** L'image actuelle d'une scène : celle qu'on vient de choisir, sinon celle que le projet a déjà. */
function imageDe(e, s) {
  const choisie = e.choisies[s.ordre];
  if (choisie) return { adresse: choisie.apercu, nom: choisie.fichier.name };
  if (!e.id) return null;
  const avant = s.image && e.lignes.find((a) => a.image === s.image);
  const apercu = e.images.find((x) => (avant ? x.scene === nomScene(avant) : !s.image && Number(x.scene.slice(0, 3)) === s.ordre));
  if (apercu) return { adresse: `/api/depots/${e.id}/images/${apercu.scene}?v=${apercu.version}`, nom: "Image actuelle" };
  if (e.surMega && !s.image) return { nom: "Image déjà sur MEGA" };
  return s.image && trouver(s.image, e.fichiers) ? { nom: "Image actuelle" } : null;
}

/** Ce qui part : { texte, fichiers: [{ nom, taille, fichier }] }. Le texte nomme l'image de chaque scène, et la voix. */
function preparer(e) {
  let { texte } = e;
  const fichiers = [], suffixe = e.id ? `-${e.marque}` : ""; // Un nouveau nom : rien n'est remplacé sur MEGA.
  for (const s of e.lu.scenes) {
    const choisie = e.choisies[s.ordre];
    if (!choisie) continue;
    const nom = `${nomScene(s)}${suffixe}.${extension(choisie.fichier.name)}`;
    texte = ecrireChamp(texte, s.ordre, "image", nom);
    fichiers.push({ nom, taille: choisie.fichier.size, fichier: choisie.fichier });
  }
  if (e.audio) {
    const nom = `voix_ref${suffixe}`, mots = new Blob([e.transcription.trim()], { type: "text/plain" });
    texte = ecrireChamp(texte, null, "voix_ref", `${nom}.${extension(e.audio.name)}`);
    fichiers.push({ nom: `${nom}.${extension(e.audio.name)}`, taille: e.audio.size, fichier: e.audio });
    if (mots.size) fichiers.push({ nom: `${nom}.txt`, taille: mots.size, fichier: mots });
  }
  return { texte, fichiers };
}
const annoncer = (fichiers) => fichiers.map(({ nom, taille }) => ({ nom, taille }));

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

function choisirTexte(e, texte) {
  e.texte = e.id ? reprendreImages(e.texte, texte) : texte;
  e.correction = null;
  e.messages = [];
  const { langue, format } = lireScenario(texte);
  e.langue = langue || e.langue;
  e.format = format || e.format;
  relire(e);
}

function relire(e) {
  e.lu = lireScenario(e.texte);
  for (const ordre of Object.keys(e.choisies)) if (!e.lu.scenes.some((s) => s.ordre === Number(ordre))) placer(e, ordre, null);
  if (e.lu.scenes.length && e.attente.length) distribuer(e, e.attente.splice(0));
  if (e === etat) garder();
}

function placer(e, ordre, fichier) {
  if (e.choisies[ordre]) URL.revokeObjectURL(e.choisies[ordre].apercu);
  if (fichier) e.choisies[ordre] = { fichier, apercu: URL.createObjectURL(fichier) };
  else delete e.choisies[ordre];
}
const vider = (e) => Object.keys(e.choisies).forEach((ordre) => placer(e, ordre, null));

function distribuer(e, images) {
  if (!e.lu?.scenes.length) { e.attente.push(...images); return; }
  const { choix, restes } = repartir(images, e.lu.scenes, e.lu.scenes.filter((s) => imageDe(e, s)).map((s) => s.ordre));
  for (const [ordre, fichier] of Object.entries(choix)) placer(e, ordre, fichier);
  if (restes.length) e.messages.push(`Image sans scène libre, non utilisée : ${restes.map((f) => f.name).join(", ")}.`);
}

/** ordre : la scène dont on choisit l'image ; absent, les images sont réparties. */
async function recevoirFichiers(e, fichiers, ordre) {
  if (e.envoi) return;
  e.messages = [];
  const images = [];
  for (const f of fichiers) {
    const type = extension(f.name);
    if (type === "md" || (type === "txt" && /^##\s*\d/m.test(await f.text()))) { choisirTexte(e, await f.text()); continue; }
    const erreur = erreurFichier(f.name.replace(/[/\\:*?"<>|]/g, "-"), f.size);
    if (erreur) e.messages.push(erreur);
    else if (type === "txt") e.transcription = (await f.text()).replace(/^\ufeff/, "").trim();
    else if (AUDIOS.includes(type)) e.audio = f;
    else if (IMAGES.includes(type)) images.push(f);
  }
  if (ordre && images.length) placer(e, ordre, images[0]);
  else if (images.length) distribuer(e, images);
  if (e === etat) garder();
}

async function recevoirTexte(texte) {
  if (etat.envoi) return;
  if (/^\s*##/m.test(texte)) choisirTexte(etat, texte);
  else if (!etat.nom) await choisirNom(texte);
  else if (!etat.lu) repondre("Je n'y trouve aucune scène. Collez le texte entier du fichier, avec les lignes « ## 01 - nom-de-scene ».");
  else if (etat.audio && !etat.transcription) { etat.transcription = texte.trim(); garder(); }
  else repondre("Utilisez les boutons des cartes ci-dessus pour modifier le nom, le scénario, les images ou la voix.");
  dessiner();
}

/* Envoi puis lancement */

async function envoyerTout(e, id, pieces, fichiers) {
  const total = fichiers.reduce((s, f) => s + f.taille, 0) || 1;
  let faits = 0;
  for (const piece of pieces) {
    const local = fichiers.find((x) => x.nom === piece.nom);
    const progres = (part) => { e.envoi = { nom: `Envoi de ${piece.nom}`, part: (faits + part * piece.taille) / total }; majLancement(e); };
    progres(0);
    await envoyerFichier(`/depots/${id}/fichiers/${piece.piece}`, local.fichier, progres);
    faits += piece.taille;
  }
  e.envoi = { nom: "Lancement", part: 1 }; majLancement(e);
}

async function lancer() {
  const { nom: projet, langue, format, remplacer } = etat, { texte, fichiers } = preparer(etat);
  etat.messages = [];
  etat.envoi = { nom: "Vérification", part: 0 };
  dessiner();
  try {
    if (!etat.depot) etat.depot = await api("POST", "/depots", { projet, texte, langue, format, remplacer, fichiers: annoncer(fichiers) });
    const { id, fiche } = etat.depot;
    await envoyerTout(etat, id, fiche.fichiers, fichiers);
    await api("POST", `/depots/${id}/lancer`, { texte });
    vider(etat);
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

/** Enregistre les changements d'un projet, envoie ses nouveaux fichiers, puis relance. */
async function relancer() {
  const courant = suivi, e = courant.edition, { texte, fichiers } = preparer(e);
  e.messages = [];
  e.envoi = { nom: "Vérification", part: 0 };
  dessiner();
  try {
    if (fichiers.length) await envoyerTout(e, e.id, (await api("POST", `/depots/${e.id}/ajouts`, { fichiers: annoncer(fichiers) })).ajouts, fichiers);
    await api("PUT", `/depots/${e.id}/scenario`, { projet: nettoyerNom(e.nom), texte, langue: e.langue, format: e.format });
    vider(e);
    Object.assign(courant, { edition: null, erreur: "", donnees: null });
    dessiner();
    await actualiser();
  } catch (x) {
    e.envoi = null;
    e.messages = [x.message, ...(x.erreurs || []).slice(1)];
    dessiner();
  }
}

/** Un changement après un envoi raté : le dépôt temporaire ne correspond plus, on repart d'un neuf. */
async function abandonner() {
  const depot = etat.depot;
  etat.depot = null;
  if (depot) await api("DELETE", `/depots/${depot.id}`).catch(() => {});
}
const modifier = (action, e = etat) => async (...args) => { if (e === etat) await abandonner(); await action(...args); dessiner(); };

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
  if (suivi !== courant || vue !== "suivi" || courant.edition) return;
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

function choisirFichier(e, accept, multiple, ordre) {
  const c = $("fichiers");
  c.accept = accept; c.multiple = multiple; c.value = "";
  c.onchange = () => { const choisis = [...c.files]; modifier(() => recevoirFichiers(e, choisis, ordre), e)(); };
  c.click();
}
const OPTIONS_LANGUE = LANGUES.map((l) => [l, { fr: "Français", en: "Anglais", ar: "Arabe (essai)" }[l]]);
const OPTIONS_FORMAT = FORMATS.map((f) => [f, { "9:16": "9:16 vertical", "16:9": "16:9 horizontal" }[f]]);
const TYPES_PHOTO = "image/png,image/jpeg,image/webp";
const TYPES_AUDIO = AUDIOS.map((a) => `.${a}`).join(",") + ",audio/*";

function vueNouvelle() {
  const fil = [bot(p("Quel est le nom du projet ? Il servira pour le dossier GitHub et pour le dossier MEGA."))];
  if (etat.nom) fil.push(moi(el("strong", {}, etat.nom), !etat.envoi && bouton("Modifier", modifier(() => { etat.nom = ""; etat.existe = false; }), { className: "lien" })));

  if (etat.nom || etat.lu) fil.push(bot(p("Collez scenario.md, ou joignez le fichier. Dans chaque scène, « visuel » décrit l'animation et « voix » le texte dit.")));
  if (etat.lu) fil.push(...cartesProjet(etat));
  if (etat.lu && !etat.lu.erreurs.length && !etat.correction) {
    if (etat.nom) fil.push(carteLancement());
    else fil.push(bot(p("Il manque encore le nom du projet.")));
  }
  if (etat.occupe) fil.push(bot(p("Vérification du nom…", "doux")));
  fil.push(alertes(etat));
  return fil.filter(Boolean);
}
const alertes = (e) => e.messages.length > 0 && el("div", { className: "bulle", role: "alert" }, e.messages.map((m) => p(m, "erreur")));

/** Le scénario, une image par scène, la voix : les mêmes cartes pour un nouveau projet et pour une modification. */
function cartesProjet(e) {
  const pret = !e.lu.erreurs.length && !e.correction;
  return [carteTexte(e), pret && carteImages(e), pret && carteVoix(e)].filter(Boolean);
}

/** Zone de texte de scenario.md, avec les erreurs mises à jour pendant la frappe. */
function editeur(correction) {
  const retour = el("div", { className: "champ" });
  const verifier = () => {
    const s = lireScenario(correction.texte);
    retour.replaceChildren(
      s.erreurs.length ? el("ul", { className: "erreur" }, s.erreurs.map((x) => el("li", {}, x))) : p(`${s.scenes.length} scène${s.scenes.length > 1 ? "s" : ""}, aucune erreur.`, "doux"),
      ...(s.alertes.length ? [el("ul", { className: "alerte" }, s.alertes.map((x) => el("li", {}, x)))] : []));
  };
  const zone = el("textarea", { className: "scenario", dir: "auto", ariaLabel: "Texte de scenario.md", spellcheck: false, value: correction.texte,
    oninput: (x) => { correction.texte = x.target.value; verifier(); } });
  verifier();
  return [zone, retour];
}

function carteTexte(e) {
  const s = e.lu;
  if (e.correction) {
    return carte(el("h2", {}, "Modifier scenario.md"), editeur(e.correction),
      el("div", { className: "actions" },
        bouton("Valider", modifier(() => choisirTexte(e, e.correction.texte), e), { className: "principal" }),
        bouton("Annuler", () => { e.correction = null; dessiner(); })));
  }
  return carte(
    el("h2", {}, s.erreurs.length ? "scenario.md : à corriger" : `scenario.md : ${s.scenes.length} scène${s.scenes.length > 1 ? "s" : ""}`),
    s.erreurs.length > 0 && el("ul", { className: "erreur" }, s.erreurs.map((x) => el("li", {}, x))),
    s.alertes.length > 0 && el("ul", { className: "alerte" }, s.alertes.map((x) => el("li", {}, x))),
    s.projet && e.nom && s.projet !== e.nom && p(`Le fichier indique « ${s.projet} ». C'est « ${e.nom} » qui sera utilisé.`, "doux"),
    !e.envoi && el("div", { className: "actions" }, bouton("Modifier le texte", () => { e.correction = { texte: e.texte }; dessiner(); })),
  );
}

function carteImages(e) {
  const scenes = e.lu.scenes, faites = scenes.filter((s) => imageDe(e, s)).length;
  return carte(
    el("h2", {}, `Une image par scène : ${faites} sur ${scenes.length}`),
    p("L'image est le début de la scène. Wan 2.2 l'anime en suivant votre texte. Elle est recadrée comme ici.", "doux"),
    !e.envoi && el("div", { className: "actions" }, bouton("Choisir toutes les images", () => choisirFichier(e, TYPES_PHOTO, true))),
    scenes.map((s) => {
      const image = imageDe(e, s), choisir = () => choisirFichier(e, TYPES_PHOTO, false, s.ordre);
      return el("div", { className: "scene" },
        el("button", { type: "button", className: `cadre${e.format === "16:9" ? " large" : ""}`, disabled: Boolean(e.envoi), onclick: choisir, ariaLabel: `${image ? "Changer" : "Choisir"} l'image de la scène ${s.ordre}` },
          image?.adresse ? el("img", { src: image.adresse, alt: "" }) : image ? image.nom : "Choisir l'image"),
        el("div", { className: "corps" },
          el("strong", {}, nomScene(s)),
          el("p", { dir: "auto" }, s.visuel),
          el("p", { dir: "auto", className: "doux" }, `« ${s.voix} »`),
          e.choisies[s.ordre] && !e.envoi && el("div", { className: "actions" }, el("small", { className: "doux" }, image.nom),
            bouton(e.id ? "Annuler ce choix" : "Retirer", modifier(() => placer(e, s.ordre, null), e), { className: "lien" }))));
    }));
}

function carteVoix(e) {
  const actuelle = e.id && e.fichiers.some((f) => AUDIOS.includes(extension(f.nom)));
  const sans = actuelle ? "La voix déjà donnée est gardée." : e.surMega ? "La voix du dossier MEGA est gardée." : "Facultatif. Sans audio, votre voix habituelle est utilisée.";
  const choix = (nom, cle, valeurs) => el("label", { className: "champ" }, nom,
    el("select", { disabled: Boolean(e.envoi), onchange: modifier((x) => { e[cle] = x.target.value; e.texte = ecrireChamp(e.texte, null, cle, e[cle]); relire(e); }, e) },
      valeurs.map(([v, texte]) => el("option", { value: v, selected: e[cle] === v }, texte))));
  return carte(
    el("h2", {}, "Voix et format"),
    el("div", { className: "choix" }, choix("Langue de la voix", "langue", OPTIONS_LANGUE), choix("Format", "format", OPTIONS_FORMAT)),
    p(`Les lignes « voix » du scénario doivent être écrites en ${{ fr: "français", en: "anglais", ar: "arabe" }[e.langue]}.`, "doux"),
    e.langue === "ar" && p("L'arabe est un essai : l'outil de voix ne le prend pas officiellement en charge. Écoutez le résultat avant de le publier.", "alerte"),
    el("div", { className: "ligne" },
      el("div", { className: "corps" }, e.audio ? e.audio.name : "Voix à cloner", el("small", {}, e.audio ? "Voix à cloner" : sans)),
      !e.envoi && e.audio && bouton("Retirer", modifier(() => { e.audio = null; }, e)),
      !e.envoi && bouton(e.audio || actuelle ? "Changer" : "Choisir", () => choisirFichier(e, TYPES_AUDIO, false))),
    e.audio && el("div", { className: "champ" },
      el("label", { htmlFor: "transcription" }, "Transcription : les mots exacts de l'audio"),
      el("textarea", { id: "transcription", dir: "auto", value: e.transcription, disabled: Boolean(e.envoi),
        oninput: (x) => { e.transcription = x.target.value; if (e === etat) garder(); majLancement(e); }, onchange: () => { if (e === etat) abandonner(); } })));
}

function blocages(e) {
  const { texte, fichiers } = preparer(e), memeFormat = e.format === e.ancienFormat;
  const erreurs = verifierDepot({
    projet: e.id ? nettoyerNom(e.nom) : e.nom, texte, langue: e.langue, format: e.format, fichiers: [...(e.fichiers || []), ...annoncer(fichiers)],
    gardees: e.id && memeFormat ? e.images.map((x) => Number(x.scene.slice(0, 3))) : [], surMega: memeFormat && Boolean(e.surMega),
  });
  if (e.existe && !e.remplacer) erreurs.push("Ce projet existe déjà : changez le nom, ou cochez la case de remplacement.");
  return erreurs;
}

function carteLancement() {
  return carte(
    el("h2", {}, "Lancer la vidéo"),
    etat.existe && el("label", { className: "coche" },
      el("input", { type: "checkbox", checked: etat.remplacer, disabled: Boolean(etat.envoi), onchange: modifier((e) => { etat.remplacer = e.target.checked; }) }),
      el("span", {}, `Le projet ${etat.nom} existe déjà. Remplacer son scénario, et les fichiers du même nom sur MEGA.`)),
    zoneLancement(etat));
}

/** La barre d'envoi, ou ce qui manque et le bouton. */
function zoneLancement(e) {
  const zone = el("div", { id: "lancement", className: "champ" });
  remplirLancement(e, zone);
  return zone;
}
function remplirLancement(e, zone) {
  if (e.envoi) {
    zone.replaceChildren(el("span", {}, e.envoi.nom), el("progress", { max: 1, value: e.envoi.part, style: "width:100%" }));
    return;
  }
  const erreurs = blocages(e);
  zone.replaceChildren(
    ...(erreurs.length ? [el("ul", { className: "doux" }, erreurs.map((x) => el("li", {}, x)))] : []),
    el("div", { className: "actions" },
      e.id ? bouton("Enregistrer et relancer", relancer, { className: "principal", disabled: erreurs.length > 0 })
        : bouton(e.depot ? "Réessayer" : "Vérifier et lancer", lancer, { className: "principal", disabled: erreurs.length > 0 }),
      e.id && bouton("Annuler", () => fermerEdition(e))));
}
const majLancement = (e) => { const z = $("lancement"); if (z) remplirLancement(e, z); };
function fermerEdition(e) { vider(e); suivi.edition = null; dessiner(); actualiser(); }

const SIGNES = { ok: "✓", echec: "✕", attente: "○", saute: "–", encours: "" };
const LUS = { ok: "terminé", echec: "échec", attente: "en attente", saute: "non lancé", encours: "en cours" };

function vueSuivi() {
  const d = suivi.donnees;
  if (!d) return [bot(p(suivi.erreur || "Chargement…", suivi.erreur ? "erreur" : "doux"))];
  if (suivi.edition) return vueModification(d);
  const titres = {
    depot: "L'envoi n'est pas terminé.", copie: "Copie vers MEGA en cours.", echec: "Arrêté.",
    encours: "La chaîne tourne. Vous pouvez fermer cette page, elle continue sans vous.", fini: "La vidéo est prête.",
    images: "Les images sont prêtes, ici et sur MEGA. Regardez-les, puis lancez les vidéos.",
  };
  const editer = async (x) => {
    x.target.disabled = true;
    const courant = suivi;
    try {
      const recu = await api("GET", `/depots/${courant.id}/scenario`);
      const e = { ...vierge(), ...recu, id: courant.id, nom: recu.projet, ancienFormat: recu.format, lignes: lireScenario(recu.texte).scenes,
        marque: new Date().toISOString().replace(/\D/g, "").slice(0, 14) };
      relire(e);
      if (!recu.texte) e.correction = { texte: "" };
      Object.assign(courant, { edition: e, erreur: "" });
    } catch (y) { courant.erreur = y.message; }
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
    d.modifiable && p("Pour refaire une scène, changez son image ou son texte : les vidéos des autres scènes sont gardées.", "doux"),
    d.etat === "fini" && p(`Sur MEGA : ${d.projet}/stage4_output/final.mp4`),
    el("div", { className: "actions" },
      d.animable && bouton(d.sansScenario ? "Ajouter le scénario et lancer les vidéos" : "Lancer les vidéos", d.sansScenario ? editer : agir("animer"), { className: "principal" }),
      d.relance && bouton("Réessayer la copie", async (e) => {
        e.target.disabled = true;
        try { await api("POST", `/depots/${suivi.id}/lancer`, {}); } catch (x) { suivi.erreur = x.message; dessiner(); return; }
        actualiser();
      }, { className: "principal" }),
      d.modifiable && bouton("Modifier ce projet", editer),
      d.supprimable && bouton("Supprimer ce dépôt", async () => {
        try { await api("DELETE", `/depots/${suivi.id}`); ouvrirListe(); } catch (x) { suivi.erreur = x.message; dessiner(); }
      }),
      d.lien && el("a", { href: d.lien, target: "_blank", rel: "noreferrer" }, "Voir le détail sur GitHub"),
    ))];
}

function vueModification(d) {
  const e = suivi.edition;
  return [
    carte(el("h2", {}, `Modifier ${d.projet}`),
      !d.dossier && el("label", { className: "champ" }, "Nom du projet",
        el("input", { value: e.nom, disabled: Boolean(e.envoi), oninput: (x) => { e.nom = x.target.value; majLancement(e); } })),
      p("Seules les scènes dont l'image ou l'animation change sont recalculées. Changer la voix ne refait que la voix et le montage.", "doux")),
    ...cartesProjet(e), alertes(e),
    e.correction ? carte(bouton("Fermer sans rien changer", () => fermerEdition(e))) : carte(zoneLancement(e)),
  ].filter(Boolean);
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
  $("texte").placeholder = !etat.nom ? "Nom du projet" : !etat.lu ? "Collez scenario.md ici"
    : etat.lu.erreurs.length ? "Collez le texte manquant ou corrigé" : etat.audio && !etat.transcription ? "Collez la transcription" : "Votre message";
  // On descend seulement quand une nouvelle étape apparaît, pas à chaque petit changement.
  const etape = `${vue}|${etat.nom}|${etat.texte.length}|${etat.messages.join()}`;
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
$("joindre").addEventListener("click", () => choisirFichier(etat, `${TYPES_PHOTO},${TYPES_AUDIO},.txt,.md`, true));
$("onglet-nouvelle").addEventListener("click", () => { clearTimeout(minuterie); vue = "nouvelle"; dessiner(); });
$("onglet-liste").addEventListener("click", () => { clearTimeout(minuterie); ouvrirListe(); });

const zone = $("application");
zone.addEventListener("dragover", (e) => { e.preventDefault(); $("fil").classList.add("survol"); });
zone.addEventListener("dragleave", () => $("fil").classList.remove("survol"));
zone.addEventListener("drop", (e) => {
  e.preventDefault();
  $("fil").classList.remove("survol");
  const deposes = [...e.dataTransfer.files]; // à lire tout de suite : la liste est vidée après l'événement
  const cible = vue === "nouvelle" ? etat : vue === "suivi" && suivi?.edition;
  if (cible && deposes.length && !cible.envoi) modifier(() => recevoirFichiers(cible, deposes), cible)();
});
addEventListener("beforeunload", (e) => { if (etat.envoi || suivi?.edition?.envoi) e.preventDefault(); });

try {
  const b = JSON.parse(localStorage.getItem(BROUILLON) || "null");
  if (b) {
    etat.transcription = b.transcription || "";
    if (b.texte) choisirTexte(etat, b.texte);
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
