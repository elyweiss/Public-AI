import test from "node:test";
import assert from "node:assert/strict";
import serveur from "../src/index.js";
import { estImages, lireProjet, lireScenario, retirerPhoto, scenesChangees, verifierDepot } from "../public/regles.js";
import { resumer } from "../src/suivi.js";

const SCENARIO = `projet: ads
avatar: a.png

## 01 - entree
visuel: Il entre.
voix: Bonjour.

## 02 - pause
visuel: Il boit.
voix: Une pause.
`;
const tache = (name, conclusion) => ({ name, status: "completed", conclusion });
const piece = (id, scene) => ({ id, name: `image-${scene}.jpg`, state: "uploaded" });
const fiche = (plus) => ({ version: 1, projet: "ads", langue: "fr", format: "9:16", scenario: true, copie: 1, superviseur: 2, fichiers: [{ piece: "001", nom: "a.png", taille: 5 }], scenes: ["001-entree", "002-pause"], ...plus });
const fini = (conclusion) => ({ status: "completed", conclusion });
const PLAN = tache("plan / split-scenario", "success");
const IMAGES_OK = [PLAN, tache("images / generate-images", "success"), tache("voix", "skipped"), tache("montage", "skipped"), tache("render", "skipped")];
const IMAGES_KO = [PLAN, tache("images / generate-images", "failure"), tache("voix", "skipped")];

const changees = (avant, apres) => scenesChangees(lireProjet({ texte: avant, mode: "images" }), lireProjet({ texte: apres, mode: "images" }));

test("seules les scènes dont l'image change sont refaites", () => {
  assert.deepEqual(changees(SCENARIO, SCENARIO.replace("Une pause.", "Je bois.")), []);
  assert.deepEqual(changees(SCENARIO, SCENARIO.replace("Il boit.", "Il sourit.")), ["002-pause"]);
  assert.deepEqual(changees(SCENARIO, SCENARIO.replace("a.png", "b.png")), ["001-entree", "002-pause"]);
});

const PROMPTS = `projet: ads
photo1: a.png | l'avatar
photo2: sac.png | le sac de face
photo3: dos.png | le dos du sac

## 01 - entree
photos: 1, 2
prompt: Il entre avec le sac.

## 02 - pause
prompt: Il boit.
`;
const ANIMATION = `projet: ads

## 01 - entree
visuel: Il marche.
voix: Bonjour.

## 02 - boire
visuel: Il lève la gourde.
voix: Une pause.
`;

test("images.md : photos numérotées, décrites et choisies par scène", () => {
  assert.equal(estImages(PROMPTS), true);
  assert.equal(estImages(ANIMATION), false);
  const s = lireScenario(PROMPTS, "images");
  assert.deepEqual(s.erreurs, []);
  assert.deepEqual(s.scenes.map((x) => x.modeles), [{ avatar: "a.png", photo2: "sac.png" }, { avatar: "a.png", photo2: "sac.png", photo3: "dos.png" }]);
  assert.deepEqual(s.photos.map((x) => x.nom), ["a.png", "sac.png", "dos.png"]);
  assert.match(lireScenario(PROMPTS.replace("photos: 1, 2", "photos: 1, 9"), "images").erreurs[0], /photo 9/);
  const sans = lireScenario(retirerPhoto(PROMPTS, "sac.png"), "images");
  assert.deepEqual([sans.erreurs, sans.scenes[0].modeles], [[], { avatar: "a.png" }]);
});

test("les deux fichiers vont ensemble par le numéro des scènes", () => {
  const lu = lireProjet({ texte: ANIMATION, images: PROMPTS, mode: "complet" });
  assert.deepEqual([lu.erreurs, lu.scenes], [[], ["001-entree", "002-boire"]]);
  assert.deepEqual(lireProjet({ images: PROMPTS, mode: "images" }).scenes, ["001-entree", "002-pause"]);
  assert.match(lireProjet({ texte: ANIMATION.replace("## 02", "## 03"), images: PROMPTS, mode: "complet" }).erreurs[0], /003-boire/);
  const base = { projet: "ads", langue: "fr", format: "9:16", fichiers: [] };
  assert.deepEqual(verifierDepot({ ...base, texte: SCENARIO, mode: "videos" }), []);
  assert.match(verifierDepot({ ...base, images: PROMPTS, mode: "videos" })[0], /scenario\.md/);
  assert.match(verifierDepot({ ...base, images: PROMPTS, mode: "images" })[0], /a\.png/);
});

test("images prêtes : les vidéos attendent l'accord", () => {
  const r = resumer(fiche({ mode: "images" }), null, fini("success"), IMAGES_OK, [piece(8, "001-entree"), piece(9, "002-pause")]);
  assert.deepEqual([r.etat, r.animable, r.completable, r.etapes.length], ["images", true, false, 4]);
});

test("image refusée : les autres sont montrées, les vidéos sont bloquées", () => {
  const r = resumer(fiche({ mode: "images" }), null, fini("failure"), IMAGES_KO, [piece(8, "001-entree")]);
  assert.deepEqual([r.etat, r.animable, r.completable], ["echec", false, true]);
  assert.match(r.erreur, /002-pause/);
});

test("scénario non découpé : pas de vidéo avec un ancien plan", () => {
  const r = resumer(fiche({ mode: "images" }), null, fini("failure"), [tache("plan / split-scenario", "failure"), tache("images", "skipped")], [piece(8, "001-entree"), piece(9, "002-pause")]);
  assert.deepEqual([r.animable, r.completable], [false, false]);
});

test("échec au stage 2 : un aperçu perdu n'accuse pas les images", () => {
  const taches = [PLAN, tache("images / generate-images", "success"), tache("voix / voix", "failure")];
  const r = resumer(fiche({ mode: "complet" }), null, fini("failure"), taches, [piece(8, "001-entree")]);
  assert.deepEqual([r.etat, r.animable, r.completable], ["echec", false, false]);
  assert.match(r.erreur, /Une étape/);
});

test("vidéos seulement : les images sont contrôlées sur MEGA avant le calcul", () => {
  const f = fiche({ mode: "videos", surMega: true, scenes: [] });
  const saute = tache("images", "skipped");
  const enCours = resumer(f, null, { status: "in_progress" }, [PLAN, saute, tache("voix / plan", "success"), { name: "voix / Video 001-entree", status: "in_progress", conclusion: null }], []);
  assert.deepEqual(enCours.etapes.map((e) => e.etat), ["ok", "ok", "ok", "ok", "encours", "attente", "attente"]);
  const absente = resumer(f, null, fini("failure"), [PLAN, saute, tache("voix / plan", "failure")], []);
  assert.deepEqual([absente.etat, absente.etapes[3].etat], ["echec", "echec"]);
  assert.match(absente.erreur, /ads\/stage1_images/);
});

/* Parcours complets avec un faux GitHub. */

function fauxGithub({ mode = "images", pieces, taches, conclusion }) {
  const etat = { fiche: fiche({ mode }), pieces: [...pieces], texte: SCENARIO, lancements: [] };
  globalThis.fetch = async (adresse, { method = "GET", body } = {}) => {
    const chemin = new URL(adresse).pathname, reponse = (x) => new Response(JSON.stringify(x));
    if (method === "DELETE" && chemin.includes("/contents/")) { etat[chemin.endsWith("/images.md") ? "images" : "texte"] = ""; return reponse({}); }
    if (method === "DELETE") { etat.pieces = etat.pieces.filter((p) => p.id !== Number(chemin.split("/").pop())); return new Response(null, { status: 204 }); }
    if (chemin.endsWith("/dispatches")) { etat.lancements.push(JSON.parse(body).inputs); return reponse({ workflow_run_id: 77 }); }
    if (chemin.includes("/contents/")) {
      const images = chemin.endsWith("/images.md"), cle = images ? "images" : "texte";
      if (method === "PUT") etat[cle] = Buffer.from(JSON.parse(body).content, "base64").toString();
      return etat[cle] ? reponse({ sha: "s", content: Buffer.from(etat[cle]).toString("base64") }) : new Response("{}", { status: 404 });
    }
    if (chemin.endsWith("/jobs")) return reponse({ jobs: taches });
    if (chemin.includes("/actions/runs/")) return reponse(fini(conclusion));
    if (method === "POST" && chemin.endsWith("/releases")) { etat.fiche = JSON.parse(JSON.parse(body).body); return reponse({ id: 5 }); }
    if (method === "PATCH") { etat.fiche = JSON.parse(JSON.parse(body).body); return reponse({}); }
    return reponse({ id: 5, draft: true, body: JSON.stringify(etat.fiche), assets: etat.pieces });
  };
  return etat;
}
const env = { MOT_DE_PASSE: "un mot de passe", JETON_GITHUB: "x", API_GITHUB: "https://gh.test", DEPOT_PRIVE: "a/prive", DEPOT_PUBLIC: "a/public", BRANCHE: "main", LIMITE_CONNEXION: { limit: async () => ({ success: true }) } };
crypto.subtle.timingSafeEqual ??= (a, b) => Buffer.from(a).equals(Buffer.from(b));
const appeler = async (methode, chemin, corps, cookie = "") => serveur.fetch(new Request(`https://page.test/api${chemin}`, {
  method: methode, headers: { Origin: "https://page.test", Cookie: cookie }, body: corps && JSON.stringify(corps) }), env);
const cookie = (await appeler("POST", "/connexion", { motDePasse: env.MOT_DE_PASSE })).headers.get("Set-Cookie").split(";")[0];
const modification = (texte) => ({ projet: "ads", texte, langue: "fr", format: "9:16", mode: "images" });
const TOUTES = [piece(8, "001-entree"), piece(9, "002-pause")];

test("lancer les vidéos refait le plan et garde toutes les images", async () => {
  const etat = fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  assert.equal((await appeler("POST", "/depots/5/animer", {}, cookie)).status, 200);
  assert.deepEqual([etat.lancements[0].scene_id, etat.lancements[0].stop_after_stage, etat.fiche.mode, etat.pieces.length], ["aucune", "fin", "videos", 2]);
});

test("les vidéos sont refusées tant qu'une image manque, et seule celle-ci est refaite", async () => {
  const etat = fauxGithub({ pieces: [TOUTES[0]], taches: IMAGES_KO, conclusion: "failure" });
  assert.equal((await appeler("POST", "/depots/5/animer", {}, cookie)).status, 409);
  assert.equal((await appeler("POST", "/depots/5/images", {}, cookie)).status, 200);
  assert.equal(etat.lancements.length, 1);
  assert.deepEqual([etat.lancements[0].scene_id, etat.lancements[0].stop_after_stage], ["002-pause", "images"]);
});

test("modifier un visuel ne refait que sa scène et retire son ancien aperçu", async () => {
  const etat = fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  assert.equal((await appeler("PUT", "/depots/5/scenario", modification(SCENARIO.replace("Il boit.", "Il sourit.")), cookie)).status, 200);
  assert.equal(etat.lancements[0].scene_id, "002-pause");
  assert.deepEqual(etat.pieces.map((p) => p.id), [8]);
});

test("modifier la voix seule garde toutes les images", async () => {
  const etat = fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  await appeler("PUT", "/depots/5/scenario", modification(SCENARIO.replace("Une pause.", "Je bois.")), cookie);
  assert.equal(etat.lancements[0].scene_id, "aucune");
  assert.equal(etat.pieces.length, 2);
});

test("les images demandent une connexion", async () => {
  fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  assert.equal((await appeler("GET", "/depots/5/images/001-entree")).status, 401);
  assert.equal((await appeler("GET", "/depots/5/images/001-entree", null, cookie)).headers.get("Content-Type"), "image/jpeg");
  assert.equal((await appeler("GET", "/depots/5/images/009-absente", null, cookie)).status, 404);
});

test("un nouveau projet garde le choix des étapes et la liste des scènes", async () => {
  const etat = fauxGithub({ pieces: [], taches: [], conclusion: null });
  const corps = { ...modification(SCENARIO), fichiers: [{ nom: "a.png", taille: 5 }], remplacer: true };
  assert.equal((await appeler("POST", "/depots", corps, cookie)).status, 200);
  assert.deepEqual([etat.fiche.mode, etat.fiche.scenes], ["images", ["001-entree", "002-pause"]]);
});

test("vidéos seulement : le scénario suffit, et Supervisor garde les images de MEGA", async () => {
  const etat = fauxGithub({ pieces: [], taches: [], conclusion: null });
  etat.texte = "";
  const { id } = await (await appeler("POST", "/depots", { projet: "ads", texte: ANIMATION, langue: "fr", format: "9:16", mode: "videos", fichiers: [] }, cookie)).json();
  assert.equal((await appeler("POST", `/depots/${id}/lancer`, { texte: ANIMATION }, cookie)).status, 200);
  assert.equal(etat.texte, ANIMATION);
  assert.deepEqual([etat.lancements.length, etat.lancements[0].start_from_stage, etat.lancements[0].scene_id, etat.lancements[0].stop_after_stage], [1, "plan", "aucune", "fin"]);
  assert.equal((await appeler("PUT", `/depots/${id}/scenario`, { ...modification(ANIMATION), mode: "images" }, cookie)).status, 400);
});

test("images créées seules : les vidéos demandent scenario.md, puis partent avec lui", async () => {
  const etat = fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  Object.assign(etat, { texte: "", images: PROMPTS });
  etat.fiche.animation = false;
  assert.equal((await appeler("POST", "/depots/5/animer", {}, cookie)).status, 409);
  const r = await appeler("PUT", "/depots/5/scenario", { ...modification(ANIMATION), images: PROMPTS, mode: "videos" }, cookie);
  assert.equal(r.status, 200);
  assert.deepEqual([etat.texte, etat.images, etat.pieces.length, etat.lancements[0].scene_id], [ANIMATION, PROMPTS, 2, "aucune"]);
});

test("un scénario seul retire l'ancien images.md, seulement si le remplacement est accepté", async () => {
  const etat = fauxGithub({ pieces: [], taches: [], conclusion: null });
  etat.images = PROMPTS;
  const corps = { ...modification(SCENARIO), mode: "complet", fichiers: [{ nom: "a.png", taille: 5 }] };
  assert.equal((await appeler("POST", "/depots", corps, cookie)).status, 409);
  assert.equal(etat.images, PROMPTS);
});
