// Fabrique un seul fichier à coller dans l'éditeur Cloudflare, sans passer par wrangler deploy.
// Usage : node outils/fichier-unique.mjs <sortie.js>
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const dossier = fileURLToPath(new URL("..", import.meta.url));
const lire = (nom) => readFileSync(`${dossier}${nom}`, "utf8");
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript" };

const pages = {};
for (const nom of readdirSync(`${dossier}public`)) {
  const type = TYPES[nom.split(".").pop()];
  if (type) pages[nom === "index.html" ? "/" : `/${nom}`] = { type: `${type}; charset=utf-8`, texte: lire(`public/${nom}`) };
}
const entetes = Object.fromEntries(lire("public/_headers").split("\n").filter((l) => /^\s+\S/.test(l)).map((l) => {
  const i = l.indexOf(":");
  return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
}));
const { vars } = JSON.parse(lire("wrangler.jsonc").replace(/^\s*\/\/.*$/gm, ""));

const entree = `
import serveur from "./src/index.js";
const PAGES = ${JSON.stringify(pages)};
const ENTETES = ${JSON.stringify(entetes)};
const REGLAGES = ${JSON.stringify(vars)};

const PAGE = { fetch(requete) {
  const page = PAGES[new URL(requete.url).pathname];
  if (!page) return new Response("Introuvable", { status: 404 });
  return new Response(page.texte, { headers: { ...ENTETES, "Content-Type": page.type, "Cache-Control": "no-cache" } });
} };

// Sans wrangler, pas de limite d'essais gérée par Cloudflare : on compte ici, par machine Cloudflare.
const essais = new Map();
const LIMITE_CONNEXION = { limit({ key }) {
  const minute = Math.floor(Date.now() / 60000);
  if (essais.size > 1000) essais.clear();
  const e = essais.get(key);
  const n = e && e.minute === minute ? e.n + 1 : 1;
  essais.set(key, { minute, n });
  return { success: n <= 5 };
} };

export default { fetch: (requete, env) => serveur.fetch(requete, { LIMITE_CONNEXION, ...REGLAGES, ...env, PAGE }) };
`;
const { outputFiles } = await build({
  stdin: { contents: entree, resolveDir: dossier }, bundle: true, format: "esm", target: "es2022", charset: "utf8", write: false,
});
writeFileSync(process.argv[2], outputFiles[0].contents);
