// Types du fichier de style (dépôt privé, style/<serie>.json) et des props de
// rendu produites par scripts/attach_media.py. Aucune valeur visuelle n'est
// codée ici : tout vient du fichier de style, transmis dans les props.

export type Palette = {
	fond: string;
	fond_profond: string;
	texte: string;
	texte_doux: string;
	texte_discret: string;
	accent: string;
	gauche: string;
	droite: string;
	gagnant: string;
	carte: string;
	carte_bord: string;
	piste_barre: string;
};

export type Typographie = {
	famille: string;
	source: 'google-fonts' | 'systeme';
	graisses: {normal: number; fort: number; titre: number};
	tailles: {
		phrase: number;
		titre: number;
		chiffre: number;
		chiffre_libelle: number;
		comparaison_nom: number;
		comparaison_valeur: number;
		comparaison_detail: number;
		liste_libelle: number;
		liste_valeur: number;
		badge: number;
	};
	interligne: number;
	titres_en_majuscules: boolean;
	espacement_titres: number;
};

export type TypeEntree = 'glisse-haut' | 'glisse-cote' | 'fondu' | 'zoom';
export type TypeSortie = 'fondu' | 'glisse-haut' | 'aucune';

export type Animation = {
	entree: TypeEntree;
	sortie: TypeSortie;
	duree_entree_images: number;
	duree_sortie_images: number;
	decalage_elements_images: number;
	distance_glisse_px: number;
	ressort: {damping: number; stiffness: number; mass: number};
	compteur_duree_images: number;
	barre_duree_images: number;
	barre_retard_images: number;
	densite: Record<TypeBeat, number>;
	duree_min_beat_s: number;
};

export type MisesEnPage = {
	phrase: {alignement: Alignement; position_verticale: number; largeur_max: number};
	chiffre: {alignement: Alignement; position_verticale: number; libelle_sous_chiffre: boolean};
	comparaison: {
		disposition: 'colonnes';
		badge_vs: boolean;
		position_verticale: number;
		ecart_colonnes: number;
	};
	liste: {alignement: Alignement; position_verticale: number; puce: 'barre' | 'point' | 'aucune'; ecart_lignes: number};
};

export type Fonds = {
	recadrage: 'cover' | 'contain';
	assombrissement: number;
	flou_px: number;
	degrade_bas: number;
	derive: {zoom_debut: number; zoom_fin: number; translation_px: number};
	repli: {couleurs: [string, string]; halo: string};
};

export type Style = {
	serie: string;
	format: {largeur: number; hauteur: number; fps: number};
	palette: Palette;
	typographie: Typographie;
	zones_securite: {haut: number; bas: number; gauche: number; droite: number};
	animation: Animation;
	mises_en_page: MisesEnPage;
	fonds: Fonds;
};

export type Alignement = 'gauche' | 'centre' | 'droite';
export type TypeBeat = 'phrase' | 'chiffre' | 'comparaison' | 'liste';

// ---- Beats, tels qu'écrits par attach_media.py ----

type BeatCommun = {
	debut: number; // en images, depuis le début de la vidéo
	duree: number; // en images
	fond: string | null; // chemin dans public/, ou null : repli graphique
};

export type Colonne = {nom: string; valeur: string; detail?: string; barre?: number; badge?: string};

export type BeatPhrase = BeatCommun & {type: 'phrase'; texte: string; accent?: string[]};
export type BeatChiffre = BeatCommun & {type: 'chiffre'; valeur: string; libelle?: string};
export type BeatComparaison = BeatCommun & {
	type: 'comparaison';
	titre?: string;
	gauche: Colonne;
	droite: Colonne;
	gagnant?: 'gauche' | 'droite' | null;
};
export type ElementListe = {libelle: string; valeur?: string; gauche?: string; droite?: string};
export type BeatListe = BeatCommun & {
	type: 'liste';
	titre?: string;
	colonnes?: [string, string];
	elements: ElementListe[];
};

export type Beat = BeatPhrase | BeatChiffre | BeatComparaison | BeatListe;

export type PropsVideo = {
	id: string;
	dureeImages: number;
	style: Style;
	beats: Beat[];
};

// ---- Aides de mise en page ----

export const zoneUtile = (style: Style) => {
	const z = style.zones_securite;
	return {
		left: z.gauche,
		top: z.haut,
		width: style.format.largeur - z.gauche - z.droite,
		height: style.format.hauteur - z.haut - z.bas,
	};
};

export const alignementCss = (a: Alignement): 'flex-start' | 'center' | 'flex-end' =>
	a === 'gauche' ? 'flex-start' : a === 'droite' ? 'flex-end' : 'center';

export const texteAlign = (a: Alignement): 'left' | 'center' | 'right' =>
	a === 'gauche' ? 'left' : a === 'droite' ? 'right' : 'center';

export const famillePolice = (style: Style) =>
	`"${style.typographie.famille}", system-ui, -apple-system, "Segoe UI", sans-serif`;

export const titreTexte = (style: Style, t: string) =>
	style.typographie.titres_en_majuscules ? t.toLocaleUpperCase('fr-FR') : t;

// Vérifie que les props portent bien un style complet : le rendu ne doit pas
// improviser de valeurs si le fichier de style est incomplet.
export const verifierProps = (p: Partial<PropsVideo>): PropsVideo => {
	const manque: string[] = [];
	if (!p.style) manque.push('style');
	if (!p.beats || p.beats.length === 0) manque.push('beats');
	if (!p.dureeImages || p.dureeImages <= 0) manque.push('dureeImages');
	if (p.style) {
		for (const cle of ['format', 'palette', 'typographie', 'zones_securite', 'animation', 'mises_en_page', 'fonds'] as const) {
			if (!p.style[cle]) manque.push(`style.${cle}`);
		}
	}
	if (manque.length > 0) {
		throw new Error(
			`Props de rendu incomplètes (${manque.join(', ')}). Lancer le rendu avec --props=<props.json> produit par attach_media.py.`,
		);
	}
	return p as PropsVideo;
};
