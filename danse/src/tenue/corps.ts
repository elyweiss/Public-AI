/**
 * Corps du danseur : chemise blanche longue, pantalon blanc, sandales noires.
 * Surface continue (champ de distance) recalculée à chaque image.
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
export type Main = {p: V; f: V; n: V; c: [number, number, number, number]; pouce: V /* repère côté, doigts, paume */; coude: V};
export type Pose = {
	hanche: V; buste: V /* milieu des épaules */; tourne: number /* rotation des épaules */;
	pieds: [V, V]; genoux: V; orteils: [V, V]; bassin: number /* rotation du bassin */;
	tete: V /* centre */; rot: V /* tangage, lacet, roulis */;
	d: Main; g: Main; // droite du bonhomme (à gauche à l'écran), gauche
};
export const mixMain = (a: Main, b: Main, p: number): Main => ({p: mix3(a.p, b.p, p), f: nor(mix3(a.f, b.f, p)), n: nor(mix3(a.n, b.n, p)), c: a.c.map((x, i) => x + (b.c[i] - x) * p) as Main['c'], pouce: mix3(a.pouce, b.pouce, p), coude: mix3(a.coude, b.coude, p)});

export const TETE = 0.255, ECHELLE = 0.8; // la tête est dessinée à TETE puis réduite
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
export const sm = (a: number, b: number, k: number) => { const h = k - Math.abs(a - b); return (a < b ? a : b) - (h > 0 ? (h * h) / (4 * k) : 0); };

const ik = (s: V, t: V, pole: V, l1: number, l2: number): V => {
	const v = sub(t, s), d = len(v), u = nor(v); let a = l1, b = l2;
	if (d > (l1 + l2) * 0.995) { const k = d / ((l1 + l2) * 0.995); a *= k; b *= k; }
	const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), w = nor(sub(pole, [u[0] * dot(pole, u), u[1] * dot(pole, u), u[2] * dot(pole, u)]));
	return add(add(s, u, x), w, h);
};

/** Où finit la manche, le long du bras (0,67 = poignet). */
const MANCHE = 0.655;
type Bras = {haut: Os; bas: Os; paume: Os[]; doigts: Os[]; c: V};
export class Corps {
	trunk: Os[] = []; jambes: Os[] = []; pieds: Os[][] = []; semelles: Os[] = []; bras: Bras[] = []; cote: V = [1, 0, 0]; haut: V = [0, 1, 0]; avant: V = [0, 0, 1];
	tete: V = [0, 0, 0]; pose!: Pose;
	/** Os lisses contre lesquels le tissu glisse. */
	collisions(): Os[] { return [os(add(this.tete, [0, 0.03, 0]), add(this.tete, [0, -0.03, 0]), 0.19, 0.17), ...this.trunk, ...this.jambes, /* sous la cheville : l'ourlet ne passe jamais sous un pied levé */ ...this.pose.pieds.map((p) => os(add(p, [0, 0.105, 0]), [p[0], -0.4, p[2]], 0.092, 0.092)), ...this.bras.flatMap((b) => [b.haut, b.bas, os(b.bas.slice(0, 3) as unknown as V, b.c, 0.05, 0.062)])]; }
	poser(p: Pose) {
		this.pose = p; this.tete = p.tete; const c = Math.cos(p.tourne), s = Math.sin(p.tourne);
		this.haut = nor(sub(p.buste, p.hanche)); const a0: V = [s, 0, c]; this.cote = nor(cro(this.haut, a0)); this.avant = cro(this.cote, this.haut);
		const eD = add(p.buste, this.cote, -0.175), eG = add(p.buste, this.cote, 0.175);
		this.trunk = [os(p.hanche, add(p.buste, this.haut, -0.08), 0.158, 0.15), os(add(eD, this.cote, 0.05), add(eG, this.cote, -0.05), 0.088, 0.088), os(add(p.buste, this.haut, -0.02), add(p.tete, this.haut, -0.12), 0.078, 0.07)];
		const hc: V = [Math.cos(p.bassin), 0, -Math.sin(p.bassin)];
		this.jambes = []; this.pieds = []; this.semelles = [];
		for (const i of [0, 1]) {
			const sg = i ? 1 : -1, h = add(add(p.hanche, hc, sg * 0.09), [0, -0.03, 0]), pied = p.pieds[i], t = nor(p.orteils[i]), d = cro([0, 1, 0], t), ch = add(pied, [0, 0.105, 0]), g = ik(h, ch, add(p.genoux, hc, sg * 0.25), 0.367, 0.367);
			const F = (a: number, y: number, l = 0): V => add(add(add(pied, t, a), d, l), [0, y, 0]);
			this.jambes.push(os(h, g, 0.122, 0.1), os(g, ch, 0.1, 0.092));
			this.semelles.push(os(F(-0.035, 0.018), F(0.165, 0.018), 0.064, 0.07));
			this.pieds.push([os(F(0, 0.115), F(-0.028, 0.068), 0.046, 0.045), os(F(-0.01, 0.085), F(0.12, 0.056), 0.05, 0.044), ...[-0.041, -0.021, 0, 0.022, 0.046].map((l0, k) => { const l = -l0 * sg, x = 0.19 - 0.011 * k; return os(F(0.13, 0.054, l * 0.85), F(k === 0 ? x : x - 0.002, 0.048, l), 0.021 - 0.001 * k, k === 0 ? 0.0225 : 0.0165); })]);
		}
		this.bras = [this.unBras(eD, p.d, 1), this.unBras(eG, p.g, -1)];
	}
	unBras(e: V, m: Main, sg: number): Bras {
		const f = nor(m.f), n = nor(sub(m.n, [f[0] * dot(m.n, f), f[1] * dot(m.n, f), f[2] * dot(m.n, f)])), s0 = cro(f, n), s: V = [s0[0] * sg, s0[1] * sg, s0[2] * sg], E = 0.86;
		const L = (a: number, b: number, c: number): V => add(add(add(m.p, s, a * E), f, b * E), n, c * E), dir = (a: number, b: number, c: number): V => add(add([s[0] * a, s[1] * a, s[2] * a], f, b), n, c);
		const co = ik(e, m.p, m.coude, 0.34, 0.33), doigts: Os[] = [], larg = [0.054, 0.019, -0.016, -0.049], lon = [0.95, 1.08, 1.02, 0.82];
		for (let i = 0; i < 4; i++) {
			const t1 = m.c[i] * 1.45, t2 = m.c[i] * 2.95 + 0.12, k = L(larg[i], 0.125 - Math.abs(i - 1.2) * 0.006, 0), ec = (1 - m.c[i]) * (1.2 - i) * 0.09;
			const a = add(k, dir(ec, Math.cos(t1), Math.sin(t1)), 0.054 * lon[i]), b = add(a, dir(ec * 0.6, Math.cos(t2), Math.sin(t2)), 0.048 * lon[i]);
			doigts.push(os(k, a, 0.024, 0.0225), os(a, b, 0.0225, 0.0195));
		}
		const pb = L(0.04, 0.042, 0.018), pd = nor(dir(...m.pouce)), pm = add(pb, pd, 0.054), pe = add(pm, nor(add(pd, dir(0.12, 0.1, 0))), 0.045);
		doigts.push(os(pb, pm, 0.03, 0.026), os(pm, pe, 0.026, 0.022));
		return {haut: os(e, co, 0.086, 0.074), bas: os(co, m.p, 0.074, 0.062), paume: [os(L(0.012, 0.0, 0), L(0.03, 0.105, 0), 0.036, 0.036), os(L(-0.012, 0.0, 0), L(-0.028, 0.1, 0), 0.036, 0.036)], doigts, c: L(0, 0.1, 0.02)};
	}
	torse(x: number, y: number, z: number) {
		const o = this.trunk[0], c = this.cote, r = ((x - o[0]) * c[0] + (y - o[1]) * c[1] + (z - o[2]) * c[2]) * 0.13;
		return sm(sm(D(o, x - c[0] * r, y - c[1] * r, z - c[2] * r), D(this.trunk[1], x, y, z), 0.13), D(this.trunk[2], x, y, z), 0.05);
	}
	/** 0 : manche ou chemise, 1 : pantalon, 2 : sangle, 3 : semelle ; positif du côté de la matière. l : repère du membre, puis force des plis. */
	zone(o: Float32Array, i: number, x: number, y: number, z: number, bras: Float32Array, n: number, l: Float32Array) {
		const dt = this.torse(x, y, z), cou = D(this.trunk[2], x, y, z), hc = H; const ds4: number[] = []; let ecart = 1, dj = 1e3, q = this.trunk[0], le0 = 0, m0 = 0.4, cote = 0;
		for (let k = 0; k < 4; k++) { const d = D(this.jambes[k], x, y, z); ds4.push(d); if (d < dj) { dj = d; if (d < dt) { q = this.jambes[k]; le0 = k % 2 ? 0.38 : 0; m0 = k % 2 ? 0.5 + 0.9 * H * H : 0.45; } } }
		ecart = dj < dt ? Math.min(Math.abs(Math.min(ds4[0], ds4[1]) === dj ? ds4[0] - ds4[1] : ds4[2] - ds4[3]), dt - dj) : dj - dt;
		let dp = 1e3; for (const p of this.pieds) for (const g of p) dp = Math.min(dp, D(g, x, y, z));
		let ds = 1e3; for (const s of this.semelles) { const d = D(s, x, y, z); if (d < ds) ds = d; }
		let db = 1e3, s = 0, main = false; const dc = Math.min(dt, dj);
		for (const b of this.bras) { const u = D(b.haut, x, y, z), hu = H, f = D(b.bas, x, y, z), hf = H; let m = 1e3; if (Math.hypot(x - b.c[0], y - b.c[1], z - b.c[2]) < 0.3) for (const g of b.paume) m = Math.min(m, D(g, x, y, z)); for (const g of b.doigts) m = Math.min(m, D(g, x, y, z)); const d = Math.min(u, f, m); if (d < db) { db = d; main = m < Math.min(u, f) || hf >= 1; s = main ? 0.8 : u < f ? hu * 0.34 : 0.34 + hf * 0.33; if (d < dc) { ecart = Math.min(Math.abs(u - f), dc - d); q = u < f ? b.haut : b.bas; le0 = u < f ? 0 : 0.34; m0 = 0.55 + 0.8 * Math.exp(-(((s - 0.34) / 0.1) ** 2)) + 0.6 * Math.exp(-(((s - 0.6) / 0.06) ** 2)); } } }
		const k = Math.sqrt(q[8]), ux = q[3] * k, uy = q[4] * k, uz = q[5] * k, a = q === this.trunk[0] ? this.avant : add(this.avant, this.cote, 0.33), d0 = a[0] * ux + a[1] * uy + a[2] * uz; const ez = nor([a[0] - ux * d0, a[1] - uy * d0, a[2] - uz * d0]), ex = cro([ux, uy, uz], ez);
		const v: V = [x - q[0], y - q[1], z - q[2]]; l[i] = dot(v, ex); l[i + 1] = le0 + v[0] * ux + v[1] * uy + v[2] * uz; l[i + 2] = dot(v, ez); l[i + 3] = m0 * Math.min(1, Math.max(0, ecart / 0.035));
		o[i] = o[i + 1] = o[i + 2] = o[i + 3] = -1; bras[n] = Math.max(-1, Math.min(1, dc - db));
		if (db < Math.min(dc, dp, ds)) { o[i] = MANCHE - s; return; }
		if (Math.min(dp, ds) < dc - 0.004) { // pied : deux larges sangles et la semelle
			const [p0, p1] = this.pose.pieds, j = Math.hypot(x - p0[0], z - p0[2]) < Math.hypot(x - p1[0], z - p1[2]) ? 0 : 1, p = this.pose.pieds[j], t = nor(this.pose.orteils[j]), av = (x - p[0]) * t[0] + (z - p[2]) * t[2], h = y - p[1]; cote = av;
			o[i + 3] = Math.max(-1, Math.min(0.034 - h, 1)); o[i + 2] = Math.max(0.02 - Math.abs(av - 0.04 - (h - 0.08) * 0.35), 0.023 - Math.abs(av - 0.118)); l[i] = av; l[i + 1] = h; l[i + 3] = 0; return;
		}
		if (dj < dt) o[i + 1] = 1; else o[i] = Math.min(1, hc > 0 ? Math.max(cou - dt - 0.0, 0.1 - hc * 0.24) : 1); void cote;
	}
	f(x: number, y: number, z: number) {
		let d = this.torse(x, y, z);
		for (let i = 0; i < 4; i += 2) {
			const a = D(this.jambes[i], x, y, z), h = H; let b = D(this.jambes[i + 1], x, y, z); const hb = H, p = this.pose.pieds[i / 2];
			b = Math.max(b, p[1] + 0.088 - y); // bas du pantalon coupé net
			d = sm(d, sm(a, b, 0.05), b < a ? 0.006 : 0.006 + 0.09 * (1 - h) * (1 - h)); void hb;
			const dx = x - p[0], dy = y - p[1], dz = z - p[2];
			if (dx * dx + dy * dy + dz * dz < 0.12) {
				const P = this.pieds[i / 2]; let w = sm(D(P[0], x, y, z), D(P[1], x, y, z), 0.04), o = 1e3; for (let k = 2; k < P.length; k++) o = sm(o, D(P[k], x, y, z), 0.004); w = sm(w, o, 0.02);
				const se = this.semelles[i / 2]; D(se, x, y, z); const sx = x - se[0] - H * se[3], sy = y - se[1] - H * se[4], sz = z - se[2] - H * se[5], r1 = Math.hypot(sx, sz) - se[6] - (se[7] - se[6]) * H + 0.008, r2 = Math.abs(sy) - 0.01;
				w = Math.min(w, Math.hypot(Math.max(r1, 0), Math.max(r2, 0)) + Math.min(0, Math.max(r1, r2)) - 0.008); d = Math.min(d, w);
			}
		}
		for (const b of this.bras) {
			const u = D(b.haut, x, y, z), h = H; let q = D(b.bas, x, y, z); const mx = x - b.c[0], my = y - b.c[1], mz = z - b.c[2];
			if (mx * mx + my * my + mz * mz < 0.1) { let w = 1e3; for (let i = 0; i < 10; i += 2) w = sm(w, sm(D(b.doigts[i], x, y, z), D(b.doigts[i + 1], x, y, z), 0.01), 0.006); q = sm(q, sm(sm(D(b.paume[0], x, y, z), D(b.paume[1], x, y, z), 0.04), w, 0.02), 0.012); }
			d = sm(d, sm(u, q, 0.04), q < u ? 0.006 : 0.006 + 0.05 * (1 - h) * (1 - h));
		}
		return d;
	}
	autour(x: number, y: number, z: number, tete = true) { return Math.min(y, tete ? Math.hypot(x - this.tete[0], y - this.tete[1], z - this.tete[2]) - TETE * ECHELLE : 1e3); }
	ao(x: number, y: number, z: number, nx: number, ny: number, nz: number, corps: boolean, tete: boolean) {
		let o = 0, w = 1;
		for (const h of [0.03, 0.075, 0.15, 0.27]) { const a = x + nx * h, b = y + ny * h, c = z + nz * h, d = Math.min(corps ? this.f(a, b, c) : 1e3, this.autour(a, b, c, tete)); o += w * Math.max(0, Math.min(1, (h - d) / h)); w *= 0.8; }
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
			const zo = nv * 4; c.zone(this.zon, zo, px, py, pz, this.br, nv, this.loc); const ep = 0.007 * Math.max(0, Math.min(1, Math.max(this.zon[zo] / 0.006, Math.min(this.zon[zo + 2], -this.zon[zo + 3] + 0.004) / 0.003) + 0.5)); px += nx * ep; py += ny * ep; pz += nz * ep;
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
