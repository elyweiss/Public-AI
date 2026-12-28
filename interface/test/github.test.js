import test from "node:test";
import assert from "node:assert/strict";
import { lireFiche } from "../src/github.js";

const body = JSON.stringify({ version: 1, projet: "ads-bag", fichiers: [] });

test("reconnaît un dépôt même quand GitHub a remplacé sa balise", () => {
  assert.equal(lireFiche({ id: 7, draft: true, tag_name: "untagged-a971f9", body, assets: [] }).fiche.projet, "ads-bag");
});

test("ignore les autres releases", () => {
  assert.equal(lireFiche({ id: 7, draft: false, tag_name: "v1", body, assets: [] }), null);
  assert.equal(lireFiche({ id: 7, draft: true, tag_name: "v1", body: "Notes", assets: [] }), null);
  assert.equal(lireFiche(null), null);
});
