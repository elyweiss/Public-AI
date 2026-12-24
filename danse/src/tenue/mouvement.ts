/**
 * La danse. Les gestes viennent de gestes.json, assemblés par regie.py sur les temps de la musique :
 * plan.json donne les pas (en secondes) et les clés [instant, orientation, buste penché, genoux, main droite, main gauche, tremblement, décalage].
 */
import {add, cro, nor, type Main, type Pose, type V} from './corps';
type Cle = [number, number, number, number, V, V, number, number];
export type Plan = {images: number; duree: number; debut: number; parties: number; battements: number[]; pas: number[]; cles: Cle[]; couleurs: {daraa: string; broderie: string; turban: string; blanc: string; cuir: string}; lunettes: boolean; lieu: string; moment: string; public: {nombre: number; tape: boolean; voiles: string | null}};
let CLES: Cle[] = [], K: number[][] = [], PAS: number[] = [0, 0.5], TEMPS: number[] = [0, 0.5];
export const configurer = (p: Plan) => { CLES = p.cles; K = CLES.map((c) => [c[1], c[2], c[3], ...c[4], ...c[5], c[6], c[7]]); PAS = p.pas; TEMPS = p.battements; };
/** Position dans une suite d'instants : 3,5 = entre le 4e et le 5e. */
const rang = (B: number[], t: number) => { const n = B.length, a = B[1] - B[0], z = B[n - 1] - B[n - 2]; if (t <= B[0]) return (t - B[0]) / a; if (t >= B[n - 1]) return n - 1 + (t - B[n - 1]) / z; let i = 0, j = n - 1; while (j - i > 1) { const m = (i + j) >> 1; if (B[m] <= t) i = m; else j = m; } return i + (t - B[i]) / (B[i + 1] - B[i]); };
/** Temps de la musique (le public tape des mains dessus). */
export const mesure = (t: number) => rang(TEMPS, t);
const instant = (m: number) => { const B = PAS, n = B.length; return m < 0 ? B[0] + m * (B[1] - B[0]) : m >= n ? B[n - 1] + (m - n + 1) * (B[n - 1] - B[n - 2]) : B[m]; };
/** Courbe douce qui passe par chaque clé, sans dépasser (Hermite monotone). */
export const lire = (t: number) => {
	let i = 0; while (i < CLES.length - 2 && t > CLES[i + 1][0]) i++;
	const T = (k: number) => CLES[k][0], h = T(i + 1) - T(i), x = Math.max(0, Math.min(1, (t - T(i)) / h));
	const pente = (k: number, j: number) => { if (k <= 0 || k >= K.length - 1) return 0; const a = (K[k][j] - K[k - 1][j]) / (T(k) - T(k - 1)), b = (K[k + 1][j] - K[k][j]) / (T(k + 1) - T(k)); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
	return K[i].map((a, j) => { const b = K[i + 1][j], m0 = pente(i, j) * h, m1 = pente(i + 1, j) * h, x2 = x * x, x3 = x2 * x; return a * (2 * x3 - 3 * x2 + 1) + m0 * (x3 - 2 * x2 + x) + b * (3 * x2 - 2 * x3) + m1 * (x3 - x2); });
};
const rad = Math.PI / 180, tour = (a: number, r: number, y: number, f: number): V => [Math.cos(a) * r + Math.sin(a) * f, y, -Math.sin(a) * r + Math.cos(a) * f];
const doux = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const orient = (t: number) => lire(t)[0] * rad;
const base = (a: number, x: number, i: number): V => add(tour(a, (i ? 1 : -1) * 0.135, 0, i === 0 ? 0.03 : -0.03), [x, 0, 0]);

export const pose = (t: number): Pose => {
	const k = lire(t), a = k[0] * rad, ph = rang(PAS, t), vie = doux((t + 1.6) / 1.2), osc = Math.cos(ph * Math.PI * 2) * vie, cote = Math.cos(ph * Math.PI) * vie, tr = k[9] * vie;
	const penche = (k[1] + 2.5 * osc) * rad, plie = 0.03 + k[2] + 0.028 * (0.5 + 0.5 * osc) * (0.5 + tr);
	// pas : un pied se pose sur chaque temps, l'autre porte le poids
	const n = Math.floor(ph), x = ph - n, qui = ((n + 1) % 2 + 2) % 2, pieds: V[] = [], orteils: V[] = [];
	for (const i of [0, 1]) {
		const der = i === qui ? n - 1 : n, tT = instant, w = vie * (i === qui ? doux((x - 0.35) / 0.6) : 0), o0 = orient(tT(der)), o1 = orient(tT(der + 2)), x0 = lire(tT(der))[10], x1 = lire(tT(der + 2))[10], o = o0 + (o1 - o0) * w, av = i === qui ? 0.05 * Math.sin(Math.PI * w) : 0;
		const p = base(o, x0 + (x1 - x0) * w, i); p[1] = vie * (i === qui ? 0.065 * Math.sin(Math.PI * w) : 0); pieds[i] = add(p, tour(o, 0, 0, av)); orteils[i] = tour(o + (i ? 1 : -1) * 0.24, 0, 0, 1);
	}
	const hanche = add([k[10], 0.85 - plie, 0], tour(a, 0.028 * cote, 0, -0.2 * Math.sin(penche))), roulis = 0.05 * cote * (0.5 + tr), ep = a + 0.11 * Math.sin(ph * Math.PI) * (0.4 + tr) * vie;
	const haut = nor(add(tour(ep, Math.sin(roulis), 0, Math.sin(penche)), [0, Math.cos(penche), 0])), buste = add(hanche, haut, 0.585);
	const c = nor(cro(haut, tour(ep, 0, 0, 1))), f = cro(c, haut), L = (o: V, r: number, u: number, v: number): V => add(add(add(o, c, r), haut, u), f, v);
	const cou = nor(add(add([0, 0.75, 0], haut, 0.6), tour(a, 0, 0, 0.12))), tete = add(add(buste, haut, 0.1), cou, 0.235);
	const main = (g: number, v: number[]): Main => {
		const e = L(buste, g * 0.175, 0, 0), q = tr * 0.035 * Math.sin(ph * Math.PI * 2 + (g > 0 ? 0 : 0.8)), p = L(e, g * v[0], v[1] + 0.03 * osc * tr + q, v[2] + q), d = nor(add(p, e, -1)), ouvert = Math.max(0, Math.min(1, (v[1] + 0.45) / 0.4));
		const doigts = nor(add(d, haut, 0.35 * ouvert)); return {p, f: doigts, n: nor(add(add([0, 0, 0], c, -g * (1 - ouvert)), add([0, 0, 0], haut, -0.9 * ouvert - 0.1))), c: [0.22, 0.27, 0.32, 0.36], pouce: [0.5, 0.8, 0.25], coude: nor(add(add([0, 0, 0], f, -1), haut, -0.4))};
	};
	const regard = a - 0.45 * Math.sin(a) * doux(Math.abs(Math.sin(a / 2)) * 1.8);
	return {hanche, buste, tourne: ep, bassin: a, pieds: pieds as [V, V], orteils: orteils as [V, V], genoux: tour(a, 0, 0, 1), tete, rot: [penche * 0.32 + 0.05 * osc * (0.4 + tr), regard, -roulis * 0.8], d: main(-1, k.slice(3, 6)), g: main(1, k.slice(6, 9))};
};
