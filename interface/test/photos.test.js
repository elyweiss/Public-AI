import test from "node:test";
import assert from "node:assert/strict";
import { ajouterPhoto, lireScenario, modelesScene, nomLibre, retirerPhoto, verifierDepot } from "../public/regles.js";

const SCENES = "## 01 - phare\nvisuel: Un phare.\nvoix: La mer.\n\n## 02 - port\nvisuel: Un port.\nvoix: Le calme.\n";
const depot = (texte, noms) => verifierDepot({ projet: "essai", texte, langue: "fr", format: "9:16", fichiers: noms.map((nom) => ({ nom, taille: 1 })) });

test("aucune photo : les images viennent du texte seul", () => {
  assert.deepEqual(depot(SCENES, []), []);
  assert.deepEqual(depot(`langue: fr\n\n${SCENES}`, []), []);
});

test("une seule photo, ou plusieurs modèles", () => {
  assert.deepEqual(depot(`produit: velo.png\n\n${SCENES}`, ["velo.png"]), []);
  assert.deepEqual(depot(`references: a.png, b.jpg, c.webp\n\n${SCENES}`, ["a.png", "b.jpg", "c.webp"]), []);
  assert.match(depot(`references: a.png, b.jpg\n\n${SCENES}`, ["a.png"])[0], /b\.jpg/);
  assert.match(depot(`avatar: z.png\nreferences: a.png, b.png, c.png, d.png\n\n${SCENES}`, ["a.png", "b.png", "c.png", "d.png", "z.png"])[0], /4 au plus/);
});

test("une scène choisit ses propres modèles", () => {
  const meta = { avatar: "ressources/h.png", produit: "s.png", references: "x.png, S.png" };
  assert.deepEqual(modelesScene(meta, ""), { avatar: "h.png", produit: "s.png", modele1: "x.png" });
  assert.deepEqual(modelesScene(meta, "s.png, y.png"), { produit: "s.png", modele1: "y.png" });
  assert.deepEqual(modelesScene(meta, "aucune"), {});
});

test("une photo par scène", () => {
  const t = ajouterPhoto(ajouterPhoto(SCENES, 1, "un.jpg"), 2, "deux.jpg");
  assert.deepEqual(lireScenario(t).scenes.map((s) => s.image), ["un.jpg", "deux.jpg"]);
  assert.deepEqual(depot(t, ["un.jpg", "deux.jpg"]), []);
  assert.equal(retirerPhoto(retirerPhoto(t, "un.jpg"), "deux.jpg"), SCENES);
});

test("ajoute puis retire des modèles sans toucher au reste", () => {
  let t = ajouterPhoto(`projet: essai\nlangue: fr\n\n${SCENES}`, "modele", "a.png");
  t = ajouterPhoto(t, "modele", "b.png");
  t = ajouterPhoto(t, "avatar", "h.png");
  assert.deepEqual(lireScenario(t).scenes[0].modeles, { avatar: "h.png", modele1: "a.png", modele2: "b.png" });
  assert.deepEqual(lireScenario(t).erreurs, []);
  for (const n of ["a.png", "b.png", "h.png"]) t = retirerPhoto(t, n);
  assert.equal(t, `projet: essai\nlangue: fr\n\n${SCENES}`);
  assert.equal(lireScenario(ajouterPhoto(SCENES, "modele", "a.png")).scenes[1].modeles.modele1, "a.png");
});

test("noms de photos sans virgule ni doublon", () => {
  assert.equal(nomLibre("IMG 01, été.JPG", []), "IMG-01-ete.jpg");
  assert.equal(nomLibre("a.png", ["A.jpg"]), "a-2.png");
});
