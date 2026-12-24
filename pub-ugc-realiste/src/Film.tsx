import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {at, clamp, E, FPS, lerp} from './outils';
import voix from './voix.json';

type Mot = {t: string; a: number; b: number};
type Vue = [x: number, y: number, zoom: number];
const phrases = voix.phrases as {a: number; b: number; mots: Mot[]}[], NB = phrases.length;
/** Un plan par phrase ; la coupe tombe juste avant le premier mot. */
const coupe = [0, ...phrases.slice(1).map((p) => p.a - 0.1), voix.fin];
/** Début d'un mot, compté depuis le début de son plan. */
const M = (p: number, k: number) => phrases[p].mots[k].a - coupe[p] - 0.06;
/** Instant, dans le plan 2, où le sac se plaque sur le montant. son.py utilise la même valeur. */
const CLAC = phrases[2].b + 0.3 - coupe[2];

/** Tremblement d'une caméra tenue à la main : des ondes lentes qui ne se répètent pas ensemble. */
const main = (t: number, f: number) => ({
	x: f * (7 * Math.sin(t * 1.7) + 4 * Math.sin(t * 3.9 + 1) + 1.6 * Math.sin(t * 9.1 + 2)),
	y: f * (8 * Math.sin(t * 1.3 + 2) + 4 * Math.sin(t * 4.3) + 1.8 * Math.sin(t * 10.3 + 1)),
	r: f * (0.22 * Math.sin(t * 1.1 + 1) + 0.1 * Math.sin(t * 3.1)),
});
/** Montre une image de L x H pixels, centrée sur un point, avec un lent mouvement d'une vue à l'autre. */
const Camera: React.FC<{L: number; H: number; de: Vue; a: Vue; p: number; children: React.ReactNode}> = ({L, H, de, a, p, children}) => {
	const z = lerp(de[2], a[2], p), borne = (v: number, taille: number, ecran: number) => { const m = (ecran / 2 + 14) / z; return m * 2 > taille ? taille / 2 : clamp(v, m, taille - m); };
	const x = borne(lerp(de[0], a[0], p), L, 1080), y = borne(lerp(de[1], a[1], p), H, 1920);
	return <div style={{position: 'absolute', left: 0, top: 0, width: L, height: H, transformOrigin: '0 0', transform: `translate(${540 - x * z}px, ${960 - y * z}px) scale(${z})`}}>{children}</div>;
};
const plein: React.CSSProperties = {position: 'absolute', inset: 0, width: '100%', height: '100%'};

/** Les affaires au sol. */
const Sol: React.FC<{n: string; de: Vue; a: Vue; p: number}> = ({n, ...c}) => <Camera L={1080} H={1920} {...c}><Img src={staticFile(`objets/${n}.jpg`)} style={plein} /></Camera>;
/** Le sac sur le montant. loin : 1 quand il est encore hors champ à droite, 0 quand il est plaqué. */
const Monte: React.FC<{de: Vue; a: Vue; p: number; loin?: number; vitesse?: number}> = ({loin = 0, vitesse = 0, ...c}) => <Camera L={1536} H={1920} {...c}>
	<Img src={staticFile('photos/montant.jpg')} style={plein} />
	{loin >= 1 ? null : <div style={{position: 'absolute', left: -3, top: 526, width: 844, height: 1273, transform: `translate(${1250 * loin}px, ${150 * loin}px) rotate(${11 * loin}deg) scale(${1 + 0.16 * loin})`}}>
		<Img src={staticFile('photos/sac.png')} style={{...plein, filter: `brightness(0) blur(${16 + 40 * loin}px)`, opacity: 0.42 * (1 - 0.7 * clamp(loin * 3)), transform: `translate(${14 + 60 * loin}px, 16px)`}} />
		<Img src={staticFile('photos/sac.png')} style={{...plein, filter: vitesse > 0.01 ? `blur(${9 * vitesse}px)` : undefined}} />
	</div>}
</Camera>;
/** Photo prise en salle : la personne fait ses répétitions derrière, le sac ne bouge pas. */
const Salle: React.FC<{de: Vue; a: Vue; p: number; t: number}> = ({t, ...c}) => <Camera L={1080} H={1350} {...c}>
	<Img src={staticFile('photos/salle.jpg')} style={plein} />
	<Img src={staticFile('photos/personne.png')} style={{...plein, transform: `translateY(${-13 * (1 - Math.cos((t * 2 * Math.PI) / 1.5))}px)`}} />
	<Img src={staticFile('photos/sac.png')} style={{position: 'absolute', left: -4, top: 370, width: 593, height: 895}} />
</Camera>;
const Contenu: React.FC<{de: Vue; a: Vue; p: number}> = (c) => <Camera L={1080} H={1080} {...c}><Img src={staticFile('photos/contenu.jpg')} style={plein} /></Camera>;

const Plan: React.FC<{n: number; t: number; D: number}> = ({n, t, D}) => {
	/** Avancement entre deux coupes internes. */
	const q = (a: number, b: number) => clamp((t - a) / (b - a));
	switch (n) {
		case 0: {
			if (t < M(0, 2)) return <Sol n="large" p={q(0, M(0, 2))} de={[540, 1010, 1.12]} a={[540, 1060, 1.3]} />;
			if (t < M(0, 4)) return <Sol n="telephone" p={q(M(0, 2), M(0, 4))} de={[520, 1000, 1.12]} a={[560, 1040, 1.2]} />;
			if (t < M(0, 6)) return <Sol n="ecouteurs" p={q(M(0, 4), M(0, 6))} de={[500, 1040, 1.2]} a={[480, 1060, 1.12]} />;
			return <Sol n="cle" p={q(M(0, 6), D)} de={[560, 1000, 1.12]} a={[590, 1020, 1.22]} />;
		}
		case 1: return t < M(1, 4) ? <Sol n="dessus" p={q(0, M(1, 4))} de={[540, 900, 1.3]} a={[560, 980, 1.16]} /> : <Sol n="gourde" p={q(M(1, 4), D)} de={[520, 1060, 1.1]} a={[560, 1080, 1.2]} />;
		case 2: {
			const u = clamp((t - CLAC + 0.42) / 0.42), choc = t - CLAC, s = choc > 0 && choc < 0.5 ? Math.exp(-choc * 11) : 0;
			return <div style={{...plein, transform: `translate(${-16 * s * Math.cos(choc * 60)}px, ${9 * s * Math.sin(choc * 52)}px) scale(1.02)`}}>
				<Monte p={at(t, 0, D, (x) => x)} de={[620, 1000, 1.06]} a={[520, 1010, 1.14]} loin={1 - Math.pow(u, 1.7)} vitesse={u > 0 && u < 1 ? 1 : 0} />
			</div>;
		}
		case 3: return t < M(3, 2) ? <Monte p={q(0, M(3, 2))} de={[330, 1000, 1.62]} a={[330, 1240, 1.62]} /> : <Monte p={q(M(3, 2), D)} de={[600, 1330, 1.7]} a={[520, 1080, 1.3]} />;
		case 4: {
			if (t < M(4, 3)) return <Monte p={q(0, M(4, 3))} de={[330, 960, 1.5]} a={[340, 780, 1.62]} />;
			if (t < M(4, 4)) return <Monte p={q(M(4, 3), M(4, 4))} de={[610, 1120, 1.75]} a={[620, 1150, 1.85]} />;
			if (t < M(4, 7)) return <Contenu p={q(M(4, 4), M(4, 7))} de={[600, 600, 1.85]} a={[640, 580, 1.95]} />;
			return <Monte p={q(M(4, 7), D)} de={[420, 1300, 1.8]} a={[470, 1270, 1.65]} />;
		}
		case 5: return <Salle t={t} p={q(0, D)} de={[430, 770, 1.66]} a={[470, 765, 1.6]} />;
		default: return <Monte p={at(t, 0, D, E.arrive)} de={[430, 1080, 1.34]} a={[520, 1000, 1.07]} />;
	}
};

// ---------- sous-titres : quelques mots à la fois, blancs, sans fond
const groupes = phrases.flatMap((p) => {
	const morceaux: Mot[][] = [[]]; p.mots.forEach((m, i) => { morceaux[morceaux.length - 1].push(m); if (/[.?!,]$/.test(m.t) && i < p.mots.length - 1) morceaux.push([]); });
	return morceaux.flatMap((g) => (g.length > 4 ? [g.slice(0, g.length >> 1), g.slice(g.length >> 1)] : [g]));
});
const SousTitres: React.FC<{t: number}> = ({t}) => {
	const i = groupes.findIndex((g, k) => t >= g[0].a - 0.05 && t < Math.min((groupes[k + 1]?.[0].a ?? 1e9) - 0.05, g[g.length - 1].b + 0.45)); if (i < 0) return null;
	return <div style={{position: 'absolute', left: 90, right: 90, top: 1400, textAlign: 'center', fontFamily: 'Poppins', fontWeight: 600, fontSize: 62, lineHeight: 1.2, color: '#fff', textShadow: '0 2px 5px rgba(0,0,0,.75), 0 0 26px rgba(0,0,0,.6)'}}>{groupes[i].map((m) => m.t).join(' ').replace(/[.,]$/, '')}</div>;
};

export const Film: React.FC = () => {
	const f = useCurrentFrame(), t = f / FPS, n = Math.max(0, coupe.findIndex((c, i) => i < NB && t < coupe[i + 1] - 1e-6)), lt = t - coupe[n], m = main(t, n === 3 || n === 4 ? 0.8 : 1);
	return <AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
		<div style={{...plein, transform: `translate(${m.x}px, ${m.y}px) rotate(${m.r}deg) scale(1.03)`}}><Plan n={n} t={lt} D={coupe[n + 1] - coupe[n]} /></div>
		<div style={{...plein, backgroundImage: `url(${staticFile('photos/grain.png')})`, backgroundPosition: `${(f * 197) % 512}px ${(f * 331) % 512}px`, mixBlendMode: 'overlay', opacity: 0.16}} />
		<SousTitres t={t} />
	</AbsoluteFill>;
};
