import test from "node:test";
import assert from "node:assert/strict";
import { resumer } from "../src/suivi.js";

const tache = (name, status, conclusion = null) => ({ name, status, conclusion });
const fiche = { scenario: true, copie: 1, superviseur: 2 };
const etats = (r) => r.etapes.map((e) => e.etat);

test("copie en cours puis en échec", () => {
  const f = { scenario: true, copie: 1 };
  assert.equal(resumer(f, { status: "in_progress" }, null, []).etat, "copie");
  const r = resumer({ ...f, erreur: "MEGA plein" }, { status: "completed", conclusion: "failure" }, null, []);
  assert.deepEqual([r.etat, r.relance, r.erreur], ["echec", true, "MEGA plein"]);
});

test("stage 2 en cours, avec le compte des vidéos", () => {
  const r = resumer(fiche, null, { status: "in_progress" }, [
    tache("plan / split-scenario", "completed", "success"), tache("images / generate-images", "completed", "success"),
    tache("voix / voix", "completed", "success"), tache("voix / Video 001-a", "completed", "success"), tache("voix / Video 002-b", "in_progress"),
  ]);
  assert.deepEqual(etats(r), ["ok", "ok", "ok", "ok", "encours", "attente", "attente"]);
  assert.equal(r.etapes[4].detail, "1 vidéo sur 2");
});

test("échec au stage 1 : la suite n'est pas lancée", () => {
  const r = resumer(fiche, null, { status: "completed", conclusion: "failure" }, [
    tache("plan / split-scenario", "completed", "success"), tache("images / generate-images", "completed", "failure"),
    tache("voix", "completed", "skipped"), tache("montage", "completed", "skipped"), tache("render", "completed", "skipped"),
  ]);
  assert.equal(r.etat, "echec");
  assert.deepEqual(etats(r), ["ok", "ok", "ok", "echec", "saute", "saute", "saute"]);
});

test("tout est terminé", () => {
  const r = resumer(fiche, null, { status: "completed", conclusion: "success" },
    ["plan / a", "images / a", "voix / a", "montage / a", "render / a"].map((n) => tache(n, "completed", "success")));
  assert.equal(r.etat, "fini");
  assert.ok(etats(r).every((e) => e === "ok"));
});
