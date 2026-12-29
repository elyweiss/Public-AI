import test from "node:test";
import assert from "node:assert/strict";
import serveur from "../src/index.js";
import { resumer } from "../src/suivi.js";

const SCENARIO = `projet: ads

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

test("images prêtes : les vidéos attendent l'accord", () => {
  const r = resumer(fiche({ mode: "images" }), null, fini("success"), IMAGES_OK, [piece(8, "001-entree"), piece(9, "002-pause")]);
  assert.deepEqual([r.etat, r.animable, r.etapes.length], ["images", true, 4]);
});

test("ancien projet arrêté sur une image manquante : elle se choisit dans la page", () => {
  const r = resumer(fiche({ mode: "images" }), null, fini("failure"), IMAGES_KO, [piece(8, "001-entree")]);
  assert.deepEqual([r.etat, r.animable, r.modifiable], ["echec", false, true]);
  assert.match(r.erreur, /002-pause/);
});

test("scénario non découpé : pas de vidéo avec un ancien plan", () => {
  const r = resumer(fiche({ mode: "images" }), null, fini("failure"), [tache("plan / split-scenario", "failure"), tache("images", "skipped")], [piece(8, "001-entree"), piece(9, "002-pause")]);
  assert.equal(r.animable, false);
});

test("échec au stage 2 : un aperçu perdu n'accuse pas les images", () => {
  const taches = [PLAN, tache("images / generate-images", "success"), tache("voix / voix", "failure")];
  const r = resumer(fiche({ mode: "complet" }), null, fini("failure"), taches, [piece(8, "001-entree")]);
  assert.deepEqual([r.etat, r.animable], ["echec", false]);
  assert.match(r.erreur, /Une étape/);
});

test("vidéos seulement : les images sont contrôlées sur MEGA avant le calcul", () => {
  const f = fiche({ mode: "videos", surMega: true, scenes: [] });
  const saute = tache("images", "skipped");
  const enCours = resumer(f, null, { status: "in_progress" }, [PLAN, saute, tache("voix / plan", "success"), { name: "voix / Video 001-entree", status: "in_progress", conclusion: null }], []);
  assert.deepEqual(enCours.etapes.map((e) => e.etat), ["ok", "ok", "ok", "ok", "encours", "attente", "attente"]);
  const absente = resumer(f, null, fini("failure"), [PLAN, saute, tache("voix / plan", "failure")], []);
  assert.deepEqual([absente.etat, absente.etapes[3].etat], ["echec", "echec"]);
  assert.match(absente.erreur, /image manque/);
});

/* Parcours complets avec un faux GitHub. */

function fauxGithub({ mode = "images", plus = {}, pieces, taches, conclusion }) {
  const etat = { fiche: fiche({ mode, ...plus }), pieces: [...pieces], texte: SCENARIO, lancements: [] };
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
const TOUTES = [piece(8, "001-entree"), piece(9, "002-pause")];
const arrivee = (nom, taille = 5) => ({ id: 20 + taille, name: nom, state: "uploaded", size: taille });
const demande = (texte, plus) => ({ projet: "ads", texte, langue: "fr", format: "9:16", ...plus });
const AVEC = SCENARIO.replace("visuel: Il entre", "image: 001-entree.png\nvisuel: Il entre").replace("visuel: Il boit", "image: 002-pause.png\nvisuel: Il boit");
const FICHIERS = [{ piece: "001", nom: "001-entree.png", taille: 5 }, { piece: "002", nom: "002-pause.png", taille: 5 }];
const COMPLET = { mode: "complet", images_mega: "fournies", dossier: true, fichiers: FICHIERS };

test("anciennes images : lancer les vidéos les garde toutes", async () => {
  const etat = fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  assert.equal((await appeler("POST", "/depots/5/animer", {}, cookie)).status, 200);
  assert.deepEqual([etat.lancements[0].scene_id, etat.lancements[0].stop_after_stage, etat.fiche.mode, etat.pieces.length], ["aucune", "fin", "videos", 2]);
});

test("les images demandent une connexion", async () => {
  fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  assert.equal((await appeler("GET", "/depots/5/images/001-entree")).status, 401);
  assert.equal((await appeler("GET", "/depots/5/images/001-entree", null, cookie)).headers.get("Content-Type"), "image/jpeg");
  assert.equal((await appeler("GET", "/depots/5/images/009-absente", null, cookie)).status, 404);
});

test("un nouveau projet demande une image par scène, puis part vers MEGA", async () => {
  const etat = fauxGithub({ pieces: [], taches: [], conclusion: null });
  etat.texte = "";
  const fichiers = FICHIERS.map(({ nom, taille }) => ({ nom, taille }));
  assert.match((await (await appeler("POST", "/depots", demande(SCENARIO, { fichiers: [] }), cookie)).json()).erreur, /scènes 1, 2/);
  assert.equal((await appeler("POST", "/depots", demande(AVEC, { fichiers, langue: "ar" }), cookie)).status, 200);
  assert.deepEqual([etat.fiche.images_mega, etat.fiche.scenes, etat.fiche.langue], ["fournies", ["001-entree", "002-pause"], "ar"]);
  etat.pieces = [arrivee("001"), arrivee("002")];
  assert.equal((await appeler("POST", "/depots/5/lancer", { texte: AVEC }, cookie)).status, 200);
  assert.equal(etat.texte, AVEC);
  assert.deepEqual(etat.lancements, [{ projet: "ads", depot: "5" }]);
});

test("changer un texte relance sans copie et garde les aperçus", async () => {
  const etat = fauxGithub({ plus: COMPLET, pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  etat.texte = AVEC;
  assert.equal((await appeler("PUT", "/depots/5/scenario", demande(AVEC.replace("Il boit.", "Il sourit.")), cookie)).status, 200);
  assert.deepEqual([etat.lancements[0].start_from_stage, etat.lancements[0].scene_id, etat.pieces.length], ["plan", "fournies", 2]);
});

test("remplacer une image : seul le nouveau fichier part vers MEGA", async () => {
  const etat = fauxGithub({ plus: COMPLET, pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  etat.texte = AVEC;
  assert.equal((await appeler("POST", "/depots/5/ajouts", { fichiers: [{ nom: "001-entree.png", taille: 6 }] }, cookie)).status, 409);
  const { ajouts } = await (await appeler("POST", "/depots/5/ajouts", { fichiers: [{ nom: "002-pause-v2.png", taille: 6 }] }, cookie)).json();
  const nouveau = AVEC.replace("002-pause.png", "002-pause-v2.png");
  assert.equal((await appeler("PUT", "/depots/5/scenario", demande(nouveau), cookie)).status, 400);
  etat.pieces.push(arrivee(ajouts[0].piece, 6));
  assert.equal((await appeler("PUT", "/depots/5/scenario", demande(nouveau), cookie)).status, 200);
  assert.deepEqual(etat.lancements, [{ projet: "ads", depot: "5" }]);
  assert.deepEqual([etat.fiche.superviseur, etat.fiche.ajouts.length, etat.pieces.map((x) => x.id)], [undefined, 1, [8, 26]]);
  assert.equal((await appeler("DELETE", "/depots/5", null, cookie)).status, 409);
});

test("ancien projet : les images déjà faites suffisent, le format ne change pas sans nouvelles images", async () => {
  const etat = fauxGithub({ pieces: TOUTES, taches: IMAGES_OK, conclusion: "success" });
  assert.equal((await appeler("PUT", "/depots/5/scenario", demande(SCENARIO, { format: "16:9" }), cookie)).status, 400);
  assert.equal((await appeler("PUT", "/depots/5/scenario", demande(SCENARIO.replace("Une pause.", "Je bois.")), cookie)).status, 200);
  assert.deepEqual([etat.lancements[0].scene_id, etat.pieces.length], ["aucune", 2]);
});

test("un texte différent n'est jamais remplacé sans accord", async () => {
  const etat = fauxGithub({ pieces: [], taches: [], conclusion: null });
  const corps = demande(AVEC, { fichiers: FICHIERS.map(({ nom, taille }) => ({ nom, taille })) });
  assert.equal((await appeler("POST", "/depots", corps, cookie)).status, 409);
  assert.equal(etat.texte, SCENARIO);
});
