/**
 * Simulation des tissus (daraa et pan du turban), par contraintes de longueur (XPBD).
 * Elle tourne une fois, avant le rendu, et enregistre la forme du tissu pour chaque image.
 */
import {Corps, add, dot, sub, type Pose, type V} from './corps';
/** Patron de la daraa : un grand rectangle posé sur les épaules. x : largeur, s : 0 = couture d'épaule, négatif = devant. */
export const DARAA = {nu: 115, nv: 181, demi: 0.7, demiBas: 0.82, long: 1.27};
export const PAN = {nu: 13, nv: 72, large: 0.26, long: 1.2};
/** Distance signée au bord de l'encolure (négative dans le trou) ; le même calcul sert au dessin. */
export const encolure = (x: number, s: number) => { x = Math.abs(x); return s > 0 ? (Math.hypot(x / 0.112, s / 0.05) - 1) * 0.05 : Math.max((x - (0.112 + s * 0.29)) * 0.96, -0.31 - s); };
export const patron = (i: number, j: number): [number, number] => { const s = (j / (DARAA.nv - 1) * 2 - 1) * DARAA.long, u = i / (DARAA.nu - 1) * 2 - 1; return [u * (DARAA.demi + (DARAA.demiBas - DARAA.demi) * Math.abs(s) / DARAA.long), s]; };

const GR = -9.8;
class Nappe {
	n: number; p: Float64Array; q: Float64Array; v: Float64Array; w: Float64Array; c: number[] = []; ci!: Int32Array; cl!: Float64Array; ck!: Float64Array; mort: Uint8Array; tenu: Uint8Array;
	fixes: {i: number; o: V; k: number}[] = []; brides: [number, number, number][] = [];
	constructor(public nu: number, public nv: number, public marge: number) { this.n = nu * nv; this.p = new Float64Array(this.n * 3); this.q = new Float64Array(this.n * 3); this.v = new Float64Array(this.n * 3); this.w = new Float64Array(this.n).fill(1); this.mort = new Uint8Array(this.n); this.tenu = new Uint8Array(this.n); }
	lier(a: number, b: number, l: number, k: number) { if (!this.mort[a] && !this.mort[b]) this.c.push(a, b, l, k); }
	fixerListe() { const m = this.c.length / 4; this.ci = new Int32Array(m * 2); this.cl = new Float64Array(m); this.ck = new Float64Array(m); // ordre mélangé : pas de direction privilégiée
		const o = Array.from({length: m}, (_, i) => i); let s = 7; for (let i = m - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [o[i], o[j]] = [o[j], o[i]]; }
		o.forEach((x, i) => { this.ci[i * 2] = this.c[x * 4]; this.ci[i * 2 + 1] = this.c[x * 4 + 1]; this.cl[i] = this.c[x * 4 + 2]; this.ck[i] = this.c[x * 4 + 3]; }); }
	quadrillage(m: (i: number, j: number) => [number, number], pli: number) {
		const {nu, nv} = this, d = (i: number, j: number, a: number, b: number, k: number) => { if (a < 0 || a >= nu || b >= nv) return; const p = m(i, j), q = m(a, b); this.lier(j * nu + i, b * nu + a, Math.hypot(p[0] - q[0], p[1] - q[1]), k); };
		for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { d(i, j, i + 1, j, 0); d(i, j, i, j + 1, 0); d(i, j, i + 1, j + 1, 2e-6); d(i, j, i - 1, j + 1, 2e-6); d(i, j, i + 2, j, pli); d(i, j, i, j + 2, pli); d(i, j, i + 4, j, pli * 3); d(i, j, i, j + 4, pli * 3); }
	}
	pas(dt: number, frein: number, pre: (x: Float64Array) => void, col: (n: Nappe) => void) {
		const {p, q, v, w, n} = this, f = Math.exp(-frein * dt);
		for (let i = 0; i < n; i++) { if (this.mort[i]) continue; const k = i * 3; v[k + 1] += GR * dt; for (let a = 0; a < 3; a++) { v[k + a] *= f; q[k + a] = p[k + a]; p[k + a] += v[k + a] * dt; } }
		for (let r = 0; r < 2; r++) {
			pre(p); const {ci, cl, ck} = this, id2 = 1 / (dt * dt);
			for (let c = 0; c < cl.length; c++) { const a = ci[c * 2], b = ci[c * 2 + 1], A = a * 3, B = b * 3, x = p[A] - p[B], y = p[A + 1] - p[B + 1], z = p[A + 2] - p[B + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-9, wa = w[a], wb = w[b], s = (l - cl[c]) / (l * (wa + wb + ck[c] * id2)); p[A] -= x * s * wa; p[A + 1] -= y * s * wa; p[A + 2] -= z * s * wa; p[B] += x * s * wb; p[B + 1] += y * s * wb; p[B + 2] += z * s * wb; }
			for (const [a, b, m] of this.brides) { const A = a * 3, B = b * 3, x = p[B] - p[A], y = p[B + 1] - p[A + 1], z = p[B + 2] - p[A + 2], l = Math.sqrt(x * x + y * y + z * z); if (l > m) { const s = (l - m) / l; p[B] -= x * s; p[B + 1] -= y * s; p[B + 2] -= z * s; } }
		}
		col(this); const i1 = 1 / dt, vm = 9; for (let i = 0; i < n; i++) { const k = i * 3; for (let a = 0; a < 3; a++) v[k + a] = Math.max(-vm, Math.min(vm, (p[k + a] - q[k + a]) * i1)); }
	}
}

export class Garde {
	daraa = new Nappe(DARAA.nu, DARAA.nv, 0.03); pan = new Nappe(PAN.nu, PAN.nv, 0.045); corps = new Corps(); private coutures: number[] = []; private ecart0: number[] = []; private t0: number; private os = new Float64Array(0); private av = new Float64Array(0); private voisins: Int32Array; private nrm: Float64Array; t: number;
	constructor(private pose: (t: number) => Pose, t0: number) {
		this.t = this.t0 = t0; const d = this.daraa, {nu, nv} = DARAA, c = this.corps; c.poser(pose(t0)); this.capsules(); this.capsules();
		const B = (r: number, u: number, f: number): V => add(add(add(c.pose.buste, c.cote, r), c.haut, u), c.avant, f), pl = (x: number) => 0.5 - 0.5 * Math.cos(x);
		// épaule : la largeur en trop est froncée en plis posés sur l'épaule
		const place = (x: number): [number, number] => { const a = Math.abs(x), s = Math.sign(x); if (a < 0.17) return [x * 0.97, 0]; if (a < 0.53) return [s * (0.165 + (a - 0.17) * 0.3), 0.038 * pl(((a - 0.17) / 0.36) * 8 * Math.PI)]; return [s * (0.273 + (a - 0.53) * 0.9), 0]; };
		const dessus = (r: number, dy = 0) => { let u = 0.4; for (let i = 0; i < 60; i++) { const q = B(r, u, 0), e = Math.min(c.torse(...q), this.dist(q[0], q[1], q[2])) - 0.031; if (e < 5e-4) break; u -= e; if (u < -0.3) break; } return Math.max(u, 0.03) + dy; };
		for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (encolure(...patron(i, j)) < -0.022) { d.mort[j * nu + i] = 1; d.w[j * nu + i] = 0; }
		const m = (nv - 1) / 2;
		for (let i = 0; i < nu; i++) { const [r, h] = place(patron(i, m)[0]), a = Math.abs(r), haut = dessus(Math.sign(r) * Math.min(a, 0.27), h);
			for (let j = 0; j < nv; j++) { const [, s] = patron(i, j), l = Math.abs(s), k = (j * nu + i) * 3, f = Math.sign(s), arc = 0.36, ang = Math.min(l / arc, Math.PI / 2), lx = Math.min(1, l / 0.9), q = B(r + (patron(i, j)[0] - r) * lx * lx * (3 - 2 * lx), haut - (1 - Math.cos(ang)) * arc - Math.max(0, l - arc * Math.PI / 2) * 0.99, -f * (Math.sin(ang) * arc + h * Math.min(1, l * 4) * 0.8)); d.p.set(q, k); }
			if (Math.abs(patron(i, m)[0]) < 0.54) for (let j = m - 1; j <= m + 1; j++) if (!d.mort[j * nu + i]) { const q = B(r, haut - (j === m ? 0 : 0.002), (m - j) * 0.013); d.fixes.push({i: j * nu + i, o: this.local(q), k: 0.35}); } }
		d.quadrillage(patron, 3e-4);
		for (const i of [0, nu - 1]) for (let j = 0; j < m; j++) if (patron(i, j)[1] < -0.98) d.lier(j * nu + i, (nv - 1 - j) * nu + i, -1, 1e-6); // côtés cousus en bas
		for (let i = 0; i < nu; i++) for (const s of [-1, 1]) { let a = -1, l = 0; for (let e = 0; e <= m; e++) { const j = m + s * e, k = j * nu + i; if (d.mort[k]) { a = -1; continue; } if (a < 0) { a = k; l = patron(i, j)[1]; } else d.brides.push([a, k, Math.abs(patron(i, j)[1] - l) * 1.015 + 0.004]); } }
		d.fixerListe(); for (let c = 0; c < d.cl.length; c++) if (d.cl[c] < 0) { this.coutures.push(c); const a = d.ci[c * 2] * 3, b = d.ci[c * 2 + 1] * 3; this.ecart0.push(Math.hypot(d.p[a] - d.p[b], d.p[a + 1] - d.p[b + 1], d.p[a + 2] - d.p[b + 2])); }
		// pan du turban : il part du cou à droite, passe sur l'épaule gauche et tombe dans le dos
		const e = this.pan, P = PAN;
		for (let j = 0; j < P.nv; j++) for (let i = 0; i < P.nu; i++) { const s = (j / (P.nv - 1)) * P.long, x = i / (P.nu - 1) - 0.5, k = j * P.nu + i; let q: V; const pli = 0.012 * Math.cos(x * 22);
			if (s < 0.4) { const a = s / 0.4, an = 0.1 + a * 1.75, r = 0.15 + 0.062 * Math.min(1, a * 3.5) + 0.03 * a, h = x * (0.13 + 0.05 * a) * (1 - 0.75 * a); q = B(Math.sin(an) * r, 0.135 + 0.075 * a + h + pli * a, Math.cos(an) * r - x * 0.2 * a); if (s < 0.33) e.fixes.push({i: k, o: this.local(q), k: 0.6}); }
			else q = B(0.235 + x * 0.17, 0.2 - (s - 0.4) * 0.9, -0.34 + pli); e.p.set(q, k * 3); }
		e.quadrillage((i, j) => [(i / (P.nu - 1)) * P.large, (j / (P.nv - 1)) * P.long], 6e-5); e.fixerListe(); for (const f of e.fixes) e.tenu[f.i] = 1;
		this.voisins = new Int32Array(e.n * 4); this.nrm = new Float64Array(d.n * 3);
	}
	private local(q: V): V { const c = this.corps, r = sub(q, c.pose.buste); return [dot(r, c.cote), dot(r, c.haut), dot(r, c.avant)]; }
	private capsules() { const l = this.corps.collisions(), a = new Float64Array(l.length * 9); l.forEach((o, i) => a.set(o, i * 9)); this.av = this.os.length ? this.os : a; this.os = a; }
	private m = 0; private hm = 0;
	/** 0 : la tête compte aussi (pan du turban) ; 9 : sans la tête (daraa, dont l'encolure s'enfile par-dessus). */
	private premier = 9;
	private dist(x: number, y: number, z: number) {
		const o = this.os; let b = 1e3; for (let i = this.premier; i < o.length; i += 9) { const a = x - o[i], c = y - o[i + 1], e = z - o[i + 2]; let h = (a * o[i + 3] + c * o[i + 4] + e * o[i + 5]) * o[i + 8]; h = h < 0 ? 0 : h > 1 ? 1 : h; const u = a - h * o[i + 3], v = c - h * o[i + 4], w = e - h * o[i + 5], d = Math.sqrt(u * u + v * v + w * w) - o[i + 6] - (o[i + 7] - o[i + 6]) * h; if (d < b) { b = d; this.m = i; this.hm = h; } } return b;
	}
	private choc(n: Nappe, frot: number) {
		const {p, q} = n, g = n.marge, o = this.os, a = this.av;
		for (let i = 0; i < n.n; i++) { if (n.mort[i] || n.tenu[i]) continue; const k = i * 3; let x = p[k], y = p[k + 1], z = p[k + 2];
			for (let r = 0; r < 2; r++) { const d = this.dist(x, y, z); if (d >= g) break; const m = this.m, h = this.hm, X = o[m] + h * o[m + 3], Y = o[m + 1] + h * o[m + 4], Z = o[m + 2] + h * o[m + 5], nx = x - X, ny = y - Y, nz = z - Z, l = Math.hypot(nx, ny, nz) || 1, s = (g - d) / l; x += nx * s; y += ny * s; z += nz * s;
				if (r === 0) { const vx = X - a[m] - h * a[m + 3], vy = Y - a[m + 1] - h * a[m + 4], vz = Z - a[m + 2] - h * a[m + 5], dx = x - q[k] - vx, dy = y - q[k + 1] - vy, dz = z - q[k + 2] - vz, e = (dx * nx + dy * ny + dz * nz) / (l * l); x -= frot * (dx - e * nx); y -= frot * (dy - e * ny); z -= frot * (dz - e * nz); } }
			if (y < 0.012) { y = 0.012; x += (q[k] - x) * 0.4; z += (q[k + 2] - z) * 0.4; } p[k] = x; p[k + 1] = y; p[k + 2] = z; }
	}
	/** Le tissu ne se traverse pas lui-même (grille de voisinage). */
	private grille = new Int32Array(65536); private suite = new Int32Array(DARAA.nu * DARAA.nv);
	private soi(n: Nappe) {
		const {p, nu} = n, e = 0.0125, t = 1 / 0.014, G = this.grille, S = this.suite, cle = (x: number, y: number, z: number) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 65535; G.fill(-1);
		for (let i = 0; i < n.n; i++) { if (n.mort[i]) continue; const k = i * 3, X = Math.floor(p[k] * t), Y = Math.floor(p[k + 1] * t), Z = Math.floor(p[k + 2] * t), ui = i % nu, vi = (i / nu) | 0;
			for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (let j = G[cle(X + a, Y + b, Z + c)]; j >= 0; j = S[j]) { const m = j * 3, x = p[k] - p[m], y = p[k + 1] - p[m + 1], z = p[k + 2] - p[m + 2], l2 = x * x + y * y + z * z; if (l2 >= e * e || l2 < 1e-12) continue; if (Math.abs((j % nu) - ui) < 3 && Math.abs(((j / nu) | 0) - vi) < 3) continue; if (Math.abs((j % nu) - ui) < 3 && (ui < 3 || ui > nu - 4) && Math.abs(((j / nu) | 0) + vi - n.nv + 1) < 4) continue; const l = Math.sqrt(l2), s = ((e - l) / l) * 0.45; p[k] += x * s; p[k + 1] += y * s; p[k + 2] += z * s; p[m] -= x * s; p[m + 1] -= y * s; p[m + 2] -= z * s; }
			const h = cle(X, Y, Z); S[i] = G[h]; G[h] = i; }
	}
	private proches() { // points de la daraa les plus proches du pan
		const d = this.daraa, e = this.pan, p = d.p, N = this.nrm, {nu, nv} = d;
		for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = (j * nu + Math.min(nu - 1, i + 1)) * 3, b = (j * nu + Math.max(0, i - 1)) * 3, c = (Math.min(nv - 1, j + 1) * nu + i) * 3, f = (Math.max(0, j - 1) * nu + i) * 3, k = (j * nu + i) * 3, x = p[a] - p[b], y = p[a + 1] - p[b + 1], z = p[a + 2] - p[b + 2], u = p[c] - p[f], v = p[c + 1] - p[f + 1], w = p[c + 2] - p[f + 2], nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u, l = Math.hypot(nx, ny, nz) || 1; N[k] = nx / l; N[k + 1] = ny / l; N[k + 2] = nz / l; }
		for (let i = 0; i < e.n; i++) { let b = 0.0225, m = -1; const x = e.p[i * 3], y = e.p[i * 3 + 1], z = e.p[i * 3 + 2]; for (let j = 0; j < d.n; j++) { if (d.mort[j]) continue; const a = p[j * 3] - x; if (a > 0.15 || a < -0.15) continue; const c = p[j * 3 + 1] - y, f = p[j * 3 + 2] - z, l = a * a + c * c + f * f; if (l < b) { b = l; m = j; } } this.voisins[i] = m; }
	}
	/** Contrôle : les deux chevilles sont-elles bien à l'intérieur de l'ourlet ? */
	jambesDedans() { const {p, nu, nv} = this.daraa, h: number[] = []; for (let i = 0; i < nu; i++) h.push(i); for (let i = nu - 1; i >= 0; i--) h.push((nv - 1) * nu + i); return this.corps.pose.pieds.every((c) => { let a = 0; for (let i = 0; i < h.length; i++) { const A = h[i] * 3, B = h[(i + 1) % h.length] * 3, x = p[A] - c[0], z = p[A + 2] - c[2], u = p[B] - c[0], w = p[B + 2] - c[2]; a += Math.atan2(x * w - z * u, x * u + z * w); } return Math.abs(a) > 3; }); }
	image(fps: number, sous = 18) {
		const dt = 1 / fps / sous, tenir = (n: Nappe) => (p: Float64Array) => { const c = this.corps, b = c.pose.buste; for (const {i, o, k} of n.fixes) for (let a = 0; a < 3; a++) { const y = b[a] + c.cote[a] * o[0] + c.haut[a] * o[1] + c.avant[a] * o[2]; p[i * 3 + a] += (y - p[i * 3 + a]) * k; } };
		for (let s = 0; s < sous; s++) {
			this.t += dt; this.corps.poser(this.pose(this.t)); this.capsules(); // mise en place : le tissu se pose lentement et les côtés se ferment peu à peu
			const pose = Math.min(1, (this.t - this.t0) / 1.1); this.coutures.forEach((c, i) => { this.daraa.cl[c] = 0.004 + this.ecart0[i] * Math.max(0, 1 - pose * 1.15); }); const calme = (1 - pose) * 14;
			this.daraa.pas(dt, 1.6 + calme, tenir(this.daraa), (n) => { if (s % 2) this.soi(n); this.choc(n, 0.12); });
			if (s % 6 === 0) this.proches();
			this.pan.pas(dt, 1.8 + calme, tenir(this.pan), (n) => { this.premier = 0; this.choc(n, 0.15); this.premier = 9; const p = n.p, d = this.daraa.p, N = this.nrm, c = this.corps, b = c.pose.buste;
				// devant, le pan retombe sous le menton : il ne vole jamais devant le visage
				for (let i = 0; i < n.n; i++) { if (n.tenu[i]) continue; const k = i * 3, x = p[k] - b[0], y = p[k + 1] - b[1], z = p[k + 2] - b[2], f = x * c.avant[0] + y * c.avant[1] + z * c.avant[2], h = x * c.haut[0] + y * c.haut[1] + z * c.haut[2] - 0.13; if (f > 0.02 && h > 0) { const e = h * Math.min(1, (f - 0.02) / 0.06) * 0.35; for (let a = 0; a < 3; a++) p[k + a] -= c.haut[a] * e; } }
			 for (let i = 0; i < n.n; i++) { const m = this.voisins[i] * 3; if (m < 0 || n.tenu[i]) continue; const e = (p[i * 3] - d[m]) * N[m] + (p[i * 3 + 1] - d[m + 1]) * N[m + 1] + (p[i * 3 + 2] - d[m + 2]) * N[m + 2], g = 0.013; if (e < g && e > -0.12) for (let a = 0; a < 3; a++) p[i * 3 + a] += N[m + a] * (g - e) * 0.6; } });
		}
	}
}
