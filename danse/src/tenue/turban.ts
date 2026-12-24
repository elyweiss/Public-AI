/** Turban blanc : bandes de tissu enroulées autour de la tête, des joues et du menton, puis du cou. */
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const TAU = Math.PI * 2, ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Bande fermée : p(tour, travers) donne le point et l'épaisseur ajoutée ; travers va de -1 à 1. */
const bande = (p: (a: number, w: number, v: THREE.Vector3) => void, nA = 150, nW = 24) => {
	const pos = new Float32Array((nA + 1) * (nW + 1) * 3), ix: number[] = [], v = new THREE.Vector3();
	for (let i = 0; i <= nA; i++) for (let j = 0; j <= nW; j++) { p((i % nA) / nA * TAU, (j / nW) * 2 - 1, v); v.toArray(pos, (i * (nW + 1) + j) * 3); if (i < nA && j < nW) { const o = i * (nW + 1) + j; ix.push(o, o + nW + 1, o + 1, o + 1, o + nW + 1, o + nW + 2); } }
	const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
	const n = g.attributes.normal, k = nW + 1; for (let j = 0; j <= nW; j++) { const x = n.getX(j) + n.getX(nA * k + j), y = n.getY(j) + n.getY(nA * k + j), z = n.getZ(j) + n.getZ(nA * k + j), l = Math.hypot(x, y, z) || 1; n.setXYZ(j, x / l, y / l, z / l); n.setXYZ(nA * k + j, x / l, y / l, z / l); }
	return g;
};
/** Relief d'une bande : bombée, rentrée sur les bords, avec des plis fins qui se croisent. */
const relief = (a: number, w: number, k: number) => 0.024 * (1 - Math.abs(w) ** 3.2) - 0.012 * Math.abs(w) ** 6 + 0.0042 * Math.sin(w * 9 + 1.6 * Math.sin(a * 2 + k) + k) * (1 - w * w) + 0.0026 * Math.sin(w * 19 + 2.2 * Math.sin(a * 3 + k * 2)) * (1 - w * w) + 0.003 * Math.sin(a * 5 + k * 3);
export const tissuBlanc = (couleur = '#f3f2ef') => new THREE.MeshPhysicalMaterial({color: couleur, roughness: 0.86, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(couleur).lerp(new THREE.Color(0xffffff), 0.1), side: THREE.DoubleSide, specularIntensity: 0.25});

export const turbanTete = (m: THREE.Material) => {
	const l: THREE.BufferGeometry[] = [];
	// calotte : suit l'arrière et le dessus du crâne, sous les bandes
	const fond = new THREE.SphereGeometry(1, 80, 60), q = fond.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), ouvert = ss(0.05, 0.4, z) * (1 - ss(0.3, 0.5, y)), k = 1 - 0.3 * ouvert; q.setXYZ(i, x * 0.236 * k, y * (y > 0 ? 0.29 : 0.3) * k, z * 0.256 * k - 0.004); } fond.computeVertexNormals(); fond.deleteAttribute('uv'); l.push(fond);
	// joues et menton : l'ovale du visage reste ouvert
	const ovale = (g0: number, large: number, haut: number, k: number, gros = 1) => l.push(bande((a, w, v) => {
		const bas = Math.max(0, -Math.cos(a)), g = g0 + w * large * (1 - 0.15 * bas) + 0.03 * Math.sin(a + k), r = 1 + haut + relief(a, w, k) * 3.4 * gros, s = Math.sin(g);
		v.set(Math.sin(a) * s * 0.232 * r, Math.cos(a) * s * (0.29 + 0.012 * bas) * r - 0.01, (Math.cos(g) * 0.262 + 0.012 * bas) * r);
	}));
	ovale(1.72, 0.26, 0.02, 2.1); ovale(1.42, 0.24, 0.035, 4.2); ovale(1.13, 0.2, 0.03, 0.7); ovale(1.0, 0.13, 0.0, 5.1, 0.8);
	// couronne : tours presque horizontaux, un peu penchés, chacun recouvre le précédent
	const tour = (lat: number, pente: number, dir: number, large: number, haut: number, k: number) => l.push(bande((a, w, v) => {
		const b = lat + pente * Math.cos(a - dir) + w * large, r = 1 + haut + relief(a, w, k) * 3.2, c = Math.cos(b);
		v.set(Math.sin(a) * c * 0.247 * r, Math.sin(b) * 0.282 * r + 0.02, Math.cos(a) * c * 0.266 * r);
	}));
	tour(-0.2, 0.74, 0.1, 0.2, 0.02, 6.1); tour(0.0, 0.58, -0.22, 0.19, 0.05, 0.9); tour(0.2, 0.37, 0.18, 0.18, 0.07, 2.2);
	tour(1.12, 0.16, 0.5, 0.26, 0.0, 1.3); tour(0.9, 0.18, 2.6, 0.25, 0.05, 3.9); tour(0.72, 0.2, -0.7, 0.24, 0.085, 0.4); tour(0.5, 0.2, 2.2, 0.2, 0.09, 2.7); tour(0.5, 0.13, -2.6, 0.17, 0.12, 5.5); tour(0.46, 0.07, -0.9, 0.13, 0.1, 4.4);
	const g = mergeGeometries(l.map((x) => { x.deleteAttribute('uv'); return x; })), me = new THREE.Mesh(g, m); me.castShadow = me.receiveShadow = true; return me;
};
/** Tours de cou, dans le repère du buste (origine : milieu des épaules). */
export const turbanCou = (m: THREE.Material) => {
	const l = [[0.1, 0.128, 0.052, 0.018, 0.4, 1.1], [0.14, 0.122, 0.046, 0.024, 2.9, 3.4], [0.178, 0.112, 0.042, 0.02, -1.2, 5.2]].map(([y, r0, e, pente, dir, k]) => bande((a, w, v) => { const t = w * Math.PI * 0.62, r = r0 + Math.cos(t) * e * 0.72 + relief(a, w, k) * 0.45; v.set(Math.sin(a) * r, y + pente * Math.cos(a - dir) + Math.sin(t) * e, Math.cos(a) * r * 1.02 + 0.008); }, 180, 24));
	const me = new THREE.Mesh(mergeGeometries(l), m); me.castShadow = me.receiveShadow = true; return me;
};
