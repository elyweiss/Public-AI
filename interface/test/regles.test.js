import test from "node:test";
import assert from "node:assert/strict";
import { erreurNom, lireScenario, nettoyerNom, verifierDepot } from "../public/regles.js";

const SCENARIO = `projet: ads-bag
langue: fr
avatar: ressources/homme-face.png
produit: sacoche.jpeg
voix_ref: ressources/ma_voix.wav
format: 9:16

## 01 - entree-salle
visuel: Plan vertical 9:16. L'avatar entre.
voix: Bonjour : voici ma sacoche.

## 02 - gros-plan
image: detail.png
visuel: La caméra reste fixe.
voix: Elle se fixe.
`;
const base = { projet: "ads-bag", texte: SCENARIO, langue: "fr", format: "9:16" };
const photos = [{ nom: "homme-face.jpg", taille: 10 }, { nom: "sacoche.jpeg", taille: 10 }, { nom: "detail.png", taille: 10 }];

test("lit un scénario correct", () => {
  const s = lireScenario(SCENARIO);
  assert.deepEqual(s.erreurs, []);
  assert.deepEqual(s.alertes, []);
  assert.deepEqual(s.photos.map((p) => p.nom), ["homme-face.png", "sacoche.jpeg", "detail.png"]);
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

test("refuse une photo, une transcription ou un nom manquant", () => {
  assert.match(verifierDepot({ ...base, fichiers: photos.slice(1) })[0], /homme-face\.png/);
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
