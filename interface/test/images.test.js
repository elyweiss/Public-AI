import test from "node:test";
import assert from "node:assert/strict";
import serveur from "../src/index.js";
import { scenesChangees } from "../public/regles.js";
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

test("seules les scènes dont l'image change sont refaites", () => {
  assert.deepEqual(scenesChangees(SCENARIO, SCENARIO.replace("Une pause.", "Je bois.")), []);
  assert.deepEqual(scenesChangees(SCENARIO, SCENARIO.replace("Il boit.", "Il sourit.")), ["002-pause"]);
  assert.deepEqual(scenesChangees(SCENARIO, SCENARIO.replace("a.png", "b.png")), ["001-entree", "002-pause"]);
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

test("vidéos lancées à part : le plan et les images restent terminés", () => {
  const taches = [tache("plan", "skipped"), tache("images", "skipped"), { name: "voix / voix", status: "in_progress", conclusion: null }];
  const r = resumer(fiche({ mode: "videos" }), null, { status: "in_progress" }, taches, []);
  assert.deepEqual(r.etapes.map((e) => e.etat), ["ok", "ok", "ok", "ok", "encours", "attente", "attente"]);
});

/* Parcours complets avec un faux GitHub. */

function fauxGithub({ mode = "images", pieces, taches, conclusion }) {
  const etat = { fiche: fiche({ mode }), pieces: [...pieces], texte: SCENARIO, lancements: [] };
  globalThis.fetch = async (adresse, { method = "GET", body } = {}) => {
    const chemin = new URL(adresse).pathname, reponse = (x) => new Response(JSON.stringify(x));
    if (method === "DELETE") { etat.pieces = etat.pieces.filter((p) => p.id !== Number(chemin.split("/").pop())); return new Response(null, { status: 204 }); }
    if (chemin.endsWith("/dispatches")) { etat.lancements.push(JSON.parse(body).inputs); return reponse({ workflow_run_id: 77 }); }
    if (chemin.includes("/contents/")) {
      if (method === "PUT") etat.texte = Buffer.from(JSON.parse(body).content, "base64").toString();
      return reponse({ sha: "s", content: Buffer.from(etat.texte).toString("base64") });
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

test("lancer les vidéos repart du stage 2 avec toutes les images", async () => {
  const etat = fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  assert.equal((await appeler("POST", "/depots/5/animer", {}, cookie)).status, 200);
  assert.deepEqual([etat.lancements[0].start_from_stage, etat.lancements[0].stop_after_stage, etat.fiche.mode, etat.pieces.length], ["voix", "fin", "videos", 2]);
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
