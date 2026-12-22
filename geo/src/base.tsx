import React from 'react';
import {Easing, continueRender, delayRender, useCurrentFrame, useVideoConfig} from 'remotion';
import '@fontsource-variable/inter';
import type {Donnees, MotVoix} from './types';

export const W = 1080, H = 1920;
export const C = {page: '#f6f6f7', encre: '#0d0d0f', doux: '#6e6e76', rouge: '#e0162f', nuit: '#08090c', ambre: '#ffb52e', or: '#ffd27a'};
export const FONT = "'Inter Variable', Inter, sans-serif";
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const E = {
	arrive: Easing.bezier(0.16, 1, 0.3, 1),
	pose: Easing.bezier(0.65, 0, 0.12, 1),
	part: Easing.bezier(0.6, 0, 0.9, 0.35),
	lin: (x: number) => x,
	rebond: (x: number) => 1 - Math.exp(-6.5 * x) * Math.cos(9 * x),
};
export const at = (t: number, a: number, d: number, e: (x: number) => number = E.arrive) => e(clamp((t - a) / d));
export const useT = () => useCurrentFrame() / useVideoConfig().fps;
export const melange = (a: string, b: string, p: number) => `color-mix(in oklab, ${b} ${(clamp(p) * 100).toFixed(1)}%, ${a})`;

const h = typeof document !== 'undefined' ? delayRender('police') : 0;
if (typeof document !== 'undefined') Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 40px 'Inter Variable'`))).then(() => continueRender(h));

/** Même forme que le nombre du script, à la valeur v : le compteur finit exactement sur le texte du script. */
export const compter = (texte: string, val: number, p: number) => {
	if (p >= 1) return texte;
	const m = texte.match(/[\d][\d,.]*/);
	if (!m) return texte;
	const cible = parseFloat(m[0].replace(/,/g, ''));
	const dec = (m[0].split('.')[1] ?? '').length;
	const v = cible * p;
	const s = m[0].includes(',') || cible >= 10000 ? v.toLocaleString('en-US', {minimumFractionDigits: dec, maximumFractionDigits: dec}) : v.toFixed(dec);
	return texte.replace(m[0], s);
};

type Ligne = {mots: MotVoix[]; fin: number};
export const faireLignes = (phrases: Donnees['phrases']): Ligne[] => {
	const r: MotVoix[][] = [];
	for (const p of phrases) {
		let c: MotVoix[] = [];
		const parts: MotVoix[][] = [];
		for (const m of p) { c.push(m); if (/[,.?!;:…]$/.test(m.t)) { parts.push(c); c = []; } }
		if (c.length) parts.push(c);
		// Une virgule après un ou deux mots ne mérite pas une ligne à elle seule.
		for (let i = 0; i < parts.length - 1;) {
			const l = (q: MotVoix[]) => q.map((m) => m.t).join(' ').length;
			if (Math.min(l(parts[i]), l(parts[i + 1])) < 9 && l(parts[i]) + l(parts[i + 1]) < 25) parts.splice(i, 2, [...parts[i], ...parts[i + 1]]);
			else i++;
		}
		for (const q of parts) {
			const len = q.map((m) => m.t).join(' ').length, n = Math.ceil(len / 24);
			let deb = 0;
			for (let k = 0; k < n; k++) {
				const cible = (len * (k + 1)) / n;
				let acc = 0, f = 0;
				while (f < q.length && (k === n - 1 || acc + q[f].t.length / 2 < cible)) { acc += q[f].t.length + 1; f++; }
				if (f > deb) r.push(q.slice(deb, f));
				deb = Math.max(deb, f);
			}
		}
	}
	return r.map((mots, i) => ({mots, fin: r[i + 1] ? Math.min(r[i + 1][0].a, mots[mots.length - 1].b + 0.55) : 1e9}));
};

/** Sous-titres : la ligne est posée d'avance, chaque mot devient net quand la voix le dit. */
export const SousTitres: React.FC<{lignes: Ligne[]; clair: number; photo: boolean; opacite: number}> = ({lignes, clair, photo, opacite}) => {
	const t = useT();
	const l = lignes.find((x) => t >= x.mots[0].a - 0.06 && t < x.fin);
	if (!l || opacite <= 0) return null;
	const s = at(t, l.fin - 0.16, 0.16, E.part);
	const n = l.mots.map((m) => m.t).join(' ').length;
	return (
		<div style={{position: 'absolute', left: 50, right: 50, top: 236, height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: (1 - s) * opacite, transform: `translateY(${-26 * s}px)`, filter: s > 0.01 ? `blur(${8 * s}px)` : undefined}}>
			<div style={{fontFamily: FONT, fontWeight: 600, fontSize: Math.min(74, 1900 / n), letterSpacing: '-0.035em', lineHeight: 1.1, textAlign: 'center', color: melange(C.encre, '#ffffff', clair), textShadow: photo ? '0 2px 30px rgba(0,0,0,.6), 0 1px 4px rgba(0,0,0,.45)' : undefined, whiteSpace: 'nowrap'}}>
				{l.mots.map((m, i) => {
					const p = at(t, m.a - 0.06, 0.42);
					return <span key={i} style={{display: 'inline-block', marginRight: i < l.mots.length - 1 ? '0.24em' : 0, opacity: clamp(p * 1.3), color: m.v ? melange(C.rouge, C.or, clair) : undefined, transform: `translateY(${(1 - p) * 30}px)`, filter: p < 0.97 ? `blur(${(1 - p) * 12}px)` : undefined}}>{m.t}</span>;
				})}
			</div>
		</div>
	);
};

export const Pastille: React.FC<{x?: number; y: number; p: number; sombre?: number; children: React.ReactNode; taille?: number}> = ({x = 540, y, p, sombre = 0, children, taille = 42}) => (
	<div style={{position: 'absolute', left: x, top: y, transform: `translate(-50%,-50%) translateY(${(1 - p) * 34}px) scale(${lerp(0.86, 1, p)})`, opacity: clamp(p * 1.4), filter: p < 0.96 ? `blur(${(1 - p) * 10}px)` : undefined, fontFamily: FONT, fontSize: taille, fontWeight: 600, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', padding: '18px 34px', borderRadius: 999, background: melange('#ffffff', '#23262f', sombre), color: melange(C.encre, '#ffffff', sombre), boxShadow: '0 18px 44px rgba(10,10,20,.16), 0 2px 6px rgba(10,10,20,.08)'}}>{children}</div>
);

/** Grand nombre du script, avec son mot d'introduction et son unité. */
export const GrandNombre: React.FC<{n: {val: number; texte: string; prefixe: string; suite: string; a: number; b: number}; y: number; clair: number; sortie: number; taille?: number; depuis: number}> = ({n, y, clair, sortie, taille = 168, depuis}) => {
	const t = useT();
	const a = Math.max(depuis, n.a - 0.1), p = at(t, a, Math.max(0.6, Math.min(1.6, n.b - n.a + 0.2)), E.pose), e = at(t, a - 0.05, 0.6) * (1 - sortie);
	const corps = n.texte.match(/^(.*?\d[\d,.]*)\s*(.*)$/);
	const chiffre = corps ? corps[1] : n.texte, unite = corps ? corps[2] : '';
	const sous = [unite, n.suite].filter(Boolean).join(' ');
	return (
		<div style={{position: 'absolute', left: 60, right: 60, top: y, textAlign: 'center', fontFamily: FONT, color: melange(C.encre, '#ffffff', clair), opacity: clamp(e * 1.4), transform: `translateY(${(1 - e) * 50}px)`, filter: e < 0.95 ? `blur(${(1 - e) * 12}px)` : undefined}}>
			{n.prefixe ? <div style={{fontSize: 44, fontWeight: 500, color: melange(C.doux, '#b9bdc9', clair), letterSpacing: '-0.02em'}}>{n.prefixe}</div> : null}
			<div style={{fontSize: Math.min(taille, 1500 / Math.max(4, chiffre.length)), fontWeight: 700, letterSpacing: '-0.055em', lineHeight: 1.08, fontVariantNumeric: 'tabular-nums'}}>{compter(chiffre, n.val, p)}</div>
			{sous ? <div style={{fontSize: 50, fontWeight: 600, color: melange(C.rouge, C.or, clair), letterSpacing: '-0.025em', marginTop: 6}}>{sous}</div> : null}
		</div>
	);
};
