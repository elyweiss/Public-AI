// Les façons d'afficher une idée : phrase, chiffre, comparaison, liste,
// et le fond (image ou repli graphique). Toute valeur visuelle vient du style.
import React, {useState} from 'react';
import {AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame} from 'remotion';
import {derive, entree, remplissageBarre, styleCarte, styleMot, texteCompteur} from './anim';
import {
	alignementCss,
	famillePolice,
	modeCarte,
	ombreTexte,
	rectCarte,
	texteAlign,
	titreTexte,
	zoneUtile,
	type Beat,
	type BeatChiffre,
	type BeatComparaison,
	type BeatListe,
	type BeatPhrase,
	type Carte,
	type Colonne,
	type Mouvement,
	type Style,
} from './theme';

// Taille de police qui fait tenir `texte` sur une ligne de `largeur` pixels.
// Approximation par la largeur moyenne d'un caractère (ratio de la police).
const ajuster = (texte: string, base: number, largeur: number, ratio = 0.62): number => {
	const n = Math.max(1, [...texte].length);
	return Math.min(base, Math.floor(largeur / (n * ratio)));
};

// Typographie : un nombre reste collé à ce qui le suit (« 195 °F », « 1 100 W »).
// Seules les espaces après un chiffre deviennent insécables ; le texte est inchangé.
export const insecable = (texte: string): string => texte.replace(/(\d) (?=\S)/g, '$1\u00a0');

// Taille ajustée sans descendre sous une fraction de la taille de base :
// au-delà, le texte passe à la ligne plutôt que de devenir illisible.
const ajusterMin = (texte: string, base: number, largeur: number, ratio: number, plancher = 0.72): number =>
	Math.max(Math.round(base * plancher), ajuster(texte, base, largeur, ratio));

// ---------------------------------------------------------------- Fond

const FondRepli: React.FC<{style: Style}> = ({style}) => {
	const r = style.fonds.repli;
	return (
		<AbsoluteFill
			style={{
				background: `radial-gradient(circle at 50% 38%, ${r.halo} 0%, transparent 55%), linear-gradient(180deg, ${r.couleurs[0]} 0%, ${r.couleurs[1]} 100%)`,
			}}
		/>
	);
};

// La carte d'image est-elle montrée pour ce beat ? (mode "carte" seulement)
export const montreCarte = (style: Style, type: Beat['type'], src: string | null): boolean =>
	modeCarte(style) && src !== null && (style.fonds.carte as Carte).types.includes(type);

const CoinsViseur: React.FC<{style: Style; couleur: string}> = ({style, couleur}) => {
	const frame = useCurrentFrame();
	const r = rectCarte(style);
	const p = entree(frame, 2, style);
	const marge = 22;
	const long = 56;
	const ep = 4;
	const coins: React.CSSProperties[] = [
		{left: r.left - marge, top: r.top - marge, borderLeft: `${ep}px solid ${couleur}`, borderTop: `${ep}px solid ${couleur}`},
		{left: r.left + r.width + marge - long, top: r.top - marge, borderRight: `${ep}px solid ${couleur}`, borderTop: `${ep}px solid ${couleur}`},
		{left: r.left - marge, top: r.top + r.height + marge - long, borderLeft: `${ep}px solid ${couleur}`, borderBottom: `${ep}px solid ${couleur}`},
		{left: r.left + r.width + marge - long, top: r.top + r.height + marge - long, borderRight: `${ep}px solid ${couleur}`, borderBottom: `${ep}px solid ${couleur}`},
	];
	return (
		<AbsoluteFill style={{opacity: p.opacity}}>
			{coins.map((c, i) => (
				<div key={i} style={{position: 'absolute', width: long, height: long, ...c}} />
			))}
		</AbsoluteFill>
	);
};

// ---------------------------------------------------------------- Sous-plans
// Un beat est découpé en sous-plans de quelques secondes ; chacun anime les
// images du beat avec un mouvement différent, pour que l'écran ne reste
// jamais figé. Les mouvements et la durée viennent du style.

const ImgCouverte: React.FC<{src: string; style: Style; zoom?: number; onErreur: () => void}> = ({src, style, zoom = 1, onErreur}) => (
	<Img
		src={staticFile(src)}
		maxRetries={1}
		onError={onErreur}
		style={{width: '100%', height: '100%', objectFit: style.fonds.recadrage, transform: `scale(${zoom})`}}
	/>
);

const CarteImage: React.FC<{
	src: string;
	style: Style;
	rect: {left: number; top: number; width: number; height: number};
	css?: React.CSSProperties;
	zoom?: number;
	onErreur: () => void;
}> = ({src, style, rect, css, zoom, onErreur}) => {
	const c = style.fonds.carte as Carte;
	return (
		<div
			style={{
				position: 'absolute',
				...rect,
				borderRadius: c.rayon,
				overflow: 'hidden',
				boxShadow: c.ombre,
				backgroundColor: style.palette.fond_profond,
				...css,
			}}
		>
			<ImgCouverte src={src} style={style} zoom={zoom} onErreur={onErreur} />
		</div>
	);
};

const SousPlan: React.FC<{
	mouvement: Mouvement;
	images: string[];
	k: number;
	frame: number;
	duree: number;
	style: Style;
	onErreur: () => void;
}> = ({mouvement, images, k, frame, duree, style, onErreur}) => {
	const fps = style.format.fps;
	const c = style.fonds.carte as Carte;
	const r = rectCarte(style);
	const n = images.length;
	const img = (i: number) => images[((i % n) + n) % n];
	const p = spring({frame, fps, config: style.animation.ressort, durationInFrames: style.animation.duree_entree_images * 2});
	const lent = interpolate(frame, [0, Math.max(1, duree)], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
	const flouEntree = k > 0 ? interpolate(frame, [0, 8], [14, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}) : 0;
	const fondu = {filter: flouEntree > 0 ? `blur(${flouEntree}px)` : undefined};
	switch (mouvement) {
		case 'montee': {
			// La carte monte du bas de l'écran et se redresse.
			const dy = (1 - p) * (style.format.hauteur - r.top);
			return (
				<AbsoluteFill style={fondu}>
					<CarteImage
						src={img(k)}
						style={style}
						rect={r}
						zoom={1 + 0.06 * lent}
						onErreur={onErreur}
						css={{transform: `translateY(${dy}px) rotate(${(1 - p) * -5}deg)`}}
					/>
				</AbsoluteFill>
			);
		}
		case 'echange': {
			// L'image change dans la carte, avec un flou de passage.
			const q = interpolate(frame, [0, 12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
			return (
				<AbsoluteFill>
					<CarteImage src={img(k - 1)} style={style} rect={r} onErreur={onErreur} />
					<CarteImage
						src={img(k)}
						style={style}
						rect={r}
						zoom={1.08 - 0.08 * q + 0.05 * lent}
						onErreur={onErreur}
						css={{opacity: q, filter: q < 1 ? `blur(${(1 - q) * 18}px)` : undefined}}
					/>
					{c.coins_viseur ? <CoinsViseur style={style} couleur={c.couleur_viseur} /> : null}
				</AbsoluteFill>
			);
		}
		case 'eventail': {
			// Trois cartes empilées s'ouvrent en éventail.
			const w = Math.round(r.width * 0.62);
			const h = Math.round(r.height * 0.62);
			const base = {left: Math.round((style.format.largeur - w) / 2), top: r.top + Math.round((r.height - h) / 2), width: w, height: h};
			const ecart = w * 0.78 * p;
			const cartes = [
				{i: k + 1, dx: -ecart, rot: -7 * p, z: 1},
				{i: k + 2, dx: ecart, rot: 7 * p, z: 1},
				{i: k, dx: 0, rot: 0, z: 2},
			];
			return (
				<AbsoluteFill style={fondu}>
					{cartes.map((ct, j) => (
						<CarteImage
							key={j}
							src={img(ct.i)}
							style={style}
							rect={base}
							onErreur={onErreur}
							css={{
								transform: `translateX(${ct.dx}px) rotate(${ct.rot}deg) scale(${ct.z === 2 ? 1.08 : 0.92})`,
								zIndex: ct.z,
							}}
						/>
					))}
				</AbsoluteFill>
			);
		}
		case 'zoom': {
			// La carte grandit doucement et l'image se resserre sur un détail.
			return (
				<AbsoluteFill style={fondu}>
					<CarteImage
						src={img(k)}
						style={style}
						rect={r}
						zoom={1.05 + 0.3 * lent}
						onErreur={onErreur}
						css={{transform: `scale(${0.94 + 0.1 * lent})`}}
					/>
					{c.coins_viseur ? <CoinsViseur style={style} couleur={c.couleur_viseur} /> : null}
				</AbsoluteFill>
			);
		}
		case 'pile': {
			// Des bandeaux d'image arrivent l'un après l'autre et s'empilent.
			const nb = 3;
			const hb = Math.round(r.height / nb - 18);
			return (
				<AbsoluteFill style={fondu}>
					{Array.from({length: nb}, (_, j) => {
						const pj = spring({
							frame: frame - j * Math.round(fps * 0.35),
							fps,
							config: style.animation.ressort,
							durationInFrames: style.animation.duree_entree_images * 2,
						});
						return (
							<CarteImage
								key={j}
								src={img(k + j)}
								style={style}
								rect={{left: r.left, top: r.top + j * (hb + 18), width: r.width, height: hb}}
								onErreur={onErreur}
								css={{opacity: pj, transform: `translateY(${(1 - pj) * 160}px)`}}
							/>
						);
					})}
				</AbsoluteFill>
			);
		}
	}
};

const SousPlansCarte: React.FC<{images: string[]; duree: number; rang: number; style: Style; onErreur: () => void}> = ({
	images,
	duree,
	rang,
	style,
	onErreur,
}) => {
	const frame = useCurrentFrame();
	const sp = style.fonds.sous_plans as NonNullable<Style['fonds']['sous_plans']>;
	const pas = Math.max(15, Math.round(sp.duree_s * style.format.fps));
	// Nombre de sous-plans : le dernier n'est jamais plus court qu'un demi-pas.
	const nb = Math.max(1, Math.round(duree / pas));
	const longueur = Math.ceil(duree / nb);
	const k = Math.min(nb - 1, Math.floor(frame / longueur));
	const mouvement = sp.mouvements[(rang + k) % sp.mouvements.length];
	return (
		<SousPlan
			mouvement={mouvement}
			images={images}
			k={k}
			frame={frame - k * longueur}
			duree={longueur}
			style={style}
			onErreur={onErreur}
		/>
	);
};

export const Fond: React.FC<{
	src: string | null;
	images: string[];
	ambiance: 'normale' | 'sombre';
	type: Beat['type'];
	duree: number;
	rang: number;
	style: Style;
}> = ({src, images, ambiance, type, duree, rang, style}) => {
	const frame = useCurrentFrame();
	const [echec, setEchec] = useState(false);
	const f = style.fonds;
	const image = src !== null && !echec;
	const sens: 1 | -1 = rang % 2 === 0 ? 1 : -1;
	const img = (src: string) => (
		<Img
			src={staticFile(src)}
			maxRetries={1}
			// Une image illisible ne doit jamais faire échouer le rendu :
			// on bascule sur le fond graphique de repli.
			onError={() => setEchec(true)}
			style={{
				width: '100%',
				height: '100%',
				objectFit: f.recadrage,
				filter: f.flou_px > 0 ? `blur(${f.flou_px}px)` : undefined,
			}}
		/>
	);

	if (modeCarte(style)) {
		const c = f.carte as Carte;
		const page = f.page ?? {couleurs: f.repli.couleurs};
		const r = rectCarte(style);
		const carte = image && src !== null && c.types.includes(type);
		if (ambiance === 'sombre' && f.sombre) {
			return (
				<AbsoluteFill
					style={{
						background: `radial-gradient(circle at 50% 45%, ${f.sombre.couleurs[0]} 0%, ${f.sombre.couleurs[1]} 70%)`,
					}}
				/>
			);
		}
		const sp = f.sous_plans;
		const valides = images.length > 0 ? images : src !== null ? [src] : [];
		return (
			<AbsoluteFill style={{overflow: 'hidden'}}>
				<AbsoluteFill
					style={{
						background: `radial-gradient(circle at 50% 42%, ${page.couleurs[0]} 0%, ${page.couleurs[1]} 75%)`,
					}}
				/>
				{carte && sp && sp.mouvements.length > 0 ? (
					<SousPlansCarte images={valides} duree={duree} rang={rang} style={style} onErreur={() => setEchec(true)} />
				) : carte ? (
					<>
						<div
							style={{
								position: 'absolute',
								...r,
								borderRadius: c.rayon,
								overflow: 'hidden',
								boxShadow: c.ombre,
								...styleCarte(frame, style, c.inclinaison_deg, sens),
							}}
						>
							<AbsoluteFill style={derive(frame, duree, style, sens)}>{img(src)}</AbsoluteFill>
						</div>
						{c.coins_viseur ? <CoinsViseur style={style} couleur={c.couleur_viseur} /> : null}
					</>
				) : null}
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: style.palette.fond_profond, overflow: 'hidden'}}>
			{image && src !== null ? (
				<AbsoluteFill style={derive(frame, duree, style, sens)}>{img(src)}</AbsoluteFill>
			) : (
				<FondRepli style={style} />
			)}
			<AbsoluteFill style={{backgroundColor: `rgba(0,0,0,${f.assombrissement})`}} />
			<AbsoluteFill
				style={{
					background: `linear-gradient(180deg, transparent 45%, rgba(0,0,0,${f.degrade_bas}) 100%)`,
				}}
			/>
		</AbsoluteFill>
	);
};

// ---------------------------------------------------------------- Cadre commun

// Zone de texte : la zone utile, ou seulement sa partie au-dessus de la carte
// quand la carte d'image est montrée (le texte ne la recouvre jamais).
const zoneTexte = (style: Style, avecCarte: boolean) => {
	const z = zoneUtile(style);
	if (!avecCarte) return z;
	const c = style.fonds.carte as Carte;
	const rc = rectCarte(style);
	if (c.texte === 'dessous') {
		const haut = rc.top + rc.height + c.ecart_texte;
		return {...z, top: haut, height: Math.max(120, z.top + z.height - haut)};
	}
	const bas = rc.top - c.ecart_texte;
	return {...z, height: Math.max(120, bas - z.top)};
};

const Zone: React.FC<{
	style: Style;
	position: number;
	alignement: 'flex-start' | 'center' | 'flex-end';
	avecCarte: boolean;
	children: React.ReactNode;
}> = ({style, position, alignement, avecCarte, children}) => {
	const z = zoneTexte(style, avecCarte);
	// Le texte se cale du côté de la carte : en bas de sa zone au-dessus d'elle,
	// en haut de sa zone en dessous.
	if (avecCarte) position = (style.fonds.carte as Carte).texte === 'dessous' ? 0 : 1;
	// position_verticale : 0 = haut de la zone utile, 1 = bas.
	const justify = position <= 0.33 ? 'flex-start' : position >= 0.67 ? 'flex-end' : 'center';
	return (
		<div
			style={{
				position: 'absolute',
				left: z.left,
				top: z.top,
				width: z.width,
				height: z.height,
				display: 'flex',
				flexDirection: 'column',
				justifyContent: justify,
				alignItems: alignement,
				fontFamily: famillePolice(style),
				color: style.palette.texte,
			}}
		>
			{children}
		</div>
	);
};

const Titre: React.FC<{texte: string; style: Style; rang: number}> = ({texte, style, rang}) => {
	const frame = useCurrentFrame();
	const t = style.typographie;
	return (
		<div
			style={{
				...entree(frame, rang, style),
				fontSize: t.tailles.titre,
				fontWeight: t.graisses.titre,
				letterSpacing: t.espacement_titres,
				color: style.palette.accent,
				marginBottom: 36,
				lineHeight: t.interligne,
			}}
		>
			{insecable(titreTexte(style, texte))}
		</div>
	);
};

const Badge: React.FC<{texte: string; couleur: string; style: Style}> = ({texte, couleur, style}) => (
	<span
		style={{
			display: 'inline-block',
			fontSize: style.typographie.tailles.badge,
			fontWeight: style.typographie.graisses.fort,
			color: style.palette.fond_profond,
			backgroundColor: couleur,
			borderRadius: 999,
			padding: '6px 18px',
			whiteSpace: 'nowrap',
		}}
	>
		{texte}
	</span>
);

// ---------------------------------------------------------------- Phrase

const decouperAccents = (texte: string, accents: string[]): {t: string; accent: boolean}[] => {
	const valides = accents.filter((a) => a.length > 0 && texte.includes(a));
	if (valides.length === 0) return [{t: texte, accent: false}];
	const echappe = valides.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	const re = new RegExp(`(${echappe.join('|')})`, 'g');
	return texte
		.split(re)
		.filter((s) => s.length > 0)
		.map((s) => ({t: s, accent: valides.includes(s)}));
};

// Découpe les morceaux en mots, numérotés dans l'ordre de lecture. Un nombre
// et le mot qui le suit restent ensemble (« 195 °F »).
const motsAvecRang = (morceaux: {t: string; accent: boolean}[]) => {
	const out: {t: string; accent: boolean; espace: boolean; rang: number}[] = [];
	let rang = 0;
	for (const mo of morceaux) {
		for (const piece of insecable(mo.t).split(/( +)/)) {
			if (piece.length === 0) continue;
			if (/^ +$/.test(piece)) out.push({t: piece, accent: mo.accent, espace: true, rang});
			else out.push({t: piece, accent: mo.accent, espace: false, rang: rang++});
		}
	}
	return out;
};

export const VuePhrase: React.FC<{beat: BeatPhrase; style: Style}> = ({beat, style}) => {
	const frame = useCurrentFrame();
	// Plan sombre avec sous-titres : c'est la voix, en grand, qui fait le texte.
	if (beat.ambiance === 'sombre' && style.sous_titres && style.fonds.sombre) return null;
	const m = style.mises_en_page.phrase;
	const t = style.typographie;
	const z = zoneUtile(style);
	const morceaux = decouperAccents(beat.texte, beat.accent ?? []);
	return (
		<Zone style={style} avecCarte={montreCarte(style, beat.type, beat.fond)} position={m.position_verticale} alignement={alignementCss(m.alignement)}>
			<div
				style={{
					...(style.animation.mot_a_mot ? {} : entree(frame, 0, style)),
					maxWidth: z.width * m.largeur_max,
					fontSize: t.tailles.phrase,
					fontWeight: t.graisses.titre,
					lineHeight: t.interligne,
					textAlign: texteAlign(m.alignement),
					textShadow: ombreTexte(style, '0 6px 30px rgba(0,0,0,0.55)'),
				}}
			>
				{style.animation.mot_a_mot
					? // Mot par mot : chaque mot entre à son tour, flou puis net.
						motsAvecRang(morceaux).map((mo, i) =>
							mo.espace ? (
								<span key={i}> </span>
							) : (
								<span
									key={i}
									style={{...styleMot(frame, mo.rang, style), color: mo.accent ? style.palette.accent : style.palette.texte}}
								>
									{insecable(mo.t)}
								</span>
							),
						)
					: morceaux.map((mo, i) => (
							<span key={i} style={{color: mo.accent ? style.palette.accent : style.palette.texte}}>
								{insecable(mo.t)}
							</span>
						))}
			</div>
		</Zone>
	);
};

// ---------------------------------------------------------------- Chiffre

export const VueChiffre: React.FC<{beat: BeatChiffre; style: Style}> = ({beat, style}) => {
	const frame = useCurrentFrame();
	const m = style.mises_en_page.chiffre;
	const t = style.typographie;
	const z = zoneUtile(style);
	const taille = ajuster(beat.valeur, t.tailles.chiffre, z.width, 0.6);
	return (
		<Zone style={style} avecCarte={montreCarte(style, beat.type, beat.fond)} position={m.position_verticale} alignement={alignementCss(m.alignement)}>
			<div
				style={{
					...entree(frame, 0, style),
					fontSize: taille,
					fontWeight: t.graisses.titre,
					color: style.palette.accent,
					lineHeight: 1,
					fontVariantNumeric: 'tabular-nums',
					whiteSpace: 'nowrap',
					textShadow: ombreTexte(style, '0 8px 40px rgba(0,0,0,0.6)'),
				}}
			>
				{insecable(texteCompteur(beat.valeur, frame, style))}
			</div>
			{beat.libelle ? (
				<div
					style={{
						...entree(frame, 1, style),
						marginTop: m.libelle_sous_chiffre ? 28 : 0,
						fontSize: t.tailles.chiffre_libelle,
						fontWeight: t.graisses.fort,
						color: style.palette.texte,
						textAlign: texteAlign(m.alignement),
						lineHeight: t.interligne,
					}}
				>
					{insecable(beat.libelle)}
				</div>
			) : null}
		</Zone>
	);
};

// ---------------------------------------------------------------- Comparaison

const CarteColonne: React.FC<{
	col: Colonne;
	couleur: string;
	gagnant: boolean;
	largeur: number;
	rang: number;
	sens: 1 | -1;
	style: Style;
}> = ({col, couleur, gagnant, largeur, rang, sens, style}) => {
	const frame = useCurrentFrame();
	const t = style.typographie;
	const p = style.palette;
	const interieur = largeur - 2 * 24;
	const barre = Math.max(0, Math.min(100, col.barre ?? 0));
	return (
		<div
			style={{
				...entree(frame, rang, style, sens),
				width: largeur,
				boxSizing: 'border-box',
				padding: 24,
				borderRadius: 28,
				backgroundColor: p.carte,
				border: `3px solid ${gagnant ? p.gagnant : p.carte_bord}`,
				display: 'flex',
				flexDirection: 'column',
				gap: 20,
			}}
		>
			<div style={{display: 'flex', alignItems: 'center', gap: 12}}>
				<span style={{width: 18, height: 18, borderRadius: 9, backgroundColor: couleur, flexShrink: 0}} />
				<span
					style={{
						fontSize: ajuster(col.nom, t.tailles.comparaison_nom, interieur - 30, 0.52),
						fontWeight: t.graisses.fort,
						color: p.texte_doux,
						whiteSpace: 'nowrap',
					}}
				>
					{insecable(col.nom)}
				</span>
			</div>
			<div
				style={{
					fontSize: ajuster(col.valeur, t.tailles.comparaison_valeur, interieur, 0.56),
					fontWeight: t.graisses.titre,
					color: couleur,
					lineHeight: 1,
					whiteSpace: 'nowrap',
				}}
			>
				{insecable(col.valeur)}
			</div>
			{col.detail ? (
				<div style={{fontSize: t.tailles.comparaison_detail, fontWeight: t.graisses.normal, color: p.texte_discret}}>
					{insecable(col.detail)}
				</div>
			) : null}
			{col.barre !== undefined ? (
				<div style={{height: 14, borderRadius: 7, backgroundColor: p.piste_barre, overflow: 'hidden'}}>
					<div
						style={{
							height: '100%',
							width: `${barre * remplissageBarre(frame, style)}%`,
							backgroundColor: couleur,
							borderRadius: 7,
						}}
					/>
				</div>
			) : null}
			{col.badge ? (
				<div>
					<Badge texte={insecable(col.badge)} couleur={couleur} style={style} />
				</div>
			) : null}
		</div>
	);
};

export const VueComparaison: React.FC<{beat: BeatComparaison; style: Style}> = ({beat, style}) => {
	const frame = useCurrentFrame();
	const m = style.mises_en_page.comparaison;
	const z = zoneUtile(style);
	const largeurCol = Math.floor((z.width - m.ecart_colonnes) / 2);
	const rangBase = beat.titre ? 1 : 0;
	return (
		<Zone style={style} avecCarte={montreCarte(style, beat.type, beat.fond)} position={m.position_verticale} alignement="center">
			{beat.titre ? <Titre texte={beat.titre} style={style} rang={0} /> : null}
			<div style={{position: 'relative', display: 'flex', gap: m.ecart_colonnes, alignItems: 'stretch'}}>
				<CarteColonne
					col={beat.gauche}
					couleur={style.palette.gauche}
					gagnant={beat.gagnant === 'gauche'}
					largeur={largeurCol}
					rang={rangBase}
					sens={1}
					style={style}
				/>
				<CarteColonne
					col={beat.droite}
					couleur={style.palette.droite}
					gagnant={beat.gagnant === 'droite'}
					largeur={largeurCol}
					rang={rangBase + 1}
					sens={-1}
					style={style}
				/>
				{m.badge_vs ? (
					<div
						style={{
							...entree(frame, rangBase + 2, style),
							position: 'absolute',
							// Badge posé sur le bord haut, entre les deux colonnes : il ne
							// recouvre jamais les valeurs.
							left: '50%',
							top: 0,
							marginLeft: -44,
							marginTop: -44,
							width: 88,
							height: 88,
							borderRadius: 44,
							backgroundColor: style.palette.fond_profond,
							border: `3px solid ${style.palette.carte_bord}`,
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							fontSize: style.typographie.tailles.badge,
							fontWeight: style.typographie.graisses.titre,
							color: style.palette.texte,
						}}
					>
						VS
					</div>
				) : null}
			</div>
		</Zone>
	);
};

// ---------------------------------------------------------------- Liste

export const VueListe: React.FC<{beat: BeatListe; style: Style}> = ({beat, style}) => {
	const frame = useCurrentFrame();
	const m = style.mises_en_page.liste;
	const t = style.typographie;
	const p = style.palette;
	const z = zoneUtile(style);
	const rangBase = beat.titre ? 1 : 0;
	const deuxColonnes = beat.colonnes !== undefined;
	const largeurValeur = deuxColonnes ? Math.floor((z.width - 40 - 24) * 0.33) : z.width - 40 - 24;
	return (
		<Zone style={style} avecCarte={montreCarte(style, beat.type, beat.fond)} position={m.position_verticale} alignement={alignementCss(m.alignement)}>
			{beat.titre ? <Titre texte={beat.titre} style={style} rang={0} /> : null}
			<div style={{display: 'flex', flexDirection: 'column', gap: m.ecart_lignes, width: '100%'}}>
				{deuxColonnes && beat.colonnes ? (
					<div style={{...entree(frame, rangBase, style), display: 'flex', paddingLeft: 24, paddingRight: 24}}>
						<span style={{flex: 1}} />
						<span style={{width: largeurValeur, fontSize: t.tailles.liste_libelle, fontWeight: t.graisses.fort, color: p.gauche}}>
							{beat.colonnes[0]}
						</span>
						<span style={{width: largeurValeur, fontSize: t.tailles.liste_libelle, fontWeight: t.graisses.fort, color: p.droite}}>
							{beat.colonnes[1]}
						</span>
					</div>
				) : null}
				{beat.elements.map((el, i) => (
					<div
						key={i}
						style={{
							...entree(frame, rangBase + (deuxColonnes ? 1 : 0) + i, style, i % 2 === 0 ? 1 : -1),
							display: 'flex',
							alignItems: deuxColonnes ? 'center' : 'flex-start',
							flexDirection: deuxColonnes ? 'row' : 'column',
							gap: deuxColonnes ? 0 : 8,
							padding: '20px 24px',
							borderRadius: 22,
							backgroundColor: p.carte,
							borderLeft: m.puce === 'barre' ? `8px solid ${p.accent}` : `1px solid ${p.carte_bord}`,
						}}
					>
						<span
							style={{
								flex: deuxColonnes ? 1 : undefined,
								fontSize: t.tailles.liste_libelle,
								fontWeight: t.graisses.fort,
								color: p.texte_doux,
							}}
						>
							{m.puce === 'point' ? '• ' : ''}
							{insecable(el.libelle)}
						</span>
						{deuxColonnes ? (
							<>
								<span
									style={{
										width: largeurValeur,
										fontSize: ajusterMin(el.gauche ?? '', t.tailles.liste_valeur, largeurValeur, 0.58),
										fontWeight: t.graisses.titre,
										color: p.texte,
									}}
								>
									{insecable(el.gauche ?? '')}
								</span>
								<span
									style={{
										width: largeurValeur,
										fontSize: ajusterMin(el.droite ?? '', t.tailles.liste_valeur, largeurValeur, 0.58),
										fontWeight: t.graisses.titre,
										color: p.texte,
									}}
								>
									{insecable(el.droite ?? '')}
								</span>
							</>
						) : el.valeur ? (
							<span style={{fontSize: t.tailles.liste_valeur, fontWeight: t.graisses.titre, color: p.texte, lineHeight: t.interligne}}>
								{insecable(el.valeur)}
							</span>
						) : null}
					</div>
				))}
			</div>
		</Zone>
	);
};

// ---------------------------------------------------------------- Aiguillage

export const VueBeat: React.FC<{beat: Beat; style: Style}> = ({beat, style}) => {
	switch (beat.type) {
		case 'phrase':
			return <VuePhrase beat={beat} style={style} />;
		case 'chiffre':
			return <VueChiffre beat={beat} style={style} />;
		case 'comparaison':
			return <VueComparaison beat={beat} style={style} />;
		case 'liste':
			return <VueListe beat={beat} style={style} />;
	}
};
