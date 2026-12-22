// Les façons d'afficher une idée : phrase, chiffre, comparaison, liste,
// et le fond (image ou repli graphique). Toute valeur visuelle vient du style.
import React, {useState} from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {derive, entree, remplissageBarre, texteCompteur} from './anim';
import {
	alignementCss,
	famillePolice,
	texteAlign,
	titreTexte,
	zoneUtile,
	type Beat,
	type BeatChiffre,
	type BeatComparaison,
	type BeatListe,
	type BeatPhrase,
	type Colonne,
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

export const Fond: React.FC<{src: string | null; duree: number; rang: number; style: Style}> = ({
	src,
	duree,
	rang,
	style,
}) => {
	const frame = useCurrentFrame();
	const [echec, setEchec] = useState(false);
	const f = style.fonds;
	const image = src !== null && !echec;
	return (
		<AbsoluteFill style={{backgroundColor: style.palette.fond_profond, overflow: 'hidden'}}>
			{image ? (
				<AbsoluteFill style={derive(frame, duree, style, rang % 2 === 0 ? 1 : -1)}>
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
				</AbsoluteFill>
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

const Zone: React.FC<{style: Style; position: number; alignement: 'flex-start' | 'center' | 'flex-end'; children: React.ReactNode}> = ({
	style,
	position,
	alignement,
	children,
}) => {
	const z = zoneUtile(style);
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

export const VuePhrase: React.FC<{beat: BeatPhrase; style: Style}> = ({beat, style}) => {
	const frame = useCurrentFrame();
	const m = style.mises_en_page.phrase;
	const t = style.typographie;
	const z = zoneUtile(style);
	const morceaux = decouperAccents(beat.texte, beat.accent ?? []);
	return (
		<Zone style={style} position={m.position_verticale} alignement={alignementCss(m.alignement)}>
			<div
				style={{
					...entree(frame, 0, style),
					maxWidth: z.width * m.largeur_max,
					fontSize: t.tailles.phrase,
					fontWeight: t.graisses.titre,
					lineHeight: t.interligne,
					textAlign: texteAlign(m.alignement),
					textShadow: '0 6px 30px rgba(0,0,0,0.55)',
				}}
			>
				{morceaux.map((mo, i) => (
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
		<Zone style={style} position={m.position_verticale} alignement={alignementCss(m.alignement)}>
			<div
				style={{
					...entree(frame, 0, style),
					fontSize: taille,
					fontWeight: t.graisses.titre,
					color: style.palette.accent,
					lineHeight: 1,
					fontVariantNumeric: 'tabular-nums',
					whiteSpace: 'nowrap',
					textShadow: '0 8px 40px rgba(0,0,0,0.6)',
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
		<Zone style={style} position={m.position_verticale} alignement="center">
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
							left: '50%',
							top: '50%',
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
		<Zone style={style} position={m.position_verticale} alignement={alignementCss(m.alignement)}>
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
