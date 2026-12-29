import test from "node:test";
import assert from "node:assert/strict";
import { ecrireChamp, erreurNom, lireScenario, nettoyerNom, repartir, reprendreImages, verifierDepot } from "../public/regles.js";

const SCENARIO = `projet: ads-bag
langue: fr
voix_ref: ressources/ma_voix.wav
format: 9:16

## 01 - entree-salle
image: ressources/entree.png
visuel: Plan vertical 9:16. L'avatar entre.
voix: Bonjour : voici ma sacoche.

## 02 - gros-plan
image: detail.png
visuel: La caméra reste fixe.
voix: Elle se fixe.
`;
const base = { projet: "ads-bag", texte: SCENARIO, langue: "fr", format: "9:16" };
const photos = [{ nom: "entree.jpg", taille: 10 }, { nom: "detail.png", taille: 10 }];

test("lit un scénario correct", () => {
  const s = lireScenario(SCENARIO);
  assert.deepEqual(s.erreurs, []);
  assert.deepEqual(s.alertes, []);
  assert.deepEqual(s.scenes.map((x) => x.image), ["entree.png", "detail.png"]);
  assert.equal(s.voix, "ma_voix.wav");
  assert.equal(s.format, "9:16");
  assert.equal(s.scenes[0].voix, "Bonjour : voici ma sacoche.");
});

test("signale ce que le stage 0 ignorerait", () => {
  assert.match(lireScenario("## 01 - Entrée\nvisuel: a\nvoix: b").erreurs[0], /titre de scène mal écrit/);
  assert.match(lireScenario("avatar: a.png\n## 01 - a\nvisuel: a\nvoix: b\n## 01 - b\nvisuel: a\nvoix: b").erreurs[0], /deux fois/);
  assert.match(lireScenario("avatar: a.png\n## 01 - a\nvisuel: a").erreurs[0], /voix/);
  assert.match(lireScenario("avatar: a.png\n## 01 - a\nvisuel: a\nsuite\nvoix: b").alertes[0], /Ligne 4/);
  assert.match(lireScenario("bonjour").erreurs[0], /Aucune scène/);
});

test("accepte un dépôt complet, même avec une autre extension de photo", () => {
  assert.deepEqual(verifierDepot({ ...base, fichiers: photos }), []);
});

test("refuse une image, une transcription ou un nom manquant", () => {
  assert.match(verifierDepot({ ...base, fichiers: photos.slice(1) })[0], /Image à choisir : scène 1/);
  const audio = { nom: "ma_voix.wav", taille: 5 };
  assert.match(verifierDepot({ ...base, fichiers: [...photos, audio] })[0], /Transcription manquante/);
  assert.deepEqual(verifierDepot({ ...base, fichiers: [...photos, audio, { nom: "ma_voix.txt", taille: 5 }] }), []);
  assert.match(verifierDepot({ ...base, fichiers: [...photos, { nom: "../x.png", taille: 5 }] })[0], /refusé/);
  assert.match(verifierDepot({ ...base, projet: "a b", fichiers: photos })[0], /nom/);
});

test("nettoie et protège les noms de projet", () => {
  assert.equal(nettoyerNom("  Ads bag été ! "), "Ads-bag-ete");
  assert.equal(erreurNom("ads-bag"), "");
  assert.match(erreurNom("voix"), /partagé/);
});

const SCENES = [{ ordre: 1, id: "arrivee", image: "" }, { ordre: 2, id: "exercice", image: "" }, { ordre: 3, id: "gourde", image: "" }];
const noms = ({ choix, restes }) => [Object.fromEntries(Object.entries(choix).map(([o, f]) => [o, f.name])), restes.map((f) => f.name)];
const images = (...liste) => liste.map((name) => ({ name }));

test("range les images par numéro, par nom, puis dans l'ordre", () => {
  assert.deepEqual(noms(repartir(images("003-x.png", "exercice.png", "001.jpg"), SCENES)), [{ 1: "001.jpg", 2: "exercice.png", 3: "003-x.png" }, []]);
  assert.deepEqual(noms(repartir(images("20261229_2.jpg", "20261229_1.jpg"), SCENES, [1])), [{ 2: "20261229_1.jpg", 3: "20261229_2.jpg" }, []]);
  assert.deepEqual(noms(repartir(images("a.png", "b.png"), SCENES, [1, 2])), [{ 3: "a.png" }, ["b.png"]]);
});

test("écrit l'image d'une scène et garde celles d'un ancien texte", () => {
  const sans = "projet: a\n\n## 01 - un\nvisuel: x\nvoix: y\n\n## 02 - deux\nvisuel: x\nvoix: y\n";
  const avec = ecrireChamp(ecrireChamp(sans, 1, "image", "un.png"), 2, "image", "deux.png");
  assert.deepEqual(lireScenario(avec).scenes.map((s) => s.image), ["un.png", "deux.png"]);
  const inverse = "## 01 - deux\nvisuel: x\nvoix: y\n\n## 02 - un\nvisuel: x\nvoix: y\n";
  assert.deepEqual(lireScenario(reprendreImages(avec, inverse)).scenes.map((s) => s.image), ["deux.png", "un.png"]);
  assert.equal(lireScenario(ecrireChamp(avec, null, "voix_ref", "v.wav")).voix, "v.wav");
});

test("une nouvelle voix doit être nommée quand une ancienne existe", () => {
  const f = [...photos, ...["voix_ref", "voix_ref-2"].flatMap((n) => [{ nom: `${n}.wav`, taille: 5 }, { nom: `${n}.txt`, taille: 5 }])];
  assert.match(verifierDepot({ ...base, fichiers: f })[0], /Plusieurs voix/);
  assert.deepEqual(verifierDepot({ ...base, langue: "ar", texte: ecrireChamp(SCENARIO, null, "voix_ref", "voix_ref-2.wav"), fichiers: f }), []);
});

test("une image déjà sur MEGA suffit, sans photo ni création", () => {
  const texte = "## 01 - un\nvisuel: x\nvoix: y\n\n## 02 - deux\nvisuel: x\nvoix: y\n";
  assert.match(verifierDepot({ ...base, texte, fichiers: [], gardees: [1] })[0], /scène 2\./);
  assert.deepEqual(verifierDepot({ ...base, texte, fichiers: [], gardees: [1, 2] }), []);
  assert.deepEqual(verifierDepot({ ...base, texte, fichiers: [], surMega: true }), []);
});
