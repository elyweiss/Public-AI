// Briques d'animation. Les durées, distances et ressorts viennent du
// vocabulaire d'animation déclaré dans le fichier de style.
import type {CSSProperties} from 'react';
import {Easing, interpolate, spring} from 'remotion';
import type {Style} from './theme';

const borne = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// Progression 0 -> 1 d'une entrée, avec le ressort du style.
export const progressionEntree = (frame: number, retard: number, style: Style): number => {
	const a = style.animation;
	return spring({
		frame: frame - retard,
		fps: style.format.fps,
		config: a.ressort,
		durationInFrames: a.duree_entree_images,
	});
};

// Style CSS d'un élément qui entre à l'écran. `rang` décale les éléments
// successifs d'un même beat (decalage_elements_images).
export const entree = (frame: number, rang: number, style: Style, sens: 1 | -1 = 1): CSSProperties => {
	const a = style.animation;
	const p = progressionEntree(frame, rang * a.decalage_elements_images, style);
	const d = a.distance_glisse_px;
	switch (a.entree) {
		case 'glisse-haut':
			return {opacity: p, transform: `translateY(${(1 - p) * d}px)`};
		case 'glisse-cote':
			return {opacity: p, transform: `translateX(${(1 - p) * d * sens * -1}px)`};
		case 'zoom':
			return {opacity: p, transform: `scale(${0.85 + 0.15 * p})`};
		case 'fondu':
			return {opacity: p};
	}
};

// Style CSS de sortie, appliqué au conteneur du beat sur ses dernières images.
export const sortie = (frame: number, duree: number, style: Style): CSSProperties => {
	const a = style.animation;
	if (a.sortie === 'aucune' || a.duree_sortie_images <= 0) return {};
	const debut = duree - a.duree_sortie_images;
	const p = interpolate(frame, [debut, duree], [0, 1], {...borne, easing: Easing.in(Easing.cubic)});
	if (a.sortie === 'glisse-haut') {
		return {opacity: 1 - p, transform: `translateY(${-p * a.distance_glisse_px * 0.5}px)`};
	}
	return {opacity: 1 - p};
};

// Remplissage d'une barre (0 -> 1).
export const remplissageBarre = (frame: number, style: Style): number => {
	const a = style.animation;
	return interpolate(frame, [a.barre_retard_images, a.barre_retard_images + a.barre_duree_images], [0, 1], {
		...borne,
		easing: Easing.out(Easing.cubic),
	});
};

// Dérive lente du fond (Ken Burns), de 0 à duree.
export const derive = (frame: number, duree: number, style: Style, sens: 1 | -1): CSSProperties => {
	const d = style.fonds.derive;
	const p = interpolate(frame, [0, Math.max(1, duree)], [0, 1], borne);
	const zoom = d.zoom_debut + (d.zoom_fin - d.zoom_debut) * p;
	const tx = (p - 0.5) * d.translation_px * sens;
	return {transform: `scale(${zoom}) translateX(${tx}px)`};
};

// ---- Compteur de chiffre ----
// La valeur affichée à la fin est TOUJOURS la chaîne exacte du fichier de
// contenu. Pendant le comptage, seul le premier nombre de la chaîne varie,
// formaté avec les mêmes séparateurs et le même nombre de décimales.

type Nombre = {avant: string; apres: string; valeur: number; decimales: number; sepDecimal: string; sepMilliers: string};

const RE_NOMBRE = /\d(?:[\d\s\u00a0\u202f.,]*\d)?/;

export const analyserNombre = (texte: string): Nombre | null => {
	const m = RE_NOMBRE.exec(texte);
	if (!m) return null;
	const brut = m[0];
	const avant = texte.slice(0, m.index);
	const apres = texte.slice(m.index + brut.length);
	// Dernier séparateur suivi de 1 ou 2 chiffres en fin de nombre : décimal.
	const dec = /([.,])(\d{1,2})$/.exec(brut);
	let sepDecimal = '';
	let decimales = 0;
	let partieEntiere = brut;
	let partieDecimale = '';
	if (dec) {
		sepDecimal = dec[1];
		decimales = dec[2].length;
		partieEntiere = brut.slice(0, brut.length - dec[0].length);
		partieDecimale = dec[2];
	}
	const sepM = /[^\d]/.exec(partieEntiere);
	const sepMilliers = sepM ? sepM[0] : '';
	const entier = partieEntiere.replace(/[^\d]/g, '');
	const valeur = Number(entier + (partieDecimale ? '.' + partieDecimale : ''));
	if (!Number.isFinite(valeur)) return null;
	return {avant, apres, valeur, decimales, sepDecimal, sepMilliers};
};

const formater = (n: Nombre, v: number): string => {
	const fixe = v.toFixed(n.decimales);
	const [ent, dec] = fixe.split('.');
	const groupes = n.sepMilliers ? ent.replace(/\B(?=(\d{3})+(?!\d))/g, n.sepMilliers) : ent;
	return n.avant + groupes + (dec !== undefined ? n.sepDecimal + dec : '') + n.apres;
};

export const texteCompteur = (texte: string, frame: number, style: Style): string => {
	const n = analyserNombre(texte);
	const duree = style.animation.compteur_duree_images;
	if (!n || duree <= 0 || frame >= duree) return texte;
	const p = interpolate(frame, [0, duree], [0, 1], {...borne, easing: Easing.out(Easing.cubic)});
	if (p >= 1) return texte;
	return formater(n, n.valeur * p);
};
