import React from 'react';
import {AbsoluteFill, Composition, continueRender, delayRender, useCurrentFrame} from 'remotion';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/poppins/latin-ext-700.css';
import {Monde} from './Monde';
import {at, E, FPS, H, W} from './outils';
import {faire} from './plans';
import {TENUES} from './tenues';
import {chargerPhotos} from './produit';
import voix from './voix.json';

type Mot = {t: string; a: number; b: number};
const phrases = voix.phrases as {a: number; b: number; mots: Mot[]}[], fin = voix.fin;
const plans = faire(fin, phrases.slice(1).map((p) => p.a - 0.12), (p, k) => phrases[p].mots[k].a);
/** Groupes de 5 mots au plus, coupés à la ponctuation. */
const groupes = phrases.flatMap((p) => { const r: Mot[][] = [[]]; p.mots.forEach((m, i) => { const g = r[r.length - 1]; g.push(m); if (i < p.mots.length - 1 && (/[,.?!]$/.test(m.t) || (g.length >= 4 && p.mots.length - i - 1 > 1 && !/[,.?!]$/.test(p.mots[i + 1].t)))) r.push([]); }); return r; });
const pol = delayRender('police'); document.fonts.load("700 74px Poppins", 'éà').then(() => continueRender(pol));

const SousTitres: React.FC = () => {
	const t = useCurrentFrame() / FPS, i = groupes.findIndex((g, k) => t >= g[0].a - 0.05 && t < Math.min((groupes[k + 1]?.[0].a ?? 1e9) - 0.05, g[g.length - 1].b + 0.6)); if (i < 0) return null;
	const g = groupes[i], n = g.reduce((v, m, k) => (t >= m.a - 0.03 ? k : v), 0), p = at(t, g[0].a - 0.05, 0.22, E.arrive);
	return <div style={{position: 'absolute', left: 90, right: 90, top: 1345, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 6px', opacity: p, transform: `scale(${0.92 + 0.08 * p})`}}>
		{g.map((m, k) => <span key={k} style={{fontFamily: 'Poppins', fontWeight: 700, fontSize: 74, lineHeight: 1.16, color: '#fff', padding: '2px 15px 4px', borderRadius: 14, background: k === n ? '#e8202a' : 'transparent', textShadow: k === n ? 'none' : '0 3px 5px rgba(0,0,0,.65), 0 0 22px rgba(0,0,0,.5)', whiteSpace: 'nowrap'}}>{m.t}</span>)}
	</div>;
};
/** Signature de fin : le nom du produit, en haut, hors de la zone du bonhomme. */
const Fin: React.FC = () => {
	const t = useCurrentFrame() / FPS, d = phrases[7].mots[4].a, p = at(t, d, 0.35, E.arrive); if (t < d) return null;
	return <div style={{position: 'absolute', left: 0, right: 0, top: 130, textAlign: 'center', fontFamily: 'Poppins', fontWeight: 700, color: '#fff', opacity: p, transform: `translateY(${(1 - p) * -40}px)`, textShadow: '0 3px 6px rgba(0,0,0,.55), 0 0 26px rgba(0,0,0,.45)'}}>
		<div style={{fontSize: 88, lineHeight: 1.05}}>Nefeeko Bag</div><div style={{display: 'inline-block', marginTop: 18, fontSize: 50, background: '#e8202a', borderRadius: 16, padding: '6px 28px', textShadow: 'none'}}>2-in-1: bottle + phone</div></div>;
};
/** Le décor 3D n'est construit qu'une fois toutes les photos chargées. */
const Film: React.FC = () => {
	const [pret, setPret] = React.useState(false), [h] = React.useState(() => delayRender('photos'));
	React.useEffect(() => { chargerPhotos().then(() => setPret(true)); }, []);
	React.useLayoutEffect(() => { if (pret) continueRender(h); }, [pret, h]);
	return <AbsoluteFill style={{background: '#000'}}>{pret && <Monde plans={plans} tenue={TENUES.tshirt} bouche={voix.bouche} />}<SousTitres /><Fin /></AbsoluteFill>;
};
export const Racine = () => <Composition id="Demo" component={Film} width={W} height={H} fps={FPS} durationInFrames={Math.round(fin * FPS)} />;
