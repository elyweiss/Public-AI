import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {Avatar, REPOS, viser, type Bras, type Couche, type Pose} from './Avatar';
import {at, clamp, doux, E, etapes, FPS, lerp} from './outils';
import voix from './voix.json';

type Mot = {t: string; a: number; b: number};
const phrases = voix.phrases as {a: number; b: number; mots: Mot[]}[], mot = (p: number, k: number) => phrases[p].mots[k].a;
/** Un plan par phrase ; la coupe tombe juste avant le premier mot. */
const coupe = [0, ...phrases.slice(1).map((p) => p.a - 0.12), voix.fin];
const VERT = '#8fe514', NOIR = '#10141c';
const Pastille: React.FC<{t: number; d: number; x: number; y: number; children: React.ReactNode}> = ({t, d, x, y, children}) => t < d ? null : <div style={{position: 'absolute', left: x, top: y, background: 'rgba(255,255,255,.95)', color: NOIR, font: '800 58px/1.1 Poppins', padding: '14px 32px', borderRadius: 999, whiteSpace: 'nowrap', boxShadow: '0 10px 34px rgba(0,0,0,.35)', transform: `translate(-50%,-50%) scale(${E.rebond((t - d) / 0.7)})`}}>{children}</div>;

// ---------- sous-titres
const groupes = phrases.flatMap((p, n) => { const r: {n: number; g: Mot[]}[] = [{n, g: []}]; p.mots.forEach((m, i) => { const {g} = r[r.length - 1]; g.push(m); if (i < p.mots.length - 1 && (/[.?!]$/.test(m.t) || (m.t.endsWith(',') && p.mots.length - i - 1 > 1) || (g.length >= 4 && p.mots.length - i - 1 > 1))) r.push({n, g: []}); }); return r; });
const SousTitres: React.FC<{t: number}> = ({t}) => {
	const i = groupes.findIndex(({g}, k) => t >= g[0].a - 0.05 && t < Math.min((groupes[k + 1]?.g[0].a ?? 1e9) - 0.05, g[g.length - 1].b + 0.6)); if (i < 0) return null;
	const {g, n} = groupes[i]; if (t >= coupe[n + 1] - 1e-6) return null; // rien ne déborde sur le plan suivant
	const v = g.reduce((q, m, k) => (t >= m.a - 0.03 ? k : q), 0), p = at(t, g[0].a - 0.05, 0.2, E.arrive);
	return <div style={{position: 'absolute', left: 50, right: 50, top: 200, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px 2px', opacity: p, transform: `scale(${0.94 + 0.06 * p})`}}>
		{g.map((m, k) => <span key={k} style={{fontFamily: 'Poppins', fontWeight: 800, fontSize: 72, lineHeight: 1.14, color: k === v ? NOIR : '#fff', padding: '2px 14px 4px', borderRadius: 16, background: k === v ? VERT : 'transparent', WebkitTextStroke: k === v ? undefined : `14px ${NOIR}`, paintOrder: 'stroke fill', whiteSpace: 'nowrap'}}>{m.t}</span>)}
	</div>;
};

// ---------- jeu de l'avatar : place et gestes, plan par plan
const B = (epaule: number, coude: number, main: Bras['main'] = 'poing'): Bras => ({epaule, coude, poignet: 0, main});
const BAS = B(0.1, 0.14), NEUTRE = {bouche: 0, clin: 0, balance: 0, saut: 0, g: REPOS, d: REPOS};
/** Sacoche tenue par l'anse de la gourde, haltère tenu par la barre. */
const tenue = (main: 'g' | 'd', w: number, rot = 0): Couche => ({img: 'sac', w, main, pivot: [0.127, 0.4], rot, rang: 2, ombre: 0.42});
const poids = (main: 'g' | 'd', w: number): Couche => ({img: 'haltere', w, main, pivot: [0.5, 0.5], rang: 2, ombre: 0.35});
/** Point du montant (dans l'image du décor) où la sacoche est aimantée. */
type Jeu = {x: number; y: number; k: number; tete: number; bascule: number; g: Bras; d: Bras; couches?: Couche[]; sangle?: 'g' | 'd'; saut?: number};
const jeu = (n: number, t: number, D: number): Jeu => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p], base = {x: 540, y: 400, k: 0.98, tete: 0, bascule: 0, g: BAS, d: BAS};
	switch (n) {
		case 0: { // il plaque la sacoche sur le montant, tire dessus, la replaque
			const c = 0.42, r = M(0, 5) - 0.02, tire = at(t, c + 0.5, 0.35) * (1 - at(t, r - 0.2, 0.2, (x) => x * x)), e = 1 - at(t, 0, c, (x) => x * x), q = Math.max(e, tire), choc = (a: number) => (t > a ? Math.exp(-(t - a) * 16) * Math.sin((t - a) * 60) : 0), sec = choc(c) + choc(r);
			const w = 372, x = 84 + 72 * q + 4 * sec, y = 900 + 26 * q, rot = 0.05 * q + 0.008 * sec, b = {...base, x: 893 + 72 * q, y: 450 + 26 * q, k: 0.8, tete: etapes(t, [[0, -0.09], [M(0, 2), 0.02], [r + 0.15, -0.08]]), bascule: 0};
			return {...b, g: viser('g', [x + w * 0.5 + w * 0.375 * Math.cos(rot) + w * 0.15 * Math.sin(rot) + 118, y + w * 0.755 + w * 0.375 * Math.sin(rot) - w * 0.15 * Math.cos(rot) + 62], {...NEUTRE, ...b}, 1, 2.2, 'poing', 1560), couches: [{img: 'sac', w, x, y, rot, rang: 1, miroir: true, ombre: 0.5 * (1 - 0.5 * q)}]}; }
		case 1: { // la sacoche au premier plan, il s'entraîne derrière
			const c = (1 - Math.cos((t * 2 * Math.PI) / 1.15)) / 2;
			return {...base, x: 625, y: 470, k: 0.62, tete: 0.03 - 0.05 * c, bascule: 0.01 * (c - 0.5), g: B(0.06 * (1 - c), 0.34 - 0.36 * c, 'prise'), d: B(0.06 * c, -0.02 + 0.36 * c, 'prise'), couches: [poids('g', 84), poids('d', 84), {img: 'sac', w: 470, x: -5, y: 1030, rang: 3, ombre: 0.55}]}; }
		case 2: { const p = at(t, 0, 0.5, E.arrive); return {...base, x: 690, y: 430, tete: etapes(t, [[0, 0.06], [M(2, 3), -0.07]]), g: B(0.05 * (1 - p), 0.22 * (1 - p) + 0.02 * Math.sin(t * 2.6), 'prise'), couches: [tenue('g', 430, 0.03 * Math.sin(t * 2.6 - 0.7))]}; }
		case 3: { const p = at(t, 0.05, 0.5); return {...base, x: 850, y: 440, k: 0.86, tete: etapes(t, [[0, -0.08], [M(3, 3), 0.05]], 0.5), g: B(0.05 * (1 - p), 0.3 * (1 - p) + 0.025 * Math.sin(t * 3.2) * p, 'telephone'), couches: [{img: 'sac', w: 340, x: 10, y: 1010, rang: 0, ombre: 0.5}]}; }
		case 5: { // la pochette quitte le porte-gourde, qui reste aimanté
			const p = at(t, M(5, 3) - 0.1, 0.5); return {...base, x: lerp(640, 905, p), y: 470, k: 0.9, tete: etapes(t, [[0, -0.1], [M(5, 3), 0.05]]), bascule: 0.02 * (1 - p), g: B(0, 0.22 * (1 - p) - 0.03 * p, 'prise'), couches: [{img: 'porte-gourde', w: 320, x: 60, y: 900, rang: 0, ombre: 0.5}, {img: 'pochette', w: 262, main: 'g', pivot: [0.13, 0.55], rot: -0.02, rang: 2, ombre: 0.4}]}; }
		case 6: { // il marche, la sacoche en bandoulière
			const w = t * 2 * Math.PI * 0.95; return {...base, y: 330 - 9 * Math.abs(Math.sin(w)), k: 0.86 + 0.03 * (t / D), bascule: 0.02 * Math.sin(w), tete: -0.03 * Math.sin(w), g: B(0.12 + 0.05 * Math.sin(w), 0.12), d: B(0.3, 0.14), sangle: 'd', couches: [{img: 'sac', w: 330, accroche: [846, 1300], pivot: [0.45, 0.3], rot: -0.05 * Math.sin(w - 0.6), rang: 3, ombre: 0.45}]}; }
		default: { const p = at(t, 0, 0.5, E.arrive); return {...base, x: 700, y: 500, k: 0.98, tete: etapes(t, [[0, 0.04], [M(7, 4), -0.07], [M(7, 7) + 0.5, 0.03]]), g: B(0.04 * (1 - p), 0.2 * (1 - p) + 0.02 * Math.sin(t * 2.4), 'prise'), couches: [tenue('g', 430, 0.03 * Math.sin(t * 2.4 - 0.7))]}; }
	}
};
const poseDe = (f: number): Pose => {
	const t = f / FPS, i = coupe.findIndex((c, k) => k < 8 && t < coupe[k + 1] - 1e-6), n = i < 0 ? 7 : i, j = jeu(n, t - coupe[n], coupe[n + 1] - coupe[n]), v = voix.bouche[f] ?? 0;
	const c = (t + 0.7) % 2.9, clin = c < 0.18 ? Math.sin((Math.PI * c) / 0.18) : 0, vie = n === 0 ? 0 : 1; // la main posée sur la sacoche ne bouge pas avec le corps
	return {...j, bouche: v, clin, tete: j.tete + 0.02 * Math.sin(t * 2.3) + 0.018 * v, bascule: j.bascule + 0.005 * vie * Math.sin(t * 1.4), balance: vie * Math.sin(t * 2.6) * 0.8, saut: j.saut ?? 0};
};

// ---------- décor réel : la salle de sport de la photo du produit, sans la personne
const Fond: React.FC<{n: 'montant' | 'salle'; x: number; y?: number; k?: number; miroir?: boolean; flou?: number}> = ({n, x, y = 0, k = 1, miroir, flou = 0}) => <Img src={staticFile(`actifs/${n}.jpg`)} style={{position: 'absolute', left: x, top: y, height: 1920 * k, transform: miroir ? 'scaleX(-1)' : undefined, filter: flou ? `blur(${flou}px)` : undefined}} />;
const Decor: React.FC<{n: number; t: number}> = ({n, t}) => {
	switch (n) {
		case 0: return <Fond n="montant" x={-70} k={1.02} y={-20} />;
		case 1: return <Fond n="montant" x={-150} k={1.2} y={-240} />;
		case 3: return <Fond n="montant" x={-120} k={1.05} y={-50} />;
		case 5: return <Fond n="montant" x={-60} k={1.02} y={-20} />;
		case 2: return <Fond n="salle" x={-60} k={1.12} y={-120} />;
		case 6: return <Fond n="salle" x={-140 - 34 * t} k={1.25} y={-260} miroir flou={3} />;
		default: return <Fond n="salle" x={-60} k={1.12} y={-120} miroir />;
	}
};
/** Ce que contient la poche zippée : la photo du produit, filmée de près. */
const OBJETS: [number, string, number, number][] = [[0, 'Keys', 296, 392], [1, 'Cards', 925, 490], [3, 'Earbuds', 790, 640]];
const Contenu: React.FC<{t: number; D: number}> = ({t, D}) => {
	const k = 1.9 + 0.1 * (t / D), M = (i: number) => mot(4, i) - coupe[4], cx = etapes(t, [[0, 400], [M(1), 790], [M(3), 770]], 0.45), x = 540 - cx * k + 40, y = 1010 - 540 * k;
	return <AbsoluteFill style={{background: '#ececec'}}><Img src={staticFile('actifs/contenu.png')} style={{position: 'absolute', left: x, top: y, width: 1080 * k}} />
		{OBJETS.map(([i, nom, px, py]) => <Pastille key={nom} t={t} d={M(i)} x={x + px * k} y={y + py * k}>{nom}</Pastille>)}</AbsoluteFill>;
};
const Devant: React.FC<{n: number; t: number}> = ({n, t}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	if (n === 2) return <Pastille t={t} d={M(2, 5) - 0.05} x={760} y={1560}>Up to 40 oz</Pastille>;
	if (n === 5) return <Pastille t={t} d={M(5, 5)} x={540} y={1640}>2 bags in 1</Pastille>;
	if (n === 7) { const p = at(t, M(7, 1) - 0.1, 0.4, E.arrive); return <div style={{position: 'absolute', left: 0, right: 0, top: 1590, textAlign: 'center', opacity: doux(p), transform: `translateY(${(1 - p) * 40}px)`, font: '800 92px/1.05 Poppins', color: '#fff', textShadow: '0 6px 30px rgba(0,0,0,.75)'}}>Magnetic Gym Bag</div>; }
	return null;
};
/** Image de caméra : léger tremblé à la main, bords assombris et grain. */
const Camera: React.FC<{f: number; children: React.ReactNode}> = ({f, children}) => { const t = f / FPS, x = 5 * Math.sin(t * 1.7) + 3 * Math.sin(t * 3.1 + 1), y = 5 * Math.sin(t * 1.3 + 2) + 3 * Math.sin(t * 2.7), a = 0.0016 * Math.sin(t * 1.1);
	return <><div style={{position: 'absolute', inset: 0, transform: `translate(${x}px,${y}px) rotate(${a}rad) scale(1.016)`, filter: 'contrast(1.05) saturate(.96)'}}>{children}</div>
		<AbsoluteFill style={{background: 'radial-gradient(ellipse 75% 70% at 50% 48%, transparent 60%, rgba(0,0,0,.34) 100%)'}} />
		<svg style={{position: 'absolute', inset: 0, mixBlendMode: 'overlay', opacity: 0.16}} width={1080} height={1920}><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves={2} seed={f % 12} /><feColorMatrix type="saturate" values="0" /></filter><rect width="1080" height="1920" filter="url(#grain)" /></svg></>; };
export const Film: React.FC = () => {
	const f = useCurrentFrame(), t = f / FPS, n = Math.max(0, coupe.findIndex((c, i) => i < 8 && t < coupe[i + 1] - 1e-6)), lt = t - coupe[n], pose = React.useMemo(() => poseDe(f), [f]), z = 1 + 0.03 * clamp(lt / 3);
	return <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}><Camera f={f}><div style={{position: 'absolute', inset: 0, transform: `scale(${z})`, transformOrigin: '50% 55%'}}>{n === 4 && <Contenu t={lt} D={coupe[5] - coupe[4]} />}<div style={{position: 'absolute', inset: 0, visibility: n === 4 ? 'hidden' : 'visible'}}><Decor n={n} t={lt} /><Avatar pose={pose} /></div></div></Camera><Devant n={n} t={lt} /><SousTitres t={t} /></AbsoluteFill>;
};
