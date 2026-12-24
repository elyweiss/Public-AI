import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {Avatar, REPOS, viser, type Bras, type Pose} from './Avatar';
import {at, clamp, doux, E, etapes, FPS, lerp} from './outils';
import voix from './voix.json';

type Mot = {t: string; a: number; b: number};
const phrases = voix.phrases as {a: number; b: number; mots: Mot[]}[], mot = (p: number, k: number) => phrases[p].mots[k].a;
/** Un plan par phrase ; la coupe tombe juste avant le premier mot. */
const coupe = [0, ...phrases.slice(1).map((p) => p.a - 0.12), voix.fin];
const BLEU = '#0a84ff', VERT = '#8fe514', NOIR = '#10141c';

/** Décor réel, tiré de la vidéo du produit : la personne a été effacée, l'avatar prend sa place. */
const Lieu: React.FC<{n: string}> = ({n}) => <Img src={staticFile(`plans/${n}.jpg`)} style={{position: 'absolute', inset: 0, width: 1080, height: 1920}} />;
const Clair: React.FC<{t: number; c?: string}> = ({t, c = '#fff'}) => <AbsoluteFill style={{background: `linear-gradient(${c} 0%, ${c} 48%, #dfe9f5 52%, #c3d6ec 100%)`}}>
	<div style={{position: 'absolute', left: -200, top: 1250, width: 1500, height: 900, background: BLEU, transform: `rotate(${-14 + t * 0.6}deg)`, opacity: 0.9}} /><div style={{position: 'absolute', left: -200, top: 1190, width: 1500, height: 34, background: VERT, transform: `rotate(${-14 + t * 0.6}deg)`}} /></AbsoluteFill>;
/** Photo du produit sur fond blanc : « multiply » laisse passer le blanc du décor, les couleurs du produit ne changent pas. */
const Photo: React.FC<{n: string; x: number; y: number; w: number; t: number; plein?: boolean; children?: React.ReactNode}> = ({n, x, y, w, t, plein, children}) => { const p = at(t, 0, 0.45, E.arrive); const st: React.CSSProperties = {position: 'absolute', left: x, top: y, width: w, transform: `scale(${0.94 + 0.06 * p + 0.012 * t})`}; return <><div style={{...st, mixBlendMode: plein ? 'normal' : 'multiply'}}><Img src={staticFile(`photos/${n}.png`)} style={{width: '100%', display: 'block'}} /></div>{children && <div style={{...st, height: w * 1.2}}>{children}</div>}</>; };
const Cercle: React.FC<{x: number; y: number; a: number; b: number; t: number; d: number; c: string}> = ({x, y, a, b, t, d, c}) => t < d ? null : <svg viewBox="0 0 900 1080" style={{position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible'}}>
	{[[NOIR, 24], [c, 14]].map(([k, l]) => <ellipse key={k} cx={x} cy={y} rx={b} ry={a} fill="none" stroke={k as string} strokeWidth={l} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - at(t, d, 0.38)} transform={`rotate(-90 ${x} ${y})`} />)}</svg>;
const Pastille: React.FC<{t: number; d: number; x: number; y: number; c?: string; r?: number; taille?: number; children: React.ReactNode}> = ({t, d, x, y, c = VERT, r = -5, taille = 72, children}) => t < d ? null : <div style={{position: 'absolute', left: x, top: y, background: c, color: c === VERT ? NOIR : '#fff', font: `800 ${taille}px/1.1 Poppins`, padding: '10px 32px', borderRadius: 24, border: `8px solid ${NOIR}`, whiteSpace: 'nowrap', transform: `rotate(${r}deg) scale(${E.rebond((t - d) / 0.7)})`}}>{children}</div>;

// ---------- sous-titres
const PLEIN = [0, 3, 5, 6]; // plans où l'avatar est dans le vrai décor : le texte passe en haut
const groupes = phrases.flatMap((p, n) => { const r: {n: number; g: Mot[]}[] = [{n, g: []}]; p.mots.forEach((m, i) => { const {g} = r[r.length - 1]; g.push(m); if (i < p.mots.length - 1 && (/[.?!]$/.test(m.t) || (m.t.endsWith(',') && p.mots.length - i - 1 > 1) || (g.length >= 4 && p.mots.length - i - 1 > 1))) r.push({n, g: []}); }); return r; });
const SousTitres: React.FC<{t: number}> = ({t}) => {
	const i = groupes.findIndex(({g}, k) => t >= g[0].a - 0.05 && t < Math.min((groupes[k + 1]?.g[0].a ?? 1e9) - 0.05, g[g.length - 1].b + 0.6)); if (i < 0) return null;
	const {g, n} = groupes[i]; if (t >= coupe[n + 1] - 1e-6 || (n === 1 && t > mot(1, 3) - 0.12 && g[0].a < mot(1, 3) - 0.01)) return null; // rien ne déborde sur le plan suivant
	const v = g.reduce((q, m, k) => (t >= m.a - 0.03 ? k : q), 0), p = at(t, g[0].a - 0.05, 0.2, E.arrive);
	return <div style={{position: 'absolute', left: 40, right: 40, top: PLEIN.includes(n) || (n === 1 && t > mot(1, 3) - 0.12) ? 190 : 1345, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 4px', opacity: p, transform: `scale(${0.92 + 0.08 * p})`}}>
		{g.map((m, k) => <span key={k} style={{fontFamily: 'Poppins', fontWeight: 800, fontSize: 70, lineHeight: 1.14, color: k === v ? NOIR : '#fff', padding: '2px 15px 4px', borderRadius: 16, background: k === v ? VERT : 'transparent', WebkitTextStroke: k === v ? undefined : `16px ${NOIR}`, paintOrder: 'stroke fill', whiteSpace: 'nowrap'}}>{m.t}</span>)}
	</div>;
};

// ---------- jeu de l'avatar : place et gestes, plan par plan
const B = (epaule: number, coude: number, poignet = 0, main: Bras['main'] = 'poing'): Bras => ({epaule, coude, poignet, main});
const mele = (a: Bras, b: Bras, p: number): Bras => ({epaule: lerp(a.epaule, b.epaule, p), coude: lerp(a.coude, b.coude, p), poignet: lerp(a.poignet, b.poignet, p), main: p > 0.35 ? b.main : a.main});
const MONTRE = B(0.42, 2.45, 0, 'index'), HAUT = B(0.62, 2.35, 0, 'index'), OUVERT = B(0.34, 0.75), POUCE = B(0.5, -2.05, 0, 'pouce'), BAS = B(0.1, 0.12);
const REPOS_POSE = {g: REPOS, d: REPOS};
type Jeu = {x: number; y: number; k: number; tete: number; bascule: number; g: Bras; d: Bras} & Partial<Pick<Pose, 'sangle' | 'saut' | 'couches'>>;
const jeu = (n: number, t: number, D: number, abs: number): Jeu => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p], base = {x: 540, y: 856, k: 0.66, tete: 0, bascule: 0, g: BAS, d: BAS};
	/** Bras dont la main suit un point de l'écran, le corps étant à la place b. */
	const vise = (b: Omit<Jeu, 'g' | 'd'>, q: 'g' | 'd', x: number, y: number, sens: 1 | -1, dir: number, main: Bras['main'], bout?: number) => viser(q, [x, y], {...REPOS_POSE, bouche: 0, clin: 0, balance: 0, saut: 0, ...b}, sens, dir, main, bout);
	switch (n) {
		case 0: { // il pose la sacoche sur le montant en métal, la lâche, puis la montre
			const p = at(t, 0.05, 0.43, (x) => x * x), b = {...base, x: 868, y: 372, k: 0.68, tete: etapes(t, [[0, -0.08], [M(0, 1), 0.03], [M(0, 6) - 0.1, 0.08]])}, x = lerp(312, 196, p), q = at(t, 0.8, 0.45);
			return {...b, d: mele(BAS, OUVERT, at(t, M(0, 5) - 0.1, 0.45)), g: mele(vise(b, 'g', x + 340, 1352, 1, 0.9, 'prise'), B(etapes(t, [[0, -0.02], [M(0, 5), -0.05]]), 0.1), q), couches: [{img: 'plans/sac-snap.png', w: 364, x, y: 738 + 4 * Math.sin(Math.PI * clamp((t - 0.48) / 0.12)), rang: 1}]}; }
		case 1: {
			if (t < M(1, 3) - 0.12) return {...base, x: 560, tete: -0.05 * at(t, 0, 0.4), d: mele(BAS, MONTRE, at(t, 0.05, 0.4)), g: BAS};
			const u = t - M(1, 3) + 0.12, c = (1 - Math.cos(u * 2 * Math.PI / 0.95)) / 2, d = 1 - c; // il s'entraîne, la sacoche reste accrochée
			return {...base, x: 730, y: 520, k: 0.6, tete: 0.03 * (c - d), bascule: 0.012 * (c - d), g: B(0.2, -0.15 - 2.0 * c, 0, 'haltere'), d: B(0.2, -0.15 - 2.0 * d, 0, 'haltere')}; }
		case 2: { const p = at(t, M(2, 1) - 0.2, 0.4), q = at(t, M(2, 5) - 0.2, 0.45); return {...base, x: 560, tete: etapes(t, [[0, 0], [M(2, 1), 0.06], [M(2, 5), -0.06]]), d: mele(mele(BAS, HAUT, p), BAS, q), g: mele(BAS, MONTRE, q)}; }
		case 3: { // le téléphone sort de la poche et monte à l'oreille
			const p = at(t, 0.4, 0.6), b = {...base, x: 842, y: 560, k: 0.64, tete: etapes(t, [[0, -0.08], [M(3, 4), 0.05]], 0.5)};
			return {...b, g: mele(vise(b, 'g', 470, 965, 1, 2.0, 'telephone'), B(0.42, 2.68 + 0.05 * Math.sin(t * 5), 0.05, 'telephone'), p), d: BAS}; }
		case 4: { const p = at(t, 0.15, 0.4); return {...base, tete: etapes(t, [[0, 0], [M(4, 5), 0.07]]), g: mele(BAS, MONTRE, p), d: mele(BAS, OUVERT, at(t, M(4, 5) - 0.1, 0.4))}; }
		case 5: { // une main tient le porte-gourde, l'autre écarte la pochette
			const p = at(t, M(5, 3) - 0.15, 0.6), b = {...base, x: 545, y: 350, k: 0.72, tete: etapes(t, [[0, 0.04], [M(5, 3), 0.09], [M(5, 5), -0.02]])}, x = lerp(392, 196, p), y = 1165 - 22 * Math.sin(Math.PI * p);
			return {...b, g: vise(b, 'g', x + 22, y + 262, -1, -0.75, 'prise'), d: vise(b, 'd', 806, 1405, -1, -0.8, 'prise'), couches: [{img: 'plans/table.png', w: 1080, x: 0, y: 0, rang: 1}, {img: 'plans/ombre.png', w: 420, x: 455, y: 1500, rang: 1}, {img: 'plans/ombre.png', w: 350, x: x - 60, y: y + 375, rang: 1}, {img: 'plans/sac-gourde.png', w: 312, x: 520, y: 900, rang: 1}, {img: 'plans/sac-pochette.png', w: 255, x, y, rot: -0.05 * Math.sin(Math.PI * p), rang: 1}]}; }
		case 6: { // il marche, la sacoche en bandoulière
			const w = t * 2 * Math.PI * 0.95, b = {...base, y: 372 - 9 * Math.abs(Math.sin(w)), k: 0.71 + 0.02 * (t / D), bascule: 0.022 * Math.sin(w), tete: -0.03 * Math.sin(w)};
			return {...b, g: B(0.12 + 0.05 * Math.sin(w), 0.1), d: B(0.3, 0.12), sangle: 'd', couches: [{img: 'plans/sac-carry.png', w: 360, accroche: [846, 1282], pivot: [0.24, 0.05], rot: -0.1 - 0.05 * Math.sin(w - 0.6), rang: 2}]}; }
		default: { const p = at(t, 0.2, 0.4), q = at(t, M(7, 4) - 0.15, 0.45); return {...base, x: 500, tete: etapes(t, [[0, 0], [M(7, 4), 0.07], [M(7, 7) + 0.5, -0.03]]), d: mele(mele(BAS, MONTRE, p), BAS, q), g: mele(BAS, POUCE, q), saut: -14 * Math.sin(Math.PI * clamp((abs - mot(7, 7) - 0.35) / 0.4))}; }
	}
};
const poseDe = (f: number): Pose => {
	const t = f / FPS, i = coupe.findIndex((c, k) => k < 8 && t < coupe[k + 1] - 1e-6), n = i < 0 ? 7 : i, j = jeu(n, t - coupe[n], coupe[n + 1] - coupe[n], t), v = voix.bouche[f] ?? 0;
	const vrai = PLEIN.includes(n) || n === 1, entree = vrai ? 0 : 1 - at(t, coupe[n], 0.32, E.arrive), c = (t + 0.7) % 2.9, clin = c < 0.18 ? Math.sin((Math.PI * c) / 0.18) : 0, vie = n === 0 || n === 5 || n === 3 ? 0 : 1; // les mains posées sur un objet ne bougent pas avec le corps
	return {...REPOS_POSE, ...j, y: j.y + 90 * entree, bouche: v, clin, tete: j.tete + 0.02 * Math.sin(t * 2.3) + 0.018 * v, bascule: j.bascule + 0.006 * vie * Math.sin(t * 1.4), balance: vie * Math.sin(t * 2.6) * 0.8, saut: j.saut ?? 0};
};

// ---------- décor de chaque plan, derrière puis devant l'avatar
const Decor: React.FC<{n: number; t: number}> = ({n, t}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	switch (n) {
		case 0: return <Lieu n="snap" />;
		case 1: return t < M(1, 3) - 0.12 ? <><Clair t={t} /><Photo n="aimants" x={225} y={20} w={630} t={t} /></> : <Lieu n="press" />;
		case 2: return <><Clair t={t} /><Photo n="grise" x={160} y={20} w={760} t={t}><Cercle x={430} y={240} a={215} b={190} t={t} d={M(2, 1) - 0.05} c={VERT} /><Cercle x={275} y={735} a={230} b={320} t={t} d={M(2, 5) - 0.05} c={BLEU} /></Photo></>;
		case 3: return <Lieu n="call" />;
		case 4: return <><Clair t={t} c="#f5f5f5" /><Photo n="tailles" x={90} y={15} w={900} t={t} plein /></>;
		case 5: return <Lieu n="det" />;
		case 6: return <Lieu n="carry" />;
		default: return <><Clair t={t} /><Photo n="grise" x={300} y={318} w={480} t={t} /></>;
	}
};
const Devant: React.FC<{n: number; t: number}> = ({n, t}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	if (n === 1) return t > M(1, 3) - 0.12 ? null : <Pastille t={t} d={M(1, 0) + 0.1} x={50} y={90}>10 magnets</Pastille>;
	if (n === 4) return <Pastille t={t} d={M(4, 5) - 0.05} x={715} y={800} r={5} taille={92}>40 oz</Pastille>;
	if (n === 5) return <Pastille t={t} d={M(5, 4)} x={300} y={1640} r={-4} taille={80}>2 bags in 1</Pastille>;
	if (n === 7) { const p = at(t, M(7, 1) - 0.1, 0.4, E.arrive); return <div style={{position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', opacity: doux(p), transform: `translateY(${(1 - p) * -40}px)`, font: '800 100px/1.05 Poppins', color: NOIR}}>Magnetic<br />Gym Bag</div>; }
	return null;
};
export const Film: React.FC = () => {
	const f = useCurrentFrame(), t = f / FPS, n = Math.max(0, coupe.findIndex((c, i) => i < 8 && t < coupe[i + 1] - 1e-6)), lt = t - coupe[n], pose = React.useMemo(() => poseDe(f), [f]);
	return <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}><Decor n={n} t={lt} /><div style={{position: 'absolute', inset: 0, filter: 'drop-shadow(0 5px 14px rgba(0,0,0,.35))'}}><Avatar pose={pose} /></div><Devant n={n} t={lt} /><SousTitres t={t} /></AbsoluteFill>;
};
