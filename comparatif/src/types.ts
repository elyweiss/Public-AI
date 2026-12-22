export type MotVoix = {t: string; a: number; b: number; v?: number; n?: number};
export type Cote = {texte: string; t: number; n: number; part?: number; compte?: string[]};
export type Repere = {texte: string; t: number};
export type Plan = {
	type: 'intro' | 'tours' | 'tubes' | 'duree' | 'limite' | 'carte' | 'commun' | 'verdict' | 'face' | 'texte' | 'question';
	tr: 'suite' | 'volet' | 'ouvre' | 'file' | 'cercle' | 'rideau';
	a: number; sw: number; b: number; voix: number; dit: number; qui: '' | 'a' | 'b';
	tb?: number; cotes?: Cote[]; plaque?: string; pas?: number; multiple?: boolean; titre?: string; periode?: string; ratio?: Repere;
	fichier?: string; r?: number; t0?: number; images?: number; na?: number; legende?: string; parts?: {texte: string; t: number; n: number[]};
	t1?: number; t2?: number; vals?: number[]; textes?: string[]; reperes?: [number, string][];
	texte?: string; choc?: number; portes?: string[]; libre?: number; libre_texte?: string;
	nom?: string; t?: number; valeur?: {texte: string; val: number; avant: string; s: string; t: number}; eventail?: number; cycle?: string;
	puces?: string[]; suite?: [number, '' | 'a' | 'b'][]; mots?: MotVoix[]; sombre?: boolean; couvert?: boolean;
};
export type Donnees = {
	fin: number; fr: boolean; noms: [string, string]; couleurs: [string, string]; note: string;
	glyphes: {u: number; mots: {w: number; l: {d: string; x: number}[]}[]}; phrases: MotVoix[][]; plans: Plan[];
};
export const PAN = new Set(['intro', 'face', 'verdict', 'question']), STU = new Set(['tours', 'tubes']), NUIT = new Set(['duree', 'limite']);
