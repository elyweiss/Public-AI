/** Le public : des femmes assises en melhfa, personnages originaux, qui tapent des mains sur les temps. */
import * as THREE from 'three';
import {Corps, Peau, nor, sm, sub, type V} from './tenue/corps';
import {EXPR, Tete} from './tenue/visage';
import {mesure} from './tenue/mouvement';
const cap = (x: number, y: number, z: number, a: V, b: V, r0: number, r1: number) => { const d = sub(b, a), px = x - a[0], py = y - a[1], pz = z - a[2], h = Math.max(0, Math.min(1, (px * d[0] + py * d[1] + pz * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2))); return Math.hypot(px - h * d[0], py - h * d[1], pz - h * d[2]) - r0 - (r1 - r0) * h; };
const ell = (x: number, y: number, z: number, a: number, b: number, c: number) => { const k = Math.hypot(x / a, y / b, z / c); return (k - 1) * Math.min(a, b, c); };
/** Donne à une forme fixe ce que le maillage attend. o[0] : 1 = tissu, -1 = peau. */
const forme = (f: (x: number, y: number, z: number) => number, tissu: (x: number, y: number, z: number) => number, sol = -9) => ({f, ao: (x: number, y: number, z: number, a: number, b: number, c: number) => { let o = 0, w = 1; for (const h of [0.03, 0.08, 0.17]) { o += w * Math.max(0, Math.min(1, (h - Math.min(f(x + a * h, y + b * h, z + c * h), y + b * h - sol)) / h)); w *= 0.8; } return Math.max(0.1, 1 - o / 2.2); }, zone: (o: Float32Array, i: number, x: number, y: number, z: number, b: Float32Array, n: number, l: Float32Array) => { o[i] = tissu(x, y, z); o[i + 1] = o[i + 2] = o[i + 3] = -1; b[n] = 0; l[i] = x; l[i + 1] = y; l[i + 2] = z; l[i + 3] = 1; }}) as unknown as Corps;
const mailler = (c: Corps, a: V, b: V, pas: number) => { const p = new Peau(); p.maj(c, a, b, pas); const g = p.geo, n = g.drawRange.count, ix = g.index as THREE.BufferAttribute; let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, ix.getX(i)); const r = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color', 'zone']) { const t = g.attributes[k]; r.setAttribute(k, new THREE.BufferAttribute((t.array as Float32Array).slice(0, (m + 1) * t.itemSize), t.itemSize)); } r.setIndex(new THREE.BufferAttribute((ix.array as Uint32Array).slice(0, n), 1)); return r; };
const TY = 0.99, corps = () => mailler(forme((x, y, z) => {
	const av = z > 0 ? 1 : 0, pli = 0.007 * Math.sin((x * 1.1 + y * 0.9 + 0.25 * Math.sin(y * 7)) * 46) + 0.006 * Math.sin((x * 0.6 - y * 1.2) * 33 + z * 20), ax = Math.abs(x);
	let d = sm(cap(x, y, z, [0, 0.2, -0.02], [0, 0.6, 0], 0.215, 0.165), cap(ax, y, z, [0, 0.66, -0.01], [0.13, 0.65, -0.01], 0.1, 0.09), 0.14);
	d = sm(d, cap(ax, y, z, [0.12, 0.13, -0.06], [0.4, 0.13, 0.2], 0.15, 0.11), 0.16); d = sm(d, cap(ax, y * 1.15, z, [0.4, 0.12, 0.2], [0.06, 0.1, 0.36], 0.11, 0.09), 0.1);
	d = sm(d, cap(ax, y, z, [0.18, 0.64, 0], [0.26, 0.43, 0.13], 0.088, 0.08), 0.07) - pli * Math.min(1, Math.max(0, (0.85 - y) * 6));
	// voile : il couvre la tête et tombe sur les épaules, le visage reste ouvert
	const h = ell(x, y - TY - 0.015, z + 0.018, 0.213, 0.262, 0.232), chute = cap(x, y, z, [0, 0.9, -0.05], [0, 0.67, -0.02], 0.15, 0.225), v = sm(h, chute, 0.09) - 0.005 * Math.sin(y * 50 + ax * 34 + 3 * Math.sin(x * 9)), o = (Math.hypot(x / 0.137, (y - TY + 0.012) / 0.178) - 1) * 0.14, trou = av ? -o : 1;
	return sm(d, Math.max(v, z > -0.02 && y > 0.78 ? trou : -1, -(v + 0.03)), 0.03);
}, () => 1, 0), [-0.6, -0.02, -0.36], [0.6, 1.32, 0.56], 0.021);
const avantBras = (s: number) => mailler(forme((x, y, z) => { // le long de z depuis le coude ; la paume regarde vers -s x
	x *= s; let d = Math.max(cap(x, y, z, [0, 0, 0], [0, 0, 0.21], 0.078, 0.066) - 0.004 * Math.sin(z * 60 + y * 30), z - 0.215); d = Math.min(d, sm(cap(x, y, z, [0, 0, 0.12], [0, 0, 0.27], 0.036, 0.029), cap(x, y * 0.55, z, [0, 0, 0.29], [0, 0, 0.335], 0.024, 0.023), 0.03));
	for (let i = 0; i < 4; i++) { const h = (i - 1.5) * 0.0195; d = sm(d, cap(x, y, z, [0, h, 0.33], [-0.004, h * 1.15, 0.405 - Math.abs(i - 1.8) * 0.009], 0.0112, 0.0092), 0.006); } return sm(d, cap(x, y, z, [-0.006, 0.03, 0.29], [-0.012, 0.068, 0.33], 0.013, 0.0105), 0.014);
}, (x, _y, z) => (z < 0.216 && Math.hypot(x) > 0.045 ? 1 : z < 0.2 ? 1 : -1)), [-0.11, -0.11, -0.1], [0.11, 0.11, 0.44], 0.0072);

export type Femme = {voile: string; motif: string; peau: string; x: number; z: number; decale: number; expr: string};
const VOILES = [['#b3202c', '#7d1220'], ['#1f8f8a', '#5fc4b4'], ['#d8a536', '#f3e2a6'], ['#7a3f8c', '#d79ad0'], ['#8a4a26', '#c98a4e'], ['#2f5f9e', '#9cc3e8'], ['#c4567c', '#f0b6c6']], PEAUX = ['#6e4632', '#815540', '#5c3a2a', '#8a5f49', '#6b4431', '#77503b', '#643f2d'];
/** De 1 à 7 personnes en demi-cercle derrière le danseur. */
const placer = (n: number, voiles: string | null): Femme[] => Array.from({length: n}, (_, i) => {
	const u = n === 1 ? -0.55 : (i / (n - 1)) * 2 - 1, a = u * (n > 5 ? 0.92 : 0.74), r = n > 5 ? 2.3 : 1.95, c = new THREE.Color(voiles ?? VOILES[i % 7][0]); if (voiles) c.offsetHSL((i % 3 - 1) * 0.02, 0, (i % 4 - 1.5) * 0.045);
	return {voile: '#' + c.getHexString(), motif: voiles ? '#' + c.clone().lerp(new THREE.Color(0xffffff), 0.45).getHexString() : VOILES[i % 7][1], peau: PEAUX[i % 7], x: Math.sin(a) * r * 1.05, z: -Math.cos(a) * r - 0.12 * (i % 2), decale: [0, 0.03, -0.02, 0.02, -0.03, 0.01, -0.01][i % 7], expr: i % 2 ? 'ravi' : 'content'};
});
export class Public {
	groupe = new THREE.Group(); private l: {f: Femme; g: THREE.Group; t: Tete; b: THREE.Mesh[]}[] = [];
	constructor(nombre = 5, private tape = true, voiles: string | null = null) {
		if (!nombre) return;
		const gc = corps(), gb = [avantBras(-1), avantBras(1)];
		for (const f of placer(nombre, voiles)) {
			const m = new THREE.MeshStandardMaterial({color: 0xffffff, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide}); m.onBeforeCompile = (s) => {
				Object.assign(s.uniforms, {cv: {value: new THREE.Color(f.voile)}, cm: {value: new THREE.Color(f.motif)}, cp: {value: new THREE.Color(f.peau)}}); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 zone;varying float vT;varying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=zone.x;vO=position;');
				s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT;varying vec3 vO;uniform vec3 cv,cm,cp;').replace('#include <color_fragment>', '#include <color_fragment>\n{vec2 u=vec2(vO.x+vO.z*.7,vO.y-vO.z*.4)*17.;vec2 i=floor(u),q=fract(u)-.5;float a=length(q+.12*sin(i.yx*3.7)),mo=smoothstep(.3,.24,a)-.7*smoothstep(.2,.15,a);diffuseColor.rgb*=mix(cp,mix(cv,cm,mo*.75),step(0.,vT));}');
			};
			const g = new THREE.Group(), c = new THREE.Mesh(gc, m), t = new Tete(f.peau, 'public'), b = gb.map((x) => new THREE.Mesh(x, m)); g.add(c, t.groupe, ...b); t.groupe.scale.setScalar(0.72); g.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.position.set(f.x, 0, f.z); g.rotation.y = Math.atan2(-f.x, -f.z); t.dessiner({...EXPR[f.expr], oeil: 0.8}); this.groupe.add(g); this.l.push({f, g, t, b});
		}
	}
	maj(t: number) {
		for (const {f, t: tete, b} of this.l) {
			const m = mesure(t + f.decale), x = m - Math.floor(m), o = this.tape ? 0.004 + 0.105 * Math.sin(Math.PI * x) ** 0.75 : 0.004, h = 0.012 * Math.cos(m * Math.PI * 2);
			tete.groupe.position.set(0.012 * Math.cos(m * Math.PI + f.x), TY + 0.35 * h, 0.012); tete.groupe.rotation.set(0.04 - h * 2, 0.08 * Math.sin(m * 0.4 + f.x * 3), 0.05 * Math.cos(m * Math.PI + f.x), 'YXZ');
			b.forEach((e, i) => { const s = i ? 1 : -1, C: V = [s * 0.255, 0.44 + h * 0.5, 0.13], M: V = [s * (0.013 + o), 0.63 + 0.02 * Math.sin(Math.PI * x) + h - (this.tape ? 0 : 0.14), 0.37], z = nor(sub(M, C)), Z = new THREE.Vector3(...z), H = new THREE.Vector3(0, 1, 0).addScaledVector(Z, -z[1]).normalize(); e.matrixAutoUpdate = false; e.matrix.makeBasis(new THREE.Vector3().crossVectors(H, Z), H, Z).setPosition(...C); });
		}
	}
}
