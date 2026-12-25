// Calcule le mouvement des tissus pour toute la danse, puis le range par partie :
//   npx esbuild simuler.ts --bundle --platform=node --outfile=/tmp/simuler.cjs && node /tmp/simuler.cjs plan.json dossier
import fs from 'node:fs';
import path from 'node:path';
import {Garde} from './src/tenue/tissu';
import {type Plan, configurer, pose} from './src/tenue/mouvement';
const [fichier, dossier] = process.argv.slice(2), plan: Plan = JSON.parse(fs.readFileSync(fichier, 'utf8')); configurer(plan);
const FPS = 30, avant = 2.4, n = plan.images, P = plan.parties, g = new Garde(pose, -avant), total = (g.daraa.n + g.pan.n) * 3, t0 = Date.now(), dehors: number[] = [], borne = (k: number) => Math.floor((k * n) / P);
fs.mkdirSync(dossier, {recursive: true}); let partie = 0, b = new Int16Array(total * borne(1)), etire = 0;
for (let i = -Math.round(avant * FPS) + 1; i < n; i++) {
	g.image(FPS); if (i < 0) continue; if (!g.jambesDedans()) dehors.push(i);
	let k = (i - borne(partie)) * total; for (const t of [g.daraa, g.pan]) for (let j = 0; j < t.n * 3; j++) { const v = t.p[j]; if (!Number.isFinite(v)) throw new Error('le tissu a explosé, image ' + i); b[k++] = Math.max(-32767, Math.min(32767, Math.round(v * 12000))); }
	if (i % 15 === 0) { const d = g.daraa; let s = 0; for (let c = 0; c < d.cl.length; c++) { const A = d.ci[c * 2] * 3, B = d.ci[c * 2 + 1] * 3; s += Math.max(0, Math.hypot(d.p[A] - d.p[B], d.p[A + 1] - d.p[B + 1], d.p[A + 2] - d.p[B + 2]) / d.cl[c] - 1); } etire = Math.max(etire, s / d.cl.length); }
	if (i + 1 === borne(partie + 1)) { fs.writeFileSync(path.join(dossier, `tissu-${partie}.bin`), Buffer.from(b.buffer)); partie++; if (partie < P) b = new Int16Array(total * (borne(partie + 1) - borne(partie))); console.log(`partie ${partie} sur ${P}, ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
}
console.log(`${n} images, étirement moyen maximal ${(etire * 100).toFixed(1)} %, jambe hors de l'ourlet : ${dehors.length} images`);
if (etire > 0.25) throw new Error('le tissu est trop étiré');
