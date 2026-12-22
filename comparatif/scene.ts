import * as THREE from 'three';
import {E, H, W, at, clamp, lerp, piste} from './base';
import {NUIT, PAN, STU, type Donnees, type Plan} from './types';

export const XP = -1.35, XU = 1.35, HP = 0.42, SO = 0.8, PAS = 14, LONG = 26;

/** Scène affichée à l'instant t (elle change au milieu de chaque passage). */
export const indexe = (d: Donnees, t: number) => { let k = 0; while (k + 1 < d.plans.length && t >= d.plans[k + 1].sw) k++; return k; };

// ---------- panneaux de couleur : couture et place des deux noms
export type Pose = {s: number; ya: number; sa: number; yb: number; sb: number};
export const POSES: Record<string, Pose> = {
	'': {s: 965, ya: 690, sa: 2.3, yb: 1255, sb: 2.3}, a: {s: 1360, ya: 700, sa: 3.0, yb: 1540, sb: 1.15},
	b: {s: 560, ya: 452, sa: 0.95, yb: 800, sb: 3.0}, fin: {s: 965, ya: 655, sa: 2.25, yb: 1275, sb: 2.25},
};
export const poseA = (d: Donnees, t: number): Pose => {
	const ev: [number, Pose, number][] = [];
	d.plans.forEach((p) => {
		if (!PAN.has(p.type)) return;
		if (p.tr !== 'suite') ev.push([p.a - 0.02, POSES[''], 0.01]);
		if (p.type === 'verdict') { if (p.tr === 'suite' && (p.t as number) - p.a > 1.1) ev.push([p.a, POSES[''], 0.7]); ev.push([p.t as number, POSES[p.qui], 0.8]); }
		else if (p.type === 'face') (p.suite ?? []).forEach(([u, e], i) => ev.push([u, POSES[e], p.tr === 'volet' && !i ? 0.5 : 0.8]));
		else if (p.type === 'question') ev.push([p.sw - 0.02, POSES.fin, 0.8]);
	});
	const f = (k: keyof Pose) => piste(t, POSES[''][k], ...ev.map(([a, o, du]) => [a, du, o[k]] as [number, number, number]));
	return {s: f('s'), ya: f('ya'), sa: f('sa'), yb: f('yb'), sb: f('sb')};
};

// ---------- caméras : fonctions pures, aussi utilisées par les étiquettes
const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 100), camN = new THREE.PerspectiveCamera(50, W / H, 0.1, 200);
export const poseCam = (d: Donnees, t: number) => {
	const k = indexe(d, t), p = d.plans[k], suiv = d.plans[k + 1];
	let v = [0, 2.72, 23.1, 2.72];
	if (STU.has(p.type)) {
		let k0 = k; while (k0 > 0 && STU.has(d.plans[k0 - 1].type)) k0--;
		const e = d.plans[k0].tr === 'ouvre' ? at(t, d.plans[k0].sw, 0.9, E.pose) : 1, u = t - d.plans[k0].sw;
		v = [0, 2.72, 23.1, 2.72].map((q, i) => lerp(q, [-0.95 * Math.cos(u * 0.42), 5.0 - 0.8 * Math.sin(u * 0.3), 25.3, 3.2][i], e));
		if (suiv?.tr === 'file') { const q = at(t, suiv.a, 0.42, E.part); v[1] = lerp(v[1], -9, q); v[3] = lerp(v[3], -10, q); }
	}
	cam.position.set(v[0], v[1], v[2]); cam.lookAt(0, v[3], 0); cam.updateMatrixWorld(); return cam;
};
/** Position des deux boules (axe z, elles s'éloignent). */
export const boules = (p: Plan, t: number): [number, number] => {
	if (p.type === 'duree') {
		const [va, vb] = p.vals as number[], m = Math.max(va, vb), t1 = p.t1 as number, t2 = p.t2 as number, lent = Math.min(va, vb) / m;
		const x = t < t1 ? at(t, p.sw, t1 - p.sw, (q) => 1 - Math.pow(1 - q, 1.35)) * lent : lerp(lent, 1, at(t, t1, Math.max(0.01, t2 - t1), E.pose));
		return [va, vb].map((v) => -LONG * Math.min(v / m, t1 === t2 && t >= t1 ? v / m : x)) as [number, number];
	}
	const c = p.choc as number, i = p.qui === 'a' ? 0 : 1, a = at(t, p.sw - 0.1, c - p.sw + 0.1, (x) => x * (1 + 0.25 * (x - 1)));
	const lim = lerp(4, -PAS + 0.95, a) + (t > c ? 0.9 * Math.exp(-(t - c) * 4) * Math.abs(Math.sin((t - c) * 7)) : 0);
	const v = p.libre ? Math.max(0, t - p.libre - 0.12) : 0;
	const lib = lerp(4, -PAS + 1.05, at(t, p.sw - 0.1, c - p.sw + 0.7, (x) => 1 - Math.pow(1 - x, 1.7))) + (v > 0 ? 0.5 * Math.sin(Math.min(1, v / 0.18) * Math.PI) - 62 * Math.min(v, 1.1) * v : 0);
	return i ? [lib, lim] : [lim, lib];
};
export const poseCamN = (p: Plan, t: number) => {
	const [za, zb] = boules(p, t), arr = at(t, p.sw - 0.05, 0.6);
	if (p.type === 'duree') {
		const z = Math.min(za, zb), haut = at(t, (p.t2 as number) + 0.12, 1.3, E.pose);
		camN.fov = 50; camN.position.set(0, lerp(3.7 + (1 - arr) * 14, 35, haut), lerp(z + 10.2, 5, haut)); camN.lookAt(0, lerp(1.5 + (1 - arr) * 5, 0, haut), lerp(z - 4, -LONG / 2 - 4, haut));
	} else {
		const i = p.qui === 'a' ? 0 : 1, zl = [za, zb][i], zo = [za, zb][1 - i], sens = i ? -1 : 1, seul = !p.libre, c = p.choc as number;
		const suit = p.libre ? at(t, p.libre + 0.05, 0.6) : 0, pres = at(t, c - 0.5, 1.4, E.pose) * (1 - suit);
		const zc = seul ? zl : lerp((za + zb) / 2, zo, suit), x0 = seul ? -1.1 * sens : 0, sec = t > c ? Math.exp(-(t - c) * 7) * Math.sin((t - c) * 60) * 0.12 : 0;
		camN.fov = lerp(50, 66, suit); camN.position.set(x0 + sens * lerp(-0.3 * pres, 0.7, suit) + sec, lerp(3.6, 2.3, suit) + (1 - arr) * 14, zc + lerp(lerp(10.2, 8.8, pres), 6.2, suit));
		camN.lookAt(x0 + sens * lerp(0, 1.0, suit), lerp(1.55, 1.2, suit) + (1 - arr) * 5, zc - 4);
	}
	camN.updateProjectionMatrix(); camN.updateMatrixWorld(); return camN;
};
export const proj = (c: THREE.Camera, x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(c); return {x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H}; };
export const estNuit = (p: Plan) => NUIT.has(p.type);
export {clamp};
