export type P2 = [number, number];
export type MotVoix = {t: string; a: number; b: number; v?: number};
export type Anneau = {ll?: P2[]; xy?: P2[]; ctx?: P2[]};
export type Forme = {nom: string; w: number; h: number; rings: Anneau[]; t?: number; aire?: number};
export type Nombre = {val: number; texte: string; unite: string; prefixe: string; suite: string; titre: string; a: number; b: number};
export type SceneRelief = {fichier: string; cote: number; mini: number; maxi: number; exag: number; sommet: [number, number, number]; base: number; az: P2; dist: P2; haut: P2; froid: number; credit: string};
export type Plan = {
	type: string; a: number; b: number; voix: number; dit: number;
	taille?: boolean; nombre?: Nombre | null; autre?: Forme; unite?: string; moi?: P2[]; lui?: P2[]; fois?: number; reste?: number | null; double?: number | null;
	routes?: P2[][]; coupe?: boolean; villes?: {nom: string; pop?: number; xy: P2; t?: number}[]; lumieres?: P2[]; vers?: P2 | null;
	annees?: Nombre[]; rang?: Nombre; faits?: {val: number; texte: string; unite: string; prefixe: string; suite: string}[];
	lignes?: {titre: string; valeur: string; t: number}[]; annee?: string; total?: Nombre; par?: Nombre | null;
	nom?: string; t_nom?: number; hauteur?: Nombre | null; scene?: SceneRelief;
	mode?: number; images?: {src: string; t: number}[]; credit?: string; mots?: MotVoix[]; choix?: boolean;
};
export type Donnees = {
	fin: number; nom: string; textes: Record<string, string>; coeur: [number, number, number]; centre: P2; terres: P2[][][];
	ctx: {genre: string; x: number; y: number; w: number; h: number; formes: Forme[]; moi: Forme};
	phrases: MotVoix[][]; plans: Plan[];
};
