import React, {useMemo} from 'react';
import {AbsoluteFill, continueRender, delayRender, staticFile} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {C, E, FONT, H, W, at, clamp, compter, lerp, useT} from './base';
import type {Donnees, Plan, SceneRelief} from './types';

const camera = (s: SceneRelief, p: Plan, t: number) => {
	const c = new THREE.PerspectiveCamera(34, W / H, 0.1, 300);
	const k = clamp((t - p.a + 0.1) / Math.max(5, p.b - p.a + 1)), e = E.arrive(k) * 0.5 + k * 0.5;
	const az = lerp(s.az[0], s.az[1], e) * (Math.PI / 180), d = lerp(s.dist[0], s.dist[1], e), h = lerp(s.haut[0], s.haut[1], e);
	const [x, y, z] = s.sommet, r = y - s.base;
	c.position.set(x + Math.sin(az) * d, h, z - Math.cos(az) * d);
	c.lookAt(x, y - r * lerp(0.3, 0.2, e), z);
	c.updateMatrixWorld(); c.updateProjectionMatrix();
	return c;
};

const VS = `varying vec2 vUv; varying vec3 vP; varying float vD; void main(){vUv=uv; vP=position; vec4 m=modelViewMatrix*vec4(position,1.); vD=-m.z; gl_Position=projectionMatrix*m;}`;
// Neige : bleu dans les ombres, ivoire au soleil. Terre : couleurs du satellite, réchauffées.
const FS = `uniform sampler2D tex; uniform float niv,force,froid,loin,pas; varying vec2 vUv; varying vec3 vP; varying float vD;
void main(){ vec3 s=texture2D(tex,vUv).rgb; float l=dot(s,vec3(.3,.5,.2)); float ln=smoothstep(.05,.74,l);
 vec3 neige=mix(vec3(.10,.15,.27),mix(vec3(.50,.60,.78),vec3(1.05,.985,.91),smoothstep(.35,.85,ln)),ln)*mix(vec3(1.),s/max(dot(s,vec3(.333)),.05),.35);
 vec3 terre=s; terre=mix(vec3(l),terre,1.12); terre=terre*terre*(3.-2.*terre)*.55+terre*.5; terre*=vec3(1.08,1.02,.92);
 vec3 c=mix(terre,neige,froid);
 float w=fwidth(vP.y)+.0005; float d=niv-vP.y; float ligne=1.-smoothstep(w*1.6,w*3.2,abs(d)); float halo=exp(-abs(d)*7.)*.55; float dessous=step(0.,d);
 float iso=1.-smoothstep(w*.7,w*1.6,abs(mod(vP.y+pas*.5,pas)-pas*.5));
 c=mix(c,vec3(1.,.72,.2),dessous*iso*.7*force); c=mix(c,vec3(1.,.70,.18),halo*force); c=mix(c,vec3(1.,.93,.75),ligne*force);
 float f=1.-exp(-pow(max(vD/loin-.72,0.)*1.05,1.5)); c=mix(c,vec3(.70,.80,.92),f*.94);
 gl_FragColor=vec4(c,1.);}`;

const N = 760;
type Monde = {geo: THREE.BufferGeometry; tex: THREE.Texture};
const cache = new Map<string, Promise<Monde>>();
const charger = (s: SceneRelief) => {
	const deja = cache.get(s.fichier);
	if (deja) return deja;
	const r = (async () => {
		const im = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = staticFile(`${s.fichier}.png`); });
		const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
		const x = cv.getContext('2d', {willReadFrequently: true, colorSpace: 'srgb'}) as CanvasRenderingContext2D; x.drawImage(im, 0, 0);
		const d = x.getImageData(0, 0, im.width, im.height).data, M = im.width;
		const alt = (i: number, j: number) => { const k = (Math.min(M - 1, j) * M + Math.min(M - 1, i)) * 4; return ((d[k] * 256 + d[k + 1]) / 65535) * (s.maxi - s.mini) + s.mini; };
		const geo = new THREE.PlaneGeometry(s.cote, s.cote, N, N); geo.rotateX(-Math.PI / 2);
		const p = geo.attributes.position as THREE.BufferAttribute;
		for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
			const u = (i / N) * (M - 1), v = (j / N) * (M - 1), a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b;
			p.setY(j * (N + 1) + i, lerp(lerp(alt(a, b), alt(a + 1, b), fu), lerp(alt(a, b + 1), alt(a + 1, b + 1), fu), fv));
		}
		const tex = await new THREE.TextureLoader().loadAsync(staticFile(`${s.fichier}.jpg`));
		tex.anisotropy = 8;
		return {geo, tex};
	})();
	cache.set(s.fichier, r);
	return r;
};
const Terrain: React.FC<{s: SceneRelief; niv: number; force: number; pas: number}> = ({s, niv, force, pas}) => {
	const [r, setR] = React.useState<Monde | null>(null);
	const [h] = React.useState(() => delayRender('relief', {timeoutInMilliseconds: 90000}));
	React.useEffect(() => { charger(s).then(setR); }, [s]);
	React.useEffect(() => { if (r) requestAnimationFrame(() => continueRender(h)); }, [r, h]);
	const mat = useMemo(() => (r ? new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: FS, uniforms: {tex: {value: r.tex}, niv: {value: 0}, force: {value: 0}, froid: {value: s.froid}, loin: {value: s.cote * 0.62}, pas: {value: pas}}, toneMapped: false}) : null), [r, s, pas]);
	if (!r || !mat) return null;
	mat.uniforms.niv.value = niv; mat.uniforms.force.value = force;
	return <mesh geometry={r.geo} material={mat} frustumCulled={false} />;
};
const CamFixe: React.FC<{cam: THREE.PerspectiveCamera}> = ({cam}) => {
	// La caméra est recalculée à chaque image à partir du temps seul : rendu identique partout.
	const set = useThree((x) => x.set);
	React.useLayoutEffect(() => { set({camera: cam as never}); });
	return null;
};

export const Relief: React.FC<{d: Donnees; p: Plan}> = ({d, p}) => {
	const t = useT(), s = p.scene as SceneRelief;
	const cam = camera(s, p, t);
	const v = new THREE.Vector3(...s.sommet).project(cam), sx = clamp(((v.x + 1) / 2) * W, 300, 780), sy = clamp(((1 - v.y) / 2) * H, 800, 1500);
	const h = p.hauteur, nom = at(t, Math.max(p.a + 0.55, (p.t_nom ?? p.a) - 0.05), 0.7);
	const m0 = h ? Math.max(h.a - 0.12, p.a + 0.8) : p.voix + 0.9, n = at(t, m0, h ? Math.max(0.9, h.b - m0) : 2.4, E.pose);
	const chute = 1 - at(t, p.b - 0.15, 0.25, E.lin);
	const corps = h?.texte.match(/^(.*?\d[\d,.]*)\s*(.*)$/), g = h ? at(t, m0 - 0.2, 0.6, E.pose) : 0;
	const pas = (h?.unite === 'm' ? 0.5 : 0.3048) * s.exag;
	return (
		<AbsoluteFill style={{background: 'linear-gradient(#1d4f94 0%,#4d86c4 26%,#9dbfe0 44%,#b3ccea 56%)'}}>
			<ThreeCanvas width={W} height={H} camera={cam as never} gl={{antialias: true, alpha: true}} flat linear style={{position: 'absolute', inset: 0}}>
				<CamFixe cam={cam} /><Terrain s={s} niv={lerp(s.mini, s.sommet[1] + 0.03, n)} force={at(t, m0 - 0.1, 0.3) * (h ? 1 : 0.75)} pas={pas} />
			</ThreeCanvas>
			<AbsoluteFill style={{background: 'linear-gradient(rgba(9,28,62,.45) 0%,rgba(9,28,62,0) 30%,rgba(9,28,62,0) 66%,rgba(9,20,45,.5) 100%)'}} />
			<div style={{opacity: chute}}>
				<div style={{position: 'absolute', left: sx - 2, top: sy - 190 * nom, width: 4, height: Math.max(0, 190 * nom - 8), background: 'linear-gradient(#fff,rgba(255,255,255,.55))', borderRadius: 2}} />
				<div style={{position: 'absolute', left: sx - 10, top: sy - 14, width: 20, height: 20, borderRadius: 10, background: '#fff', boxShadow: `0 0 0 ${8 + 10 * n}px rgba(255,210,122,${0.25 + 0.3 * n})`, transform: `scale(${nom})`}} />
				<div style={{position: 'absolute', left: sx, top: sy - 206, transform: `translate(-50%,-100%) translateY(${(1 - nom) * 30}px)`, opacity: nom, fontFamily: FONT, color: '#fff', textAlign: 'center', whiteSpace: 'nowrap', textShadow: '0 2px 24px rgba(8,20,45,.6)'}}>
					<div style={{fontSize: lerp(80, 46, g), fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.05}}>{p.nom}</div>
					{h ? <div style={{fontSize: 128, height: 134 * g, opacity: at(t, m0 - 0.1, 0.4), fontWeight: 700, letterSpacing: '-0.055em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums'}}>{compter(corps?.[1] ?? h.texte, h.val, n)} <span style={{fontSize: 66, letterSpacing: '-0.03em'}}>{corps?.[2]}</span></div> : null}
				</div>
			</div>
			<div style={{position: 'absolute', left: 72, top: 1446, fontFamily: FONT, fontSize: 22, fontWeight: 500, color: 'rgba(255,255,255,.8)', opacity: at(t, p.a + 0.9, 0.5) * chute}}>{[s.credit, s.exag > 1.05 ? d.textes.relief.replace('{}', String(s.exag)) : ''].filter(Boolean).join(' · ')}</div>
		</AbsoluteFill>
	);
};
