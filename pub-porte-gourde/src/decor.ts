/** Décors : bureau, cuisine et salon de travail, le soir. Tout est modélisé ici, sans image extérieure. */
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {alea, toile} from './outils';
import type {Corps, Pose} from './avatar/corps';
type Mat = THREE.Material;
export type Lieu = {s: THREE.Scene; cle: THREE.SpotLight; env?: number; bouge: (t: number, pose: Pose, corps: Corps) => void; table?: {y: number; z: [number, number]; x: number}; boites: [[number, number, number], [number, number, number]][]};
export const std = (color: number | string, roughness = 0.6, metalness = 0, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({color, roughness, metalness, ...o});
export const lum = (color: number | string, i: number) => new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(i)});
export const CYAN = 0xffa800, CHAUD = 0xffb066;

export const bois = (a: string, b: string, n: number, planches: number, rx = 1, ry = 1) => {
	const t = toile(1024, 1024, (g) => {
		const r = alea(n); g.fillStyle = a; g.fillRect(0, 0, 1024, 1024); const h = 1024 / planches;
		for (let p = 0; p < planches; p++) {
			g.save(); g.beginPath(); g.rect(0, p * h, 1024, h); g.clip(); g.globalAlpha = 0.25 * r(); g.fillStyle = b; g.fillRect(0, p * h, 1024, h);
			for (let i = 0; i < 420 / planches + 20; i++) { g.globalAlpha = 0.05 + 0.16 * r(); g.strokeStyle = r() > 0.35 ? b : '#c98f5c'; g.lineWidth = 0.6 + 2.4 * r(); const y = p * h + r() * h, q = (r() - 0.5) * 24; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(340, y + q, 680, y - q, 1024, y); g.stroke(); }
			g.restore(); if (planches > 1) { g.globalAlpha = 0.8; g.fillStyle = '#0a0605'; g.fillRect(0, p * h, 1024, 3); g.fillRect(((p * 397) % 900) + 60, p * h, 3, h); }
		}
	}); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t;
};
export const halo = toile(256, 256, (g) => { const q = g.createRadialGradient(128, 128, 0, 128, 128, 128); for (let i = 0; i <= 10; i++) q.addColorStop(i / 10, `rgba(255,255,255,${Math.pow(1 - i / 10, 2.2)})`); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
export const bande = toile(8, 256, (g) => { for (let y = 0; y < 256; y++) { g.fillStyle = `rgba(255,255,255,${Math.pow(1 - Math.abs(y - 128) / 128, 2.6)})`; g.fillRect(0, y, 8, 1); } });

export class Piece {
	s = new THREE.Scene(); boites: Lieu['boites'] = [];
	add<T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, ry = 0) { o.position.set(x, y, z); o.rotation.y = ry; o.traverse((m) => { if ((m as THREE.Mesh).isMesh && !((m as THREE.Mesh).material as Mat).transparent) m.castShadow = m.receiveShadow = true; }); this.s.add(o); return o; }
	bloc(w: number, h: number, d: number, m: Mat, x: number, y: number, z: number, r = 0.012, ry = 0) { return this.add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m), x, y, z, ry); }
	cyl(a: number, b: number, h: number, m: Mat, x: number, y: number, z: number, n = 40) { return this.add(new THREE.Mesh(new THREE.CylinderGeometry(a, b, h, n), m), x, y, z); }
	lueur(c: number | string, i: number, x: number, y: number, z: number, w: number, h: number, tex = halo, rx = 0) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({map: tex, color: new THREE.Color(c).multiplyScalar(i), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})); m.position.set(x, y, z); m.rotation.x = rx; this.s.add(m); return m; }
	piece(mur: number, zf: number, sol: THREE.Texture, plinthe = 0.16) {
		const M = std(mur, 0.92); const f = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), M); this.add(f, 0, 3, zf); f.castShadow = false;
		const s = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), std(0xffffff, 0.66, 0, {map: sol})); s.rotation.x = -Math.PI / 2; s.receiveShadow = true; s.position.z = 1; this.s.add(s);
		this.bloc(14, 0.03, 0.03, lum(CYAN, 5), 0, plinthe, zf + 0.03);
		this.lueur(CYAN, 0.75, 0, plinthe, zf + 0.012, 14, 1.3, bande); this.lueur(CYAN, 0.5, 0, 0.004, zf + 0.35, 14, 1.5, bande, -Math.PI / 2);
	}
	lampe(c: number, i: number, x: number, y: number, z: number, d = 6) { const l = new THREE.PointLight(c, i, d, 1.8); l.position.set(x, y, z); this.s.add(l); return l; }
	base(cle: [number, number, number, number, number], cible: [number, number, number], contre: [number, number, number, number, number]) {
		this.s.add(new THREE.HemisphereLight(0xc4c8d4, 0x453a38, 0.85));
		const k = new THREE.SpotLight(cle[3], cle[4], 14, 0.62, 0.9, 1.6); k.position.set(cle[0], cle[1], cle[2]); k.target.position.set(...cible); k.castShadow = true; k.shadow.mapSize.set(1536, 1536); k.shadow.radius = 9; k.shadow.bias = -0.0008; k.shadow.normalBias = 0.02; k.shadow.camera.near = 1; k.shadow.camera.far = 9; this.s.add(k, k.target);
		const r = new THREE.SpotLight(contre[3], contre[4], 12, 0.7, 0.9, 1.6); r.position.set(contre[0], contre[1], contre[2]); r.target.position.set(...cible); this.s.add(r, r.target); return k;
	}
	plante(x: number, y: number, z: number, e: number, n: number, graine: number, pot = 0x1b1d22) {
		const g = new THREE.PlaneGeometry(0.17, 1, 6, 14), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 0.5, u = p.getX(i); const w = Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.93 + 0.05)), 0.8); p.setXYZ(i, u * w, v * (1 - 0.28 * v), 0.55 * v * v + Math.abs(u) * w * 0.7); } g.computeVertexNormals();
		const r = alea(graine), m = new THREE.InstancedMesh(g, std(0xffffff, 0.5, 0, {side: THREE.DoubleSide}), n), M = new THREE.Matrix4(), c = new THREE.Color();
		for (let i = 0; i < n; i++) { const q = i / n, s = e * (0.65 + 0.5 * r()); M.compose(new THREE.Vector3(0, 0.05 * e, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1 + 0.95 * q, i * 2.4 + r(), 0, 'YXZ')), new THREE.Vector3(s, s, s)); m.setMatrixAt(i, M); m.setColorAt(i, c.setHSL(0.3 + 0.06 * r(), 0.42, 0.13 + 0.12 * r())); }
		this.add(m, x, y, z); if (e > 0.4) this.cyl(0.19 * e, 0.14 * e, 0.36 * e, std(pot, 0.5), x, y - 0.1 * e, z); else this.cyl(0.24 * e, 0.2 * e, 0.42 * e, std(pot, 0.5), x, y - 0.12 * e, z);
	}
	liane(x: number, y: number, z: number, n: number, graine: number) {
		const g = new THREE.CircleGeometry(0.055, 10); g.scale(0.75, 1.15, 1); g.translate(0, -0.06, 0); const r = alea(graine), m = new THREE.InstancedMesh(g, std(0xffffff, 0.55, 0, {side: THREE.DoubleSide}), n), M = new THREE.Matrix4(), c = new THREE.Color();
		for (let i = 0; i < n; i++) { const b = i % 7, q = r(); M.compose(new THREE.Vector3((b - 3) * 0.075 + (r() - 0.5) * 0.05, -q * (0.5 + 0.55 * ((b * 37) % 10) / 10), (r() - 0.5) * 0.14), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 1.2, (r() - 0.5) * 2.4, (r() - 0.5) * 1.3)), new THREE.Vector3(1, 1, 1).multiplyScalar(0.7 + 0.7 * r())); m.setMatrixAt(i, M); m.setColorAt(i, c.setHSL(0.27 + 0.06 * r(), 0.45, 0.14 + 0.14 * r())); } this.add(m, x, y, z); this.bloc(0.62, 0.16, 0.2, std(0x1d1f25, 0.6), x, y + 0.05, z);
	}
	livres(x0: number, x1: number, y: number, z: number, graine: number) { const r = alea(graine), P = [0x6d3a2c, 0x24344f, 0x8b6b3e, 0x3d4a3a, 0x522430, 0xa08a6c, 0x2b2b33]; for (let x = x0; x < x1 - 0.05;) { const w = 0.035 + 0.035 * r(), h = 0.24 + 0.1 * r(); if (r() > 0.1) { const b = this.bloc(w * 0.94, h, 0.18, std(P[Math.floor(r() * 7)], 0.75), x + w / 2, y + h / 2, z, 0.006); if (r() > 0.88) b.rotation.z = 0.14; } x += w; } }
	biblio(x: number, z: number, w: number, etages: number, graine: number, m: Mat) {
		const h = 0.46; for (const s of [-1, 1]) this.bloc(0.04, etages * h + 0.04, 0.3, m, x + (s * w) / 2, (etages * h) / 2, z); this.bloc(w, etages * h, 0.02, m, x, (etages * h) / 2, z - 0.14);
		for (let i = 0; i <= etages; i++) { this.bloc(w, 0.035, 0.3, m, x, i * h + 0.02, z); if (i < etages) { this.livres(x - w / 2 + 0.05, x + w / 2 - (i % 2 ? 0.1 : 0.34), i * h + 0.04, z, graine + i * 13); this.bloc(w - 0.08, 0.012, 0.012, lum(CHAUD, 3), x, i * h + h - 0.01, z + 0.11); this.lueur(CHAUD, 0.32, x, i * h + h * 0.6, z - 0.125, w * 1.1, h * 1.2); } }
	}
	cadre(x: number, y: number, z: number, w: number, h: number, dessin: (g: CanvasRenderingContext2D) => void) { this.bloc(w + 0.07, h + 0.07, 0.035, std(0x0c0d11, 0.4), x, y, z); const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std(0xffffff, 0.7, 0, {map: toile(600, Math.round((600 * h) / w), dessin)})); this.add(p, x, y, z + 0.02); p.castShadow = false; return p; }
	mug(x: number, y: number, z: number, c: number, ry = 0) { const g = new THREE.Group(), m = std(c, 0.32); const pts = [[0, 0], [0.058, 0], [0.064, 0.008], [0.066, 0.14], [0.062, 0.143], [0.058, 0.138], [0.056, 0.02], [0, 0.018]].map(([a, b]) => new THREE.Vector2(a, b)); g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 48), m)); const an = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.011, 12, 30), m); an.position.set(0.075, 0.072, 0); g.add(an); const cafe = new THREE.Mesh(new THREE.CircleGeometry(0.057, 30), std(0x1c0d06, 0.15)); cafe.rotation.x = -Math.PI / 2; cafe.position.y = 0.118; g.add(cafe); return this.add(g, x, y, z, ry); }
	stylos(x: number, y: number, z: number) { this.cyl(0.05, 0.045, 0.12, std(0x14161b, 0.4), x, y + 0.06, z); [[0.02, 0.1, 0xd23a32], [-0.02, -0.12, 0xe0c070], [0, 0.03, 0x2a6fb0], [0.015, -0.05, 0xd8d8d8]].forEach(([a, r, c], i) => { const p = this.cyl(0.007, 0.007, 0.2, std(c, 0.4), x + a, y + 0.14, z + (i - 1.5) * 0.014, 10); p.rotation.z = -r * 1.6; }); }
	ordi(x: number, y: number, z: number, ry: number, ecran = 1) {
		const g = new THREE.Group(), al = std(0x8d929b, 0.34, 0.7); const b = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.018, 0.42, 3, 0.008), al); b.position.y = 0.01; g.add(b);
		const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.2), std(0xffffff, 0.6, 0, {map: toile(540, 200, (q) => { q.fillStyle = '#24262b'; q.fillRect(0, 0, 540, 200); q.fillStyle = '#0d0e11'; for (let j = 0; j < 5; j++) for (let i = 0; i < 13; i++) q.fillRect(5 + i * 41, 5 + j * 39, 36, 33); })})); cl.rotation.set(-Math.PI / 2, 0, Math.PI); cl.position.set(0, 0.0205, -0.05); g.add(cl);
		const e = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.42, 0.014, 3, 0.006), al); c.position.y = 0.21; e.add(c);
		const im = new THREE.Mesh(new THREE.PlaneGeometry(0.585, 0.375), new THREE.MeshBasicMaterial({map: toile(780, 500, (q) => { q.fillStyle = '#f3f6fb'; q.fillRect(0, 0, 780, 500); q.fillStyle = '#2f6df0'; q.fillRect(0, 0, 780, 54); q.fillStyle = '#c9d3e4'; for (let i = 0; i < 8; i++) q.fillRect(60, 100 + i * 45, 300 + ((i * 97) % 320), 18); }), color: new THREE.Color(ecran, ecran, ecran * 1.1)})); im.rotation.y = Math.PI; im.position.set(0, 0.212, -0.0085); e.add(im); e.position.set(0, 0.018, 0.205); e.rotation.x = 0.3; g.add(e); this.add(g, x, y, z, ry); return g;
	}
	lampeBureau(x: number, y: number, z: number, sens = 1) {
		const m = std(0x16181d, 0.35, 0.5); this.cyl(0.1, 0.11, 0.025, m, x, y + 0.012, z); const tige = (a: number[], b: number[], r: number) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 14), m); c.position.copy(A).add(B).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); c.castShadow = true; this.s.add(c); };
		tige([x, y, z], [x - 0.13 * sens, y + 0.42, z], 0.011); tige([x - 0.13 * sens, y + 0.42, z], [x + 0.16 * sens, y + 0.7, z], 0.011);
		const g = new THREE.Group(), ab = new THREE.Mesh(new THREE.LatheGeometry([[0.03, 0.1], [0.045, 0.09], [0.07, 0.04], [0.125, -0.06], [0.122, -0.06], [0.06, 0.04]].map(([a, b]) => new THREE.Vector2(a, b)), 40), std(0x16181d, 0.35, 0.5, {side: THREE.DoubleSide})); const d = new THREE.Mesh(new THREE.CircleGeometry(0.112, 32), lum(0xffd7a0, 6)); d.rotation.x = Math.PI / 2; d.position.y = -0.045; g.add(ab, d); g.rotation.z = 0.5 * sens; this.add(g, x + 0.2 * sens, y + 0.67, z); g.rotation.z = 0.5 * sens;
		this.lampe(CHAUD, 0.5, x + 0.3 * sens, y + 0.45, z + 0.06, 3.5); this.lueur(CHAUD, 0.55, x + 0.27 * sens, y + 0.55, z + 0.12, 0.9, 0.9);
	}
	abatjour(x: number, y: number, z: number, e = 1, pied = 0x3a2b22) { this.cyl(0.035 * e, 0.06 * e, 0.2 * e, std(pied, 0.4), x, y + 0.1 * e, z); this.cyl(0.13 * e, 0.17 * e, 0.27 * e, lum(0xffc98c, 2.1), x, y + 0.34 * e, z).castShadow = false; this.lueur(CHAUD, 0.6, x, y + 0.34 * e, z + 0.2, 1.5 * e, 1.5 * e); }
	chaise(z: number, m: Mat, y = 0.45) { this.bloc(0.62, 0.09, 0.56, m, 0, y - 0.045, z + 0.02, 0.04); const d = this.bloc(0.62, 0.74, 0.08, m, 0, y + 0.52, z - 0.31, 0.04); d.rotation.x = -0.1; const f = std(0x15161a, 0.35, 0.6); this.cyl(0.03, 0.03, 0.3, f, 0, y - 0.22, z); for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3, b = this.bloc(0.3, 0.03, 0.045, f, Math.cos(a) * 0.15, 0.08, z + Math.sin(a) * 0.15, 0.01, -a); void b; const r = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), f); this.add(r, Math.cos(a) * 0.3, 0.035, z + Math.sin(a) * 0.3); } }
	table(w: number, z0: number, z1: number, y: number, tex: THREE.Texture, pieds: 'plein' | 'fins') {
		const m = std(0xffffff, 0.36, 0, {map: tex}), zc = (z0 + z1) / 2, d = z1 - z0; this.bloc(w, 0.06, d, m, 0, y - 0.03, zc, 0.014); this.boites.push([[0, y - 0.03, zc], [w / 2, 0.03, d / 2]]);
		for (const s of [-1, 1]) { if (pieds === 'plein') this.bloc(0.07, y - 0.06, d - 0.08, m, s * (w / 2 - 0.08), (y - 0.06) / 2, zc); else for (const q of [z0 + 0.07, z1 - 0.07]) this.bloc(0.075, y - 0.06, 0.075, m, s * (w / 2 - 0.09), (y - 0.06) / 2, q); }
	}
}
