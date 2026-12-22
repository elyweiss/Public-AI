import React, {useMemo} from 'react';
import {AbsoluteFill, Composition, staticFile} from 'remotion';
import {C, E, H, SousTitres, W, at, clamp, faireLignes, lerp, useT} from './base';
import {ATLAS, Atlas, preparerAtlas, silhouette, sombreAtlas} from './Atlas';
import {Relief} from './Relief';
import {Distance, Photos, Texte, Ticket} from './Scenes';
import type {Donnees, Plan} from './types';

const FPS = 60;
// Bord déchiré, fixe d'une image à l'autre.
const bord = Array.from({length: 46}, (_, i) => [i * 24.5 - 10, 1000 - i * 5 + 16 * Math.sin(i * 2.1) + 11 * Math.sin(i * 5.7) + 8 * Math.sin(i * 11.3)]);
const dechirure = (haut: boolean, dy: number) => 'polygon(' + (haut ? ['-200px -400px', '1300px -400px'] : ['-200px 2400px', '1300px 2400px']).concat([...bord].reverse().map(([x, y]) => `${x}px ${y + dy + (dy ? 7 * Math.sin(x * 0.09) : 0)}px`)).join(',') + ')';

const Film: React.FC<{d: Donnees}> = ({d}) => {
	const t = useT();
	const R = useMemo(() => preparerAtlas(d), [d]);
	const lignes = useMemo(() => faireLignes(d.phrases), [d]);
	const plans = d.plans;
	const cle = (p: Plan | undefined) => !!p && ATLAS.has(p.type);

	/** Porte en forme de lieu : k=0 la silhouette sur la carte, k=1 l'écran entier. */
	const porte = (k: number, tc: number) => {
		const S = silhouette(d, R, tc);
		const z = Math.pow(3200 / S.rayon, k), cx = lerp(S.coeur[0], 540, k), cy = lerp(S.coeur[1], 960, k);
		if (k >= 1) return undefined;
		return `path('${S.anneaux.map((r) => 'M' + r.map((q) => `${(cx + (q[0] - S.coeur[0]) * z).toFixed(1)},${(cy + (q[1] - S.coeur[1]) * z).toFixed(1)}`).join('L') + 'Z').join('')}')`;
	};

	const couches: React.ReactNode[] = [];
	let sombre = sombreAtlas(d, t), photo = false, cacheTexte = 0, atlasUtile = false;
	plans.forEach((p, i) => {
		const avant = plans[i - 1], apres = plans[i + 1], d0 = p.a - 0.1;
		if (cle(p)) {
			if (t >= d0 - 0.9 && t < p.b + 1) atlasUtile = true;
			if (t >= d0 && avant && !cle(avant)) sombre = lerp(1, sombreAtlas(d, t), at(t, p.a + 0.15, 0.2, E.lin));
			return;
		}
		const dechire = avant?.type === 'ticket';
		const debut = dechire ? d0 - 0.15 : d0;
		const fermeture = 0.95;
		if (t < debut || t >= p.b - 0.1 + fermeture) return;
		const versCarte = cle(apres), deCarte = cle(avant);
		let style: React.CSSProperties = {}, avale: string | null = null;
		const ouvre = at(t, d0, 0.85, E.pose), ferme = apres ? at(t, p.b - 0.1, 0.9, E.pose) : 0;
		if (p.type === 'ticket' && deCarte) {
			avale = silhouette(d, R, d0).anneaux.map((r) => 'M' + r.map((q) => q.map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('');
		} else if (deCarte && ouvre < 1) {
			style = {clipPath: porte(ouvre, d0), opacity: at(t, d0, 0.12, E.lin)};
		} else if (!deCarte && !dechire && avant && ouvre < 1) {
			// Entre deux scènes pleines : la nouvelle passe par-dessus, coins arrondis.
			const sens = i % 3, q = 1 - ouvre;
			style = {transform: sens === 0 ? `translateY(${q * H}px)` : `translateX(${(sens === 1 ? 1 : -1) * q * W}px)`, borderRadius: 90 * Math.min(1, q * 3), overflow: 'hidden', boxShadow: '0 0 90px rgba(0,0,0,.5)'};
		}
		let sortie: React.CSSProperties = {};
		if (p.type !== 'ticket' && ferme > 0) {
			if (versCarte) sortie = {clipPath: porte(1 - ferme, Math.max(t, apres.a + 0.0)), opacity: 1 - at(t, p.b + 0.58, 0.2, E.lin)};
			else sortie = {transform: `scale(${1 - 0.07 * ferme})`, filter: `brightness(${1 - 0.55 * ferme})`};
		}
		const contenu = p.type === 'relief' ? <Relief d={d} p={p} /> : p.type === 'photos' ? <Photos d={d} p={p} /> : p.type === 'texte' ? <Texte p={p} /> : p.type === 'distance' ? <Distance d={d} p={p} /> : <Ticket d={d} p={p} avale={avale} />;
		if (p.type === 'ticket' && ferme > 0) {
			const f = at(t, p.b - 0.1, 0.85, E.pose);
			couches.push(<AbsoluteFill key={i} style={{zIndex: 100}}>{[true, false].map((haut) => (
				<AbsoluteFill key={String(haut)} style={{transform: `translateY(${(haut ? -1 : 1) * 1500 * f}px) rotate(${(haut ? -5 : 4) * f}deg)`, filter: `drop-shadow(0 ${haut ? 24 : -14}px 34px rgba(5,15,35,.45))`}}>
					<AbsoluteFill style={{clipPath: dechirure(haut, haut ? 20 : -20)}}><div style={{position: 'absolute', inset: '-400px -220px', background: '#fff'}} /></AbsoluteFill>
					<AbsoluteFill style={{clipPath: dechirure(haut, 0)}}><div style={{position: 'absolute', inset: '-400px -220px', background: C.page}} />{contenu}</AbsoluteFill>
				</AbsoluteFill>
			))}</AbsoluteFill>);
		} else couches.push(<AbsoluteFill key={i} style={{zIndex: i, ...sortie}}><AbsoluteFill style={style}>{contenu}</AbsoluteFill></AbsoluteFill>);
		const vu = dechire ? at(t, p.a + 0.25, 0.12, E.lin) : at(t, p.a + 0.3, 0.15, E.lin), ici = vu * (1 - (versCarte ? at(t, p.b + 0.2, 0.2, E.lin) : 0));
		if (p.type === 'ticket') { if (vu > 0) sombre = lerp(sombre, 0, vu); } else sombre = lerp(sombre, 1, ici);
		if (ici > 0.5) photo = p.type === 'photos' || p.type === 'relief';
		if (p.type === 'texte') cacheTexte = Math.max(cacheTexte, at(t, p.a - 0.1, 0.15, E.lin) * (1 - at(t, p.b - 0.15, 0.1, E.lin)));
	});
	return (
		<AbsoluteFill style={{background: atlasUtile ? C.page : C.nuit, overflow: 'hidden'}}>
			{atlasUtile || couches.length === 0 ? <Atlas d={d} R={R} /> : null}
			{couches}
			<AbsoluteFill style={{zIndex: 200}}><SousTitres lignes={lignes} clair={clamp(sombre)} photo={photo} opacite={(1 - cacheTexte)} /></AbsoluteFill>
		</AbsoluteFill>
	);
};

const Video: React.FC<{d: Donnees | null}> = ({d}) => (d ? <Film d={d} /> : null);
export const Racine: React.FC = () => (
	<Composition id="Geo" component={Video} width={W} height={H} fps={FPS} durationInFrames={60} defaultProps={{d: null as Donnees | null}}
		calculateMetadata={async () => {
			const d = (await (await fetch(staticFile('donnees.json'))).json()) as Donnees;
			return {props: {d}, durationInFrames: Math.round(d.fin * FPS)};
		}} />
);
