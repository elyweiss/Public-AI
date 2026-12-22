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
	ombre_texte?: string; // facultatif ; "none" pour un fond clair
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
	transition?: Transition;
	mot_a_mot?: MotAMot;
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
	// Facultatif. "plein-ecran" (défaut) : l'image couvre tout l'écran.
	// "carte" : l'image flotte dans une carte arrondie sur un fond de page uni.
	presentation?: 'plein-ecran' | 'carte';
	page?: {couleurs: [string, string]};
	carte?: Carte;
	sous_plans?: SousPlans;
	sombre?: Sombre;
};

export type Carte = {
	largeur: number; // fraction de la largeur de l'écran
	hauteur: number; // fraction de la hauteur de l'écran
	centre_vertical: number; // fraction de la hauteur de l'écran
	rayon: number;
	ombre: string;
	inclinaison_deg: number; // rotation 3D à l'entrée, ramenée à 0
	coins_viseur: boolean; // équerres autour de la carte
	couleur_viseur: string;
	types: TypeBeat[]; // types de beats qui montrent la carte
	ecart_texte: number; // espace entre le texte et la carte, en pixels
	texte?: 'dessus' | 'dessous'; // place du texte du beat par rapport à la carte
};

// Facultatif : sous-titres de la voix off, mot par mot.
export type SousTitres = {
	taille: number;
	graisse: number;
	haut: number; // position du haut du bloc, en pixels depuis le haut de l'écran
	mots_max: number; // mots par ligne affichée avant de repartir à zéro
	couleur_attente: string; // couleur d'un mot qui vient d'arriver
	duree_mot_images: number;
	flou_px: number;
	largeur_max: number; // fraction de la zone utile
	taille_sombre: number; // taille sur un plan sombre (mot mis en valeur)
};

export type Mouvement = 'montee' | 'echange' | 'eventail' | 'zoom' | 'pile';

// Facultatif : sous-plans animés qui se succèdent dans un même beat.
export type SousPlans = {
	duree_s: number;
	mouvements: Mouvement[];
};

// Facultatif : plans sombres (beats "ambiance": "sombre").
export type Sombre = {
	couleurs: [string, string];
	texte: string;
	lueur: string;
};

// Facultatif : passage d'un beat au suivant.
export type Transition = {
	type: 'coupe' | 'fondu-flou' | 'zoom-flou';
	duree_images: number;
	flou_px: number;
};

// Facultatif : apparition des phrases mot par mot.
export type MotAMot = {
	decalage_images: number;
	flou_px: number;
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
	sous_titres?: SousTitres;
};

export type Alignement = 'gauche' | 'centre' | 'droite';
export type TypeBeat = 'phrase' | 'chiffre' | 'comparaison' | 'liste';

// ---- Beats, tels qu'écrits par attach_media.py ----

type BeatCommun = {
	debut: number; // en images, depuis le début de la vidéo
	duree: number; // en images
	fond: string | null; // chemin dans public/, ou null : repli graphique
	fonds?: string[]; // toutes les images valides du beat, dans l'ordre
	ambiance?: 'normale' | 'sombre';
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

export type Mot = {t: string; debut: number; fin: number};

export type PropsVideo = {
	id: string;
	dureeImages: number;
	style: Style;
	beats: Beat[];
	mots?: Mot[];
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

export const modeCarte = (style: Style): boolean =>
	style.fonds.presentation === 'carte' && style.fonds.carte !== undefined;

export const transitionDe = (style: Style): Transition =>
	style.animation.transition ?? {type: 'coupe', duree_images: 0, flou_px: 0};

export const ombreTexte = (style: Style, defaut: string): string => style.typographie.ombre_texte ?? defaut;

// Rectangle de la carte, en pixels.
export const rectCarte = (style: Style) => {
	const c = style.fonds.carte as Carte;
	const w = Math.round(style.format.largeur * c.largeur);
	const h = Math.round(style.format.hauteur * c.hauteur);
	const top = Math.round(style.format.hauteur * c.centre_vertical - h / 2);
	return {left: Math.round((style.format.largeur - w) / 2), top, width: w, height: h};
};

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
