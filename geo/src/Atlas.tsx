import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import {geoGraticule10, geoOrthographic, geoPath} from 'd3-geo';
import {C, E, FONT, GrandNombre, H, Pastille, W, at, clamp, compter, lerp, melange, useT} from './base';
import type {Donnees, Forme, P2, Plan} from './types';

export type Cadre = {x: number; y: number; s: number};
type Etat = {t: number; d: number; ctx: boolean; c: Cadre};
export const ATLAS = new Set(['globe', 'taille', 'nombre', 'points', 'superpose', 'routes', 'villes', 'population', 'contour', 'date', 'bilan', 'final']);
const SOMBRES = new Set(['routes', 'villes', 'population', 'final']);
const GLOBE = {x: 540, y: 940};
const graticule = geoGraticule10();

const boite = (f: {w: number; h: number}, x: number, y: number, w: number, h: number): Cadre => ({x, y, s: Math.min(w / f.w, h / f.h)});
const cadreCtx = (d: Donnees): Cadre => {
	const s = Math.min(980 / d.ctx.w, 960 / d.ctx.h);
	return {x: 540 - d.ctx.x * s, y: 900 - d.ctx.y * s, s};
};
/** Deux formes l'une au-dessus de l'autre, à la même échelle. */
const duo = (d: Donnees, p: Plan) => {
	const a = d.ctx.moi, b = p.autre as Forme;
	const s = Math.min(860 / a.w, 860 / b.w, 830 / (a.h + b.h));
	const grandMoi = (p.moi?.length ?? 0) >= (p.lui?.length ?? 0);
	const [g, q] = grandMoi ? [a, b] : [b, a];
	const libre = 900 - (g.h + q.h) * s;
	const yg = 430 + libre * 0.35 + (g.h * s) / 2, yq = 430 + libre * 0.75 + g.h * s + (q.h * s) / 2;
	const cg = {x: 540, y: yg, s}, cq = {x: 500, y: yq, s};
	return {moi: grandMoi ? cg : cq, lui: grandMoi ? cq : cg, grandMoi};
};
const cadreDe = (d: Donnees, p: Plan): Cadre => {
	const f = d.ctx.moi;
	switch (p.type) {
		case 'points': return duo(d, p).moi;
		case 'superpose': { const o = p.autre as Forme; const m = {w: Math.max(f.w, o.w), h: Math.max(f.h, o.h)}; return boite(m, 540, p.nombre ? 740 : 850, 860, p.nombre ? 600 : 780); }
		case 'nombre': case 'taille': case 'contour': return p.nombre ? boite(f, 540, 740, 840, 590) : boite(f, 540, 890, 880, 860);
		case 'population': return p.nombre ? boite(f, 540, 740, 860, 600) : boite(f, 540, 880, 880, 840);
		case 'date': return boite(f, 540, p.rang ? 540 : 600, 620, p.rang ? 240 : 330);
		case 'villes': {
			// La caméra s'approche quand les villes citées tiennent dans un coin de la carte.
			const tout = boite(f, 540, 860, 860, 820), v = (p.villes ?? []).map((x) => x.xy), xs = v.map((q) => q[0]), ys = v.map((q) => q[1]);
			const l = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
			const s = Math.min(tout.s * (v.length > 1 ? 4 : 2.2), 520 / Math.max(l, 1e-4), 560 / Math.max(h, 1e-4));
			if (s < tout.s * 1.25) return tout;
			return {x: 580 - ((Math.max(...xs) + Math.min(...xs)) / 2) * s, y: 880 - ((Math.max(...ys) + Math.min(...ys)) / 2) * s, s};
		}
		case 'bilan': return boite(f, 540, 545, 640, 260);
		default: return boite(f, 540, 860, 860, 820);
	}
};

/** Tout ce qui ne dépend pas du temps : étapes de la forme, couleurs, repères du globe. */
export const preparerAtlas = (d: Donnees) => {
	const K = cadreCtx(d);
	const plat = clamp(d.plans[0].voix + (d.plans[0].dit - d.plans[0].voix) * 0.32, 0.9, 1.7);
	const etapes: Etat[] = [];
	d.plans.forEach((p, i) => {
		if (!ATLAS.has(p.type)) return;
		const prec = d.plans[i - 1];
		const cache = prec && !ATLAS.has(prec.type); // la scène d'avant couvre tout : on se place sans se montrer
		const t = i === 0 ? plat : cache ? Math.min(prec.a + 1.0, p.a - 0.3) : p.a - 0.05;
		const dur = cache ? 0.01 : 0.95;
		if (p.type === 'globe' && p.taille) {
			etapes.push({t, d: dur, ctx: true, c: K});
			etapes.push({t: Math.max(t + 1.15, p.a + (p.dit - p.a) * 0.55), d: 1.0, ctx: false, c: d.ctx.genre === 'usa' ? {x: 540, y: 850, s: K.s} : boite(d.ctx.moi, 540, 880, 860, 820)});
		} else etapes.push({t, d: i === 0 ? 1.0 : dur, ctx: p.type === 'globe' || p.type === 'final', c: p.type === 'globe' || p.type === 'final' ? K : cadreDe(d, p)});
	});
	return {K, plat, etapes};
};
export type Reperes = ReturnType<typeof preparerAtlas>;

const enChemin = (pts: number[][]) => 'M' + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L') + 'Z';
export const chemin = (f: Forme, c: Cadre) => f.rings.map((r) => enChemin((r.xy as P2[]).map((p) => [c.x + p[0] * c.s, c.y + p[1] * c.s]))).join('');

/** Contour du lieu à l'écran à l'instant t : sert aussi de porte entre la carte et les autres scènes. */
export const silhouette = (d: Donnees, R: Reperes, t: number): {anneaux: number[][][]; coeur: [number, number]; rayon: number; cadre: Cadre} => {
	let i = -1;
	R.etapes.forEach((e, k) => { if (t >= e.t) i = k; });
	const place = (e: Etat, xy: P2, ctx: P2): [number, number] => (e.ctx ? [e.c.x + ctx[0] * e.c.s, e.c.y + ctx[1] * e.c.s] : [e.c.x + xy[0] * e.c.s, e.c.y + xy[1] * e.c.s]);
	const b = R.etapes[Math.max(0, i)], a = R.etapes[Math.max(0, i - 1)];
	const p = i <= 0 ? 1 : at(t, b.t, b.d, E.pose);
	const souffle = 1 + 0.028 * Math.sin(t * 0.75);
	const anneaux = d.ctx.moi.rings.map((r) => (r.xy as P2[]).map((q, k) => {
		const c = (r.ctx as P2[])[k], u = place(a, q, c), v = place(b, q, c);
		const x = lerp(u[0], v[0], p), y = lerp(u[1], v[1], p);
		return b.ctx ? [x, y] : [b.c.x + (x - b.c.x) * souffle, b.c.y + (y - b.c.y) * souffle];
	}));
	// Le point le plus intérieur, retrouvé à l'écran à partir de son plus proche sommet du contour.
	const [hx, hy, hr] = d.coeur;
	let best = [0, 0], m = 1e9;
	d.ctx.moi.rings.forEach((r, j) => (r.xy as P2[]).forEach((q, k) => { const e = Math.hypot(q[0] - hx, q[1] - hy); if (e < m) { m = e; best = [j, k]; } }));
	const s = b.ctx ? b.c.s * (d.ctx.genre === 'usa' && d.nom === 'Alaska' ? 0.36 : 1) : lerp(a.ctx ? b.c.s : a.c.s, b.c.s, p);
	const q = (d.ctx.moi.rings[best[0]].xy as P2[])[best[1]], v = anneaux[best[0]][best[1]];
	const cadre = {x: lerp(a.ctx ? b.c.x : a.c.x, b.c.x, p), y: lerp(a.ctx ? b.c.y : a.c.y, b.c.y, p), s: s * (b.ctx ? 1 : souffle)};
	return {anneaux, coeur: [v[0] + (hx - q[0]) * s, v[1] + (hy - q[1]) * s], rayon: Math.max(2, hr * s), cadre};
};
export const sombreAtlas = (d: Donnees, t: number) => {
	let v = 0;
	d.plans.forEach((p) => { if (ATLAS.has(p.type) && t >= p.a - 0.05) v = lerp(v, SOMBRES.has(p.type) ? 1 : 0, at(t, p.a - 0.05, 0.4, E.pose)); });
	return v;
};
const FILS: Record<string, string> = {points: '#ffffff', routes: '#22252e', villes: '#2a2e39', population: '#1b1e26', contour: '#e4e5ea', nombre: '#ffffff', taille: '#ffffff'};
const remplissage = (d: Donnees, t: number) => {
	let v = C.rouge;
	d.plans.forEach((p) => {
		if (!ATLAS.has(p.type) || t < p.a - 0.05) return;
		const cible = (p.type === 'nombre' || p.type === 'taille') && !p.moi ? C.rouge : FILS[p.type] ?? C.rouge;
		v = melange(v, cible, at(t, p.a - 0.05, 0.55));
	});
	return v;
};

const contourVisible = (d: Donnees, t: number) => {
	let v = 0;
	d.plans.forEach((p) => { if (ATLAS.has(p.type) && t >= p.a - 0.05) v = lerp(v, FILS[p.type] && (p.moi || !['nombre', 'taille'].includes(p.type)) ? 1 : 0, at(t, p.a - 0.05, 0.55)); });
	return v;
};

export const Atlas: React.FC<{d: Donnees; R: Reperes}> = ({d, R}) => {
	const t = useT();
	const nuit = sombreAtlas(d, t);
	const S = silhouette(d, R, t);
	const p0 = d.plans[0], globe = p0.type === 'globe';
	const plat = globe ? at(t, R.plat, 1.0, E.pose) : 1;
	const cour = d.plans.filter((p) => ATLAS.has(p.type) && t >= p.a - 0.1 && t < p.b + 0.45);
	const fin = d.plans[d.plans.length - 1];
	const c = S.cadre;

	// ---- globe
	const tour = at(t, -0.5, R.plat + 0.75);
	const proj = geoOrthographic().rotate([lerp(-d.centre[0] + 150, -d.centre[0], tour), lerp(-d.centre[1] * 0.2, -d.centre[1] * 0.8, tour)]).scale(lerp(395, 455, tour)).translate([GLOBE.x, GLOBE.y]).clipAngle(90).precision(0.5);
	const path = geoPath(proj);
	const deplier = (rings: Forme['rings'], k: Cadre) => {
		if (plat <= 0) return path({type: 'MultiPolygon', coordinates: rings.map((r) => [r.ll])} as never) ?? '';
		return rings.map((r) => enChemin((r.ll as P2[]).map((q, i) => {
			const x = k.x + (r.ctx as P2[])[i][0] * k.s, y = k.y + (r.ctx as P2[])[i][1] * k.s;
			if (plat >= 1) return [x, y];
			const o = proj(q) ?? [GLOBE.x, GLOBE.y];
			return [lerp(o[0], x, plat), lerp(o[1], y, plat)];
		}))).join('');
	};
	const moi = plat < 1 ? deplier(d.ctx.moi.rings, R.K) : S.anneaux.map(enChemin).join('');
	const suite = d.plans[1];
	const ctxDebut = globe ? 1 - at(t, suite.a - 0.05, 0.5) : 0;
	const survol = globe && p0.taille ? at(t, R.etapes[1].t, 0.7) * (1 - at(t, suite.a, 0.6)) : 0;
	const couleur = remplissage(d, t);
	const bord = melange('#c9ccd5', '#5b6070', nuit);
	const dernier = cour[cour.length - 1];
	const petit = R.etapes[0].ctx && S.rayon < 16;

	return (
		<AbsoluteFill style={{background: melange(C.page, C.nuit, nuit)}}>
			<AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 45%, #ffffff 0%, rgba(255,255,255,0) 60%)', opacity: 1 - nuit}} />
			<AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 46%, #1a1d26 0%, rgba(8,9,12,0) 62%)', opacity: nuit}} />
			<svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{position: 'absolute'}}>
				<defs>
					<radialGradient id="mer" cx="0.36" cy="0.28" r="0.85"><stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#e9eaee" /><stop offset="1" stopColor="#b9bcc6" /></radialGradient>
					<radialGradient id="limbe" cx="0.36" cy="0.28" r="0.85"><stop offset="0.5" stopColor="#0d0d1a" stopOpacity="0" /><stop offset="1" stopColor="#0d0d1a" stopOpacity="0.28" /></radialGradient>
					<filter id="flouS" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="26" /></filter>
					<filter id="lueur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9" /></filter>
				</defs>
				{plat < 1 ? (
					<g opacity={1 - clamp(plat * 1.7)} transform={`translate(${GLOBE.x} ${GLOBE.y}) scale(${1 + plat * 0.5}) translate(${-GLOBE.x} ${-GLOBE.y})`}>
						<ellipse cx={GLOBE.x + 20} cy={GLOBE.y + proj.scale() + 70} rx={proj.scale() * 0.72} ry={34} fill="#0d0d1a" opacity={0.22} filter="url(#flouS)" />
						<circle cx={GLOBE.x} cy={GLOBE.y} r={proj.scale()} fill="url(#mer)" />
						<path d={path(graticule) ?? ''} fill="none" stroke="#0d0d1a" strokeOpacity={0.07} strokeWidth={1.4} />
						<path d={path({type: 'MultiPolygon', coordinates: d.terres} as never) ?? ''} fill="#c4c7d0" stroke="#fff" strokeWidth={1.5} />
						<circle cx={GLOBE.x} cy={GLOBE.y} r={proj.scale()} fill="url(#limbe)" />
					</g>
				) : null}
				{globe && ctxDebut > 0 ? (
					<g opacity={ctxDebut * clamp((t - 0.05) * 2.5)} transform={`translate(540 900) scale(${1 + 0.035 * clamp((t - R.plat) / 4)}) translate(-540 -900)`}>
						{d.ctx.formes.map((f, k) => <path key={k} d={deplier(f.rings, R.K)} fill={survol > 0 ? melange('#cdd0d8', '#dfe1e6', survol) : '#cdd0d8'} stroke={C.page} strokeWidth={2} strokeLinejoin="round" />)}
					</g>
				) : null}
				{cour.map((p) => <Dessous key={p.a} d={d} p={p} t={t} c={c} R={R} />)}
				{survol > 0.01 ? <path d={moi} fill="#0d0d1a" opacity={0.34 * survol} filter="url(#flouS)" transform={`translate(${14 * survol} ${50 * survol})`} /> : null}
				<g transform={survol ? `translate(0 ${-14 * survol})` : undefined}>
					<path d={moi} fill={globe && t < 1 ? melange('#c4c7d0', C.rouge, at(t, 0.15, 0.5)) : couleur} stroke={bord} strokeWidth={2.4 * contourVisible(d, t)} strokeLinejoin="round" />
				</g>
				{globe && t > 0.4 && t < suite.a + 0.2 && petit ? [0, 0.7].map((r) => {
					const u = ((t - 0.4 + r) % 1.4) / 1.4;
					const o = plat < 1 ? (proj(d.centre) ?? [0, 0]) : S.coeur;
					return <circle key={r} cx={lerp(o[0], S.coeur[0], plat)} cy={lerp(o[1], S.coeur[1], plat)} r={24 + 90 * u} fill="none" stroke={C.rouge} strokeWidth={4} opacity={(1 - u) * (1 - at(t, suite.a - 0.1, 0.3))} />;
				}) : null}
				{cour.map((p) => <Dessus key={p.a} d={d} p={p} t={t} c={c} S={S} />)}
			</svg>
			{globe && t < suite.a + 0.5 ? <Pastille y={1420} p={at(t, R.plat + 0.7, 0.6) * (1 - at(t, suite.a - 0.05, 0.3, E.part))} taille={50}>{d.nom}</Pastille> : null}
			{cour.map((p) => <Textes key={p.a} d={d} p={p} t={t} nuit={nuit} derniere={p === dernier} />)}
			{fin.type === 'final' && t >= fin.a ? <Appel d={d} p={fin} t={t} /> : null}
		</AbsoluteFill>
	);
};

const vie = (p: Plan, t: number) => ({entre: at(t, p.a + 0.1, 0.6), part: at(t, p.b - 0.08, 0.32, E.part)});

// ------------------------------------------------------------------ sous la forme
const Dessous: React.FC<{d: Donnees; p: Plan; t: number; c: Cadre; R: Reperes}> = ({d, p, t, c, R}) => {
	const {part} = vie(p, t);
	if (p.type === 'superpose') {
		const o = p.autre as Forme, x = at(t, p.voix + 0.05, 0.9, E.pose), dehors = o.w * o.h > d.ctx.moi.w * d.ctx.moi.h;
		return dehors ? <path d={chemin(o, {...c, x: c.x + (1 - x) * 1100 + part * 900})} fill="#d9dbe2" stroke="#b4b8c4" strokeWidth={3} strokeLinejoin="round" /> : null;
	}
	if (p.type === 'points') {
		const u = duo(d, p), o = p.autre as Forme, e = at(t, p.a + 0.05, 0.9, E.pose), y = (1 - e) * (u.grandMoi ? 900 : -900) + part * (u.grandMoi ? 260 : -260);
		return <path d={chemin(o, {...u.lui, y: u.lui.y + y})} fill={u.grandMoi ? '#ececf0' : '#ffffff'} stroke="#c9ccd5" strokeWidth={2.4} opacity={1 - part} />;
	}
	if (p.type === 'final') {
		const e0 = p.a - 0.05;
		return (
			<g>
				{d.ctx.formes.map((f, k) => {
					const b = centreCtx(f, R.K);
					const q = at(t, e0 + ((b[0] + b[1]) / 2400) * 0.45, 0.6);
					const i = p.choix ? indexRoulette(d, R, p, t) : -1, noms = p.choix ? roulette(d, R) : [];
					const mien = noms.indexOf(f.nom), sauts = tempsSauts(p);
					const allume = mien >= 0 && mien <= i ? Math.exp(-Math.max(0, t - (sauts[mien + 1] ?? sauts[mien] + 0.42)) * 9) : 0;
					const loin = Math.hypot(b[0] - 540, b[1] - 900) / 1500, stop = p.choix ? sauts[11] + 0.42 : p.voix + 0.3;
					const onde = [0.05, 1.15, 2.3].reduce((m, x) => m + Math.exp(-Math.pow((t - stop - x - loin) / 0.15, 2)), 0);
					return <path key={k} d={f.rings.map((r) => enChemin((r.ctx as P2[]).map((v) => [R.K.x + v[0] * R.K.s, R.K.y + v[1] * R.K.s]))).join('')} fill={melange('#343844', C.or, Math.max(allume, onde * 0.8))} stroke="#0d0f14" strokeWidth={2.5} strokeLinejoin="round" opacity={q} transform={`translate(${b[0]} ${b[1]}) scale(${lerp(0.6, 1, q) * (1 + 0.1 * (mien === i ? allume : 0) + 0.04 * onde)}) translate(${-b[0]} ${-b[1]})`} />;
				})}
			</g>
		);
	}
	return null;
};
const centreCtx = (f: Forme, k: Cadre): P2 => {
	const r = f.rings.reduce((a, b) => ((b.ctx as P2[]).length > (a.ctx as P2[]).length ? b : a)).ctx as P2[];
	const x = r.map((p) => p[0]), y = r.map((p) => p[1]);
	return [k.x + ((Math.min(...x) + Math.max(...x)) / 2) * k.s, k.y + ((Math.min(...y) + Math.max(...y)) / 2) * k.s];
};
/** Douze lieux bien visibles, dispersés, toujours les mêmes pour une vidéo donnée. */
const roulette = (d: Donnees, R: Reperes) => {
	const l = d.ctx.formes.map((f) => ({n: f.nom, c: centreCtx(f, R.K), w: Math.max(...f.rings.map((r) => { const x = (r.ctx as P2[]).map((p) => p[0]); return (Math.max(...x) - Math.min(...x)) * R.K.s; }))}))
		.filter((f) => f.w > 45 && f.c[0] > 60 && f.c[0] < 1020 && f.c[1] > 430 && f.c[1] < 1330 && f.n.length < 16).map((f) => f.n).sort();
	const pas = [7, 11, 5, 13, 3, 1].find((x) => l.length % x !== 0 || x === 1) as number; // premier avec le nombre de lieux : aucun doublon
	return Array.from({length: Math.min(12, l.length)}, (_, i) => l[(i * pas + d.nom.length * 3) % l.length]);
};
const tempsSauts = (p: Plan) => Array.from({length: 12}, (_, i) => p.voix + 0.1 + 0.09 * i + 0.0085 * i * i);
const indexRoulette = (d: Donnees, R: Reperes, p: Plan, t: number) => { const s = tempsSauts(p); return t >= s[11] + 0.42 ? 12 : Math.min(roulette(d, R).length, s.filter((x) => x <= t).length) - 1; };

// ------------------------------------------------------------------ sur la forme
const Dessus: React.FC<{d: Donnees; p: Plan; t: number; c: Cadre; S: ReturnType<typeof silhouette>}> = ({d, p, t, c, S}) => {
	const {entre, part} = vie(p, t);
	const xy = (q: P2): P2 => [c.x + q[0] * c.s, c.y + q[1] * c.s];
	const tri = useMemo(() => {
		const o = (l: P2[] | undefined, fx: number, fy: number) => [...(l ?? [])].sort((a, b) => a[0] * fx + a[1] * fy - (b[0] * fx + b[1] * fy));
		return {moi: o(p.moi, -1, -0.35), lui: o(p.lui, 0.3, 1), haut: o(p.moi, 0.25, -1)};
	}, [p]);
	const routes = useMemo(() => (p.routes ?? []).map((r) => r), [p]);

	if (p.type === 'points') {
		const u = duo(d, p);
		const grand = u.grandMoi ? tri.moi : [...tri.lui].sort((a, b) => b[0] + b[1] * 0.35 - a[0] - a[1] * 0.35), petit = u.grandMoi ? tri.lui : [...tri.moi].sort((a, b) => a[1] - b[1]);
		const cg = u.grandMoi ? c : u.lui, cq = u.grandMoi ? u.lui : c;
		const nG = grand.length, nP = petit.length, copies = Math.max(1, Math.min(p.fois ?? 1, Math.ceil(nG / nP)));
		const t1 = (p.autre?.t ?? p.voix) - 0.05, t2 = p.double ? Math.max(p.double - 0.05, t1 + 0.35) : t1 + 0.6;
		const depart = (k: number) => (k === 0 ? t1 : k === 1 ? t2 : t2 + ((k - 1) * Math.min(1.6, p.dit - t2)) / copies);
		const reste = p.reste ?? depart(copies - 1) + 0.9;
		const r0 = Math.min(5.8, 0.42 * Math.sqrt((d.ctx.moi.w * d.ctx.moi.h * c.s * c.s) / Math.max(1, (p.moi as P2[]).length)) * 0.72);
		const cols = [C.rouge, C.encre, '#5b6cff', '#0f9d74', '#a14bd8', '#d98200'];
		const vaP = at(t, p.a + 0.05, 0.9, E.pose) ;
		const decal = (1 - vaP) * (u.grandMoi ? 900 : 0);
		return (
			<g opacity={1 - part}>
				{petit.map((q, i) => {
					const s = 1 + 0.35 * Array.from({length: Math.min(copies, 6)}, (_, k) => Math.exp(-Math.pow((t - depart(k) - (i / nP) * 0.5) / 0.09, 2))).reduce((a, b) => a + b, 0);
					return <circle key={'p' + i} cx={cq.x + q[0] * cq.s} cy={cq.y + q[1] * cq.s + decal} r={r0 * s * at(t, p.a + 0.35 + (i / nP) * 0.3, 0.4)} fill={C.rouge} />;
				})}
				{grand.map((q, i) => {
					const x = cg.x + q[0] * cg.s, y = cg.y + q[1] * cg.s, copie = Math.floor(i / nP);
					const v = at(t, p.a + 0.3 + (i / nG) * 0.35, 0.4);
					if (copie >= copies) {
						const j = (i - copies * nP) / Math.max(1, nG - copies * nP);
						const e = at(t, reste + j * 0.45, 0.3), b = Math.exp(-Math.pow((t - reste - j * 0.45) / 0.16, 2));
						return <circle key={i} cx={x} cy={y} r={(r0 * 0.92 + b * 4.5) * v} fill={melange('#dcdee5', C.ambre, e)} />;
					}
					const k = (i % nP) / nP, src = petit[i % nP], a = at(t, depart(copie) + k * 0.5, 0.62, E.pose);
					const sx = cq.x + src[0] * cq.s, sy = cq.y + src[1] * cq.s, arc = Math.sin(a * Math.PI) * (copie % 2 ? -1 : 1) * (60 + 70 * Math.sin(i * 1.7));
					return (
						<React.Fragment key={i}>
							{a < 1 ? <circle cx={x} cy={y} r={r0 * 0.9 * v} fill="#dcdee5" /> : null}
							{a > 0 ? <circle cx={lerp(sx, x, a) + arc} cy={lerp(sy, y, a)} r={r0 + 2.6 * Math.sin(a * Math.PI)} fill={cols[copie % cols.length]} /> : null}
						</React.Fragment>
					);
				})}
			</g>
		);
	}
	if ((p.type === 'nombre' || p.type === 'taille') && p.moi) {
		// La surface se remplit point par point pendant que la voix dit le nombre.
		const n = p.nombre!, a = Math.max(p.a + 0.35, n.a - 0.1), dur = Math.max(0.7, Math.min(1.8, n.b - n.a + 0.2));
		const r0 = Math.min(26, 0.36 * Math.sqrt((c.s * c.s * d.ctx.moi.w * d.ctx.moi.h * 0.62) / p.moi.length));
		return <g opacity={1 - part}>{tri.haut.map((q, i) => { const k = i / tri.haut.length, e = at(t, a + k * dur, 0.35, E.rebond), v = at(t, p.a + 0.2 + k * 0.3, 0.3); const [x, y] = xy(q); return <circle key={i} cx={x} cy={y} r={r0 * Math.max(0.55 * v, e)} fill={t > a + k * dur ? C.rouge : '#dcdee5'} />; })}</g>;
	}
	if (p.type === 'superpose') {
		const o = p.autre as Forme, x = at(t, p.voix + 0.05, 0.9, E.pose), dehors = o.w * o.h > d.ctx.moi.w * d.ctx.moi.h;
		const trace = at(t, p.voix + 0.5, 1.4, E.pose);
		return dehors ? null : <path d={chemin(o, {...c, x: c.x + (1 - x) * 1100 + part * 900})} fill={C.encre} fillOpacity={0.82} stroke="#fff" strokeWidth={4} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - trace} strokeLinejoin="round" />;
	}
	if (p.type === 'contour') {
		const dur = Math.max(1.2, p.dit - p.voix), q = at(t, p.voix, dur, E.pose);
		return (
			<g opacity={1 - part}>
				{S.anneaux.map((r, i) => (
					<g key={i}>
						<path d={enChemin(r)} fill="none" stroke={C.rouge} strokeOpacity={0.35} strokeWidth={16} filter={i < 8 ? 'url(#lueur)' : undefined} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - q} opacity={clamp(q * 20)} />
						<path d={enChemin(r)} fill="none" stroke={C.rouge} strokeWidth={6} strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - q} opacity={clamp(q * 20)} />
						{i < 6 && q > 0 && q < 1 ? (() => { const v = r[Math.min(r.length - 1, Math.floor(q * r.length))]; return <circle cx={v[0]} cy={v[1]} r={i ? 8 : 15} fill="#fff" stroke={C.rouge} strokeWidth={5} />; })() : null}
					</g>
				))}
			</g>
		);
	}
	if (p.type === 'routes' || p.type === 'villes') {
		const fort = p.type === 'routes', q = at(t, p.a + 0.35, fort ? 1.8 : 1.1, E.pose);
		const traits = routes.map((r) => 'M' + r.map((v) => xy(v).map((z) => z.toFixed(1)).join(',')).join('L'));
		const villes = p.villes ?? [], fin = p.dit - p.voix;
		// Étiquettes : à gauche ou à droite du point, écartées si elles se touchent.
		const pose = villes.map((v) => { const [x, y] = xy(v.xy); return {x, y, ly: y, g: x > 560 && x > 250 + v.nom.length * 17 ? -1 : 1}; });
		for (let k = 0; k < 6; k++) pose.forEach((a, i) => pose.forEach((b, j) => { if (i < j && a.g === b.g && Math.abs(a.x - b.x) < 300 && Math.abs(a.ly - b.ly) < 46) { const m = (46 - Math.abs(a.ly - b.ly)) / 2, s = a.ly <= b.ly ? -1 : 1; a.ly += s * m; b.ly -= s * m; } }));
		return (
			<g opacity={1 - part}>
				{fort ? <g filter="url(#lueur)" opacity={0.85 + 0.15 * Math.sin(t * 3)}>{traits.map((x, i) => <path key={i} d={x} fill="none" stroke={C.ambre} strokeWidth={routes.length > 90 ? 5 : 9} strokeLinecap="round" pathLength={1} strokeDasharray="1 1.01" strokeDashoffset={1 - q} opacity={clamp(q * 8)} />)}</g> : null}
				{traits.map((x, i) => <path key={i} d={x} fill="none" stroke={fort ? '#ffe2a6' : '#4a5060'} strokeWidth={fort ? (routes.length > 90 ? 2.6 : 4) : 2.4} strokeLinecap="round" pathLength={1} strokeDasharray="1 1.01" strokeDashoffset={1 - q} opacity={clamp(q * 8)} />)}
				{villes.map((v, i) => {
					const d0 = (v.t ?? p.voix + fin * 0.5 + i * 0.11) - 0.05, e = at(t, d0, 0.5);
					if (t < d0) return null;
					const {x, ly, g} = pose[i], y = pose[i].y, onde = ((t - d0) % 1.9) / 1.9, R = v.pop ? clamp(Math.sqrt(v.pop) / 180, 9, 24) : 8;
					return (
						<g key={i}>
							<circle cx={x} cy={y} r={R + 60 * onde} fill="none" stroke="#fff" strokeOpacity={0.55 * (1 - onde)} strokeWidth={2.5} />
							{v.pop ? <circle cx={x} cy={y} r={R * 2.6 * e} fill={C.ambre} opacity={0.28 + 0.06 * Math.sin(t * 4 + i)} /> : null}
							<circle cx={x} cy={y} r={R * e} fill={v.pop ? C.or : '#fff'} />
							<text x={x + (R + 14) * g} y={ly + 13} textAnchor={g < 0 ? 'end' : 'start'} fill="#fff" stroke="#0b0c10" strokeWidth={8} paintOrder="stroke" opacity={e} fontFamily={FONT} fontSize={v.pop ? 44 : 32} fontWeight={600} letterSpacing="-0.02em">{v.nom}</text>
						</g>
					);
				})}
			</g>
		);
	}
	if (p.type === 'population') {
		const l = p.lumieres ?? [], n = l.length;
		const r0 = clamp(0.0042 * c.s * Math.sqrt(d.ctx.moi.w * d.ctx.moi.h) * 1.2, 2.2, 5);
		return (
			<g opacity={1 - part}>
				{l.map((q, i) => {
					const [x, y] = xy(q), a = p.a + 0.35 + (i / n) * Math.min(1.8, Math.max(0.8, p.dit - p.voix - 0.3)), e = at(t, a, 0.4);
					if (e <= 0) return null;
					const b = Math.exp(-Math.pow((t - a) / 0.14, 2)), s = 0.82 + 0.18 * Math.sin(t * 2.4 + i * 2.1);
					return <g key={i}><circle cx={x} cy={y} r={r0 * 3.4 * e} fill={C.ambre} opacity={0.13 * s} /><circle cx={x} cy={y} r={r0 * (e + b * 1.4)} fill="#ffe9bd" opacity={0.92 * s} /></g>;
				})}
			</g>
		);
	}
	return entre < 0 ? null : null;
};

// ------------------------------------------------------------------ textes et panneaux
const Textes: React.FC<{d: Donnees; p: Plan; t: number; nuit: number; derniere: boolean}> = ({d, p, t, nuit}) => {
	const {entre, part} = vie(p, t);
	const X = d.textes;
	const note = (y: number, s: string) => <div style={{position: 'absolute', left: 0, right: 0, top: y, textAlign: 'center', fontFamily: FONT, fontSize: 32, fontWeight: 500, color: melange(C.doux, '#a4a8b5', nuit), opacity: entre * (1 - part)}}>{s}</div>;
	if (p.type === 'points') {
		const u = duo(d, p), o = p.autre as Forme, copies = Math.max(1, Math.min(p.fois ?? 1, Math.ceil(Math.max(p.moi!.length, p.lui!.length) / Math.min(p.moi!.length, p.lui!.length))));
		const t1 = (o.t ?? p.voix) + 0.5, t2 = p.double ? Math.max(p.double + 0.45, t1 + 0.35) : t1 + 0.6;
		return (
			<>
				<div style={{position: 'absolute', left: 0, right: 0, top: 1352, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 18, opacity: entre * (1 - part), fontFamily: FONT, fontSize: 40, fontWeight: 600, letterSpacing: '-0.02em', color: C.encre}}>
					<span style={{color: u.grandMoi ? C.encre : C.rouge}}>{d.nom}</span>
					<span style={{color: '#fff', background: C.encre, borderRadius: 16, padding: '6px 20px', transform: `scale(${t < t1 ? 0 : 1 + 0.25 * Math.exp(-Math.pow((t - (t >= t2 ? t2 : t1)) / 0.12, 2))})`}}>{t >= t2 && copies > 1 ? `${copies}×` : '1×'}</span>
					<span style={{color: u.grandMoi ? C.rouge : C.encre}}>{o.nom}</span>
				</div>
				{note(1428, X.points.replace('{}', p.unite ?? ''))}
			</>
		);
	}
	if (p.type === 'superpose') {
		const o = p.autre as Forme, y = p.nombre ? 1090 : 1300, dehors = o.w * o.h > d.ctx.moi.w * d.ctx.moi.h;
		return (
			<>
				<div style={{position: 'absolute', left: 0, right: 0, top: y, display: 'flex', justifyContent: 'center', gap: 40, opacity: 1 - part, fontFamily: FONT, fontSize: 40, fontWeight: 600, letterSpacing: '-0.02em', color: C.encre}}>
					{[[d.nom, C.rouge, entre], [o.nom, dehors ? '#b4b8c4' : C.encre, at(t, (o.t ?? p.voix) - 0.05, 0.5)]].map(([n, k, q]) => <span key={n as string} style={{opacity: q as number, transform: `translateY(${(1 - (q as number)) * 20}px)`}}><i style={{display: 'inline-block', width: 26, height: 26, borderRadius: 8, background: k as string, verticalAlign: '-2px', marginRight: 14}} />{n as string}</span>)}
				</div>
				{p.nombre ? <GrandNombre n={p.nombre} y={1158} clair={0} sortie={part} depuis={p.a + 0.3} taille={140} /> : note(1370, X.echelle)}
			</>
		);
	}
	if (p.type === 'routes') return (
		<div style={{position: 'absolute', left: 0, right: 0, top: 1370, display: 'flex', justifyContent: 'center', gap: 44, fontFamily: FONT, fontSize: 36, fontWeight: 500, color: '#b9bdc9', opacity: 1 - part}}>
			<span style={{opacity: at(t, p.a + 0.6, 0.5)}}><i style={{display: 'inline-block', width: 46, height: 6, borderRadius: 3, background: C.ambre, verticalAlign: 'middle', marginRight: 14, boxShadow: `0 0 16px ${C.ambre}`}} />{X.routes}</span>
			{p.coupe && p.villes?.length ? <span style={{opacity: at(t, p.voix + (p.dit - p.voix) * 0.5, 0.5)}}><i style={{display: 'inline-block', width: 18, height: 18, borderRadius: 9, background: '#fff', verticalAlign: 'middle', marginRight: 14}} />{X.sans_route}</span> : null}
		</div>
	);
	if (p.type === 'population') return p.nombre ? <GrandNombre n={p.nombre} y={1090} clair={1} sortie={part} depuis={p.a + 0.3} /> : note(1350, X.habitants);
	if (p.type === 'date') return <Date_ d={d} p={p} t={t} part={part} />;
	if (p.type === 'bilan') return <Bilan p={p} t={t} part={part} />;
	if (p.nombre) return (<><GrandNombre n={p.nombre} y={1090} clair={nuit} sortie={part} depuis={p.a + 0.3} />{p.unite && ['sq mi', 'km²'].includes(p.nombre.unite) ? note(1420, X.points.replace('{}', p.unite)) : null}</>);
	return null;
};

const Rouleau: React.FC<{texte: string; t: number; a: number; taille: number; dur?: number}> = ({texte, t, a, taille, dur = 0.95}) => (
	<div style={{display: 'flex', fontFamily: FONT, fontWeight: 700, fontSize: taille, letterSpacing: '-0.05em', lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: C.encre}}>
		{[...texte].map((ch, i) => {
			const n = parseInt(ch, 10), p = at(t, a + i * 0.07, dur, E.pose), tours = 6 + i * 3, v = (n - tours * (1 - p));
			const vitesse = Math.abs(at(t + 0.016, a + i * 0.07, dur, E.pose) - at(t - 0.016, a + i * 0.07, dur, E.pose)) * tours;
			return (
				<div key={i} style={{height: taille * 1.06, width: taille * 0.6, overflow: 'hidden', position: 'relative', maskImage: 'linear-gradient(transparent,#000 14%,#000 86%,transparent)', filter: vitesse > 0.15 ? `blur(${Math.min(5, vitesse * 5)}px)` : undefined}}>
					{[-1, 0, 1].map((k) => { const b = Math.floor(v) + k; return <div key={k} style={{position: 'absolute', left: 0, right: 0, textAlign: 'center', top: (b - v) * taille * 1.06 + taille * 0.03}}>{((b % 10) + 10) % 10}</div>; })}
				</div>
			);
		})}
	</div>
);
const Date_: React.FC<{d: Donnees; p: Plan; t: number; part: number}> = ({d, p, t, part}) => {
	const l = p.annees ?? [], deux = l.length > 1, y = p.rang ? 700 : 860;
	const base: React.CSSProperties = {position: 'absolute', left: 0, right: 0, opacity: 1 - part, transform: `translateY(${-60 * part}px)`};
	const e = (n: {a: number}) => Math.max(p.a + 0.1, n.a - 0.35);
	return (
		<>
			{!deux && l[0] ? <div style={{...base, top: y, display: 'flex', justifyContent: 'center'}}><div style={{opacity: at(t, p.a + 0.15, 0.4)}}><Rouleau texte={l[0].texte} t={t} a={p.a + 0.1} dur={Math.max(0.95, l[0].b - p.a - 0.2)} taille={p.rang ? 270 : 330} /></div></div> : null}
			{deux ? (
				<>
					<div style={{...base, top: 900, display: 'flex', justifyContent: 'space-between', padding: '0 80px'}}>{l.map((n, i) => <div key={i} style={{opacity: at(t, e(n), 0.3)}}><Rouleau texte={n.texte} t={t} a={e(n)} taille={186} /></div>)}</div>
					{(() => {
						const n = Math.abs(l[1].val - l[0].val), k = Math.min(60, n), q = at(t, e(l[0]) + 0.5, Math.max(0.9, e(l[1]) - e(l[0]) + 0.3), E.pose);
						return <div style={{...base, top: 1140, height: 60}}>{Array.from({length: k + 1}, (_, i) => { const u = i / k, on = q >= u - 0.001; const b = q < 1 ? Math.exp(-Math.pow((q - u) / 0.05, 2)) : Math.exp(-Math.pow((((t - p.a) / 1.7) % 1.35) - 0.15 - u, 2) / 0.006); return <i key={i} style={{position: 'absolute', left: 90 + u * 900 - 4, bottom: 0, width: k > 40 ? 5 : 8, height: (i === 0 || i === k ? 60 : 34) + 26 * b, borderRadius: 4, background: on ? C.rouge : '#d6d8df', opacity: at(t, p.a + 0.2 + u * 0.4, 0.3)}} />; })}</div>;
					})()}
				</>
			) : null}
			{p.rang ? (() => {
				const n = p.rang.val, dep = p.a + 0.35, stop = Math.max(p.rang.a, dep + 0.6), q = at(t, dep, stop - dep, E.lin) * n, clou = at(t, stop, 0.5, E.rebond);
				const y0 = l.length ? (deux ? 1240 : 1020) : 800;
				return (
					<div style={{...base, top: y0}}>
						<svg width={W} height={460} style={{overflow: 'visible'}}>
							{Array.from({length: 50}, (_, i) => { const x = 540 + ((i % 10) - 4.5) * 74, yy = 34 + Math.floor(i / 10) * 66, moi = i === n - 1, on = i < q; const r = (moi && t >= stop ? 24 + 14 * clou : 22) * at(t, p.a + 0.1 + i * 0.008, 0.35); return <polygon key={i} points={Array.from({length: 10}, (_, k) => { const a = -Math.PI / 2 + (k * Math.PI) / 5, R = k % 2 ? r * 0.42 : r; return `${x + Math.cos(a) * R},${yy + Math.sin(a) * R}`; }).join(' ')} fill={moi && t >= stop ? C.rouge : on ? '#3a3e48' : '#d9dbe2'} />; })}
						</svg>
						<div style={{position: 'absolute', top: 352, left: 0, right: 0, textAlign: 'center', fontFamily: FONT, fontSize: 52, fontWeight: 700, letterSpacing: '-0.03em', color: C.rouge, opacity: clamp(clou), transform: `scale(${lerp(0.8, 1, clou)})`}}>{d.textes.union.replace('{}', p.rang.texte)}</div>
					</div>
				);
			})() : null}
		</>
	);
};
const Bilan: React.FC<{p: Plan; t: number; part: number}> = ({p, t, part}) => {
	const f = p.faits ?? [], h = f.length > 3 ? 152 : 176;
	return (
		<>
			{f.map((n, i) => {
				const a = p.a + 0.3 + i * 0.2, e = at(t, a, 0.8), q = at(t, a + 0.1, 0.9, E.pose), s = at(t, p.b - 0.12 + i * 0.04, 0.35, E.part);
				const corps = n.texte.match(/^(.*?\d[\d,.]*)\s*(.*)$/), u = corps?.[2] ?? '', v = /^\d{4}$/.test(n.texte);
				// La carte mise en avant change au fil de la phrase.
				const m0 = p.a + 0.6, cyc = Math.max(0.7, Math.min(1.5, (p.b - m0) / f.length)), tour = Math.max(0, (t - m0) / cyc), e1 = at(tour % 1, 0, 0.35, E.pose), n1 = Math.floor(tour) % f.length, n0 = (n1 + f.length - 1) % f.length;
				const actif = f.length < 2 ? 1 : i === n1 ? (tour < 1 ? 1 : e1) : i === n0 && tour >= 1 ? 1 - e1 : 0;
				return (
					<div key={i} style={{position: 'absolute', left: 100, right: 100, top: 716 + i * (h + 16), height: h, borderRadius: 38, background: melange('#ffffff', C.encre, actif), color: melange(C.encre, '#ffffff', actif), boxShadow: '0 24px 60px rgba(12,12,28,.13), 0 2px 6px rgba(12,12,28,.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 46px', boxSizing: 'border-box', fontFamily: FONT, opacity: clamp(e * 1.5) * (1 - s), transform: `perspective(1400px) translateY(${(1 - e) * 160 - s * 80}px) rotateX(${(1 - e) * -38}deg) scale(${1 + 0.035 * actif})`, transformOrigin: '50% 0'}}>
						<span style={{fontSize: 40, fontWeight: 500, opacity: 0.66, letterSpacing: '-0.02em'}}>{n.suite ? n.suite[0].toUpperCase() + n.suite.slice(1) : ''}</span>
						<span style={{fontSize: 78, fontWeight: 700, letterSpacing: '-0.05em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap'}}>{v ? n.texte : compter(corps?.[1] ?? n.texte, n.val, q)}{u ? <span style={{fontSize: 40, letterSpacing: '-0.02em', marginLeft: 10}}>{u}</span> : null}</span>
					</div>
				);
			})}
		</>
	);
};

const Appel: React.FC<{d: Donnees; p: Plan; t: number}> = ({d, p, t}) => {
	const R = useMemo(() => preparerAtlas(d), [d]);
	const noms = p.choix ? roulette(d, R) : [], s = tempsSauts(p), stop = p.choix ? s[11] + 0.42 : p.voix + 0.35;
	const i = p.choix && t < stop ? indexRoulette(d, R, p, t) : -1, nom = i >= 0 ? noms[i] : null;
	const texte = p.choix ? (d.ctx.genre === 'usa' ? d.textes.choix : d.textes.choix_pays) : d.textes.avis;
	const e = at(t, p.voix - 0.1, 0.6), nb = Math.floor(clamp((t - stop - 0.1) / 0.8) * texte.length);
	return (
		<div style={{position: 'absolute', left: 540, top: 1404, transform: `translate(-50%,-50%) scale(${lerp(0.9, 1, e)})`, opacity: e, width: 800, height: 124, borderRadius: 62, background: '#fff', color: C.encre, display: 'flex', alignItems: 'center', padding: '0 22px 0 48px', boxSizing: 'border-box', boxShadow: '0 30px 80px rgba(0,0,0,.5)', fontFamily: FONT, fontSize: texte.length > 20 ? 48 : 54, fontWeight: 600, letterSpacing: '-0.035em'}}>
			<span style={{flex: 1, whiteSpace: 'nowrap'}}>{nom ? <span key={nom} style={{display: 'inline-block', transform: `translateY(${(1 - at(t, s[i], 0.14)) * 26}px)`, opacity: at(t, s[i], 0.12)}}>{nom}?</span> : t < stop ? '' : texte.slice(0, nb)}{t >= stop ? <i style={{display: 'inline-block', width: 5, height: 56, background: C.rouge, marginLeft: 6, verticalAlign: '-10px', opacity: nb < texte.length || Math.sin(t * 7) > 0 ? 1 : 0}} /> : null}</span>
			<div style={{width: 84, height: 84, borderRadius: 42, background: melange('#d4d6dd', C.rouge, at(t, stop + 0.85, 0.3)), display: 'grid', placeItems: 'center', transform: `scale(${1 + 0.1 * Math.exp(-Math.pow((t - stop - 1.0) / 0.1, 2))})`}}>
				<svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M12 20V4M5 11l7-7 7 7" /></svg>
			</div>
		</div>
	);
};
