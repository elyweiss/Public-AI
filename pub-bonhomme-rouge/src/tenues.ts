/** Couleurs de la marque : tout se règle ici. */
export const BLANC = '#f6f4f3', ROUGE = '#d4121c', NOIR = '#17171a';
export type Tenue = {haut: string; bas: string; chaussures: string; semelle: string; manche: number /* longueur, 0 = pas de haut */; veste: boolean; pantalon: boolean; cravate: 'debout' | 'toujours' | 'jamais'};
export const TENUES: Record<string, Tenue> = {
	tshirt: {haut: ROUGE, bas: NOIR, chaussures: BLANC, semelle: ROUGE, manche: 0.25, veste: false, pantalon: true, cravate: 'jamais'},
	costume: {haut: NOIR, bas: NOIR, chaussures: ROUGE, semelle: BLANC, manche: 0.6, veste: true, pantalon: true, cravate: 'toujours'},
	blanc: {haut: BLANC, bas: BLANC, chaussures: NOIR, semelle: ROUGE, manche: 0, veste: false, pantalon: false, cravate: 'toujours'},
};
