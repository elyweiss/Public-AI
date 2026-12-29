// Montage final : les clips calés par le stage 3, la voix et les sous-titres. Tout vient de manifest.json.
import {AbsoluteFill, Audio, Composition, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

type Mot = {t: string; debut_s: number; fin_s: number};
type Scene = {id: string; video: string; debut: number; images: number; mots: Mot[]};
type Manifest = {fps: number; largeur: number; hauteur: number; images: number; voix: string; scenes: Scene[]};

const MOTS_PAR_GROUPE = 4;

const groupes = (mots: Mot[]) =>
	Array.from({length: Math.ceil(mots.length / MOTS_PAR_GROUPE)}, (_, i) => mots.slice(i * MOTS_PAR_GROUPE, (i + 1) * MOTS_PAR_GROUPE));

const MainVideo = ({scenes, voix}: Manifest) => {
	const {fps, width, height} = useVideoConfig();
	const t = useCurrentFrame() / fps;
	const groupe = scenes.flatMap((s) => groupes(s.mots)).find((g) => t >= g[0].debut_s && t <= g[g.length - 1].fin_s + 0.15);
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			{scenes.map((s) => (
				<Sequence key={s.id} from={s.debut} durationInFrames={s.images}>
					<OffthreadVideo muted src={staticFile(s.video)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
				</Sequence>
			))}
			{voix && <Audio src={staticFile(voix)} />}
			{groupe && (
				<div dir="auto" style={{position: 'absolute', bottom: height * 0.22, left: '8%', right: '8%', textAlign: 'center',
					font: `800 ${Math.round(Math.min(width, height) * 0.065)}px sans-serif`, lineHeight: 1.2, color: 'white',
					textShadow: '0 0 14px black, 0 3px 6px black'}}>
					{groupe.map((m) => m.t).join(' ')}
				</div>
			)}
		</AbsoluteFill>
	);
};

export const Racine = () => (
	<Composition id="MainVideo" component={MainVideo} width={1080} height={1920} fps={30} durationInFrames={30}
		defaultProps={{fps: 30, largeur: 1080, hauteur: 1920, images: 30, voix: '', scenes: []} as Manifest}
		calculateMetadata={({props}) => ({durationInFrames: props.images, fps: props.fps, width: props.largeur, height: props.hauteur})} />
);
