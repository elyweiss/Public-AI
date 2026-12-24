/** Tête de l'avatar : crâne sculpté, cheveux bouclés avec dégradé, lunettes fines, visage peint et animé. */
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {TETE, teinte, type Corps} from './corps';

export type Expr = {oeil: number; rire: number; rx: number; ry: number; sg: [number, number, number]; sd: [number, number, number]; sourire: number; large: number; ouvre: number; bx: number; rond?: number};
// sourcils : [hauteur, inclinaison (+ triste, - fâché), courbure] ; sd = côté gauche de l'écran
export const EXPR: Record<string, Expr> = {
	pensif: {oeil: 1, rire: 0, rx: 0.05, ry: 0.05, sd: [0.05, -0.05, 0.05], sg: [0.0, 0.22, 0.03], sourire: -0.35, large: 0.12, ouvre: 0, bx: 0.03, rond: 0},
	reve: {oeil: 1.08, rire: 0, rx: -0.08, ry: 0.09, sd: [0.09, 0.12, 0.07], sg: [0.09, 0.12, 0.07], sourire: 0.5, large: 0.13, ouvre: 0, bx: 0, rond: 0},
	triste: {oeil: 0.88, rire: 0, rx: 0, ry: -0.05, sd: [0.0, 0.34, 0.035], sg: [0.0, 0.34, 0.035], sourire: -0.95, large: 0.16, ouvre: 0, bx: 0, rond: 0},
	soupir: {oeil: 0.12, rire: 0, rx: 0, ry: -0.05, sd: [-0.01, 0.4, 0.03], sg: [-0.01, 0.4, 0.03], sourire: -0.8, large: 0.12, ouvre: 0, bx: 0, rond: 0},
	fache: {oeil: 0.86, rire: 0, rx: 0, ry: 0, sd: [-0.075, -0.42, 0.01], sg: [-0.06, -0.42, 0.01], sourire: -0.8, large: 0.16, ouvre: 0, bx: 0, rond: 0},
	content: {oeil: 1, rire: 0, rx: 0, ry: 0, sd: [0.06, 0.06, 0.07], sg: [0.06, 0.06, 0.07], sourire: 1, large: 0.2, ouvre: 0, bx: 0, rond: 0},
	ravi: {oeil: 1, rire: 1, rx: 0, ry: 0, sd: [0.09, 0.08, 0.08], sg: [0.09, 0.08, 0.08], sourire: 1.1, large: 0.27, ouvre: 0.75, bx: 0, rond: 0},
	concentre: {oeil: 0.92, rire: 0, rx: 0, ry: -0.07, sd: [0.01, -0.08, 0.05], sg: [0.03, -0.04, 0.05], sourire: 0.8, large: 0.17, ouvre: 0, bx: 0, rond: 0},
};
Object.assign(EXPR, {
	severe: {...EXPR.fache, sd: [-0.05, -0.3, 0.015], sg: [-0.04, -0.3, 0.015], sourire: -0.45, large: 0.14},
	inquiet: {...EXPR.triste, oeil: 1.05, sourire: -0.3, large: 0.11, sd: [0.05, 0.28, 0.04], sg: [0.05, 0.28, 0.04]},
	choc: {...EXPR.triste, oeil: 1.4, ry: 0.03, sourire: -0.2, large: 0.13, ouvre: 0.75, rond: 0.8, sd: [0.17, 0.22, 0.06], sg: [0.17, 0.22, 0.06]},
	etonne: {...EXPR.triste, oeil: 1.5, ry: 0.03, sourire: 0, large: 0.15, ouvre: 1, rond: 1, sd: [0.21, 0.02, 0.09], sg: [0.21, 0.02, 0.09]},
	gene: {...EXPR.triste, oeil: 1.2, ry: 0.02, sourire: -0.15, large: 0.16, sd: [0.12, 0.16, 0.05], sg: [0.12, 0.16, 0.05]},
	neutre: {...EXPR.content, sourire: 0.25, large: 0.13, sd: [0.03, 0, 0.05], sg: [0.03, 0, 0.05]},
	furieux: {...EXPR.fache, oeil: 1.05, sd: [-0.09, -0.55, 0], sg: [-0.08, -0.55, 0], sourire: -0.9, large: 0.18},
});
export const melExpr = (a: Expr, b: Expr, p: number): Expr => { const m = (x: number, y: number) => x + (y - x) * p, m3 = (x: number[], y: number[]) => x.map((v, i) => m(v, y[i])) as [number, number, number]; return {oeil: m(a.oeil, b.oeil), rire: m(a.rire, b.rire), rx: m(a.rx, b.rx), ry: m(a.ry, b.ry), sg: m3(a.sg, b.sg), sd: m3(a.sd, b.sd), sourire: m(a.sourire, b.sourire), large: m(a.large, b.large), ouvre: m(a.ouvre, b.ouvre), bx: m(a.bx, b.bx), rond: m(a.rond ?? 0, b.rond ?? 0)}; };
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, G = (x: number, s: number) => Math.exp(-((x / s) ** 2));
const alea = (n: number) => { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/** Forme du crâne : a = longitude (0 devant), b = latitude. */
const crane = (a: number, b: number, v: THREE.Vector3, relief = true) => {
	const cb = Math.cos(b), x = Math.sin(a) * cb, y = Math.sin(b), z = Math.cos(a) * cb, bas = ss(0.05, 0.98, -y), av = Math.max(0, z);
	let X = x * (0.83 - 0.07 * bas + 0.06 * G(y + 0.55, 0.22) + 0.03 * G(y + 0.12, 0.25) * av), Y = y * (y < 0 ? 1.1 : 1.04), Z = z * (z > 0 ? 0.93 : 0.98 - 0.2 * ss(0.05, 0.85, -y)) + 0.1 * G(y + 0.84, 0.22) * (z > 0 ? 1 : 0);
	if (relief && z > 0) {
		const c = Math.abs(a), nez = ss(0.13, -0.17, b) * ss(-0.285, -0.2, b);
		Z += 0.165 * nez * G(a, 0.05 + 0.05 * nez) + 0.04 * G(c - 0.095, 0.045) * G(b + 0.205, 0.045); Y -= 0.02 * nez * G(a, 0.09);
		Z += -0.035 * G(c - 0.31, 0.15) * G(b + 0.01, 0.12) + 0.018 * G(c - 0.3, 0.25) * G(b - 0.19, 0.07) + 0.028 * G(a, 0.17) * G(b + 0.41, 0.075) - 0.016 * G(a, 0.2) * G(b + 0.56, 0.05);
	}
	return v.set(X, Y, Z).multiplyScalar(TETE);
};
/** 1 = cheveux longs (dessus de la tête), 0 = peau ou côtés rasés. */
const touffe = (a: number, b: number) => { const c = Math.abs(a), lim = c < 1 ? 0.56 - 0.04 * c + 0.03 * Math.sin(a * 13) : c < 1.9 ? 0.52 - 0.03 * ((c - 1) / 0.9) : 0.49 - 0.3 * ((c - 1.9) / 1.24); return ss(lim - 0.03, lim + 0.13, b); };
const NI = 220, NJ = 170, PAS = 10, R = 1.15, T = 1536;
const grille = (f: (a: number, b: number, v: THREE.Vector3) => void) => {
	const p = new Float32Array((NI + 1) * (NJ + 1) * 3), d = new Float32Array(p.length), ix: number[] = [], v = new THREE.Vector3();
	for (let j = 0; j <= NJ; j++) for (let i = 0; i <= NI; i++) {
		const s = (i / NI) * 2 - 1, a = Math.PI * (0.45 * s + 0.55 * s * s * s), b = (j / NJ - 0.5) * Math.PI, k = (j * (NI + 1) + i) * 3; f(a, b, v); v.toArray(p, k); d[k] = Math.sin(a) * Math.cos(b); d[k + 1] = Math.sin(b); d[k + 2] = Math.cos(a) * Math.cos(b);
		if (i < NI && j < NJ) { const o = k / 3; ix.push(o, o + 1, o + NI + 2, o, o + NI + 2, o + NI + 1); }
	}
	const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('dir', new THREE.BufferAttribute(d, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
};

export class Tete {
	groupe = new THREE.Group(); mesh: THREE.Mesh; private c = document.createElement('canvas'); private tex: THREE.CanvasTexture;
	constructor(peau: string, cheveux: string) {
		this.groupe.rotation.order = 'YXZ'; this.c.width = this.c.height = T; this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
		const g = grille((a, b, v) => crane(a, b, v)), d = g.attributes.dir, uv = new Float32Array(d.count * 2);
		for (let i = 0; i < d.count; i++) { const x = d.getX(i), y = d.getY(i), t = Math.min(R * 1.3, Math.acos(clamp(d.getZ(i), -1, 1))), l = Math.hypot(x, y) || 1; uv[i * 2] = 0.5 + ((x / l) * t) / R / 2; uv[i * 2 + 1] = 0.5 + ((y / l) * t) / R / 2; }
		g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(d.count * 3).fill(1), 3));
		const m = new THREE.MeshPhysicalMaterial({color: 0xffffff, map: this.tex, roughness: 0.52, vertexColors: true, specularIntensity: 0.45, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff9a70)});
		m.onBeforeCompile = (s) => {
			s.uniforms.c_peau = {value: new THREE.Color(peau)}; s.uniforms.c_chev = {value: new THREE.Color(cheveux)};
			s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 dir;varying vec3 vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD=dir;');
			s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
				varying vec3 vD;uniform vec3 c_peau,c_chev;float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float ga(float x,float s){return exp(-x*x/(s*s));}`)
				.replace('#include <map_fragment>', `vec3 n0=normalize(vD);float la=atan(n0.x,n0.z),lb=asin(clamp(n0.y,-1.,1.)),ca=abs(la);
				vec3 pc=c_peau;pc=mix(pc,pc*vec3(1.08,.74,.66),.42*ga(ca-.42,.24)*ga(lb+.2,.17)+.34*ga(la,.12)*ga(lb+.19,.09)+.2*ga(la,.5)*ga(lb+.85,.25));pc*=1.-.1*ga(ca-.3,.2)*ga(lb+.02,.12);
				float tempe=smoothstep(1.02,1.08,ca+.10*smoothstep(.5,.25,lb)),bas=mix(-.22,-.42,smoothstep(1.7,2.5,ca));float fade=tempe*smoothstep(bas,.5,lb);fade*=.86+.28*hs(floor(vec2(la*150.,lb*170.)));
				fade=max(fade,smoothstep(.5,.66,lb));pc=mix(pc,c_chev*.8,clamp(fade,0.,.96));
				vec4 vis=(abs(vMapUv.x-.5)<.499&&abs(vMapUv.y-.5)<.499&&n0.z>0.)?texture2D(map,vMapUv):vec4(0.);diffuseColor.rgb=mix(pc,vis.rgb/max(vis.a,.001),vis.a);`);
		};
		this.mesh = new THREE.Mesh(g, m); this.groupe.add(this.mesh);
		// cheveux : une masse sombre, puis des boucles en spirale
		const r = alea(77), v = new THREE.Vector3(), hc = new THREE.Color(cheveux);
		const ep = (a: number, b: number) => 0.1 + 0.07 * G(Math.abs(a), 0.9) * ss(0.4, 1.0, b);
		const masse = grille((a, b, w) => { crane(a, b, w, false); const k = touffe(a, b); w.multiplyScalar(k > 0.01 ? 1 + k * (ep(a, b) + 0.03 * Math.sin(a * 17 + b * 9) * Math.sin(b * 23 - a * 5)) : 0.95); });
		this.groupe.add(new THREE.Mesh(masse, new THREE.MeshStandardMaterial({color: hc.clone().multiplyScalar(0.45), roughness: 0.9})));
		class Spire extends THREE.Curve<THREE.Vector3> { constructor(private n: number, private h: number) { super(); } getPoint(t: number, o = new THREE.Vector3()) { const q = t * this.n * Math.PI * 2, e = 1 - 0.45 * t; return o.set(Math.cos(q) * e, (t - 0.25) * this.h, Math.sin(q) * e); } }
		const NB = 1300, pos: THREE.Matrix4[] = [], cols: THREE.Color[] = [], q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), n = new THREE.Vector3(), e1 = new THREE.Vector3();
		for (let i = 0; i < NB; i++) {
			const y = 1 - (i + 0.5) / NB * 1.0, a = ((i * 2.399963) % (Math.PI * 2)) - Math.PI, b = Math.asin(y), k = touffe(a, b); if (k < 0.12) continue;
			crane(a, b, v, false); n.copy(v).normalize(); const pro = r(); v.multiplyScalar(1 + k * ep(a, b) + 0.02 + 0.13 * pro * k + 0.05 * (1 - k));
			e1.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.7).add(n).normalize(); q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), e1); q2.setFromAxisAngle(e1, r() * 6.28); q.premultiply(q2);
			const t = 0.0165 + 0.009 * r(); pos.push(M.compose(v, q, new THREE.Vector3(t, t, t)).clone()); cols.push(hc.clone().lerp(new THREE.Color(0x7a4526), 0.42 * r() * r()).multiplyScalar(0.5 + 0.9 * pro));
		}
		const mc = new THREE.MeshPhysicalMaterial({color: 0xffffff, roughness: 0.62, specularIntensity: 0.35, specularColor: new THREE.Color(0xffc890)});
		[[1.6, 1.5], [2.3, 2.2]].forEach(([tours, h], z) => { const l = pos.map((_, i) => i).filter((i) => i % 2 === z), im = new THREE.InstancedMesh(new THREE.TubeGeometry(new Spire(tours, h), 26, 0.21, 5), mc, l.length); l.forEach((i, j) => { im.setMatrixAt(j, pos[i]); im.setColorAt(j, cols[i]); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; this.groupe.add(im); });
		// oreilles
		const mo = new THREE.MeshPhysicalMaterial({color: new THREE.Color(peau).multiply(new THREE.Color(1.0, 0.86, 0.8)), roughness: 0.55}), mi = new THREE.MeshStandardMaterial({color: new THREE.Color(peau).multiply(new THREE.Color(0.62, 0.42, 0.38)), roughness: 0.8});
		for (const s of [-1, 1]) {
			const o = new THREE.Group(); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0095, 12, 36), mo); rim.scale.set(0.82, 1.3, 1); const fond = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 18), mi); fond.scale.set(0.8, 1.25, 0.28); const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 18, 14), mo); lobe.position.set(0.006, -0.038, 0.001); const pli = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), mo); pli.scale.set(0.7, 1.5, 0.8); pli.position.set(0.014, -0.004, 0.004);
			o.add(rim, fond, lobe, pli); o.scale.x = s > 0 ? 1 : -1; const h = new THREE.Group(); h.add(o); h.position.set(s * 0.219, -0.022, -0.01); h.rotation.set(-0.12, s * (Math.PI / 2 - 0.42), 0, 'YXZ'); this.groupe.add(h);
		}
		// lunettes
		const met = new THREE.MeshStandardMaterial({color: 0x7d766d, roughness: 0.28, metalness: 0.9}), tubes: THREE.BufferGeometry[] = [], zl = (x: number) => 0.262 - 1.9 * x * x, tube = (p: THREE.Vector3[], ferme = false, e = 0.0023) => tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, ferme), p.length * 3, e, 8, ferme));
		for (const s of [-1, 1]) {
			const L = Array.from({length: 32}, (_, i) => { const t = (i / 32) * Math.PI * 2, c = Math.cos(t), y = Math.sin(t), f = (w: number) => Math.sign(w) * Math.abs(w) ** 0.8, x = s * (0.073 + 0.054 * f(c) * (y < 0 ? 0.94 : 1)); return new THREE.Vector3(x, -0.008 + 0.047 * f(y), zl(x) + 0.008 * y); }); tube(L, true);
			const sh = new THREE.Shape(L.map((p) => new THREE.Vector2(p.x, p.y))), lg = new THREE.ShapeGeometry(sh), lp = lg.attributes.position; for (let i = 0; i < lp.count; i++) lp.setZ(i, zl(lp.getX(i)) + 0.17 * (lp.getY(i) + 0.008)); lg.computeVertexNormals();
			const ve = new THREE.Mesh(lg, new THREE.MeshPhysicalMaterial({color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.04, depthWrite: false, side: THREE.DoubleSide})); ve.renderOrder = 3; this.groupe.add(ve);
			tube([new THREE.Vector3(s * 0.126, 0.012, zl(0.126)), new THREE.Vector3(s * 0.172, 0.016, 0.205), new THREE.Vector3(s * 0.215, 0.018, 0.1), new THREE.Vector3(s * 0.23, 0.02, 0.0), new THREE.Vector3(s * 0.222, -0.012, -0.045)]);
		}
		tube([new THREE.Vector3(-0.021, 0.004, zl(0.021)), new THREE.Vector3(-0.009, 0.014, 0.271), new THREE.Vector3(0.009, 0.014, 0.271), new THREE.Vector3(0.021, 0.004, zl(0.021))]);
		this.groupe.add(new THREE.Mesh(mergeGeometries(tubes), met));
		this.groupe.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh && !(x.material as THREE.Material).transparent) x.castShadow = x.receiveShadow = true; });
	}
	/** Ombre du corps et des mains sur le visage : calculée sur une grille large, puis lissée. */
	ombre(c: Corps) {
		const me = this.mesh; this.groupe.updateMatrix(); const M = this.groupe.matrix, p = me.geometry.attributes.position, no = me.geometry.attributes.normal, a = me.geometry.attributes.color, col = a.array as Float32Array, v = new THREE.Vector3(), n = new THREE.Vector3(), W = NI / PAS + 1, H = NJ / PAS + 1, g = new Float32Array(W * H);
		for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * PAS * (NI + 1) + i * PAS; v.fromBufferAttribute(p, k).applyMatrix4(M); n.fromBufferAttribute(no, k).applyQuaternion(this.groupe.quaternion); g[j * W + i] = c.ao(v.x, v.y, v.z, n.x, n.y, n.z, true, false); }
		for (let j = 0; j <= NJ; j++) for (let i = 0; i <= NI; i++) { const x = i / PAS, y = j / PAS, x0 = Math.min(W - 2, Math.floor(x)), y0 = Math.min(H - 2, Math.floor(y)), u = x - x0, w = y - y0, o = y0 * W + x0; teinte(col, (j * (NI + 1) + i) * 3, (g[o] * (1 - u) + g[o + 1] * u) * (1 - w) + (g[o + W] * (1 - u) + g[o + W + 1] * u) * w); }
		a.needsUpdate = true;
	}
	dessiner(e: Expr) {
		const g = this.c.getContext('2d') as CanvasRenderingContext2D, k = T / 2 / R, X = (x: number) => T / 2 + x * k, Y = (y: number) => T / 2 - y * k; g.clearRect(0, 0, T, T); g.lineCap = g.lineJoin = 'round';
		const LIGNE = '#24120c';
		for (const s of [-1, 1]) {
			const cx = s * 0.31, cy = -0.01, w = 0.136, o = Math.max(0, Math.min(1.5, e.oeil)) * (1 - e.rire), h = 0.07 * o, b = 0.052 * Math.min(1.15, o + 0.05), ext = s * w, P = (x: number, y: number): [number, number] => [X(cx + x), Y(cy + y)];
			if (o < 0.25) { const c = e.rire > 0.5 ? 0.075 : -0.035; g.strokeStyle = LIGNE; g.lineWidth = 0.022 * k; g.beginPath(); g.moveTo(...P(-ext, -0.012)); g.quadraticCurveTo(...P(0, c), ...P(ext, -0.012)); g.stroke(); }
			else {
				const oeil = new Path2D(); oeil.moveTo(...P(-ext * 0.96, -0.016)); oeil.bezierCurveTo(...P(-ext * 0.5, h * 1.28), ...P(ext * 0.55, h * 1.38), ...P(ext, 0.008)); oeil.bezierCurveTo(...P(ext * 0.6, -b * 1.25), ...P(-ext * 0.45, -b * 1.25), ...P(-ext * 0.96, -0.016)); oeil.closePath();
				g.save(); g.fillStyle = '#f3ece6'; g.fill(oeil); g.clip(oeil); const ix = cx + e.rx * 0.6, iy = cy + 0.006 + e.ry * 0.45, r = 0.061;
				const q = g.createRadialGradient(X(ix), Y(iy) + r * k * 0.35, 0, X(ix), Y(iy), r * k); q.addColorStop(0, '#7d4a26'); q.addColorStop(0.75, '#4a2814'); q.addColorStop(1, '#20100a'); g.fillStyle = q; g.beginPath(); g.arc(X(ix), Y(iy), r * k, 0, 7); g.fill();
				g.fillStyle = '#0c0605'; g.beginPath(); g.arc(X(ix), Y(iy), r * 0.5 * k, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(X(ix - 0.018), Y(iy + 0.02), 0.012 * k, 0, 7); g.fill(); g.globalAlpha = 0.5; g.beginPath(); g.arc(X(ix + 0.02), Y(iy - 0.02), 0.006 * k, 0, 7); g.fill(); g.globalAlpha = 1;
				g.strokeStyle = 'rgba(50,25,18,.4)'; g.lineWidth = 0.05 * k; g.beginPath(); g.moveTo(...P(-ext * 0.96, -0.0)); g.bezierCurveTo(...P(-ext * 0.5, h * 1.32), ...P(ext * 0.55, h * 1.42), ...P(ext, 0.02)); g.stroke(); g.restore();
				g.strokeStyle = LIGNE; g.lineWidth = 0.017 * k; g.beginPath(); g.moveTo(...P(-ext * 0.96, -0.016)); g.bezierCurveTo(...P(-ext * 0.5, h * 1.28), ...P(ext * 0.55, h * 1.38), ...P(ext * 1.06, 0.01)); g.stroke();
				g.strokeStyle = 'rgba(90,45,30,.55)'; g.lineWidth = 0.007 * k; g.beginPath(); g.moveTo(...P(-ext * 0.7, h * 0.8 + 0.02)); g.bezierCurveTo(...P(-ext * 0.35, h * 1.28 + 0.024), ...P(ext * 0.55, h * 1.38 + 0.022), ...P(ext * 1.05, h * 0.3 + 0.02)); g.stroke();
				g.strokeStyle = 'rgba(110,55,40,.5)'; g.lineWidth = 0.006 * k; g.beginPath(); g.moveTo(...P(ext, 0.004)); g.bezierCurveTo(...P(ext * 0.6, -b * 1.25), ...P(-ext * 0.45, -b * 1.25), ...P(-ext * 0.8, -0.022)); g.stroke();
			}
			// sourcil épais, effilé vers l'extérieur
			const [ht, inc, co] = s < 0 ? e.sd : e.sg, y0 = 0.15 + ht * 0.6, y1 = y0 + inc * 0.115, y2 = y0 - inc * 0.115 - 0.004, xi = s * 0.145, xo = s * 0.505, haut: [number, number][] = [], bas: [number, number][] = [];
			for (let i = 0; i <= 24; i++) { const p = i / 24, x = xi + (xo - xi) * p, y = y1 + (y2 - y1) * p + (co * 0.45 + 0.008) * 4 * p * (1 - p) + 0.018 * Math.sin(Math.PI * p ** 1.5), l = 0.029 * Math.min(1, 0.55 + p * 3) * (1 - 0.82 * p ** 2.4); haut.push([X(x), Y(y + l)]); bas.push([X(x), Y(y - l)]); }
			g.fillStyle = '#23130d'; g.beginPath(); [...haut, ...bas.reverse()].forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill();
			// narine
			g.fillStyle = 'rgba(70,28,20,.75)'; g.beginPath(); g.ellipse(X(s * 0.052), Y(-0.262), 0.024 * k, 0.011 * k, s * 0.35, 0, 7); g.fill();
		}
		// bouche : lèvres teintées, dents et langue quand elle s'ouvre
		const rond = e.rond ?? 0, w = (0.085 + e.large * 0.68) * (1 - 0.42 * rond), x = e.bx * 0.7, my = -0.415, c = e.sourire * w * 0.3, ou = 0.21 * e.ouvre * (0.75 + 0.35 * rond), yc = my + c, yh = my - c * 0.45 + ou * 0.22, yb = my - c * 0.75 - ou, l1 = 0.032, l2 = 0.046;
		const ext = new Path2D(); ext.moveTo(X(x - w), Y(yc)); ext.bezierCurveTo(X(x - w * 0.55), Y(yh + l1 * 0.8), X(x - w * 0.22), Y(yh + l1 * 1.35), X(x), Y(yh + l1 * 0.85)); ext.bezierCurveTo(X(x + w * 0.22), Y(yh + l1 * 1.35), X(x + w * 0.55), Y(yh + l1 * 0.8), X(x + w), Y(yc)); ext.bezierCurveTo(X(x + w * 0.6), Y(yb - l2 * 1.25), X(x - w * 0.6), Y(yb - l2 * 1.25), X(x - w), Y(yc)); ext.closePath();
		g.fillStyle = '#b06a58'; g.fill(ext); g.save(); g.clip(ext); g.fillStyle = 'rgba(120,48,44,.45)'; g.fillRect(X(x - w), Y(yh + 0.08), 2 * w * k, 0.08 * k); g.restore();
		if (e.ouvre > 0.05) {
			const i = new Path2D(), v = w * 0.9; i.moveTo(X(x - v), Y(yc)); i.bezierCurveTo(X(x - v * 0.5), Y(yh + 0.004), X(x + v * 0.5), Y(yh + 0.004), X(x + v), Y(yc)); i.bezierCurveTo(X(x + v * 0.7), Y(yb - 0.012), X(x - v * 0.7), Y(yb - 0.012), X(x - v), Y(yc)); i.closePath();
			g.fillStyle = '#3a100f'; g.fill(i); g.save(); g.clip(i); g.fillStyle = '#cf5f5a'; g.beginPath(); g.ellipse(X(x), Y(yb), v * 0.6 * k, ou * 0.45 * k, 0, 0, 7); g.fill(); g.fillStyle = '#fbf6f0'; g.beginPath(); g.ellipse(X(x), Y(yh + 0.028), v * 0.86 * k, (0.042 + ou * 0.14) * k, 0, 0, 7); g.fill(); g.restore();
		} else { g.strokeStyle = '#5a2320'; g.lineWidth = 0.011 * k; g.beginPath(); g.moveTo(X(x - w * 1.03), Y(yc)); g.quadraticCurveTo(X(x), Y(my - c * 1.0), X(x + w * 1.03), Y(yc)); g.stroke(); }
		this.tex.needsUpdate = true;
	}
}
