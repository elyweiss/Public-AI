import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {Avatar, REPOS, viser, type Bras, type Pose} from './Avatar';
import {at, clamp, doux, E, etapes, FPS, lerp} from './outils';
import voix from './voix.json';

type Mot = {t: string; a: number; b: number};
const phrases = voix.phrases as {a: number; b: number; mots: Mot[]}[], mot = (p: number, k: number) => phrases[p].mots[k].a, NB = phrases.length;
/** Un plan par phrase ; la coupe tombe juste avant le premier mot. */
const coupe = [0, ...phrases.slice(1).map((p) => p.a - 0.12), voix.fin];
const BLEU = '#0a84ff', VERT = '#8fe514', NOIR = '#10141c';
/** Les quatre premiers plans montrent le problème, sans l'avatar ; il arrive au cinquième avec la solution. */
const ARRIVEE = 4;
/** Instant, dans le plan 5, où l'on passe de la photo des aimants à la machine. */
const machine = () => mot(5, 4) - 0.12 - coupe[5];
/** Instant, dans le plan 3, où la chaussure touche le téléphone. */
const choc = () => mot(3, 2) + 0.06 - coupe[3];

/** Décor réel, tiré de la vidéo du produit : la personne a été effacée, l'avatar prend sa place. */
const Lieu: React.FC<{n: string}> = ({n}) => <Img src={staticFile(`plans/${n}.jpg`)} style={{position: 'absolute', inset: 0, width: 1080, height: 1920}} />;
const Clair: React.FC<{t: number; c?: string}> = ({t, c = '#fff'}) => <AbsoluteFill style={{background: `linear-gradient(${c} 0%, ${c} 48%, #dfe9f5 52%, #c3d6ec 100%)`}}>
	<div style={{position: 'absolute', left: -200, top: 1250, width: 1500, height: 900, background: BLEU, transform: `rotate(${-14 + t * 0.6}deg)`, opacity: 0.9}} /><div style={{position: 'absolute', left: -200, top: 1190, width: 1500, height: 34, background: VERT, transform: `rotate(${-14 + t * 0.6}deg)`}} /></AbsoluteFill>;
/** Photo du produit sur fond blanc : « multiply » laisse passer le blanc du décor, les couleurs du produit ne changent pas. */
const Photo: React.FC<{n: string; x: number; y: number; w: number; t: number; plein?: boolean; children?: React.ReactNode}> = ({n, x, y, w, t, plein, children}) => { const p = at(t, 0, 0.45, E.arrive); const st: React.CSSProperties = {position: 'absolute', left: x, top: y, width: w, transform: `scale(${0.94 + 0.06 * p + 0.012 * t})`}; return <><div style={{...st, mixBlendMode: plein ? 'normal' : 'multiply'}}><Img src={staticFile(`photos/${n}.png`)} style={{width: '100%', display: 'block'}} /></div>{children && <div style={{...st, height: w * 1.2}}>{children}</div>}</>; };
const Cercle: React.FC<{x: number; y: number; a: number; b: number; t: number; d: number; c: string}> = ({x, y, a, b, t, d, c}) => t < d ? null : <svg viewBox="0 0 900 1080" style={{position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible'}}>
	{[[NOIR, 24], [c, 14]].map(([k, l]) => <ellipse key={k} cx={x} cy={y} rx={b} ry={a} fill="none" stroke={k as string} strokeWidth={l} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - at(t, d, 0.38)} transform={`rotate(-90 ${x} ${y})`} />)}</svg>;

const Pastille: React.FC<{t: number; d: number; x: number; y: number; c?: string; r?: number; taille?: number; children: React.ReactNode}> = ({t, d, x, y, c = VERT, r = -5, taille = 72, children}) => t < d ? null : <div style={{position: 'absolute', left: x, top: y, background: c, color: c === VERT ? NOIR : '#fff', font: `800 ${taille}px/1.1 Poppins`, padding: '10px 32px', borderRadius: 24, border: `8px solid ${NOIR}`, whiteSpace: 'nowrap', transform: `rotate(${r}deg) scale(${E.rebond((t - d) / 0.7)})`}}>{children}</div>;
/** Image des affaires au sol, avec un lent mouvement de caméra (z : zoom de départ et d'arrivée, dx et dy : glissement en pixels). */
const Sol: React.FC<{n: string; p: number; z: [number, number]; dx?: number; dy?: number; y?: number; r?: number}> = ({n, p, z, dx = 0, dy = 0, y = 0, r = 0}) => <><Img src={staticFile(`objets/${n}.jpg`)} style={{position: 'absolute', inset: 0, width: 1080, height: 1920, transform: `translate(${dx * (p - 0.5)}px, ${y + dy * (p - 0.5)}px) rotate(${r * (p - 0.5)}deg) scale(${lerp(z[0], z[1], p)})`}} />
	<div style={{position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 75% 62% at 50% 54%, transparent 55%, rgba(0,0,0,.62) 100%)'}} /></>;
/** Secousse de caméra après un choc à l'instant d. */
const secousse = (t: number, d: number, force: number) => { const u = t - d; return u < 0 || u > 0.6 ? [0, 0] : [Math.sin(u * 71) * force * Math.exp(-u * 9), Math.cos(u * 58) * force * Math.exp(-u * 9)]; };
/** Objet qui part de la droite de l'écran et tombe dans la poche de la sacoche. */
const Range: React.FC<{n: string; w: number; t: number; d: number; x: number; y: number; r: number}> = ({n, w, t, d, x, y, r}) => {
	if (t < d) return null; const a = at(t, d, 0.2, E.arrive), p = at(t, d + 0.16, 0.4), X = lerp(x, 392, p), Y = lerp(y, 545, p) - 210 * Math.sin(Math.PI * p);
	return <Img src={staticFile(`objets/${n}.png`)} style={{position: 'absolute', left: X, top: Y, width: w, transform: `translate(-50%, -50%) rotate(${lerp(r, 0, p)}deg) scale(${(0.5 + 0.5 * a) * lerp(1, 0.26, p)})`, opacity: a * (1 - clamp((p - 0.9) / 0.1)), filter: 'drop-shadow(0 14px 18px rgba(0,0,0,.35))'}} />;
};

// ---------- sous-titres
const enHaut = (n: number, t: number) => !(n === 6 || n === 8 || (n === 5 && t < coupe[5] + machine() - 1e-6)); // devant un vrai décor, le texte passe en haut
const groupes = phrases.flatMap((p, n) => { const r: {n: number; g: Mot[]}[] = [{n, g: []}]; p.mots.forEach((m, i) => { const {g} = r[r.length - 1]; g.push(m); const reste = p.mots.length - i - 1; if (reste && (/[.?!]$/.test(m.t) || (m.t.endsWith(',') && reste > 1) || (g.length >= 4 && reste > 1))) r.push({n, g: []}); }); return r; });
const SousTitres: React.FC<{t: number}> = ({t}) => {
	const i = groupes.findIndex(({g}, k) => t >= g[0].a - 0.05 && t < Math.min((groupes[k + 1]?.g[0].a ?? 1e9) - 0.05, g[g.length - 1].b + 0.6)); if (i < 0) return null;
	const {g, n} = groupes[i], bascule = coupe[5] + machine(); if (t >= coupe[n + 1] - 1e-6 || (n === 5 && t >= bascule - 1e-6 && g[0].a < bascule)) return null; // rien ne déborde sur le plan suivant
	const v = g.reduce((q, m, k) => (t >= m.a - 0.03 ? k : q), 0), p = at(t, g[0].a - 0.05, 0.2, E.arrive), gros = g.reduce((q, m) => q + m.t.length + 1, 0) > 21 ? 68 : n <= ARRIVEE ? 92 : 78;
	return <div style={{position: 'absolute', left: 40, right: 40, top: enHaut(n, t) ? 190 : 1345, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 4px', opacity: p, transform: `scale(${0.92 + 0.08 * p})`}}>
		{g.map((m, k) => <span key={k} style={{fontFamily: 'Poppins', fontWeight: 800, fontSize: gros, lineHeight: 1.14, color: k === v ? NOIR : '#fff', padding: '2px 15px 4px', borderRadius: 16, background: k === v ? VERT : 'transparent', WebkitTextStroke: k === v ? undefined : `16px ${NOIR}`, paintOrder: 'stroke fill', whiteSpace: 'nowrap'}}>{m.t}</span>)}
	</div>;
};

// ---------- jeu de l'avatar : place et gestes, plan par plan
const B = (epaule: number, coude: number, poignet = 0, main: Bras['main'] = 'poing'): Bras => ({epaule, coude, poignet, main});
const mele = (a: Bras, b: Bras, p: number): Bras => ({epaule: lerp(a.epaule, b.epaule, p), coude: lerp(a.coude, b.coude, p), poignet: lerp(a.poignet, b.poignet, p), main: p > 0.35 ? b.main : a.main});
const MONTRE = B(0.42, 2.45, 0, 'index'), OUVERT = B(0.34, 0.75), POUCE = B(0.5, -2.05, 0, 'pouce'), BAS = B(0.1, 0.12);
const REPOS_POSE = {g: REPOS, d: REPOS};
type Jeu = {x: number; y: number; k: number; tete: number; bascule: number; g: Bras; d: Bras} & Partial<Pick<Pose, 'sangle' | 'saut' | 'couches'>>;
const jeu = (n: number, t: number, abs: number): Jeu => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p], base = {x: 540, y: 856, k: 0.66, tete: 0, bascule: 0, g: BAS, d: BAS};
	/** Bras dont la main suit un point de l'écran, le corps étant à la place b. */
	const vise = (b: Omit<Jeu, 'g' | 'd'>, q: 'g' | 'd', x: number, y: number, sens: 1 | -1, dir: number, main: Bras['main'], bout?: number) => viser(q, [x, y], {...REPOS_POSE, bouche: 0, clin: 0, balance: 0, saut: 0, ...b}, sens, dir, main, bout);
	switch (n) {
		case 4: { // il plaque la sacoche sur le montant en métal, puis croise ton regard
			const p = at(t, 0.05, 0.36, (x) => x * x), b = {...base, x: 868, y: 372, k: 0.68, tete: etapes(t, [[0, -0.08], [M(4, 2), 0.05], [M(4, 3) + 0.5, -0.02]], 0.3)}, x = lerp(330, 196, p), q = at(t, 0.85, 0.4);
			return {...b, d: mele(BAS, POUCE, at(t, M(4, 3) - 0.05, 0.4)), g: mele(vise(b, 'g', x + 340, 1352, 1, 0.9, 'prise'), B(0, 0.1), q), couches: [{img: 'plans/sac-snap.png', w: 364, x, y: 738 + 5 * Math.sin(Math.PI * clamp((t - 0.41) / 0.12)), rang: 1}]}; }
		case 5: {
			if (t < machine()) return {...base, x: 560, tete: etapes(t, [[0, -0.05], [M(5, 2), 0.05]], 0.3), d: mele(BAS, MONTRE, at(t, 0.05, 0.35)), g: BAS};
			const u = t - machine(), p = at(u, 0.05, 0.4); return {...base, x: 862, y: 560, k: 0.64, tete: etapes(u, [[0, 0.03], [0.4, -0.07]], 0.35), g: mele(BAS, B(0.22, 2.4, 0, 'index'), p), d: BAS}; }
		case 6: { const p = at(t, M(6, 0) - 0.05, 0.35), q = at(t, M(6, 3) - 0.2, 0.4); return {...base, x: 560, tete: etapes(t, [[0, 0], [M(6, 0), 0.06], [M(6, 3), -0.06]], 0.35), d: mele(mele(BAS, B(0.62, 2.35, 0, 'index'), p), BAS, q), g: mele(BAS, MONTRE, q)}; }
		case 7: { // il s'entraîne, la sacoche reste accrochée
			const c = (1 - Math.cos(t * 2 * Math.PI / 0.95)) / 2, d = 1 - c;
			return {...base, x: 730, y: 520, k: 0.6, tete: 0.03 * (c - d), bascule: 0.012 * (c - d), g: B(0.2, -0.15 - 2.0 * c, 0, 'haltere'), d: B(0.2, -0.15 - 2.0 * d, 0, 'haltere')}; }
		default: { const p = at(t, 0.2, 0.4), f = phrases[8].mots.length - 1, q = at(t, M(8, f) - 0.05, 0.4); return {...base, x: 500, tete: etapes(t, [[0, 0], [M(8, 3), 0.07], [M(8, f) + 0.4, -0.03]]), d: mele(mele(BAS, MONTRE, p), OUVERT, at(t, M(8, 3) - 0.1, 0.4)), g: mele(BAS, POUCE, q), saut: -14 * Math.sin(Math.PI * clamp((abs - mot(8, f) - 0.45) / 0.4))}; }
	}
};
const poseDe = (f: number, n: number): Pose => {
	const t = f / FPS, lt = t - coupe[n], j = jeu(Math.max(n, ARRIVEE), n < ARRIVEE ? 0 : lt, t), v = voix.bouche[f] ?? 0;
	const vrai = n === 4 || n === 5 || n === 7, entree = vrai ? 0 : 1 - at(t, coupe[n], 0.32, E.arrive), c = (t + 0.7) % 2.9, clin = c < 0.18 ? Math.sin((Math.PI * c) / 0.18) : 0, vie = n === 4 ? 0 : 1; // les mains posées sur un objet ne bougent pas avec le corps
	return {...REPOS_POSE, ...j, y: j.y + 90 * entree, bouche: v, clin, tete: j.tete + 0.02 * Math.sin(t * 2.3) + 0.018 * v, bascule: j.bascule + 0.006 * vie * Math.sin(t * 1.4), balance: vie * Math.sin(t * 2.6) * 0.8, saut: j.saut ?? 0};
};

// ---------- décor de chaque plan, derrière puis devant l'avatar
const OBJETS = ['gourde', 'telephone', 'ecouteurs', 'cle'];
const Decor: React.FC<{n: number; t: number; D: number}> = ({n, t, D}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	switch (n) {
		case 0: { const p = at(t, 0, D, (x) => x); return <Sol n="large" p={p} z={[1.32 - 0.1 * at(t, 0, 0.35, E.arrive), 1.05]} dy={-40} />; }
		case 1: { // une affaire par mot : un plan serré chacune
			const debut = [0, M(1, 2) - 0.08, M(1, 4) - 0.08, M(1, 6) - 0.08, D], i = debut.findIndex((d, k) => k < 4 && t >= d && t < debut[k + 1]), k = Math.max(0, i), p = clamp((t - debut[k]) / (debut[k + 1] - debut[k]));
			return <Sol n={OBJETS[k]} p={p} z={[1.16 - 0.08 * at(t, debut[k], 0.25, E.arrive), 1.13]} dx={k % 2 ? 40 : -40} r={k % 2 ? 1.5 : -1.5} />; }
		case 2: return <Sol n="dessus" p={at(t, 0, D, (x) => x)} z={[1.36, 1.2]} y={110} r={-9} />;
		case 3: { const casse = t >= choc(); return <Sol n={casse ? 'telephone-casse' : 'telephone'} p={at(t, 0, D, (x) => x)} z={[1.06, 1.2]} dy={30} />; }
		case 4: return <Lieu n="snap" />;
		case 5: return t < machine() ? <><Clair t={t} /><Photo n="aimants" x={225} y={20} w={630} t={t} /></> : <Lieu n="call" />;
		case 6: return <><Clair t={t} /><Photo n="grise" x={160} y={20} w={760} t={t}><Cercle x={430} y={240} a={215} b={190} t={t} d={M(6, 0) - 0.02} c={VERT} /><Cercle x={275} y={735} a={230} b={320} t={t} d={M(6, 6) - 0.05} c={BLEU} /></Photo></>;
		case 7: return <Lieu n="press" />;
		default: return <><Clair t={t} /><Photo n="grise" x={300} y={318} w={480} t={t} /></>;
	}
};
const Devant: React.FC<{n: number; t: number}> = ({n, t}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	if (n === 3) { // la chaussure tombe sur le téléphone, puis repart
		const d = choc(), chute = at(t, d - 0.24, 0.24, (x) => x * x), part = at(t, M(3, 3) - 0.1, 0.4, (x) => x * x), ombre = chute * (1 - part);
		return <><div style={{position: 'absolute', left: 170, top: 1160, width: 760, height: 230, borderRadius: '50%', background: 'rgba(0,0,0,.75)', filter: 'blur(38px)', opacity: ombre}} /><Img src={staticFile('avatar/jambe.png')} style={{position: 'absolute', left: 150, top: -780 - 1500 * (1 - chute) - 1700 * part, width: 830, transform: `rotate(${6 * (1 - chute) - 8 * part}deg)`, filter: 'drop-shadow(0 18px 20px rgba(0,0,0,.45))'}} /></>; }
	if (n === 5) return t > machine() ? null : <Pastille t={t} d={M(5, 2) + 0.05} x={50} y={90}>10 magnets</Pastille>;
	if (n === 6) return <><Range n="telephone" w={250} t={t} d={M(6, 3) - 0.12} x={830} y={760} r={14} /><Range n="ecouteurs" w={250} t={t} d={M(6, 4) - 0.12} x={850} y={800} r={-10} /><Range n="cle" w={170} t={t} d={M(6, 5) - 0.12} x={850} y={780} r={24} /></>;
	if (n === 7) return <svg viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0}}>{[[NOIR, 24], [VERT, 14]].map(([k, l]) => t < M(7, 3) - 0.05 ? null : <ellipse key={k} cx={285} cy={870} rx={205} ry={275} fill="none" stroke={k as string} strokeWidth={l} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - at(t, M(7, 3) - 0.05, 0.35)} />)}</svg>;
	if (n === 8) { const p = at(t, M(8, 0) - 0.05, 0.35, E.arrive); return <div style={{position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', opacity: doux(p), transform: `translateY(${(1 - p) * -40}px)`, font: '800 100px/1.05 Poppins', color: NOIR}}>Magnetic<br />Gym Bag</div>; }
	return null;
};
export const Film: React.FC = () => {
	const f = useCurrentFrame(), t = f / FPS, n = Math.max(0, coupe.findIndex((c, i) => i < NB && t < coupe[i + 1] - 1e-6)), lt = t - coupe[n], pose = React.useMemo(() => poseDe(f, n), [f, n]);
	const [sx, sy] = n === 3 ? secousse(lt, choc(), 34) : n === 4 ? secousse(lt, 0.41, 20) : [0, 0];
	return <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
		<div style={{position: 'absolute', inset: 0, transform: sx || sy ? `translate(${sx}px, ${sy}px) scale(1.04)` : undefined}}><Decor n={n} t={lt} D={coupe[n + 1] - coupe[n]} /><div style={{position: 'absolute', inset: 0, visibility: n < ARRIVEE ? 'hidden' : undefined, filter: 'drop-shadow(0 5px 14px rgba(0,0,0,.35))'}}><Avatar pose={pose} /></div><Devant n={n} t={lt} /></div>
		<SousTitres t={t} />
	</AbsoluteFill>;
};
