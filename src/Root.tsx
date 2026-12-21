// Déclare la composition. Format, cadence et durée ne sont pas fixés ici :
// ils viennent du fichier de style et de la durée de la voix off, transmis
// dans les props (--props=props.json produit par attach_media.py).
import React from 'react';
import {Composition, type CalculateMetadataFunction} from 'remotion';
import {verifierProps, type PropsVideo} from './theme';
import {Video} from './Video';

const calculer: CalculateMetadataFunction<PropsVideo> = ({props}) => {
	const p = verifierProps(props);
	return {
		durationInFrames: p.dureeImages,
		fps: p.style.format.fps,
		width: p.style.format.largeur,
		height: p.style.format.hauteur,
	};
};

// Props vides : la composition refuse de se rendre sans props réelles.
const vide = {} as PropsVideo;

export const Root: React.FC = () => (
	<Composition
		id="Video"
		component={Video}
		defaultProps={vide}
		calculateMetadata={calculer}
		// Valeurs remplacées par calculateMetadata ; requises par l'API.
		durationInFrames={1}
		fps={30}
		width={1080}
		height={1920}
	/>
);
