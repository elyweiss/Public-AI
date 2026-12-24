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
/** Instant, dans le plan 1, où le téléphone lui échappe ; puis coupe sur le sol ; puis la chaussure le touche. */
const glisse = () => mot(1, 1) - coupe[1], auSol = () => mot(1, 3) - 0.1 - coupe[1], choc = () => mot(1, 5) + 0.06 - coupe[1];
/** Instant, dans le plan 4, où l'on passe de l'accrochage à la séance. */
const seance = () => mot(4, 5) - 0.12 - coupe[4];
/** Plans devant un vrai décor : l'avatar n'y entre pas en glissant, et le texte passe en haut. */
const VRAI = [0, 1, 4, 5, 6];

/** Décor réel, tiré de la vidéo du produit : la personne a été effacée, l'avatar prend sa place. */
const Lieu: React.FC<{n: string}> = ({n}) => <Img src={staticFile(`plans/${n}.jpg`)} style={{position: 'absolute', inset: 0, width: 1080, height: 1920}} />;
/** Montant en acier de la cage, clair pour que la sacoche noire s'y détache. */
const Montant: React.FC = () => <div style={{position: 'absolute', left: 128, top: -40, width: 232, height: 2000, filter: 'blur(1.6px) drop-shadow(26px 0 34px rgba(0,0,0,.55))', background: 'linear-gradient(90deg, #7d8287 0%, #c9cdd0 9%, #b9bdc1 26%, #d6d9db 52%, #aeb2b6 88%, #74797e 100%)'}}>
	{Array.from({length: 14}, (_, i) => <div key={i} style={{position: 'absolute', left: 96, top: 60 + i * 150, width: 40, height: 40, borderRadius: '50%', background: 'radial-gradient(circle at 45% 62%, #3a3d40, #15171a 70%)', boxShadow: '0 2px 1px rgba(255,255,255,.55)'}} />)}<div style={{position: 'absolute', inset: 0, background: 'linear-gradient(rgba(0,0,0,.42), transparent 30%, transparent 70%, rgba(0,0,0,.5))'}} /></div>;
const Clair: React.FC<{t: number; c?: string}> = ({t, c = '#fff'}) => <AbsoluteFill style={{background: `linear-gradient(${c} 0%, ${c} 48%, #dfe9f5 52%, #c3d6ec 100%)`}}>
	<div style={{position: 'absolute', left: -200, top: 1250, width: 1500, height: 900, background: BLEU, transform: `rotate(${-14 + t * 0.6}deg)`, opacity: 0.9}} /><div style={{position: 'absolute', left: -200, top: 1190, width: 1500, height: 34, background: VERT, transform: `rotate(${-14 + t * 0.6}deg)`}} /></AbsoluteFill>;
/** Photo détourée du produit, sans aucune retouche : elle est seulement posée sur le décor. h : hauteur du dessin des cercles, dans les pixels de la photo. */
const Photo: React.FC<{n: string; x: number; y: number; w: number; t: number; saut?: number; children?: React.ReactNode}> = ({n, x, y, w, t, saut = 0, children}) => { const p = at(t, 0, 0.45, E.arrive); return <div style={{position: 'absolute', left: x, top: y - saut, width: w, transform: `scale(${0.94 + 0.06 * p + 0.012 * t})`}}><Img src={staticFile(`photos/${n}.png`)} style={{width: '100%', display: 'block', filter: 'drop-shadow(0 16px 18px rgba(20,30,50,.28))'}} />{children}</div>; };
const Cercle: React.FC<{x: number; y: number; a: number; b: number; t: number; d: number; c: string}> = ({x, y, a, b, t, d, c}) => t < d ? null : <svg viewBox="0 0 640 970" style={{position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible'}}>
	{[[NOIR, 20], [c, 12]].map(([k, l]) => <ellipse key={k} cx={x} cy={y} rx={b} ry={a} fill="none" stroke={k as string} strokeWidth={l} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - at(t, d, 0.38)} transform={`rotate(-90 ${x} ${y})`} />)}</svg>;

const Pastille: React.FC<{t: number; d: number; x: number; y: number; c?: string; r?: number; taille?: number; children: React.ReactNode}> = ({t, d, x, y, c = VERT, r = -5, taille = 72, children}) => t < d ? null : <div style={{position: 'absolute', left: x, top: y, background: c, color: c === VERT ? NOIR : '#fff', font: `800 ${taille}px/1.1 Poppins`, padding: '10px 32px', borderRadius: 24, border: `8px solid ${NOIR}`, whiteSpace: 'nowrap', transform: `rotate(${r}deg) scale(${E.rebond((t - d) / 0.7)})`}}>{children}</div>;
/** Image des affaires au sol, avec un lent mouvement de caméra (z : zoom de départ et d'arrivée, dx et dy : glissement en pixels). */
const Sol: React.FC<{n: string; p: number; z: [number, number]; dx?: number; dy?: number; y?: number; r?: number}> = ({n, p, z, dx = 0, dy = 0, y = 0, r = 0}) => <><Img src={staticFile(`objets/${n}.jpg`)} style={{position: 'absolute', inset: 0, width: 1080, height: 1920, transform: `translate(${dx * (p - 0.5)}px, ${y + dy * (p - 0.5)}px) rotate(${r * (p - 0.5)}deg) scale(${lerp(z[0], z[1], p)})`}} />
	<div style={{position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 75% 62% at 50% 54%, transparent 55%, rgba(0,0,0,.62) 100%)'}} /></>;
/** Secousse de caméra après un choc à l'instant d. */
const secousse = (t: number, d: number, force: number) => { const u = t - d; return u < 0 || u > 0.6 ? [0, 0] : [Math.sin(u * 71) * force * Math.exp(-u * 9), Math.cos(u * 58) * force * Math.exp(-u * 9)]; };
/** Objet qui part de la droite de l'écran et tombe dans la poche de la sacoche. */
const Range: React.FC<{n: string; w: number; t: number; d: number; x: number; y: number; r: number}> = ({n, w, t, d, x, y, r}) => {
	if (t < d) return null; const a = at(t, d, 0.2, E.arrive), p = at(t, d + 0.16, 0.4), X = lerp(x, 642, p), Y = lerp(y, 585, p) - 210 * Math.sin(Math.PI * p);
	return <Img src={staticFile(`objets/${n}.png`)} style={{position: 'absolute', left: X, top: Y, width: w, transform: `translate(-50%, -50%) rotate(${lerp(r, 0, p)}deg) scale(${(0.5 + 0.5 * a) * lerp(1, 0.26, p)})`, opacity: a * (1 - clamp((p - 0.9) / 0.1)), filter: 'drop-shadow(0 14px 18px rgba(0,0,0,.35))'}} />;
};

// ---------- sous-titres
const enHaut = (n: number) => VRAI.includes(n); // devant un vrai décor, le texte passe en haut
const groupes = phrases.flatMap((p, n) => { const r: {n: number; g: Mot[]}[] = [{n, g: []}]; p.mots.forEach((m, i) => { const {g} = r[r.length - 1]; g.push(m); const reste = p.mots.length - i - 1; if (reste && (/[.?!]$/.test(m.t) || (m.t.endsWith(',') && reste > 1) || (g.length >= 4 && reste > 1))) r.push({n, g: []}); }); return r; });
const SousTitres: React.FC<{t: number}> = ({t}) => {
	const i = groupes.findIndex(({g}, k) => t >= g[0].a - 0.05 && t < Math.min((groupes[k + 1]?.g[0].a ?? 1e9) - 0.05, g[g.length - 1].b + 0.6)); if (i < 0) return null;
	const {g, n} = groupes[i]; if (t >= coupe[n + 1] - 1e-6) return null; // rien ne déborde sur le plan suivant
	const v = g.reduce((q, m, k) => (t >= m.a - 0.03 ? k : q), 0), p = at(t, g[0].a - 0.05, 0.2, E.arrive), gros = g.reduce((q, m) => q + m.t.length + 1, 0) > 21 ? 68 : 78;
	return <div style={{position: 'absolute', left: 40, right: 40, top: enHaut(n) ? 190 : 1345, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 4px', opacity: p, transform: `scale(${0.92 + 0.08 * p})`}}>
		{g.map((m, k) => <span key={k} style={{fontFamily: 'Poppins', fontWeight: 800, fontSize: gros, lineHeight: 1.14, color: k === v ? NOIR : '#fff', padding: '2px 15px 4px', borderRadius: 16, background: k === v ? VERT : 'transparent', WebkitTextStroke: k === v ? undefined : `16px ${NOIR}`, paintOrder: 'stroke fill', whiteSpace: 'nowrap'}}>{m.t}</span>)}
	</div>;
};

// ---------- jeu de l'avatar : place et gestes, plan par plan
const B = (epaule: number, coude: number, poignet = 0, main: Bras['main'] = 'poing'): Bras => ({epaule, coude, poignet, main});
const mele = (a: Bras, b: Bras, p: number): Bras => ({epaule: lerp(a.epaule, b.epaule, p), coude: lerp(a.coude, b.coude, p), poignet: lerp(a.poignet, b.poignet, p), main: p > 0.35 ? b.main : a.main});
const MONTRE = B(0.42, 2.45, 0, 'index'), OUVERT = B(0.34, 0.75), POUCE = B(0.42, 2.45, 0, 'pouce'), BAS = B(0.1, 0.12);
const REPOS_POSE = {g: REPOS, d: REPOS};
type Jeu = {x: number; y: number; k: number; tete: number; bascule: number; g: Bras; d: Bras} & Partial<Pick<Pose, 'sangle' | 'saut' | 'couches'>>;
const jeu = (n: number, t: number, abs: number): Jeu => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p], base = {x: 540, y: 856, k: 0.66, tete: 0, bascule: 0, g: BAS, d: BAS};
	/** Bras dont la main suit un point de l'écran, le corps étant à la place b. */
	const vise = (b: Omit<Jeu, 'g' | 'd'>, q: 'g' | 'd', x: number, y: number, sens: 1 | -1, dir: number, main: Bras['main'], bout?: number) => viser(q, [x, y], {...REPOS_POSE, bouche: 0, clin: 0, balance: 0, saut: 0, ...b}, sens, dir, main, bout);
	const b0 = {...base, x: 560, y: 520, k: 0.68}, tel = (t2: number) => B(0.02, 0.05 + 0.02 * Math.sin(t2 * 3), 0, 'telephone');
	/** La gourde, tenue par l'anse. */
	const tient = (b: Omit<Jeu, 'g' | 'd'>, dy: number) => ({d: vise(b, 'd', 872, 1330 + dy, -1, -0.95, 'prise'), couches: [{img: 'objets/gourde.png', w: 250, x: 640, y: 1130 + dy, rang: 1 as const}]});
	switch (n) {
		case 0: { // les deux mains prises : il regarde la gourde, puis le téléphone
			const b = {...b0, tete: etapes(t, [[0, 0.02], [M(0, 2), 0.08], [M(0, 4), -0.09], [M(0, 7), 0.02]], 0.3)}, dy = 7 * Math.sin(t * 2.6);
			return {...b, ...tient(b, dy), g: tel(t)}; }
		case 1: { const u = t - glisse(), b = {...b0, tete: etapes(t, [[0, 0.02], [glisse(), -0.12]], 0.18)}; return {...b, ...tient(b, 0), g: u < 0 ? tel(t) : mele(B(0.42, 2.45, 0, 'poing'), B(0.5, 1.7, 0, 'poing'), at(u, 0, 0.25))}; }
		case 2: { const p = at(t, 0.05, 0.35), q = at(t, M(2, 4), 0.4); return {...base, x: 520, tete: etapes(t, [[0, 0], [M(2, 2), 0.06], [M(2, 5), -0.02]], 0.35), d: mele(mele(BAS, MONTRE, p), OUVERT, q), g: mele(BAS, POUCE, q)}; }
		case 3: { const p = at(t, 0, 0.3), q = at(t, M(3, 3) - 0.2, 0.35); return {...base, x: 540, tete: etapes(t, [[0, -0.05], [M(3, 3), 0.06]], 0.3), g: mele(mele(BAS, B(0.62, 2.35, 0, 'index'), p), BAS, q), d: mele(BAS, MONTRE, q)}; }
		case 4: { // il accroche la sacoche au montant, puis s'entraîne à côté
			const sac = (x: number, y: number) => [{img: 'photos/noire-complete.png', w: 372, x, y, rang: 1 as const}];
			if (t < seance()) { const p = at(t, 0.05, 0.36, (x) => x * x), b = {...base, x: 818, y: 372, k: 0.68, tete: etapes(t, [[0, -0.08], [M(4, 4), 0.04]], 0.3)}, x = lerp(210, 78, p), q = at(t, M(4, 3), 0.35);
				return {...b, d: BAS, g: mele(vise(b, 'g', x + 330, 1250, 1, 0.75, 'prise'), B(0, 0.1), q), couches: sac(x, 790 + 5 * Math.sin(Math.PI * clamp((t - 0.41) / 0.12)))}; }
			const u = t - seance(), c = (1 - Math.cos(u * 2 * Math.PI / 0.95)) / 2, d = 1 - c;
			return {...base, x: 745, y: 480, k: 0.62, tete: 0.03 * (c - d), bascule: 0.012 * (c - d), g: B(0.2, -0.15 - 2.0 * c, 0, 'haltere'), d: B(0.2, -0.15 - 2.0 * d, 0, 'haltere'), couches: sac(78, 790)}; }
		case 5: { // la pochette se détache : une photo devient deux
			const o = M(5, 4), p = at(t, o, 0.45), b = {...base, x: 540, y: 330, k: 0.72, tete: etapes(t, [[0, 0.04], [o, -0.05], [M(5, 7), 0.03]])}, table = {img: 'plans/table.png', w: 1080, x: 0, y: 0, rang: 1 as const}, omb = (x: number, w: number) => ({img: 'plans/ombre.png', w, x, y: 1492, rang: 1 as const});
			if (t < o) return {...b, g: vise(b, 'g', 372, 1290, -1, -0.8, 'prise'), d: vise(b, 'd', 716, 1290, -1, -0.8, 'prise'), couches: [table, omb(340, 420), {img: 'photos/noire-complete.png', w: 380, x: 350, y: 970, rang: 1}]};
			const s = 26 * Math.sin(Math.PI * p); return {...b, g: mele(B(0.3, 0.3), OUVERT, p), d: mele(B(0.3, 0.3), OUVERT, p), couches: [table, omb(lerp(330, 130, p), 400), omb(lerp(390, 580, p), 400), {img: 'photos/noire-etui.png', w: 440, x: lerp(330, 560, p), y: 1030 - s, rang: 1}, {img: 'photos/noire-pochette.png', w: 440, x: lerp(320, 90, p), y: 1190 - s, rang: 1}]}; }
		case 6: { // il marche, la sacoche en bandoulière
			const w = t * 2 * Math.PI * 0.95, b = {...base, y: 372 - 9 * Math.abs(Math.sin(w)), k: 0.71 + 0.01 * t, bascule: 0.022 * Math.sin(w), tete: -0.03 * Math.sin(w)};
			return {...b, g: B(0.12 + 0.05 * Math.sin(w), 0.1), d: B(0.3, 0.12), sangle: 'd', couches: [{img: 'photos/noire-complete.png', w: 330, accroche: [846, 1282], pivot: [0.4, 0.14], rot: -0.05 * Math.sin(w - 0.6), rang: 2}]}; }
		default: { const p = at(t, 0.02, 0.3), v = at(t, M(7, 2) - 0.2, 0.35), q = at(t, M(7, 6) - 0.05, 0.4); return {...base, x: 540, tete: etapes(t, [[0, -0.06], [M(7, 2), 0.07], [M(7, 5), -0.02]], 0.3), g: mele(mele(mele(BAS, MONTRE, p), BAS, v), POUCE, q), d: mele(mele(BAS, MONTRE, v), OUVERT, q), saut: -14 * Math.sin(Math.PI * clamp((abs - mot(7, 6) - 0.5) / 0.4))}; }
	}
};
const poseDe = (f: number, n: number): Pose => {
	const t = f / FPS, lt = t - coupe[n], j = jeu(n, lt, t), v = voix.bouche[f] ?? 0;
	const vrai = VRAI.includes(n), entree = vrai ? 0 : 1 - at(t, coupe[n], 0.32, E.arrive), c = (t + 0.7) % 2.9, clin = c < 0.18 ? Math.sin((Math.PI * c) / 0.18) : 0, vie = n < 2 || n === 5 || (n === 4 && lt < seance()) ? 0 : 1; // les mains posées sur un objet ne bougent pas avec le corps
	return {...REPOS_POSE, ...j, y: j.y + 90 * entree, bouche: v, clin, tete: j.tete + 0.02 * Math.sin(t * 2.3) + 0.018 * v, bascule: j.bascule + 0.006 * vie * Math.sin(t * 1.4), balance: vie * Math.sin(t * 2.6) * 0.8, saut: j.saut ?? 0};
};

// ---------- décor de chaque plan, derrière puis devant l'avatar
const Decor: React.FC<{n: number; t: number; D: number}> = ({n, t, D}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p], S = (d: number) => 34 * Math.sin(Math.PI * clamp((t - d) / 0.35));
	switch (n) {
		case 0: return <Lieu n="carry" />;
		case 1: return t < auSol() ? <Lieu n="carry" /> : <Sol n={t >= choc() ? 'telephone-casse' : 'telephone'} p={clamp((t - auSol()) / (D - auSol()))} z={[1.3 - 0.22 * at(t, auSol(), 0.25, E.arrive), 1.2]} dy={30} />;
		case 2: return <><Clair t={t} /><Photo n="noire-complete" x={265} y={34} w={540} t={t} /></>;
		case 3: return <><Clair t={t} /><Photo n="noire-complete" x={270} y={78} w={530} t={t}><Cercle x={300} y={118} a={205} b={128} t={t} d={M(3, 1) - 0.05} c={VERT} /><Cercle x={490} y={600} a={150} b={165} t={t} d={M(3, 4) - 0.05} c={BLEU} /></Photo></>;
		case 4: return <><Lieu n="snap" /><Montant /></>;
		case 5: return <Lieu n="det" />;
		case 6: return <Lieu n="carry" />;
		default: return <><Clair t={t} /><Photo n="noire-complete" x={90} y={285} w={375} t={t} saut={S(M(7, 0))} /><Photo n="sauge-etui" x={585} y={350} w={470} t={t} saut={S(M(7, 2))} /><Photo n="sauge-pochette" x={490} y={575} w={380} t={t} saut={S(M(7, 2) + 0.07)} /></>;
	}
};
const Devant: React.FC<{n: number; t: number}> = ({n, t}) => {
	const M = (p: number, k: number) => mot(p, k) - coupe[p];
	if (n === 1 && t < auSol()) { const u = t - glisse(); return u < 0 ? null : <Img src={staticFile('objets/telephone.png')} style={{position: 'absolute', left: 150 - 60 * u, top: 640 + 2600 * u * u, width: 178, transform: `rotate(${-8 - 210 * u}deg)`, filter: 'drop-shadow(0 14px 18px rgba(0,0,0,.35))'}} />; }
	if (n === 1) { // la chaussure tombe sur le téléphone, puis repart
		const d = choc(), chute = at(t, d - 0.24, 0.24, (x) => x * x), part = at(t, d + 0.38, 0.4, (x) => x * x), ombre = chute * (1 - part);
		return <><div style={{position: 'absolute', left: 170, top: 1160, width: 760, height: 230, borderRadius: '50%', background: 'rgba(0,0,0,.75)', filter: 'blur(38px)', opacity: ombre}} /><Img src={staticFile('avatar/jambe.png')} style={{position: 'absolute', left: 150, top: -780 - 1500 * (1 - chute) - 1700 * part, width: 830, transform: `rotate(${6 * (1 - chute) - 8 * part}deg)`, filter: 'drop-shadow(0 18px 20px rgba(0,0,0,.45))'}} /></>; }
	if (n === 2) { const d = M(2, 3) - 0.1; return <><Range n="telephone" w={250} t={t} d={d} x={900} y={760} r={14} /><Range n="ecouteurs" w={250} t={t} d={d + 0.28} x={920} y={800} r={-10} /><Range n="cle" w={170} t={t} d={d + 0.56} x={910} y={780} r={24} /></>; }
	if (n === 5) return <Pastille t={t} d={M(5, 5)} x={300} y={1640} r={-4} taille={80}>2 bags in 1</Pastille>;
	if (n === 7) { const p = at(t, M(7, 4) - 0.1, 0.35, E.arrive); return <div style={{position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', opacity: doux(p), transform: `translateY(${(1 - p) * -40}px)`, font: '800 100px/1.05 Poppins', color: NOIR}}>Nefeeko Bag</div>; }
	return null;
};
export const Film: React.FC = () => {
	const f = useCurrentFrame(), t = f / FPS, n = Math.max(0, coupe.findIndex((c, i) => i < NB && t < coupe[i + 1] - 1e-6)), lt = t - coupe[n], pose = React.useMemo(() => poseDe(f, n), [f, n]);
	const [sx, sy] = n === 1 ? secousse(lt, choc(), 34) : n === 4 ? secousse(lt, 0.41, 20) : [0, 0];
	return <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
		<div style={{position: 'absolute', inset: 0, transform: sx || sy ? `translate(${sx}px, ${sy}px) scale(1.04)` : undefined}}><Decor n={n} t={lt} D={coupe[n + 1] - coupe[n]} /><div style={{position: 'absolute', inset: 0, visibility: n === 1 && lt >= auSol() ? 'hidden' : undefined, filter: 'drop-shadow(0 5px 14px rgba(0,0,0,.35))'}}><Avatar pose={pose} /></div><Devant n={n} t={lt} /></div>
		<SousTitres t={t} />
	</AbsoluteFill>;
};
