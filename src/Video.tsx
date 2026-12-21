// Assemble les beats : un fond, puis l'affichage du beat par-dessus.
// Chaque beat occupe exactement la plage d'images calculée à partir de la
// durée réelle de la voix off (attach_media.py).
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Sequence, continueRender, delayRender, useCurrentFrame} from 'remotion';
import {sortie} from './anim';
import {Fond, VueBeat} from './Beats';
import {verifierProps, type Beat, type PropsVideo, type Style} from './theme';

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

const PlanBeat: React.FC<{beat: Beat; rang: number; style: Style}> = ({beat, rang, style}) => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill>
			<Fond src={beat.fond} duree={beat.duree} rang={rang} style={style} />
			<AbsoluteFill style={sortie(frame, beat.duree, style)}>
				<VueBeat beat={beat} style={style} />
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

export const Video: React.FC<PropsVideo> = (props) => {
	const {beats, style} = verifierProps(props);
	useChargerPolice(style);
	return (
		<AbsoluteFill style={{backgroundColor: style.palette.fond_profond}}>
			{beats.map((beat, i) => (
				<Sequence key={i} from={beat.debut} durationInFrames={beat.duree} name={`beat ${i + 1} (${beat.type})`}>
					<PlanBeat beat={beat} rang={i} style={style} />
				</Sequence>
			))}
		</AbsoluteFill>
	);
};
