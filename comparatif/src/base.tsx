import React from 'react';
import {Easing, useCurrentFrame, useVideoConfig} from 'remotion';
import '@fontsource-variable/inter';
import type {MotVoix} from './types';

export const W = 1080, H = 1920;
export const C = {page: '#f6f6f7', encre: '#0d0d0f', doux: '#6e6e76', nuit: '#07070d'};
export const FONT = "'Inter Variable', Inter, sans-serif";
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const E = {
	arrive: Easing.bezier(0.16, 1, 0.3, 1), pose: Easing.bezier(0.65, 0, 0.12, 1), part: Easing.bezier(0.6, 0, 0.9, 0.35),
	lin: (x: number) => x, rebond: (x: number) => 1 - Math.exp(-6.5 * x) * Math.cos(9 * x),
};
export const at = (t: number, a: number, d: number, e: (x: number) => number = E.arrive) => e(clamp((t - a) / d));
export const useT = () => useCurrentFrame() / useVideoConfig().fps;
/** Valeur qui passe par des étapes : [début, durée, valeur, courbe]. Chaque étape repart de l'état courant. */
export type Etape = [number, number, number, ((x: number) => number)?];
export const piste = (t: number, v0: number, ...e: Etape[]) => e.reduce((v, [a, d, w, c]) => (t <= a ? v : lerp(v, w, at(t, a, d, c ?? E.pose))), v0);
export const pxY = (px: number) => 2.72 + (960 - px) / 180;
export const mel = (a: string, b: string, p: number) => `color-mix(in oklab, ${a} ${p}%, ${b})`;
/** Taille de police pour qu'un texte tienne dans une largeur (Inter gras : environ 0,56 em par lettre). */
export const tenir = (s: string, large: number, max: number) => Math.min(max, large / Math.max(1, s.length * 0.56));

type Ligne = {mots: MotVoix[]; fin: number};
export const faireLignes = (phrases: MotVoix[][]): Ligne[] => {
	const r: MotVoix[][] = [];
	for (const p of phrases) {
		let c: MotVoix[] = []; const parts: MotVoix[][] = [];
		for (const m of p) { c.push(m); if (/[,.?!:;…]$/.test(m.t)) { parts.push(c); c = []; } }
		if (c.length) parts.push(c);
		for (const q of parts) {
			const len = q.map((m) => m.t).join(' ').length, n = Math.ceil(len / 25); let deb = 0;
			for (let k = 0; k < n; k++) {
				const cible = (len * (k + 1)) / n; let acc = 0, f = 0;
				while (f < q.length && (k === n - 1 || acc + q[f].t.length / 2 < cible)) { acc += q[f].t.length + 1; f++; }
				if (f > deb) r.push(q.slice(deb, f)); deb = Math.max(deb, f);
			}
		}
	}
	return r.map((mots, i) => ({mots, fin: r[i + 1] ? Math.min(r[i + 1][0].a, mots[mots.length - 1].b + 0.55) : 1e9}));
};
/** Sous-titres : la ligne est posée d'avance, chaque mot devient net quand la voix le dit. */
export const SousTitres: React.FC<{lignes: Ligne[]; couleur: string; accent: string}> = ({lignes, couleur, accent}) => {
	const t = useT(), l = lignes.find((x) => t >= x.mots[0].a - 0.06 && t < x.fin);
	if (!l) return null;
	const s = at(t, l.fin - 0.16, 0.16, E.part), taille = tenir(l.mots.map((m) => m.t).join(' '), 980, 74);
	return (
		<div style={{position: 'absolute', left: 40, right: 40, top: 236, height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 1 - s, transform: `translateY(${-26 * s}px)`, filter: s > 0.01 ? `blur(${8 * s}px)` : undefined}}>
			<div style={{fontFamily: FONT, fontWeight: 600, fontSize: taille, letterSpacing: '-0.035em', lineHeight: 1.1, textAlign: 'center', color: couleur, whiteSpace: 'nowrap'}}>
				{l.mots.map((m, i) => {
					const p = at(t, m.a - 0.06, 0.42);
					return <span key={i} style={{display: 'inline-block', marginRight: i < l.mots.length - 1 ? '0.24em' : 0, opacity: clamp(p * 1.3), color: m.v ? accent : undefined, transform: `translateY(${(1 - p) * 30}px)`, filter: p < 0.97 ? `blur(${(1 - p) * 12}px)` : undefined}}>{m.t}</span>;
				})}
			</div>
		</div>
	);
};
