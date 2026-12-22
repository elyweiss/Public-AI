// Assemble les beats : un fond, puis l'affichage du beat par-dessus.
// Chaque beat occupe exactement la plage d'images calculée à partir de la
// durée réelle de la voix off (attach_media.py).
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Sequence, continueRender, delayRender, interpolate, interpolateColors, useCurrentFrame} from 'remotion';
import {sortie, styleTransition} from './anim';
import {Fond, VueBeat} from './Beats';
import {famillePolice, transitionDe, verifierProps, zoneUtile, type Beat, type Mot, type PropsVideo, type Style} from './theme';

// Charge la police déclarée dans le style. Un échec de chargement ne bloque
// pas le rendu : la pile de polices système prend le relais.
const useChargerPolice = (style: Style) => {
	const [handle] = useState(() => delayRender('Chargement de la police', {timeoutInMilliseconds: 30000}));
	useEffect(() => {
		const t = style.typographie;
		const terminer = () => continueRender(handle);
		if (t.source !== 'google-fonts') {
			terminer();
			return;
		}
		const graisses = [...new Set([t.graisses.normal, t.graisses.fort, t.graisses.titre])].sort((a, b) => a - b);
		const famille = encodeURIComponent(t.famille).replace(/%20/g, '+');
		const url = `https://fonts.googleapis.com/css2?family=${famille}:wght@${graisses.join(';')}&display=block`;
		const lien = document.createElement('link');
		lien.rel = 'stylesheet';
		lien.href = url;
		lien.onload = () => {
			Promise.all(graisses.map((g) => document.fonts.load(`${g} 64px "${t.famille}"`)))
				.catch(() => undefined)
				.finally(terminer);
		};
		lien.onerror = () => {
			console.warn('Police indisponible, repli sur la police système');
			terminer();
		};
		document.head.appendChild(lien);
	}, [handle, style]);
};

const PlanBeat: React.FC<{beat: Beat; rang: number; duree: number; finTexte: number; style: Style}> = ({
	beat,
	rang,
	duree,
	finTexte,
	style,
}) => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={styleTransition(frame, style, rang === 0)}>
			<Fond
				src={beat.fond}
				images={beat.fonds ?? (beat.fond ? [beat.fond] : [])}
				ambiance={beat.ambiance ?? 'normale'}
				type={beat.type}
				duree={duree}
				rang={rang}
				style={style}
			/>
			<AbsoluteFill style={sortie(frame, finTexte, style)}>
				<VueBeat beat={beat} style={style} />
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

// ---- Sous-titres de la voix off ----
// Les mots prononcés s'affichent au moment où ils sont dits : un mot arrive
// flou et clair, puis devient net et foncé. La ligne repart à zéro après
// `mots_max` mots, une fin de phrase ou une pause.
const grouper = (mots: Mot[], max: number, pause: number): Mot[][] => {
	const groupes: Mot[][] = [];
	let cur: Mot[] = [];
	for (const m of mots) {
		const dernier = cur[cur.length - 1];
		if (dernier && (cur.length >= max || m.debut - dernier.fin > pause || /[.!?…]$/.test(dernier.t))) {
			groupes.push(cur);
			cur = [];
		}
		cur.push(m);
	}
	if (cur.length) groupes.push(cur);
	return groupes;
};

const SousTitresVoix: React.FC<{mots: Mot[]; beats: Beat[]; style: Style}> = ({mots, beats, style}) => {
	const frame = useCurrentFrame();
	const st = style.sous_titres;
	if (!st || mots.length === 0) return null;
	const fps = style.format.fps;
	const groupes = grouper(mots, st.mots_max, Math.round(fps * 0.6));
	let g = -1;
	for (let i = 0; i < groupes.length; i++) if (groupes[i][0].debut <= frame) g = i;
	if (g < 0) return null;
	const groupe = groupes[g];
	const fin = groupe[groupe.length - 1].fin;
	const prochain = groupes[g + 1]?.[0].debut ?? Infinity;
	// Après le dernier mot, la ligne reste un instant puis s'efface (sauf si la suivante arrive).
	const sortie = Math.min(prochain, fin + Math.round(fps * 0.8));
	const opaciteLigne = interpolate(frame, [sortie - 6, sortie], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
	if (opaciteLigne <= 0) return null;
	const beat = beats.find((b) => frame >= b.debut && frame < b.debut + b.duree);
	const sombre = beat?.ambiance === 'sombre' && style.fonds.sombre !== undefined;
	const z = zoneUtile(style);
	const couleur = sombre ? (style.fonds.sombre as NonNullable<Style['fonds']['sombre']>).texte : style.palette.texte;
	const lueur = sombre ? (style.fonds.sombre as NonNullable<Style['fonds']['sombre']>).lueur : 'none';
	return (
		<div
			style={{
				position: 'absolute',
				left: z.left,
				width: z.width,
				top: sombre ? 0 : st.haut,
				height: sombre ? style.format.hauteur : undefined,
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'center',
				opacity: opaciteLigne,
				fontFamily: famillePolice(style),
			}}
		>
			<div
				style={{
					maxWidth: z.width * st.largeur_max,
					textAlign: 'center',
					fontSize: sombre ? st.taille_sombre : st.taille,
					fontWeight: st.graisse,
					lineHeight: style.typographie.interligne,
				}}
			>
				{groupe.map((m, i) => {
					const p = interpolate(frame - m.debut, [0, st.duree_mot_images], [0, 1], {
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					});
					return (
						<React.Fragment key={i}>
							<span
								style={{
									display: 'inline-block',
									opacity: frame < m.debut ? 0 : 0.35 + 0.65 * p,
									filter: p < 1 ? `blur(${((1 - p) * st.flou_px).toFixed(2)}px)` : undefined,
									color: interpolateColors(p, [0, 1], [st.couleur_attente, couleur]),
									textShadow: lueur,
								}}
							>
								{m.t}
							</span>
							{i < groupe.length - 1 ? ' ' : null}
						</React.Fragment>
					);
				})}
			</div>
		</div>
	);
};

export const Video: React.FC<PropsVideo> = (props) => {
	const {beats, style} = verifierProps(props);
	const mots = props.mots ?? [];
	useChargerPolice(style);
	return (
		<AbsoluteFill style={{backgroundColor: style.palette.fond_profond}}>
			{beats.map((beat, i) => {
				// Avec une transition, le beat commence un peu avant sa place et
				// apparaît par-dessus le précédent ; la fin de la vidéo ne bouge pas.
				const t = transitionDe(style);
				const avanceDe = (j: number) =>
					j > 0 && j < beats.length && t.type !== 'coupe' ? Math.min(t.duree_images, beats[j].debut) : 0;
				const avance = avanceDe(i);
				const duree = beat.duree + avance;
				// Le texte sortant a disparu avant que le beat suivant ne commence à apparaître.
				const finTexte = duree - avanceDe(i + 1);
				return (
					<Sequence key={i} from={beat.debut - avance} durationInFrames={duree} name={`beat ${i + 1} (${beat.type})`}>
						<PlanBeat beat={beat} rang={i} duree={duree} finTexte={finTexte} style={style} />
					</Sequence>
				);
			})}
			<SousTitresVoix mots={mots} beats={beats} style={style} />
		</AbsoluteFill>
	);
};
