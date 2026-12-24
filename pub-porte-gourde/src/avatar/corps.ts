/**
 * Corps de l'avatar Yellosco : sweat à capuche, jogging, baskets. Même squelette et mêmes poses que le bonhomme.
 * Son corps est une surface continue (champ de distance) recalculée à chaque image :
 * les bras, les épaules et les doigts se fondent comme de la pâte à modeler, sans joint visible.
 */
import * as THREE from 'three';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const nor = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cro = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix3 = (a: V, b: V, p: number): V => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];

/** Main : poignet, direction des doigts, direction de la paume, pliure des 4 doigts (index en premier), pouce. */
export type Main = {p: V; f: V; n: V; c: [number, number, number, number]; pouce: V /* repère côté, doigts, paume */; coude: V; bout?: V /* direction du bout du pouce, même repère ; par défaut dans le prolongement */};
export type Pose = {
	hanche: V; buste: V /* milieu des épaules */; tourne: number /* rotation des épaules */;
	pieds: [V, V]; genoux: V; orteils?: [V, V];
	tete: V /* centre */; rot: V /* tangage, lacet, roulis */;
	d: Main; g: Main; // droite du bonhomme (à gauche à l'écran), gauche
};
export const mixMain = (a: Main, b: Main, p: number): Main => ({p: mix3(a.p, b.p, p), f: nor(mix3(a.f, b.f, p)), n: nor(mix3(a.n, b.n, p)), c: a.c.map((x, i) => x + (b.c[i] - x) * p) as Main['c'], pouce: mix3(a.pouce, b.pouce, p), coude: mix3(a.coude, b.coude, p), ...(a.bout || b.bout ? {bout: mix3(a.bout ?? a.pouce, b.bout ?? b.pouce, p)} : {})});

export const TETE = 0.255;
// un os : ax ay az bx by bz ra rb
type Os = Float64Array;
const os = (a: V, b: V, ra: number, rb: number): Os => new Float64Array([a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], ra, rb, 1 / Math.max(1e-9, dot(sub(b, a), sub(b, a)))]);
let H = 0; // position le long du dernier os
const D = (o: Os, x: number, y: number, z: number) => {
	const px = x - o[0], py = y - o[1], pz = z - o[2];
	let h = (px * o[3] + py * o[4] + pz * o[5]) * o[8]; h = h < 0 ? 0 : h > 1 ? 1 : h; H = h;
	const qx = px - h * o[3], qy = py - h * o[4], qz = pz - h * o[5];
	return Math.sqrt(qx * qx + qy * qy + qz * qz) - (o[6] + (o[7] - o[6]) * h);
};
const sm = (a: number, b: number, k: number) => { const h = k - Math.abs(a - b); return (a < b ? a : b) - (h > 0 ? (h * h) / (4 * k) : 0); };

const ik = (s: V, t: V, pole: V, l1: number, l2: number): V => {
	const v = sub(t, s), d = len(v), u = nor(v); let a = l1, b = l2;
	if (d > (l1 + l2) * 0.995) { const k = d / ((l1 + l2) * 0.995); a *= k; b *= k; }
	const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), w = nor(sub(pole, [u[0] * dot(pole, u), u[1] * dot(pole, u), u[2] * dot(pole, u)]));
	return add(add(s, u, x), w, h);
};

/** Où finit la manche, le long du bras. */
const MANCHE = 0.628;
const bosse = (x: number, c: number, l: number) => { const q = (x - c) / l; return q > -3 && q < 3 ? Math.exp(-q * q) : 0; };
/** Repère de projection d'un motif : centre, droite, haut, avant. */
export type Repere = {o: V; r: V; h: V; f: V};

type Bras = {haut: Os; bas: Os; paume: Os[]; doigts: Os[]; c: V; m: V};
export class Corps {
	trunk: Os[] = []; jambes: Os[] = []; bras: Bras[] = []; cote: V = [1, 0, 0];
	tete: V = [0, 0, 0];
	/** Meubles proches, pour l'ombre de contact : boîtes [centre, demi-tailles]. */
	boites: [V, V][] = [];
	pose!: Pose; haut: V = [0, 1, 0]; avant: V = [0, 0, 1]; cap: V = [0, 0, 0]; capN: V = [0, 1, 0];
	semelles: Os[] = []; motifs: Repere[] = [];
	/** Capuche : un bourrelet autour du cou, plus bas devant, et le sac de tissu dans le dos. */
	capuche(x: number, y: number, z: number) {
		const c = this.cap, n = this.capN, a = this.avant, qx = x - c[0], qy = y - c[1], qz = z - c[2]; if (qx * qx + qy * qy + qz * qz > 0.25) return 0.2;
		const h = qx * n[0] + qy * n[1] + qz * n[2], r = Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - h * h)), av = (qx * a[0] + qy * a[1] + qz * a[2]) / 0.14, dos = av < 0 ? Math.min(1, -av) : 0;
		const pl = 0.005 * Math.sin(Math.atan2(qx, av) * 9) * (1 - 0.6 * dos), e = 0.05 + 0.02 * dos + 0.008 * Math.max(0, av), tore = Math.hypot(r - 0.152 - 0.01 * dos + h * 0.25, (h - 0.012 * dos) * 0.68) - e - pl;
		const l = qx * this.cote[0] + qz * this.cote[2], p = av * 0.14 + 0.15, v = qy + 0.1, sac = Math.hypot(l * 0.62, p * 1.05, v * 0.72) - 0.1;
		return sm(tore, sac, 0.045);
	}
	/** Vêtements : distances aux coutures [haut, pantalon, chaussure, t-shirt], positives du côté du tissu.
	 *  p : [bras (+) ou corps (-)] ; l : position dans le repère du membre, puis force des plis. */
	zone(o: Float32Array, i: number, x: number, y: number, z: number, bras: Float32Array, n: number, l: Float32Array) {
		const p = this.pose; let dt = 1e3, dj = 1e3, db = 1e3, s = 0, q: Os = this.trunk[0], le0b = 0, m0 = 0;
		const cou = D(this.trunk[2], x, y, z), cp = this.capuche(x, y, z), t0 = D(this.trunk[0], x, y, z), ht = H; const t1 = this.torse(x, y, z); dt = Math.min(t0, t1); m0 = 0.35 + bosse(ht, 0.05, 0.3) + 0.5 * bosse(ht, 0.95, 0.2);
		const col = cou - Math.min(dt, cp); dt = Math.min(dt, cou, cp);
		for (let k = 0; k < 6; k++) { const d = D(this.jambes[k], x, y, z); if (d < dj) { dj = d; if (d < dt) { q = this.jambes[k]; const w = k % 3; le0b = w === 0 ? 0 : 0.38; m0 = w === 0 ? 0.35 + bosse(H, 1, 0.3) + 0.6 * bosse(H, 0, 0.25) : 0.3 + bosse(H, 0, 0.3) + 1.3 * bosse(H, 0.72, 0.22); } } }
		let main = false; const dc = Math.min(dt, dj);
		for (const b of this.bras) { const u = D(b.haut, x, y, z), hu = H, f = D(b.bas, x, y, z), hf = H, r = Math.hypot(x - b.c[0], y - b.c[1], z - b.c[2]); let m = 1e3; if (r < 0.3) for (const g of [...b.paume, ...b.doigts]) m = Math.min(m, D(g, x, y, z)); const d = Math.min(u, f, m); if (d < db) { db = d; main = m < Math.min(u, f); s = main ? 0.8 : u < f ? hu * 0.34 : 0.34 + hf * 0.33; if (d < dc) { q = u < f ? b.haut : b.bas; le0b = u < f ? 0 : 0.34; m0 = 0.3 + 1.2 * bosse(s, 0.34, 0.1) + bosse(s, 0.52, 0.06) + 0.5 * bosse(s, 0.03, 0.08); } } }
		// repère du membre : stable quand le corps bouge
		const k = Math.sqrt(q[8]), ux = q[3] * k, uy = q[4] * k, uz = q[5] * k, d0 = 0.31 * ux + 0.17 * uy + 0.94 * uz; let ex = 0.31 - ux * d0, ey = 0.17 - uy * d0, ez = 0.94 - uz * d0; const le0 = 1 / (Math.hypot(ex, ey, ez) || 1); ex *= le0; ey *= le0; ez *= le0;
		const vx = x - q[0], vy = y - q[1], vz = z - q[2]; l[i] = vx * ex + vy * ey + vz * ez; l[i + 1] = le0b + vx * ux + vy * uy + vz * uz; l[i + 2] = vx * (uy * ez - uz * ey) + vy * (uz * ex - ux * ez) + vz * (ux * ey - uy * ex); l[i + 3] = m0;
		const e = db - dc, nu = MANCHE - s < 0; bras[n] = Math.max(-1, Math.min(1, -e));
		o[i] = o[i + 1] = o[i + 2] = o[i + 3] = -1;
		if (e < 0) { o[i] = nu ? Math.max(MANCHE - s, e) : MANCHE - s; o[i + 3] = Math.max(-1, Math.min(t1, db) - cp); if (nu) o[i + 1] = Math.max(-1, e); return; }
		o[i] = Math.min(col, 1, nu ? e : 1); o[i + 3] = Math.max(-1, Math.min(t1, db) - cp); if (col < 0) { o[i + 3] = this.cap[1] - 0.02 - y; }
		const jambe = Math.max(p.hanche[1] - 0.035 - y, Math.min(z - p.hanche[2] - 0.2, p.hanche[1] + 0.13 - y)); o[i + 1] = nu ? Math.min(jambe, e) : jambe;
		if (dj < dt) { const [a, b] = p.pieds, ra = Math.hypot(x - a[0], z - a[2]), rb = Math.hypot(x - b[0], z - b[2]); o[i + 2] = Math.min((ra < rb ? a : b)[1] + 0.142 + Math.min(0.016, Math.max(0, Math.min(ra, rb) - 0.09) * 1.5) - y, 1); }
	}
	poser(p: Pose) {
		this.pose = p;
		const c = Math.cos(p.tourne), s = Math.sin(p.tourne); this.cote = [c, 0, -s]; this.tete = p.tete; this.avant = [s, 0, c]; this.haut = nor(sub(p.buste, p.hanche));
		const eD = add(p.buste, this.cote, -0.17), eG = add(p.buste, this.cote, 0.17);
		const haut = add(p.buste, [0, -0.07, 0]);
		this.trunk = [os(p.hanche, haut, 0.166, 0.156), os(add(eD, this.cote, 0.05), add(eG, this.cote, -0.05), 0.092, 0.092), os(add(p.buste, [0, -0.03, 0]), add(p.tete, [0, -0.13, -0.02]), 0.084, 0.082)];
		this.cap = add(add(p.buste, this.haut, 0.066), this.avant, 0.002); this.capN = nor(add(this.haut, this.avant, 0.42));
		const g0: V[] = [], cotes: Repere[] = [];
		this.jambes = [0, 1].flatMap((i) => {
			const sg = i ? 1 : -1, h = add(p.hanche, [sg * 0.095, -0.03, 0]), pied = p.pieds[i], ch: V = add(pied, [0, 0.1, 0]), g = ik(h, ch, add(p.genoux, [sg * 0.18, 0, 0]), 0.367, 0.367);
			const o = p.orteils?.[i] ?? [sg * 0.05, 0, 0.17], bout = add(pied, add(o, [0, 0.074, 0])), t = nor([o[0], 0, o[2]]); g0.push(g);
			this.semelles[i] = os(add(pied, [0, 0.018, -0.02]), add(pied, add(o, [t[0] * 0.012, 0.018, t[2] * 0.012])), 0.081, 0.071);
			const f = cro([0, 1, 0], t).map((v) => v * sg) as V; cotes.push({o: add(add(pied, t, 0.035), [0, 0.086, 0]), r: cro([0, 1, 0], f), h: [0, 1, 0], f}, {o: add(add(pied, t, 0.115), [0, 0.12, 0]), r: cro(t, [0, 1, 0]), h: t, f: [0, 1, 0]});
			return [os(h, g, 0.124, 0.096), os(g, ch, 0.096, 0.074), os(add(ch, [0, -0.022, -0.022]), bout, 0.084, 0.069)];
		});
		// où se posent les motifs : devant du sweat, cuisse gauche, côtés et dessus des baskets
		const cu = nor(sub(this.jambes[3].slice(0, 3) as unknown as V, g0[1])), fc0: V = [0, 0.35, 1], fc = nor(sub(fc0, [cu[0] * dot(fc0, cu), cu[1] * dot(fc0, cu), cu[2] * dot(fc0, cu)]));
		const mil = mix3(p.hanche, p.buste, 0.5), fb = nor(cro(this.cote, this.haut));
		this.motifs = [{o: mil, r: this.cote, h: this.haut, f: fb}, {o: add(add(p.hanche, [0.115, -0.03, 0]), cu, -0.15), r: cro(cu, fc), h: cu, f: fc}, cotes[0], cotes[2], cotes[1], cotes[3]];
		this.bras = [this.unBras(eD, p.d, 1), this.unBras(eG, p.g, -1)];
	}
	unBras(e: V, m: Main, sg: number): Bras {
		const f = nor(m.f), n = nor(sub(m.n, [f[0] * dot(m.n, f), f[1] * dot(m.n, f), f[2] * dot(m.n, f)])), s0 = cro(f, n), s: V = [s0[0] * sg, s0[1] * sg, s0[2] * sg];
		const L = (a: number, b: number, c: number): V => add(add(add(m.p, s, a), f, b), n, c), dir = (a: number, b: number, c: number): V => add(add([s[0] * a, s[1] * a, s[2] * a], f, b), n, c);
		const co = ik(e, m.p, m.coude, 0.34, 0.33), doigts: Os[] = [];
		const larg = [0.054, 0.019, -0.016, -0.049], lon = [0.92, 1.05, 1, 0.8];
		for (let i = 0; i < 4; i++) {
			const t1 = m.c[i] * 1.45, t2 = m.c[i] * 2.95 + 0.12, k = L(larg[i], 0.125 - Math.abs(i - 1.2) * 0.006, 0), al = 1 + 0.35 * Math.max(0, 1 - m.c[i] * 4) * (m.c[2] > 0.7 ? 1 : 0), ec = (1 - m.c[i]) * (1.2 - i) * 0.09;
			const a = add(k, dir(ec, Math.cos(t1), Math.sin(t1)), 0.058 * lon[i] * al), b = add(a, dir(ec * 0.6, Math.cos(t2), Math.sin(t2)), 0.052 * lon[i] * al);
			doigts.push(os(k, a, 0.0305, 0.029), os(a, b, 0.029, 0.026));
		}
		const pb = L(0.04, 0.042, 0.018), pd = nor(dir(...m.pouce)), pm = add(pb, pd, 0.062), pe = add(pm, m.bout ? nor(dir(...m.bout)) : nor(add(pd, dir(0.12, 0.1, 0))), 0.055);
		doigts.push(os(pb, pm, 0.037, 0.032), os(pm, pe, 0.032, 0.0285));
		return {haut: os(e, co, 0.09, 0.076), bas: os(co, m.p, 0.076, 0.056), paume: [os(L(0.012, 0.015, 0), L(0.03, 0.105, 0), 0.048, 0.043), os(L(-0.012, 0.015, 0), L(-0.028, 0.1, 0), 0.048, 0.043)], doigts, c: L(0, 0.1, 0.02), m: m.p};
	}
	/** Buste avec sa capuche : c'est la surface sur laquelle poser une bandoulière ou un badge. */
	tronc(x: number, y: number, z: number) { return sm(sm(this.torse(x, y, z), D(this.trunk[2], x, y, z), 0.03), this.capuche(x, y, z), 0.003); }
	torse(x: number, y: number, z: number) {
		// buste un peu plus large que profond
		const o = this.trunk[0], c = this.cote, qs = (x - o[0]) * c[0] + (z - o[2]) * c[2], r = qs * 0.13;
		let d = D(o, x - c[0] * r, y, z - c[2] * r); const s = y - this.pose.hanche[1] + 0.035;
		d -= 0.02 * bosse(s, 0.095, 0.05) - 0.01 * bosse(s, 0.015, 0.028); // le sweat gonfle au-dessus de son bord-côte
		return sm(d, D(this.trunk[1], x, y, z), 0.13);
	}
	f(x: number, y: number, z: number) {
		let d = this.tronc(x, y, z);
		const j = this.jambes;
		for (let i = 0; i < 6; i += 3) {
			const a = D(j[i], x, y, z), h = H, m = D(j[i + 1], x, y, z) - (0.016 * bosse(H, 0.62, 0.13) - 0.006 * bosse(H, 0.8, 0.05)), se = this.semelles[i / 3];
			D(se, x, y, z); const sx = x - se[0] - H * se[3], sy = y - se[1] - H * se[4], sz = z - se[2] - H * se[5], r1 = Math.hypot(sx, sz) - se[6] - (se[7] - se[6]) * H + 0.01, r2 = Math.abs(sy) - 0.008, sem = Math.hypot(Math.max(r1, 0), Math.max(r2, 0)) + Math.min(0, Math.max(r1, r2)) - 0.01;
			const b = Math.min(sm(m, D(j[i + 2], x, y, z), 0.02), sem);
			const l = sm(a, b, 0.035); d = sm(d, l, b < a ? 0.006 : 0.006 + 0.09 * (1 - h) * (1 - h));
		}
		for (const b of this.bras) {
			const u = D(b.haut, x, y, z), h = H; let q = D(b.bas, x, y, z); q -= 0.013 * bosse(H, 0.62, 0.12) - 0.004 * bosse(H, 0.8, 0.05);
			const mx = x - b.c[0], my = y - b.c[1], mz = z - b.c[2];
			if (mx * mx + my * my + mz * mz < 0.1) {
				let w = 1e3;
				for (let i = 0; i < 10; i += 2) w = Math.min(w, 1e3), w = sm(w, sm(D(b.doigts[i], x, y, z), D(b.doigts[i + 1], x, y, z), 0.012), 0.009);
				const p = sm(D(b.paume[0], x, y, z), D(b.paume[1], x, y, z), 0.05);
				q = sm(q, sm(p, w, 0.022), 0.05);
			}
			const a = sm(u, q, 0.04); d = sm(d, a, q < u ? 0.006 : 0.006 + 0.11 * (1 - h) * (1 - h));
		}
		return d;
	}
	/** Ce qui entoure le corps : tête et meubles. */
	autour(x: number, y: number, z: number, tete = true) {
		let d = tete ? Math.hypot(x - this.tete[0], y - this.tete[1], z - this.tete[2]) - TETE : 1e3;
		for (const [c, h] of this.boites) {
			const a = Math.abs(x - c[0]) - h[0], b = Math.abs(y - c[1]) - h[1], e = Math.abs(z - c[2]) - h[2];
			const o = Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(e, 0)) + Math.min(Math.max(a, b, e), 0); if (o < d) d = o;
		}
		return d;
	}
	ao(x: number, y: number, z: number, nx: number, ny: number, nz: number, corps: boolean, tete: boolean) {
		let o = 0, w = 1;
		for (const h of [0.03, 0.075, 0.15, 0.27]) {
			const a = x + nx * h, b = y + ny * h, c = z + nz * h, d = Math.min(corps ? this.f(a, b, c) : 1e3, this.autour(a, b, c, tete));
			o += w * Math.max(0, Math.min(1, (h - d) / h)); w *= 0.8;
		}
		return Math.max(0, 1 - o / 2.6);
	}
}

/** Maillage de la surface (« surface nets »), calculé seulement près de la peau. */
export class Peau {
	geo = new THREE.BufferGeometry();
	private N = 120000; private pos = new Float32Array(this.N * 3); private nrm = new Float32Array(this.N * 3); private col = new Float32Array(this.N * 3); private zon = new Float32Array(this.N * 4); private br = new Float32Array(this.N); private loc = new Float32Array(this.N * 4); private idx = new Uint32Array(this.N * 6);
	private val = new Float32Array(0); private vi = new Int32Array(0);
	constructor() {
		for (const [n, a] of [['position', this.pos], ['normal', this.nrm], ['color', this.col]] as const) this.geo.setAttribute(n, new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage));
		this.geo.setAttribute('zone', new THREE.BufferAttribute(this.zon, 4).setUsage(THREE.DynamicDrawUsage));
		this.geo.setAttribute('bras', new THREE.BufferAttribute(this.br, 1).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('loc', new THREE.BufferAttribute(this.loc, 4).setUsage(THREE.DynamicDrawUsage));
		this.geo.setIndex(new THREE.BufferAttribute(this.idx, 1));
	}
	maj(c: Corps, min: V, max: V, pas = 0.0105) {
		const B = 8, nb = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / pas / B)), [bx, by, bz] = nb, X = bx * B + 1, Y = by * B + 1, Z = bz * B + 1, XY = X * Y, n = XY * Z;
		if (this.val.length < n) { this.val = new Float32Array(n); this.vi = new Int32Array(n); }
		const val = this.val, vi = this.vi, actifs: number[] = [], ray = (B * pas * Math.sqrt(3)) / 2 * 1.25 + 0.01;
		for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
			if (Math.abs(c.f(min[0] + (i + 0.5) * B * pas, min[1] + (j + 0.5) * B * pas, min[2] + (k + 0.5) * B * pas)) > ray) continue;
			actifs.push(i, j, k);
			for (let z = k * B; z <= k * B + B; z++) for (let y = j * B; y <= j * B + B; y++) for (let x = i * B; x <= i * B + B; x++) val[x + y * X + z * XY] = c.f(min[0] + x * pas, min[1] + y * pas, min[2] + z * pas);
		}
		let nv = 0, ni = 0; const {pos, nrm, col, idx} = this, co = [0, 1, X, X + 1, XY, XY + 1, XY + X, XY + X + 1];
		const AR = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
		for (let q = 0; q < actifs.length; q += 3) for (let z = actifs[q + 2] * B; z < actifs[q + 2] * B + B; z++) for (let y = actifs[q + 1] * B; y < actifs[q + 1] * B + B; y++) for (let x = actifs[q] * B; x < actifs[q] * B + B; x++) {
			const o = x + y * X + z * XY; let m = 0; for (let i = 0; i < 8; i++) if (val[o + co[i]] < 0) m |= 1 << i;
			if (m === 0 || m === 255) { vi[o] = -1; continue; }
			let sx = 0, sy = 0, sz = 0, w = 0;
			for (let e = 0; e < 24; e += 2) { const a = AR[e], b = AR[e + 1]; if (((m >> a) & 1) === ((m >> b) & 1)) continue; const va = val[o + co[a]], t = va / (va - val[o + co[b]]); sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; w++; }
			let px = min[0] + (x + sx / w) * pas, py = min[1] + (y + sy / w) * pas, pz = min[2] + (z + sz / w) * pas;
			const e = 0.0035, a1 = c.f(px + e, py - e, pz - e), a2 = c.f(px - e, py - e, pz + e), a3 = c.f(px - e, py + e, pz - e), a4 = c.f(px + e, py + e, pz + e);
			let nx = a1 - a2 - a3 + a4, ny = -a1 - a2 + a3 + a4, nz = -a1 + a2 - a3 + a4; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
			const dd = (a1 + a2 + a3 + a4) / 4; px -= nx * dd; py -= ny * dd; pz -= nz * dd;
			const g = c.ao(px, py, pz, nx, ny, nz, true, true), v = nv * 3;
			const zo = nv * 4; c.zone(this.zon, zo, px, py, pz, this.br, nv, this.loc); const ep = 0.008 * Math.max(0, Math.min(1, this.zon[zo] / 0.012 + 0.5)); px += nx * ep; py += ny * ep; pz += nz * ep;
			pos[v] = px; pos[v + 1] = py; pos[v + 2] = pz; nrm[v] = nx; nrm[v + 1] = ny; nrm[v + 2] = nz;
			teinte(col, v, g); vi[o] = nv++;
		}
		for (let q = 0; q < actifs.length; q += 3) for (let z = actifs[q + 2] * B; z < actifs[q + 2] * B + B; z++) for (let y = actifs[q + 1] * B; y < actifs[q + 1] * B + B; y++) for (let x = actifs[q] * B; x < actifs[q] * B + B; x++) {
			const o = x + y * X + z * XY; if (vi[o] < 0 || !x || !y || !z) continue; const s = val[o] < 0;
			for (const [d1, d2, d3] of [[1, X, XY], [X, XY, 1], [XY, 1, X]]) {
				if (s === val[o + d1] < 0) continue;
				const a = vi[o], b = vi[o - d2], c2 = vi[o - d2 - d3], d = vi[o - d3];
				if (s) { idx[ni++] = a; idx[ni++] = b; idx[ni++] = c2; idx[ni++] = a; idx[ni++] = c2; idx[ni++] = d; } else { idx[ni++] = a; idx[ni++] = c2; idx[ni++] = b; idx[ni++] = a; idx[ni++] = d; idx[ni++] = c2; }
			}
		}
		for (const k of ['position', 'normal', 'color', 'zone', 'bras', 'loc']) this.geo.attributes[k].needsUpdate = true;
		(this.geo.index as THREE.BufferAttribute).needsUpdate = true; this.geo.setDrawRange(0, ni);
		return nv;
	}
}
/** L'ombre de contact reste chaude, comme une matière un peu translucide. */
export const teinte = (c: Float32Array, v: number, g: number) => { c[v] = 0.2 + 0.8 * Math.pow(g, 0.95); c[v + 1] = 0.16 + 0.84 * Math.pow(g, 1.06); c[v + 2] = 0.15 + 0.85 * Math.pow(g, 1.1); };
