/** Les vraies photos de la sacoche : détourées, ou entières pour « salle ». Leurs pixels sont affichés tels quels : ni lumière, ni flou, ni correction de couleur. */
import * as THREE from 'three';
import noireComplete from './photos/noire-complete.png';
import noireEtui from './photos/noire-etui.png';
import noirePochette from './photos/noire-pochette.png';
import griseEtui from './photos/grise-etui.png';
import grisePochette from './photos/grise-pochette.png';
import salle from './photos/salle.jpg';
import saugeEtui from './photos/sauge-etui.png';
import saugePochette from './photos/sauge-pochette.png';
import {at, clamp, doux, H, W} from './outils';
const FICHIERS = {'noire-complete': noireComplete, 'noire-etui': noireEtui, 'noire-pochette': noirePochette, 'grise-etui': griseEtui, 'grise-pochette': grisePochette, salle, 'sauge-etui': saugeEtui, 'sauge-pochette': saugePochette};
export type Nom = keyof typeof FICHIERS;
/** Profondeur du décor, pour qu'une main puisse passer devant la photo. */
export const PROF = {d: {value: null as THREE.Texture | null}};
const TEX: Partial<Record<Nom, THREE.Texture>> = {}, IMG: Partial<Record<Nom, HTMLImageElement>> = {};
export const chargerPhotos = async () => { await Promise.all((Object.keys(FICHIERS) as Nom[]).map(async (n) => { const i = new Image(); i.src = FICHIERS[n]; await i.decode(); IMG[n] = i; })); };
const texture = (n: Nom) => (TEX[n] ??= (() => { const t = new THREE.Texture(IMG[n]); t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; })());
const VSH = 'varying vec2 u;varying float z;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);z=-p.z;gl_Position=projectionMatrix*p;}';
const DEV = `uniform sampler2D d;varying vec2 u;varying float z;float devant(){float q=texture2D(d,gl_FragCoord.xy/vec2(${W}.,${H}.)).x,l=9.6/(16.-q*15.4);return smoothstep(-.012,.004,l-z);}`;
export class Photo {
	g = new THREE.Group(); w: number; h: number; k: number; private o = {value: 1};
	/** h : hauteur dans la scène ; le point d'ancrage est le bas de la photo, au centre. */
	constructor(n: Nom, h: number) {
		const t = texture(n), i = IMG[n] as HTMLImageElement; this.k = h / i.height; this.h = h; this.w = i.width * this.k; const geo = new THREE.PlaneGeometry(this.w, h); geo.translate(0, h / 2, 0);
		const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({vertexShader: VSH, fragmentShader: `uniform sampler2D m;uniform float o;${DEV}void main(){gl_FragColor=texture2D(m,u)*o*devant();}`, uniforms: {m: {value: t}, o: this.o, d: PROF.d}, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, depthTest: false, toneMapped: false})); m.layers.set(1);
		// ombre seule : la photo assombrit le décor derrière elle, sans y être dessinée
		const s = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({map: t, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide})); s.castShadow = true; this.g.add(m, s); this.g.userData.photo = true;
	}
	opacite(o: number) { this.o.value = o; }
	/** Position d'un pixel de la photo dans le repère du groupe. */
	pixel(x: number, y: number): [number, number] { return [x * this.k - this.w / 2, this.h - y * this.k]; }
}
/** Trait jaune qui entoure une partie de la photo, puis s'efface. */
export const anneau = (p: Photo, x: number, y: number, rx: number, ry: number) => {
	const [cx, cy] = p.pixel(x, y), N = 140, pts = Array.from({length: N + 1}, (_, i) => { const a = 2.2 - (i / N) * 6.9, r = 1 + 0.035 * (i / N); return new THREE.Vector3(cx + Math.cos(a) * rx * p.k * r, cy + Math.sin(a) * ry * p.k * r, 0.01); });
	const m = new THREE.ShaderMaterial({vertexShader: VSH, fragmentShader: 'uniform float o;varying vec2 u;void main(){gl_FragColor=vec4(1.,.745,0.,1.)*o;}', uniforms: {o: {value: 1}}, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false}), g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 280, 0.0055, 8), o = new THREE.Mesh(g, m), n = (g.index as THREE.BufferAttribute).count; o.layers.set(1); o.renderOrder = 5; p.g.add(o);
	return {trace: (t: number, a: number, b: number) => { g.setDrawRange(0, Math.floor((n * at(t, a, 0.35, doux)) / 48) * 48); m.uniforms.o.value = 1 - clamp((t - b) / 0.15); o.visible = t > a; }};
};
/** Deux ondes jaunes qui partent de la photo quand l'aimant se colle. */
export const ondes = (p: Photo, x: number, y: number) => {
	const [cx, cy] = p.pixel(x, y), l = [0, 0.13].map((d) => { const u = {o: {value: 0}}, m = new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 96), new THREE.ShaderMaterial({vertexShader: VSH, fragmentShader: `uniform float o;${DEV}void main(){gl_FragColor=vec4(1.,.745,0.,1.)*o*devant();}`, uniforms: {o: u.o, d: PROF.d}, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false})); m.position.set(cx, cy, -0.02); m.layers.set(1); m.renderOrder = -1; p.g.add(m); return {d, u, m}; });
	return (t: number, a: number) => { for (const {d, u, m} of l) { const q = (t - a - d) / 0.55; m.visible = q > 0 && q < 1; const k = 1 - (1 - clamp(q)) ** 3; m.scale.setScalar(0.16 + 0.42 * k); u.o.value = 0.95 * (1 - clamp(q)) ** 1.3; } };
};
