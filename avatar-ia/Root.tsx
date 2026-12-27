import {AbsoluteFill, Audio, Composition, OffthreadVideo, Series, staticFile, useCurrentFrame} from 'remotion';

type Props = {clips: {src: string; images: number}[]; phrases: {a: number; b: number; mots: {t: string}[]}[]};

const Montage = ({clips, phrases}: Props) => {
	const t = useCurrentFrame() / 30;
	const phrase = phrases.find((p) => t >= p.a && t <= p.b + 0.2);
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			<Series>
				{clips.map((c) => (
					<Series.Sequence key={c.src} durationInFrames={c.images}>
						<OffthreadVideo src={staticFile(c.src)} />
					</Series.Sequence>
				))}
			</Series>
			<Audio src={staticFile('voix.wav')} />
			{phrase && (
				<div style={{position: 'absolute', bottom: 40, width: '100%', textAlign: 'center', font: 'bold 40px sans-serif', color: 'white', textShadow: '0 2px 8px black'}}>
					{phrase.mots.map((m) => m.t).join(' ')}
				</div>
			)}
		</AbsoluteFill>
	);
};

export const Racine = () => (
	<Composition id="Montage" component={Montage} width={1280} height={704} fps={30} durationInFrames={30}
		defaultProps={{clips: [], phrases: []} as Props}
		calculateMetadata={({props}) => ({durationInFrames: props.clips.reduce((s, c) => s + c.images, 0)})} />
);
