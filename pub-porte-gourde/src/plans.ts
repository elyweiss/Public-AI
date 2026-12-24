/** Jeu du bonhomme et mouvements de caméra, plan par plan. t = secondes depuis le début du plan. */
import {mix3, mixMain, nor, type Main, type Pose, type V} from './avatar/corps';
import {at, clamp, doux, E, lerp} from './outils';
import {EXPR, melExpr, type Expr} from './avatar/visage';
import type {Lieu} from './decor';
import {choix, deuxEnUn, ecran, entrainement, montant, OU, parc, parTerre} from './lieux';
export type Cam = {p: V; c: V; fov: number};
export type Plan = {a: number; b: number; lieu: () => Lieu; cravate: boolean; net?: V; jeu: (t: number, T: number) => {pose: Pose; e: Expr}; cam: (p: number) => Cam; camT?: (t: number) => Cam; boite: [V, V]};
const S = Math.sin, cam = (a: Cam, b: Cam) => (p: number): Cam => ({p: mix3(a.p, b.p, p), c: mix3(a.c, b.c, p), fov: lerp(a.fov, b.fov, p)});
const main = (p: V, f: V, n: V, c: Main['c'], pouce: V, coude: V): Main => ({p, f: nor(f), n: nor(n), c, pouce, coude});
const cligne = (e: Expr, t: number, ...q: number[]): Expr => { let k = 1; for (const x of q) k = Math.min(k, Math.abs(t - x) < 0.1 ? Math.abs(t - x) / 0.1 : 1); return k < 1 ? {...e, oeil: e.oeil * k} : e; };
const suite = (t: number, e0: Expr, ...q: [number, Expr][]) => q.reduce((v, [a, e]) => (t > a ? melExpr(v, e, at(t, a, 0.28, E.arrive)) : v), e0);
const assis = (y = 0): Pick<Pose, 'pieds' | 'genoux'> => ({pieds: [[-0.17, y, 0.36], [0.18, y, 0.42]], genoux: [0, 0.35, 1]});
const debout = (): Pick<Pose, 'pieds' | 'genoux'> => ({pieds: [[-0.16, 0, 0.02], [0.17, 0, -0.02]], genoux: [0, 0, 1]});
const HANCHE = (x: number, dy: number): Main => main([0.365 + x, 0.93 + dy, 0.1], [-0.75, -0.35, 0.55], [-0.55, 0, -0.75], [0.35, 0.4, 0.45, 0.5], [0.5, 0.5, -0.2], [1, 0.1, -0.5]);
const SURPRIS: Expr = {...EXPR.triste, oeil: 1.1, sg: [0.1, 0.2, 0.06], sd: [0.1, 0.2, 0.06], sourire: -0.6, large: 0.09, ouvre: 0};
const vers = (e: Expr, rx: number, ry: number): Expr => ({...e, rx, ry});
/** Décale toute la pose en x. */
const dec = (p: Pose, x: number, z = 0): Pose => { const f = (v: V): V => [v[0] + x, v[1], v[2] + z]; return {...p, hanche: f(p.hanche), buste: f(p.buste), tete: f(p.tete), pieds: [f(p.pieds[0]), f(p.pieds[1])], d: {...p.d, p: f(p.d.p)}, g: {...p.g, p: f(p.g.p)}}; };
type Mots = (phrase: number, mot: number) => number;

export const faire = (fin: number, coupes: number[], m: Mots): Plan[] => {
	const c = [0, ...coupes, fin], mo = (p: number, k: number) => m(p, k) - c[p];
	const tombe = mo(0, 6) - 0.1, colle = mo(1, 5) + 0.12;
	const RAVI = (t: number): Expr => suite(t, EXPR.content, [0.25, EXPR.ravi]);
	return [
		// 1. la gourde par terre
		{a: 0, b: c[1], lieu: () => parTerre(tombe), cravate: false, boite: [[-0.78, -0.03, -0.35], [0.78, 1.85, 0.95]],
			jeu: (t) => { const r = S(t * 2.2) * 0.005, k = at(t, mo(0, 1), 0.4), u = at(t, tombe + 0.3, 0.25), st = E.rebond(clamp((t + 0.12) / 0.4));
				const stop = main([-0.36, 1.33 + 0.05 * st + r, 0.42 + 0.06 * st], [0.08, 0.98, 0.18], [0.1, -0.18, 1], [0.02, 0.02, 0.03, 0.05], [1, 0.45, 0.1], [-0.9, -0.9, -0.2]), rep = main([-0.4, 0.97, 0.16], [0.15, -0.75, 0.6], [0.9, 0, -0.2], [0.4, 0.45, 0.5, 0.55], [0.3, 0.8, 0.3], [-1, -0.2, -0.4]);
				const mon = main([0.42, 1.0 + r, 0.36], [0.12, -0.72, 0.62], [-0.7, -0.35, -0.4], [0, 0.92, 0.95, 1], [-0.4, 0.6, 0.6], [1, -0.2, -0.3]);
				return {pose: {hanche: [0, 0.84, 0], buste: [0, 1.44 + r, 0.03 + 0.02 * k], tourne: 0.12 * (1 - k) - 0.14 * k, ...debout(), tete: [0.02 * k, 1.87 + r + 0.012 * u, 0.09 + 0.03 * k], rot: [0.3 * k, 0.38 * k, 0.05 * (1 - k) - 0.05 * k], d: mixMain(stop, rep, at(t, mo(0, 2), 0.4)), g: mixMain(HANCHE(0, r), mon, k)}, e: cligne(suite(t, {...EXPR.neutre, sd: [0.08, -0.1, 0.05], sg: [0.08, -0.1, 0.05]}, [mo(0, 2), vers(EXPR.pensif, 0.06, -0.07)], [tombe + 0.2, vers(SURPRIS, 0.06, -0.08)]), t, 0.75)}; },
			cam: cam({p: [-0.1, 1.55, 3.7], c: [0.02, 1.2, 0.1], fov: 36}, {p: [-0.25, 1.72, 4.5], c: [0.05, 1.0, 0.15], fov: 36})},
		// 2. la sacoche se colle au montant
		{a: c[1], b: c[2], lieu: () => montant(undefined, colle), cravate: false, net: [0, 1.6, 0.0], boite: [[-0.95, -0.03, -0.75], [0.45, 1.75, 0.5]],
			jeu: (t) => { const k = at(t, 0.15, 0.5, E.rebond), r = S(t * 2.2) * 0.005 + 0.025 * Math.exp(-(((t - colle - 0.12) / 0.1) ** 2));
				const bas = main([-0.36, 0.96, 0.18], [0.2, -0.7, 0.7], [0.9, 0, -0.2], [0.5, 0.55, 0.6, 0.65], [0.3, 0.8, 0.3], [-1, -0.2, -0.4]), mon = main([-0.2, 1.3 + r, 0.56], [0.95, 0.06, 0.1], [0.1, 0.35, -1], [0, 0.95, 0.97, 1], [0.2, 0.7, 0.6], [-1, -0.8, 0.3]);
				return {pose: dec({hanche: [0, 0.84, 0], buste: [0, 1.44 + r, 0.03], tourne: 0.15, ...debout(), tete: [0.01, 1.87 + r * 1.3, 0.1], rot: [0.06, 0.22 - 0.1 * k, 0.09 * k], d: mixMain(bas, mon, k), g: HANCHE(0, r)}, -0.2, -0.32), e: cligne(suite(t, vers(EXPR.content, 0.08, -0.05), [colle, {...EXPR.etonne, ouvre: 0.6, large: 0.12}], [colle + 0.55, EXPR.ravi]), t, 0.6)}; },
			cam: cam({p: [0.0, 1.5, 3.75], c: [0.0, 1.38, 0.2], fov: 36}, {p: [0.06, 1.48, 3.2], c: [0.0, 1.39, 0.25], fov: 36})},
		// 3. au montant pendant la séance
		{a: c[2], b: c[3], lieu: entrainement, cravate: false, net: [0, 1.4, 0.22], boite: [[-0.85, -0.03, -0.35], [0.62, 1.6, 0.85]],
			jeu: (t) => { const u = 0.5 - 0.5 * Math.cos(t * 4.6), r = 0.012 * u, a = -0.35 + 1.75 * u, f: V = [0.05, S(a), Math.cos(a)], n: V = [0.05, Math.cos(a), -S(a)];
				return {pose: {hanche: [-0.1, 0.62, -0.06], buste: [-0.1, 1.22 + r, 0.02], tourne: 0.05, pieds: [[-0.29, 0, 0.36], [0.08, 0, 0.42]], genoux: assis().genoux, tete: [-0.1, 1.65 + r * 1.3, 0.09], rot: [0.02, -0.12 + 0.35 * at(t, 1.2, 0.35), 0.05 * at(t, 1.2, 0.35)],
					d: main([-0.46, 0.98 + 0.33 * S(a) * 0.9 + 0.02, 0.05 + 0.33 * Math.cos(a) * 0.95], f, n, [0.85, 0.87, 0.9, 0.92], [0.3, 0.75, 0.7], [-0.5, -1, -0.5]), g: main([0.13, 0.76, 0.3], [-0.1, -0.35, 1], [0, -1, -0.3], [0.25, 0.27, 0.3, 0.33], [0.7, 0.7, 0.2], [1, 0.1, -0.2])}, e: cligne(suite(t, EXPR.concentre, [1.2, EXPR.content], [1.75, EXPR.ravi]), t, 0.7)}; },
			cam: cam({p: [0.25, 1.5, 4.25], c: [0.0, 1.18, 0.1], fov: 36}, {p: [0.15, 1.46, 3.8], c: [0.0, 1.22, 0.1], fov: 36})},
		// 4. gourde ici, téléphone là
		{a: c[3], b: c[4], lieu: () => montant([mo(3, 1), mo(3, 4), c[4] - c[3]]), cravate: false, net: [OU[0], 1.25, OU[2] + 0.38], boite: [[-1.05, -0.03, -1.3], [0.35, 1.75, 0.1]],
			jeu: (t) => { const r = S(t * 2.2) * 0.005; return {pose: dec({hanche: [0, 0.84, 0], buste: [0, 1.44 + r, 0.03], tourne: 0.15, ...debout(), tete: [0.01, 1.87 + r * 1.3, 0.1], rot: [0.22, 0.25, 0.08], d: main([-0.36, 0.96, 0.18], [0.2, -0.7, 0.7], [0.9, 0, -0.2], [0.5, 0.55, 0.6, 0.65], [0.3, 0.8, 0.3], [-1, -0.2, -0.4]), g: HANCHE(0, r)}, -0.34, -0.9), e: vers(RAVI(t - 1), 0.06, -0.06)}; },
			cam: cam({p: [0, 1.6, 2.6], c: [0.13, 1.35, 0.4], fov: 36}, {p: [0, 1.6, 2.6], c: [0.13, 1.35, 0.4], fov: 36}),
			camT: (t) => { const q = at(t, mo(3, 3) - 0.1, 0.5, doux), z = 0.06 * t; return {p: [0.12, 1.56 - 0.2 * q, 2.2 - z], c: [0.15, 1.5 - 0.22 * q, 0.45], fov: 36}; }},
		// 5. la photo de la salle, entière
		{a: c[4], b: c[5], lieu: ecran, cravate: false, net: [0.1, 1.4, 0.25], boite: [[-1.15, -0.03, -0.65], [0.4, 1.75, 0.6]],
			jeu: (t) => { const k = at(t, 0.1, 0.5, E.rebond), l = at(t, mo(4, 4), 0.35), r = S(t * 2.2) * 0.005;
				const mon = main([-0.18, 1.36 + r - 0.05 * l, 0.62], [0.9, 0.12 - 0.3 * l, 0.12], [0.1, 0.35, -1], [0, 0.95, 0.97, 1], [0.2, 0.7, 0.6], [-1, -0.8, 0.3]), bas = main([-0.36, 0.96, 0.18], [0.2, -0.7, 0.7], [0.9, 0, -0.2], [0.5, 0.55, 0.6, 0.65], [0.3, 0.8, 0.3], [-1, -0.2, -0.4]);
				return {pose: dec({hanche: [0, 0.84, 0], buste: [0, 1.44 + r, 0.03], tourne: 0.2, ...debout(), tete: [0.0, 1.87 + r * 1.3, 0.1], rot: [0.05, 0.3 - 0.32 * l, 0.07 * k], d: mixMain(bas, mon, k), g: HANCHE(0, r)}, -0.42, -0.2), e: cligne(suite(t, vers(EXPR.content, 0.08, -0.03), [mo(4, 4), EXPR.ravi]), t, 0.8)}; },
			cam: cam({p: [0.02, 1.5, 4.45], c: [0.0, 1.36, 0.2], fov: 36}, {p: [0.06, 1.47, 4.05], c: [0.01, 1.38, 0.25], fov: 36})},
		// 6. la pochette se détache
		{a: c[5], b: c[6], lieu: () => deuxEnUn(mo(5, 4)), cravate: false, net: [0, 1.5, 0.2], boite: [[-0.85, -0.03, -0.45], [0.75, 1.75, 0.75]],
			jeu: (t) => { const q = mo(5, 4), k = at(t, q, 0.45, E.rebond), r = S(t * 2.2) * 0.004 + 0.03 * Math.exp(-(((t - q - 0.15) / 0.12) ** 2)) - 0.02 * Math.exp(-(((t - q + 0.12) / 0.1) ** 2));
				const bas = (g: number) => main([g * 0.27, 1.13, 0.2], [g * -0.35, 0.1, 0.9], [-g, 0, -0.2], [0.3, 0.34, 0.38, 0.42], [0.2, 0.9, 0.3], [g, -0.6, -0.1]), ouv = (g: number) => main([g * 0.46, 1.36 + r, 0.12], [g * 0.5, 0.45, 0.75], [g * -0.2, 0.95, 0.1], [0.06, 0.08, 0.1, 0.14], [0.9, 0.5, 0], [g * 0.7, -1, -0.2]);
				return {pose: {hanche: [0, 0.84, -0.12], buste: [0, 1.44 + r, -0.08], tourne: 0, ...debout(), pieds: [[-0.16, 0, -0.1], [0.17, 0, -0.14]], tete: [0, 1.89 + r * 1.3, -0.02], rot: [0.16 - 0.16 * k, 0.12 * S(t * 2) * k, 0.04 * S(t * 3) * k], d: mixMain(bas(-1), ouv(-1), k), g: mixMain(bas(1), ouv(1), k)}, e: suite(t, vers(EXPR.concentre, 0, -0.07), [q, EXPR.ravi])}; },
			cam: cam({p: [0.1, 1.58, 4.3], c: [0.02, 1.36, 0], fov: 36}, {p: [0, 1.55, 3.9], c: [0.0, 1.37, 0], fov: 36})},
		// 7. en bandoulière
		{a: c[6], b: c[7], lieu: parc, cravate: false, boite: [[-0.78, -0.03, -0.45], [0.7, 1.75, 0.6]],
			jeu: (t) => { const P = 0.7, w = (Math.PI * 2 * t) / P, pas = (o: number): V => { const q = ((((t / P + o) % 1) + 1) % 1); return q < 0.5 ? [0, 0, 0.2 - 0.8 * q] : [0, 0.13 * S((q - 0.5) * 2 * Math.PI), -0.2 + 0.4 * doux((q - 0.5) * 2)]; }, a = pas(0), b = pas(0.5), y = 0.018 * Math.cos(w * 2), br = S(w);
				return {pose: {hanche: [0.012 * S(w), 0.83 + y, 0], buste: [0, 1.43 + y, 0.03], tourne: 0.1 * br, pieds: [[-0.12, a[1], a[2]], [0.12, b[1], b[2]]], genoux: [0, 0, 1], tete: [0.008 * S(w), 1.865 + y * 1.2, 0.07], rot: [-0.03, 0.2 * at(t, 0.5, 0.4) - 0.1, 0.05 * S(w)],
					d: main([-0.39, 0.98 + 0.03 * Math.abs(br), 0.08 + 0.2 * br], [0.1, -0.6, 0.75], [0.95, 0, -0.1], [0.55, 0.6, 0.65, 0.7], [0.3, 0.8, 0.3], [-0.6, -0.2, -1]), g: main([0.1, 1.17 + y, 0.33], [-0.8, 0.55, 0.05], [0, 0.1, -1], [0.55, 0.58, 0.62, 0.66], [0.2, 0.8, 0.5], [1, -0.7, 0.1])}, e: cligne(suite(t, EXPR.content, [1.0, EXPR.ravi]), t, 0.5)}; },
			cam: cam({p: [0.75, 1.3, 4.3], c: [0.05, 1.0, 0], fov: 36}, {p: [0.5, 1.3, 3.95], c: [0.06, 1.07, 0], fov: 36})},
		// 8. les trois couleurs
		{a: c[7], b: fin, lieu: () => choix([mo(7, 0), mo(7, 1), mo(7, 3)]), cravate: false, net: [0, 1.5, 0.2], boite: [[-0.85, -0.03, -0.45], [0.75, 1.75, 0.75]],
			jeu: (t) => { const n = at(t, 0.05, 0.3), v = at(t, mo(7, 2), 0.35), q = at(t, mo(7, 5), 0.4), po = at(t, mo(7, 7) + 0.35, 0.6, E.rebond), r = S(t * 2.1) * 0.005;
				const ouvreD = (h: number) => main([-0.44, 1.32 + 0.08 * h + r, 0.16], [-0.5, 0.35, 0.8], [0.2, 0.95, 0.1], [0.08, 0.1, 0.12, 0.16], [0.9, 0.5, 0], [-0.7, -1, -0.2]), ouvreG = (h: number) => main([0.45, 1.32 + 0.08 * h + r, 0.16], [0.5, 0.35, 0.8], [-0.2, 0.95, 0.1], [0.08, 0.1, 0.12, 0.16], [0.9, 0.5, 0], [0.7, -1, -0.2]);
				const pou = main([-0.5, 1.56 + S(t * 2.4) * 0.008, 0.36], [0.5, 0.04, 0.87], [0.87, 0, -0.5], [1, 1, 1, 1], [1, 0.02, -0.05], [-0.9, -0.8, -0.3]);
				return {pose: {hanche: [0, 0.84, -0.12], buste: [0, 1.44 + r, -0.08], tourne: 0.08 * (v - n) , ...debout(), pieds: [[-0.16, 0, -0.1], [0.17, 0, -0.14]], tete: [0.02 * (2 * v - n) * (1 - q), 1.89 + r * 1.3, -0.02], rot: [0.12 * (1 - q), (-0.35 * n + 0.7 * v) * (1 - q), -0.07 * n + 0.14 * v - 0.03 * q], d: mixMain(ouvreD(n - v + q), pou, po), g: ouvreG(v)}, e: cligne(suite(t, vers(EXPR.content, -0.07, -0.05), [mo(7, 2), vers(EXPR.content, 0.07, -0.05)], [mo(7, 5), EXPR.content], [mo(7, 7) + 0.35, EXPR.ravi], [fin - c[7] - 0.75, EXPR.content]), t, 0.95)}; },
			cam: cam({p: [0.12, 1.6, 4.55], c: [0.03, 1.38, 0], fov: 36}, {p: [0.0, 1.56, 4.2], c: [0.03, 1.4, 0], fov: 36})},
	];
};
