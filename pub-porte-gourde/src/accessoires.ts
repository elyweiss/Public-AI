/** Accessoires : gourde et téléphone du début, sangle portée. La sacoche, elle, vient des vraies photos (produit.ts). Unités : centimètres, mises à l'échelle par ECH. */
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type {Corps, V} from './avatar/corps';
import {toile} from './outils';
export const ECH = 0.019;
type M = THREE.Material;
const phy = (color: number, roughness: number, o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({color, roughness, ...o});
const trame = (rx: number, ry: number) => { const t = toile(64, 64, (g) => { g.fillStyle = '#777'; g.fillRect(0, 0, 64, 64); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { g.fillStyle = (i + j) % 2 ? '#aaa' : '#444'; g.fillRect(i * 8 + 1, j * 8 + 1, 6, 6); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
const ombre = <T extends THREE.Object3D>(o: T) => { o.traverse((m) => { m.castShadow = m.receiveShadow = true; }); return o; };
/** Sangle : un ruban le long de points, `l` donne le sens de la largeur. */
export const ruban = (pts: V[], w: number, l: V | V[], mat: M, ep = 0.18) => {
	const g = new THREE.BufferGeometry(); const m = new THREE.Mesh(g, mat); majRuban(m, pts, w, l, ep); m.frustumCulled = false; return ombre(m);
};
export const majRuban = (m: THREE.Mesh, pts: V[], w: number, l: V | V[], ep = 0.18) => {
	const n = pts.length, pos: number[] = [], idx: number[] = [], T = new THREE.Vector3(), L = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3();
	for (let i = 0; i < n; i++) { T.set(...pts[Math.min(n - 1, i + 1)]).sub(P.set(...pts[Math.max(0, i - 1)])).normalize(); L.set(...((Array.isArray(l[0]) ? (l as V[])[i] : l) as V)).normalize(); N.crossVectors(T, L).normalize(); L.crossVectors(N, T).normalize(); for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { P.set(...pts[i]).addScaledVector(L, (a * w) / 2).addScaledVector(N, (b * ep) / 2); pos.push(P.x, P.y, P.z); } }
	for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4); idx.push(a, b, a + 4, b, b + 4, a + 4); }
	idx.push(0, 2, 1, 0, 3, 2, n * 4 - 4, n * 4 - 3, n * 4 - 2, n * 4 - 4, n * 4 - 2, n * 4 - 1);
	const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const f = g.toNonIndexed(); f.computeVertexNormals(); m.geometry.dispose(); m.geometry = f;
};
export const courbe = (pts: V[], n = 40): V[] => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))).getPoints(n).map((p) => p.toArray() as V);
export const gourde = () => {
	const g = new THREE.Group(), creme = phy(0xece4d2, 0.42, {clearcoat: 0.3}), acier = phy(0xc9ccd2, 0.25, {metalness: 0.9}), blanc = phy(0xf6f6f4, 0.3, {clearcoat: 0.6}), gris = phy(0x6d6e74, 0.7);
	const lathe = (p: [number, number][], m: M) => { const q = new THREE.Mesh(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 64), m); g.add(q); return q; };
	lathe([[0, 0], [3.9, 0], [4.2, 0.4], [4.3, 9], [5, 11], [5.05, 25.5]], creme); lathe([[5.08, 25.4], [5.12, 26.6], [5.0, 26.7]], acier); lathe([[4.9, 26.6], [5.25, 26.8], [5.3, 28.9], [5.0, 29.2], [4.7, 28.6], [0, 28.5]], blanc);
	const pa = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 9, 20), phy(0xf4d8d2, 0.25, {clearcoat: 0.8})); pa.position.set(1.2, 31.5, -0.6); pa.rotation.z = 0.14; g.add(pa);
	const an = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[-4.6, 25.2, 0], [-8.2, 25.3, 0], [-9.8, 23.8, 0], [-9.6, 18, 0], [-9.0, 13.2, 0], [-7.6, 12, 0], [-4.4, 12.1, 0]] as V[]).map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.35), 70, 0.95, 16), creme); an.scale.z = 1.25; g.add(an);
	const pr = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 6, 8, 20), gris); pr.position.set(-10.15, 20.4, 0); pr.rotation.z = -0.05; pr.scale.z = 1.35; g.add(pr); return ombre(g);
};
export const telephone = () => {
	const g = new THREE.Group(); g.add(new THREE.Mesh(new RoundedBoxGeometry(7.2, 15, 0.85, 4, 0.42), phy(0xe9ebf0, 0.3, {metalness: 0.3, clearcoat: 0.6})));
	const e = new THREE.Mesh(new RoundedBoxGeometry(6.7, 14.5, 0.1, 4, 0.05), new THREE.MeshBasicMaterial({map: toile(300, 640, (q) => { const d = q.createLinearGradient(0, 0, 300, 640); d.addColorStop(0, '#3b6cff'); d.addColorStop(1, '#a24bd8'); q.fillStyle = d; q.fillRect(0, 0, 300, 640); q.fillStyle = '#fff'; q.font = '700 76px Poppins'; q.textAlign = 'center'; q.fillText('18:30', 150, 170); q.globalAlpha = 0.75; for (let i = 0; i < 2; i++) { q.beginPath(); q.roundRect(28, 380 + i * 100, 244, 78, 20); q.fill(); } }), color: 0xd0d0d0})); e.position.z = 0.42; g.add(e); return ombre(g);
};

/** Bandoulière autour du buste : une boucle plaquée sur la peau, de l'épaule droite à la hanche gauche. */
export const bandouliere = (m: THREE.Mesh, c: Corps, haut: V, bas: V) => {
	const C = new THREE.Vector3(...haut).add(new THREE.Vector3(...bas)).multiplyScalar(0.5), A = new THREE.Vector3(...haut).sub(new THREE.Vector3(...bas)).normalize(), Z = new THREE.Vector3(0, 0, 1), N = new THREE.Vector3().crossVectors(A, Z).normalize(), n = 72, pos: number[] = [], idx: number[] = [], K = 4;
	for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, d = A.clone().multiplyScalar(Math.cos(t)).addScaledVector(Z, Math.sin(t)); for (let k = 0; k <= K; k++) { const o = C.clone().addScaledVector(N, (k / K - 0.5) * 0.062); let q = 0.75; for (let j = 0; j < 60; j++) { const e = c.tronc(o.x + d.x * q, o.y + d.y * q, o.z + d.z * q) - 0.024; if (e < 0.0006 || q < 0.02) break; q -= e * 0.9; } pos.push(o.x + d.x * q, o.y + d.y * q, o.z + d.z * q); } }
	for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k, b = a + K + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
	const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); m.geometry.dispose(); m.geometry = g; m.frustumCulled = false;
};
