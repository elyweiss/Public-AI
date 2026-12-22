// Chute des billes dans les deux tubes, simulée une fois avant le rendu (60 images/s).
// node billes.mjs reglages.json : [{sortie, na, nb, r, ta, tb, coule, images}]
import R from '@dimforge/rapier3d-compat';
import fs from 'node:fs';

const log = console.log; console.log = () => {}; await R.init(); console.log = log;
const X = 1.35, RT = 1.0;
for (const o of JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))) {
	const w = new R.World({x: 0, y: -22, z: 0}); w.timestep = 1 / 120;
	let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
	w.createCollider(R.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0).setRestitution(0.35));
	for (const cx of [-X, X]) for (let i = 0; i < 36; i++) {
		const a = (i / 36) * Math.PI * 2;
		w.createCollider(R.ColliderDesc.cuboid(0.1, 8, 0.12).setTranslation(cx + Math.cos(a) * (RT + 0.1), 8, Math.sin(a) * (RT + 0.1)).setRotation({x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2)}).setFriction(0.2).setRestitution(0.3));
	}
	const max = Math.max(o.na, o.nb), all = [];
	for (const [cx, n, t0] of [[-X, o.na, o.ta], [X, o.nb, o.tb]]) for (let i = 0; i < n; i++) all.push({cx, t: t0 + (i / max) * o.coule, b: null});
	const N = all.length, out = new Int16Array(o.images * N * 3);
	for (let f = 0; f < o.images; f++) {
		for (let k = 0; k < 2; k++) {
			for (const q of all) if (!q.b && q.t <= f / 60 + k / 120) {
				const a = rnd() * 6.283, d = Math.sqrt(rnd()) * Math.max(0, 0.92 - o.r);
				q.b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(q.cx + Math.cos(a) * d, 5.35 + rnd() * 0.35, Math.sin(a) * d).setLinvel(0, -9, 0).setCcdEnabled(true));
				w.createCollider(R.ColliderDesc.ball(o.r).setRestitution(0.4).setFriction(0.25), q.b);
			}
			w.step();
		}
		all.forEach((q, i) => { const p = q.b ? q.b.translation() : {x: q.cx, y: 32, z: 0}; out.set([p.x, p.y, p.z].map((v) => Math.max(-32000, Math.min(32000, Math.round(v * 1000)))), (f * N + i) * 3); });
	}
	fs.writeFileSync(o.sortie, Buffer.from(out.buffer)); w.free();
}
