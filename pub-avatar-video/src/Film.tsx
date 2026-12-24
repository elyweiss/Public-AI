import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {Avatar, REPOS, type Bras, type Pose} from './Avatar';
import nombre from './nombre.json';
import {at, clamp, doux, E, etapes, FPS, lerp} from './outils';
import voix from './voix.json';

type Mot = {t: string; a: number; b: number};
type Clip = keyof typeof nombre;
const phrases = voix.phrases as {a: number; b: number; mots: Mot[]}[], mot = (p: number, k: number) => phrases[p].mots[k].a;
/** Un plan par phrase ; la coupe tombe juste avant le premier mot. */
const coupe = [0, ...phrases.slice(1).map((p) => p.a - 0.12), voix.fin];
const BLEU = '#0a84ff', VERT = '#8fe514', NOIR = '#10141c', HP = 910; // HP : hauteur du cadre d'images réelles

// ---------- images réelles
const imageDe = (c: Clip, t: number, d: number) => { const n = nombre[c], v = Math.min(1, n / (d * FPS)); return staticFile(`video/${c}/${String(1 + Math.min(n - 1, Math.max(0, Math.floor(t * FPS * v + 1e-4)))).padStart(3, '0')}.jpg`); };
/** Vraie vidéo en haut, la même image floutée derrière l'avatar. t : temps dans l'extrait, d : durée à l'écran. */
const Video: React.FC<{c: Clip; t: number; d: number; h?: number}> = ({c, t, d, h = HP}) => {
	const s = imageDe(c, t, d), z = 1.0 + 0.05 * (1 - at(t, 0, 0.45, E.arrive)) + 0.03 * (t / d);
	return <>
		<Img src={s} style={{position: 'absolute', left: -500, top: 100, width: 2080, height: 2000, objectFit: 'cover', filter: 'blur(46px) brightness(.62) saturate(1.15)'}} />
		<div style={{position: 'absolute', left: 0, top: 0, width: 1080, height: h, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,.55)', borderBottom: `10px solid ${VERT}`}}><Img src={s} style={{width: 1080, height: h, objectFit: 'cover', transform: `scale(${z})`}} /></div></>;
};
const Clair: React.FC<{t: number; c?: string}> = ({t, c = '#fff'}) => <AbsoluteFill style={{background: `linear-gradient(${c} 0%, ${c} 48%, #dfe9f5 52%, #c3d6ec 100%)`}}>
	<div style={{position: 'absolute', left: -200, top: 1250, width: 1500, height: 900, background: BLEU, transform: `rotate(${-14 + t * 0.6}deg)`, opacity: 0.9}} /><div style={{position: 'absolute', left: -200, top: 1190, width: 1500, height: 34, background: VERT, transform: `rotate(${-14 + t * 0.6}deg)`}} /></AbsoluteFill>;
/** Photo du produit sur fond blanc : « multiply » laisse passer le blanc du décor, les couleurs du produit ne changent pas. */
const Photo: React.FC<{n: string; x: number; y: number; w: number; t: number; plein?: boolean; children?: React.ReactNode}> = ({n, x, y, w, t, plein, children}) => { const p = at(t, 0, 0.45, E.arrive); const st: React.CSSProperties = {position: 'absolute', left: x, top: y, width: w, transform: `scale(${0.94 + 0.06 * p + 0.012 * t})`}; return <><div style={{...st, mixBlendMode: plein ? 'normal' : 'multiply'}}><Img src={staticFile(`photos/${n}.png`)} style={{width: '100%', display: 'block'}} /></div>{children && <div style={{...st, height: w * 1.2}}>{children}</div>}</>; };
const Cercle: React.FC<{x: number; y: number; a: number; b: number; t: number; d: number; c: string}> = ({x, y, a, b, t, d, c}) => t < d ? null : <svg viewBox="0 0 900 1080" style={{position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible'}}>
	{[[NOIR, 24], [c, 14]].map(([k, l]) => <ellipse key={k} cx={x} cy={y} rx={b} ry={a} fill="none" stroke={k as string} strokeWidth={l} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - at(t, d, 0.38)} transform={`rotate(-90 ${x} ${y})`} />)}</svg>;
const Pastille: React.FC<{t: number; d: number; x: number; y: number; c?: string; r?: number; taille?: number; children: React.ReactNode}> = ({t, d, x, y, c = VERT, r = -5, taille = 72, children}) => t < d ? null : <div style={{position: 'absolute', left: x, top: y, background: c, color: c === VERT ? NOIR : '#fff', font: `800 ${taille}px/1.1 Poppins`, padding: '10px 32px', borderRadius: 24, border: `8px solid ${NOIR}`, whiteSpace: 'nowrap', transform: `rotate(${r}deg) scale(${E.rebond((t - d) / 0.7)})`}}>{children}</div>;

// ---------- sous-titres
const groupes = phrases.flatMap((p, n) => { const r: {n: number; g: Mot[]}[] = [{n, g: []}]; p.mots.forEach((m, i) => { const {g} = r[r.length - 1]; g.push(m); if (i < p.mots.length - 1 && (/[.?!]$/.test(m.t) || (m.t.endsWith(',') && p.mots.length - i - 1 > 1) || (g.length >= 4 && p.mots.length - i - 1 > 1))) r.push({n, g: []}); }); return r; });
const SousTitres: React.FC<{t: number}> = ({t}) => {
	const i = groupes.findIndex(({g}, k) => t >= g[0].a - 0.05 && t < Math.min((groupes[k + 1]?.g[0].a ?? 1e9) - 0.05, g[g.length - 1].b + 0.6)); if (i < 0) return null;
	const {g, n} = groupes[i]; if (t >= coupe[n + 1] - 1e-6) return null; // rien ne déborde sur le plan suivant
	const v = g.reduce((q, m, k) => (t >= m.a - 0.03 ? k : q), 0), p = at(t, g[0].a - 0.05, 0.2, E.arrive);
	return <div style={{position: 'absolute', left: 40, right: 40, top: n === 6 ? 1085 : 1345, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 4px', opacity: p, transform: `scale(${0.92 + 0.08 * p})`}}>
		{g.map((m, k) => <span key={k} style={{fontFamily: 'Poppins', fontWeight: 800, fontSize: 70, lineHeight: 1.14, color: k === v ? NOIR : '#fff', padding: '2px 15px 4px', borderRadius: 16, background: k === v ? VERT : 'transparent', WebkitTextStroke: k === v ? undefined : `16px ${NOIR}`, paintOrder: 'stroke fill', whiteSpace: 'nowrap'}}>{m.t}</span>)}
	</div>;
};

// ---------- jeu de l'avatar : place et gestes, plan par plan
const B = (epaule: number, coude: number, poignet = 0, main: Bras['main'] = 'poing'): Bras => ({epaule, coude, poignet, main});
const mele = (a: Bras, b: Bras, p: number): Bras => ({epaule: lerp(a.epaule, b.epaule, p), coude: lerp(a.coude, b.coude, p), poignet: lerp(a.poignet, b.poignet, p), main: p > 0.35 ? b.main : a.main});
const MONTRE = B(0.42, 2.45, 0, 'index'), HAUT = B(0.62, 2.35, 0, 'index'), OUVERT = B(0.34, 0.75), POUCE = B(0.5, -2.05, 0, 'pouce'), BAS = B(0.1, 0.12);
type Jeu = {x: number; y: number; k: number; tete: number; bascule: number; g: Bras; d: Bras; porte?: number; saut?: number};
const jeu = (n: number, t: number, D: number, abs: number): Jeu => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p], base = {x: 540, y: 856, k: 0.66, tete: 0, bascule: 0, g: BAS, d: BAS};
	switch (n) {
		case 0: { const p = at(t, M(0, 1) - 0.1, 0.4); return {...base, tete: etapes(t, [[0, 0.09], [M(0, 1), -0.05], [M(0, 6) - 0.1, 0.07]]), saut: -26 * Math.sin(Math.PI * clamp(t / 0.32)), g: mele(OUVERT, MONTRE, p), d: mele(OUVERT, BAS, p)}; }
		case 1: { const p = at(t, 0.05, 0.4), q = at(t, M(1, 3) - 0.1, 0.45); return {...base, x: 560, tete: etapes(t, [[0, -0.05], [M(1, 3), 0.05]]), d: mele(mele(BAS, MONTRE, p), BAS, q), g: mele(BAS, POUCE, q)}; }
		case 2: { const p = at(t, M(2, 1) - 0.2, 0.4), q = at(t, M(2, 5) - 0.2, 0.45); return {...base, x: 560, tete: etapes(t, [[0, 0], [M(2, 1), 0.06], [M(2, 5), -0.06]]), d: mele(mele(BAS, HAUT, p), BAS, q), g: mele(BAS, MONTRE, q)}; }
		case 3: { const p = at(t, 0.1, 0.4); return {...base, x: 520, tete: etapes(t, [[0, 0.05], [M(3, 4), -0.05]]), g: mele(BAS, POUCE, at(t, M(3, 4), 0.45)), d: mele(BAS, OUVERT, p)}; }
		case 4: { const p = at(t, 0.15, 0.4); return {...base, tete: etapes(t, [[0, 0], [M(4, 5), 0.07]]), g: mele(BAS, MONTRE, p), d: mele(BAS, OUVERT, at(t, M(4, 5) - 0.1, 0.4))}; }
		case 5: { const p = at(t, M(5, 3) - 0.2, 0.45); return {...base, tete: etapes(t, [[0, -0.04], [M(5, 5), 0.05]]), g: mele(BAS, OUVERT, p), d: mele(BAS, OUVERT, p)}; }
		case 6: { const w = t * 2 * Math.PI * 0.95; return {...base, x: 540, y: 500 - 9 * Math.abs(Math.sin(w)), k: 0.68 + 0.02 * (t / D), bascule: 0.022 * Math.sin(w), tete: -0.03 * Math.sin(w), g: B(0.12 + 0.05 * Math.sin(w), 0.1), d: B(0.12 - 0.09 * Math.sin(w), 0.1), porte: 1}; }
		default: { const p = at(t, 0.2, 0.4), q = at(t, M(7, 4) - 0.15, 0.45); return {...base, x: 500, tete: etapes(t, [[0, 0], [M(7, 4), 0.07], [M(7, 7) + 0.5, -0.03]]), d: mele(mele(BAS, MONTRE, p), BAS, q), g: mele(BAS, POUCE, q), saut: -14 * Math.sin(Math.PI * clamp((abs - mot(7, 7) - 0.35) / 0.4))}; }
	}
};
const poseDe = (f: number): Pose => {
	const t = f / FPS, n = Math.max(0, coupe.findIndex((c, i) => i < 8 && t < coupe[i + 1] - 1e-6)), j = jeu(n === -1 ? 7 : n, t - coupe[n], coupe[n + 1] - coupe[n], t), v = voix.bouche[f] ?? 0;
	const entree = n === 0 ? 0 : 1 - at(t, coupe[n], 0.32, E.arrive), c = (t + 0.7) % 2.9, clin = c < 0.18 ? Math.sin((Math.PI * c) / 0.18) : 0;
	return {...REPOS_POSE, ...j, y: j.y + 90 * entree, bouche: v, clin, tete: j.tete + 0.02 * Math.sin(t * 2.3) + 0.018 * v, bascule: j.bascule + 0.006 * Math.sin(t * 1.4), balance: Math.sin(t * 2.6) * 0.8, porte: j.porte ?? 0, saut: j.saut ?? 0};
};
const REPOS_POSE = {g: REPOS, d: REPOS};

// ---------- décor de chaque plan, derrière puis devant l'avatar
const Decor: React.FC<{n: number; t: number; D: number}> = ({n, t, D}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	const suite = (l: [Clip, number][]) => { const i = l.findIndex(([, b]) => t < b), k = i < 0 ? l.length - 1 : i, a = k ? l[k - 1][1] : 0; return <Video c={l[k][0]} t={t - a} d={l[k][1] - a} />; };
	switch (n) {
		case 0: return suite([['accroche-1', 1.62], ['accroche-2', D]]);
		case 1: return t < M(1, 3) - 0.12 ? <><Clair t={t} /><Photo n="aimants" x={225} y={20} w={630} t={t} /></> : suite([['entrainement-1', M(1, 3) - 0.12], ['entrainement-1', D]]);
		case 2: return <><Clair t={t} /><Photo n="grise" x={160} y={20} w={760} t={t}><Cercle x={430} y={240} a={215} b={190} t={t} d={M(2, 1) - 0.05} c={VERT} /><Cercle x={275} y={735} a={230} b={320} t={t} d={M(2, 5) - 0.05} c={BLEU} /></Photo></>;
		case 3: return suite([['telephone-1', M(3, 4) - 0.05], ['telephone-2', D]]);
		case 4: return <><Clair t={t} c="#f5f5f5" /><Photo n="tailles" x={90} y={15} w={900} t={t} plein /></>;
		case 5: return suite([['detachable', D]]);
		case 6: return <Video c="porte" t={t} d={D} h={525} />;
		default: return <><Clair t={t} /><Photo n="grise" x={300} y={318} w={480} t={t} /></>;
	}
};
const Devant: React.FC<{n: number; t: number}> = ({n, t}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	if (n === 1) return t > M(1, 3) - 0.12 ? null : <Pastille t={t} d={M(1, 0) + 0.1} x={50} y={90}>10 magnets</Pastille>;
	if (n === 4) return <Pastille t={t} d={M(4, 5) - 0.05} x={715} y={800} r={5} taille={92}>40 oz</Pastille>;
	if (n === 5) return <Pastille t={t + 1} d={0} x={-30} y={62} r={0} taille={70}>&nbsp;2 bags in 1</Pastille>; // couvre aussi la légende incrustée dans la vidéo source
	if (n === 7) { const p = at(t, M(7, 1) - 0.1, 0.4, E.arrive); return <div style={{position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', opacity: doux(p), transform: `translateY(${(1 - p) * -40}px)`, font: '800 100px/1.05 Poppins', color: NOIR}}>Magnetic<br />Gym Bag</div>; }
	return null;
};
export const Film: React.FC = () => {
	const f = useCurrentFrame(), t = f / FPS, n = Math.max(0, coupe.findIndex((c, i) => i < 8 && t < coupe[i + 1] - 1e-6)), lt = t - coupe[n], pose = React.useMemo(() => poseDe(f), [f]);
	return <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}><Decor n={n} t={lt} D={coupe[n + 1] - coupe[n]} /><div style={{position: 'absolute', inset: 0, filter: 'drop-shadow(0 10px 22px rgba(0,0,0,.35))'}}><Avatar pose={pose} /></div><Devant n={n} t={lt} /><SousTitres t={t} /></AbsoluteFill>;
};
