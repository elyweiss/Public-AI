import React from 'react';
import {continueRender, delayRender, staticFile, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import {C, E, H, W, at, clamp, lerp, pxY, useT} from './base';
import {HP, LONG, PAS, SO, XP, XU, boules, estNuit, indexe, poseA, poseCam, poseCamN} from './scene';
import {PAN, STU, type Donnees, type Plan} from './types';

// ---------- outils
const toile = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d') as CanvasRenderingContext2D); const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; };
const police = (g: CanvasRenderingContext2D, p: number, s: number, esp = -0.04) => { g.font = `${p} ${s}px 'Inter Variable'`; (g as unknown as {letterSpacing: string}).letterSpacing = `${esp * s}px`; };
/** Écrit en réduisant la taille jusqu'à tenir dans la largeur. */
const ajuste = (g: CanvasRenderingContext2D, s: string, poids: number, taille: number, large: number) => { let k = taille; do { police(g, poids, k); k *= 0.94; } while (g.measureText(s).width > large && k > 12); };
const couper = (g: CanvasRenderingContext2D, s: string, large: number) => { const l: string[] = []; let c = ''; for (const m of s.split(' ')) { const e = c ? c + ' ' + m : m; if (c && g.measureText(e).width > large) { l.push(c); c = m; } else c = e; } l.push(c); return l; };
const hasard = (n: number) => { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const vers = (h: string, autre: string, p: number) => '#' + new THREE.Color(h).convertLinearToSRGB().lerp(new THREE.Color(autre).convertLinearToSRGB(), p).convertSRGBToLinear().getHexString();
const studio = (r: THREE.WebGLRenderer, sombre: boolean, ca: string, cb: string) => {
	const s = new THREE.Scene(); s.background = new THREE.Color(sombre ? 0x05050a : 0x9a9aa2);
	const b = (x: number, y: number, z: number, w: number, h: number, c: string | number, i: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide})); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
	if (sombre) { b(0, 9, -4, 14, 3, 0xffffff, 4); b(-9, 3, 4, 2, 8, ca, 5); b(9, 3, 4, 2, 8, cb, 6); b(0, 6, 9, 5, 1, 0xffffff, 3); }
	else { b(0, 10, 2, 12, 12, 0xffffff, 3.2); b(-10, 4, 5, 4, 10, 0xffffff, 4.5); b(10, 3, 3, 3, 10, 0xffffff, 2.6); b(0, 1, 12, 14, 5, 0xffffff, 0.9); b(0, -8, 0, 30, 30, 0xffffff, 0.8); }
	return new THREE.PMREMGenerator(r).fromScene(s, 0.03).texture;
};
type Mot3D = {g: THREE.Group; l: THREE.Mesh[]; m: THREE.MeshPhysicalMaterial; x: number[]; w: number};
type Vue = {scene: 'jour' | 'nuit'; g: THREE.Group; maj: (t: number) => void};

const construire = (d: Donnees, billes: Record<string, Int16Array>) => {
	const [ca, cb] = d.couleurs, coul = {a: ca, b: cb};
	const r = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true});
	r.setPixelRatio(1); r.setSize(W, H); r.toneMapping = THREE.NeutralToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
	const envJ = studio(r, false, ca, cb), envN = studio(r, true, ca, cb);
	const jour = new THREE.Scene(), nuit = new THREE.Scene();
	const phys = (color: string | number, o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, envMap: envJ, envMapIntensity: 0.8, ...o});
	const cc = new THREE.Color(), blanc = new THREE.Color(0xffffff), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), EU = new THREE.Euler();

	// ---------- studio
	const sol = new THREE.DirectionalLight(0xffffff, 1.9); sol.position.set(-5, 13, 9); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.radius = 7; sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.03;
	Object.assign(sol.shadow.camera, {left: -6, right: 6, top: 8, bottom: -6, near: 1, far: 34}); jour.add(sol);
	const terre = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({opacity: 0.2, color: 0x14142a})); terre.rotation.x = -Math.PI / 2; terre.receiveShadow = true; jour.add(terre);
	const flou = toile(256, 256, (g) => { const q = g.createRadialGradient(128, 128, 0, 128, 128, 128); q.addColorStop(0, 'rgba(20,20,45,.55)'); q.addColorStop(0.5, 'rgba(20,20,45,.22)'); q.addColorStop(1, 'rgba(20,20,45,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
	const ombres = [XP, XU].map((x) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.4), new THREE.MeshBasicMaterial({map: flou, transparent: true, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.004, 0); jour.add(m); return m; });
	const socles = [XP, XU].map((x) => { const m = new THREE.Mesh(new RoundedBoxGeometry(2.52, SO, 2.4, 6, 0.1), phys(0xffffff, {roughness: 0.42, envMapIntensity: 0.95})); m.castShadow = m.receiveShadow = true; m.position.x = x; jour.add(m); return m; });

	const mot3D = (k: 0 | 1): Mot3D => {
		const q = d.glyphes.mots[k], u = d.glyphes.u, g = new THREE.Group(), m = phys(0xffffff, {roughness: 0.28, clearcoatRoughness: 0.08});
		const l = q.l.map((c) => {
			const p = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${c.d}"/></svg>`);
			const geo = new THREE.ExtrudeGeometry(p.paths.flatMap((z) => z.toShapes()), {depth: 0.24 * u, bevelEnabled: true, bevelThickness: 0.03 * u, bevelSize: 0.012 * u, bevelSegments: 5, curveSegments: 14});
			geo.scale(1 / u, 1 / u, 1 / u); geo.computeBoundingBox(); const b = geo.boundingBox as THREE.Box3, cx = (b.min.x + b.max.x) / 2; geo.translate(-cx, 0, -0.12);
			const me = new THREE.Mesh(geo, m); me.castShadow = true; me.userData.x = c.x + cx - q.w / 2; g.add(me); return me;
		});
		jour.add(g); return {g, l, m, x: l.map((z) => z.userData.x), w: q.w};
	};
	const noms = [mot3D(0), mot3D(1)];
	type Entree = (i: number) => [number, number, number, number];
	const poserMot = (k: 0 | 1, x: number, y: number, z: number, s: number, p: number, ry: number, e: Entree) => {
		const m = noms[k]; m.g.visible = true; m.g.position.set(x, y, z); m.g.scale.setScalar(s); m.g.rotation.y = ry;
		m.m.envMapIntensity = lerp(1.15, 0.85, p); m.m.color.copy(blanc).lerp(cc.set(d.couleurs[k]), p);
		m.l.forEach((l, i) => { const [ex, ey, ez, er] = e(i); l.position.set(m.x[i] + ex, ey, ez); l.rotation.y = er; });
	};
	const fixe: Entree = () => [0, 0, 0, 0];
	/** Place des noms sur les panneaux : taille limitée par la largeur de l'écran. */
	const surPanneau = (t: number, k: 0 | 1) => { const q = poseA(d, t), y = k ? q.yb : q.ya, s = Math.min(k ? q.sb : q.sa, 5.4 / noms[k].w); return {y: pxY(y) - 0.36 * s, s}; };

	// ---------- scènes du studio
	const gp = new RoundedBoxGeometry(2.0, HP - 0.05, 1.35, 5, 0.09);
	const verre = new THREE.MeshPhysicalMaterial({color: 0xffffff, roughness: 0.04, envMap: envJ, envMapIntensity: 1.25, transparent: true, depthWrite: false, side: THREE.DoubleSide});
	verre.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
		float nv=abs(dot(normalize(vViewPosition),normal)); float fr=pow(1.-nv,2.6); vec3 sp=reflectedLight.indirectSpecular+reflectedLight.directSpecular; float ls=dot(sp,vec3(.33));
		gl_FragColor=vec4(mix(vec3(.80,.84,.93),vec3(1.),clamp(ls*2.2,0.,1.)), clamp(.05+fr*.62+smoothstep(.05,.35,ls)*.5,0.,.92));`); };
	const nuancer = (h: string, n: number, inst: THREE.InstancedMesh, de: number, alea: () => number) => { const q = {h: 0, s: 0, l: 0}; for (let i = 0; i < n; i++) { cc.set(h).getHSL(q); cc.setHSL(q.h + (alea() - 0.4) * 0.012, q.s, clamp(q.l + (alea() - 0.45) * 0.13)); inst.setColorAt(de + i, cc); } };

	const tours = (p: Plan, suivi: boolean): Vue => {
		const g = new THREE.Group(), cotes = p.cotes as NonNullable<Plan['cotes']>;
		const piles = cotes.map((c, k) => {
			const face = toile(1000, 185, (x) => { x.fillStyle = '#fff'; x.textBaseline = 'middle'; ajuste(x, p.plaque as string, 700, 118, p.periode ? 480 : 860); x.fillText(p.plaque as string, 60, 98); if (p.periode) { x.globalAlpha = 0.75; ajuste(x, p.periode, 500, 66, 380); x.textAlign = 'right'; x.fillText(p.periode, 940, 98); } });
			const mat = phys(d.couleurs[k], {roughness: 0.35}), fm = new THREE.MeshBasicMaterial({map: face, transparent: true, toneMapped: false});
			return Array.from({length: c.n}, (_, i) => {
				const part = i === c.n - 1 ? (c.part as number) : 1, q = new THREE.Group(), m = new THREE.Mesh(gp, mat); m.castShadow = m.receiveShadow = true; m.scale.y = part; q.add(m);
				if (part > 0.72) { const f = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.37), fm); f.position.z = 0.682; f.scale.y = part; q.add(f); }
				g.add(q); return {q, y: i * HP + (HP * part) / 2, t: c.t + i * (p.pas as number), n: i + 2 + k * 3};
			});
		});
		jour.add(g);
		return {scene: 'jour', g, maj: (t) => {
			const ec = suivi ? at(t, p.b, 0.4, E.part) : 0;
			piles.forEach((pile, k) => pile.forEach(({q, y, t: t0, n}) => {
				const v = clamp((t - t0 + 0.34) / 0.34), ap = t - t0; q.visible = v > 0 && ec < 1;
				const reb = ap > 0 ? Math.exp(-ap * 9) * Math.sin(ap * 26) * 0.06 : 0, x = k ? XU : XP;
				q.position.set(x + Math.sin(n * 3.1) * 0.045 + (k ? 1 : -1) * (1 - v) * 5.2, (y + (1 - v * v) * 0.3 + reb) * (1 - ec) + SO, 0);
				q.rotation.set((1 - v) * 0.5, Math.sin(n * 2.3) * 0.05 + (1 - v) * 0.9, (1 - v) * (n % 2 ? 0.35 : -0.35)); q.scale.set(1, Math.max(0.001, 1 - ec), 1);
			}));
		}};
	};
	const tubes = (p: Plan, suivi: boolean): Vue => {
		const g = new THREE.Group(), B = billes[p.fichier as string], IMG = p.images as number, NB = B.length / 3 / IMG, na = p.na as number;
		const vs = [XP, XU].map((x) => {
			const c = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 1, 72, 1, true), verre); c.renderOrder = 5; c.position.x = x;
			const b = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.035, 12, 90), phys(0xffffff, {roughness: 0.1})); b.rotation.x = Math.PI / 2; b.position.x = x; b.castShadow = true;
			const f = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.14, 0.1, 72), phys(0xffffff, {roughness: 0.25})); f.position.set(x, SO + 0.05, 0); f.castShadow = f.receiveShadow = true;
			g.add(c, b, f); return {c, b, f};
		});
		const gros = (p.r as number) > 0.25;
		const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(p.r, gros ? 48 : 26, gros ? 32 : 18), phys(0xffffff, {roughness: 0.22}), NB); inst.castShadow = inst.receiveShadow = true; inst.frustumCulled = false; g.add(inst);
		const al = hasard(11); nuancer(ca, na, inst, 0, al); nuancer(cb, NB - na, inst, na, al);
		const ne = Array.from({length: NB}, (_, i) => { let f = 0; while (f < IMG - 1 && B[(f * NB + i) * 3 + 1] > 20000) f++; return f; });
		jour.add(g);
		return {scene: 'jour', g, maj: (t) => {
			const ec = suivi ? 1 - at(t, p.b, 0.4, E.part) : 1, h = 4.9 * at(t, p.sw + 0.1, 0.7) * ec;
			vs.forEach(({c, b, f}) => { c.scale.y = Math.max(0.001, h); c.position.y = SO + 0.05 + h / 2; b.position.y = SO + 0.05 + h; f.scale.setScalar(Math.max(0.01, at(t, p.sw + 0.05, 0.4) * ec)); });
			const f = Math.min(IMG - 1.001, (t - (p.t0 as number)) * 60); inst.visible = f > 0 && ec > 0.02; if (!inst.visible) return;
			const a = Math.floor(f), u = f - a, o = a * NB * 3, n = o + NB * 3;
			for (let i = 0; i < NB; i++) { const j = i * 3; P.set(lerp(B[o + j], B[n + j], u) / 1000, B[n + j + 1] > 20000 ? 60 : (lerp(B[o + j + 1], B[n + j + 1], u) / 1000) * ec + 0.1 + SO, lerp(B[o + j + 2], B[n + j + 2], u) / 1000); S.setScalar(clamp((f - ne[i]) / 7) * ec); M.compose(P, Q.identity(), S); inst.setMatrixAt(i, M); }
			inst.instanceMatrix.needsUpdate = true;
		}};
	};
	const carte = (p: Plan): Vue => {
		const g = new THREE.Group(), c = coul[p.qui as 'a' | 'b'], n = p.eventail ? 4 : 1, y0 = pxY(p.valeur ? 880 : 960);
		const cs = Array.from({length: n}, (_, i) => {
			const q = new THREE.Group(), b = new THREE.Mesh(new RoundedBoxGeometry(4.5, 2.9, 0.1, 6, 0.05), phys(i ? vers(c, '#ffffff', 0.85) : 0xffffff, {roughness: 0.4})); b.castShadow = b.receiveShadow = true;
			const tx = toile(1350, 870, (x) => {
				x.fillStyle = C.encre; x.textBaseline = 'alphabetic';
				let s = 150; let l: string[]; do { police(x, 700, s); l = couper(x, p.texte as string, 1170); s *= 0.94; } while (l.length > 3 || l.some((z) => x.measureText(z).width > 1170)); if (i) { police(x, 700, 74); l = [p.texte as string]; }
				const hl = i ? 80 : s * 1.12; l.forEach((z, j) => x.fillText(z, 84, (i ? 126 : 90 + s) + j * hl));
				if (p.eventail) { ajuste(x, `${p.cycle} ${i + 1}`, 600, 52, 300); x.fillStyle = C.doux; x.textAlign = 'right'; x.fillText(`${p.cycle} ${i + 1}`, 1266, i ? 122 : 786 - 90); x.textAlign = 'left'; }
				x.fillStyle = c; ajuste(x, p.nom as string, 700, 64, 760); x.fillText(p.nom as string, 84, 786);
				for (let k = 0; k < 3; k++) { x.beginPath(); x.arc(1066 + k * 78, 766, 46, 0, 7); x.globalAlpha = 0.35 + 0.3 * k; x.fill(); } x.globalAlpha = 1;
			});
			const f = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 2.9), new THREE.MeshBasicMaterial({map: tx, transparent: true, toneMapped: false, depthWrite: false})); f.position.z = 0.054;
			const dos = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 0.5), new THREE.MeshBasicMaterial({color: c, toneMapped: false})); dos.position.set(0, 0.6, -0.054); dos.rotation.y = Math.PI;
			q.add(b, f, dos); g.add(q); return q;
		});
		jour.add(g);
		return {scene: 'jour', g, maj: (t) => cs.forEach((q, i) => {
			const v = at(t, p.t as number, 1.0), ev = p.eventail ? at(t, p.eventail + i * 0.07, 0.65) : 0;
			q.position.set(0, y0 + lerp(0, 0.62 * i - 0.55, ev) - (1 - v) * 2, -0.25 * i - 0.02);
			q.rotation.set(-0.16 + Math.sin(t * 1.3) * 0.05, (1 - v) * -Math.PI * 2 + Math.sin(t * 1.1) * 0.16, lerp(0.04, 0.05 + 0.02 * (3 - i), ev) + (1 - v) * 0.8);
			q.scale.setScalar(lerp(0.12, 1, v) * lerp(1, 0.86 - 0.035 * i, ev)); q.visible = !i || ev > 0;
		})};
	};

	// ---------- nuit : deux pistes
	nuit.fog = new THREE.Fog(C.nuit, 26, 92);
	const halo = toile(256, 256, (g) => { const q = g.createRadialGradient(128, 128, 0, 128, 128, 128); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.22, 'rgba(255,255,255,.42)'); q.addColorStop(0.55, 'rgba(255,255,255,.1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
	const lueur = (c: string, o = 1) => new THREE.MeshBasicMaterial({map: halo, color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false});
	const clairs = [vers(ca, '#ffffff', 0.08), vers(cb, '#ffffff', 0.2)];
	const sg = new THREE.Mesh(new THREE.PlaneGeometry(80, 220), new THREE.ShaderMaterial({transparent: true, uniforms: {zc: {value: 0}}, vertexShader: 'varying vec3 p; void main(){p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: `uniform float zc; varying vec3 p; float g(float v,float s){float f=abs(fract(v/s-.5)-.5)*s; float w=fwidth(v); return 1.-smoothstep(w*.6,w*1.6,f);}
		void main(){ float d=length(vec2(p.x*1.4,p.z-zc)); float a=max(g(p.x,1.05),g(p.z,1.4))*.30*exp(-d*.055); gl_FragColor=vec4(vec3(.55,.56,.95),a);}`})); sg.rotation.x = -Math.PI / 2; sg.position.set(0, -0.01, -70); nuit.add(sg);
	const clef = new THREE.DirectionalLight(0xffffff, 1.6); clef.position.set(2, 8, 10); nuit.add(clef);
	const plat = (w: number, h: number, m: THREE.Material) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.rotation.x = -Math.PI / 2; return q; };
	const voie = (g: THREE.Object3D, x: number, c: string, z0: number, z1: number) => { const L = z0 - z1, zc = (z0 + z1) / 2; const m = plat(1.62, L, new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: 0.16, toneMapped: false})); m.position.set(x, 0, zc); g.add(m); for (const s of [-0.81, 0.81]) { const l = plat(0.045, L, new THREE.MeshBasicMaterial({color: c, toneMapped: false})); l.position.set(x + s, 0.01, zc); g.add(l); } };
	const boule = (g: THREE.Object3D, k: 0 | 1) => {
		const c = clairs[k], n = d.noms[k].toUpperCase(), rep = n.length <= 8 ? 3 : 2;
		const tx = toile(1024, 512, (x) => { x.fillStyle = c; x.fillRect(0, 0, 1024, 512); x.fillStyle = 'rgba(255,255,255,.95)'; x.fillRect(0, 100, 1024, 26); x.fillRect(0, 386, 1024, 26); ajuste(x, n, 800, 150, 1024 / rep - 50); x.textAlign = 'center'; x.textBaseline = 'middle'; for (let j = 0; j < rep; j++) x.fillText(n, (j + 0.5) * (1024 / rep), 262); });
		const mat = new THREE.MeshPhysicalMaterial({map: tx, roughness: 0.25, clearcoat: 1, envMap: envN, envMapIntensity: 1.1, emissive: c, emissiveIntensity: 0.28, fog: false});
		const m = new THREE.Mesh(new THREE.SphereGeometry(0.72, 64, 48), mat), s = plat(4.4, 4.4, lueur(c, 0.6)); g.add(m, s);
		return {mat, s, m, poser: (z: number, eclat = 1) => { m.position.set(k ? 1.1 : -1.1, 0.72, z); m.rotation.set(z / 0.72 + 0.1, 0, 0); s.position.set(k ? 1.1 : -1.1, 0.03, z); mat.emissiveIntensity = 0.28 * eclat; mat.color.setScalar(lerp(0.32, 1, eclat)); mat.envMapIntensity = lerp(0.3, 1.1, eclat); (s.material as THREE.MeshBasicMaterial).opacity = 0.6 * eclat; }};
	};
	const HS = 420, al2 = hasard(77), de = Array.from({length: HS * 3}, () => ({x: (al2() - 0.5) * 1.75, y: al2() * 2.1, v: [(al2() - 0.5) * 7, al2() * 5 - 0.5, (al2() - 0.7) * 9], r: al2() * 6, s: 0.4 + al2() * 1.3, c: al2()}));

	const limite = (p: Plan): Vue => {
		const g = new THREE.Group(), i = p.qui === 'a' ? 0 : 1, xl = i ? 1.1 : -1.1, xo = -xl, co = clairs[1 - i], rouge = '#ff3040', portes = p.portes as string[], choc = p.choc as number, lib = p.libre;
		voie(g, xl, clairs[i], 30, -190); if (lib) voie(g, xo, co, 30, -190);
		const bl = boule(g, i as 0 | 1), bo = lib ? boule(g, (1 - i) as 0 | 1) : null;
		const tx = portes.map((n) => toile(512, 200, (x) => { ajuste(x, n, 800, 160, 490); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 256, 106); }));
		const porte = (x: number, k: number) => {
			const q = new THREE.Group(), pm = new THREE.MeshPhysicalMaterial({color: 0x2a2b38, roughness: 0.25, metalness: 0.8, envMap: envN, transparent: x === xo}), lm = new THREE.MeshBasicMaterial({color: rouge, transparent: true, toneMapped: false}), hm = lueur(rouge, 0.55), tm = new THREE.MeshBasicMaterial({map: tx[k], transparent: true, toneMapped: false, depthWrite: false});
			for (const s of [-0.92, 0.92]) { const m = new THREE.Mesh(new RoundedBoxGeometry(0.16, 2.15, 0.2, 4, 0.05), pm); m.position.set(s, 1.07, 0); q.add(m); }
			for (let j = 0; j < 5; j++) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.05, 0.05), lm); l.position.y = 0.3 + j * 0.38; q.add(l); }
			const h = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), hm); h.position.set(0, 1.05, -0.05); q.add(h);
			const e = new THREE.Mesh(new THREE.PlaneGeometry(1.54, 0.6), tm); e.position.y = 2.62; q.add(e); q.position.set(x, 0, -PAS * (k + 1)); g.add(q); return {q, pm, lm, hm, tm, e};
		};
		const pL = portes.map((_, k) => porte(xl, k)), pO = lib ? portes.map((_, k) => porte(xo, k)) : [];
		const ta = toile(8, 256, (x) => { const q = x.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, 'rgba(255,255,255,.95)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 8, 256); });
		const add = (c: string, map?: THREE.Texture) => new THREE.MeshBasicMaterial({map, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false});
		const trainee = plat(1.15, 1, add(co, ta)); g.add(trainee);
		const eclats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshBasicMaterial({transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}), HS * 3); eclats.frustumCulled = false; g.add(eclats);
		de.forEach((q, j) => eclats.setColorAt(j, cc.set(q.c < 0.45 ? rouge : q.c < 0.85 ? co : '#ffffff')));
		const NV = 90, traits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.02, 1), add(vers(co, '#ffffff', 0.5)), NV); traits.frustumCulled = false; g.add(traits);
		const hv = hasard(5), dv = Array.from({length: NV}, () => { const a = hv() * Math.PI, u = 2.6 + hv() * 5; return [xo * 0.9 + Math.cos(a) * u, 0.3 + Math.sin(a) * u, hv() * 60]; });
		nuit.add(g);
		return {scene: 'nuit', g, maj: (t) => {
			const z = boules(p, t), cz = poseCamN(p, t).position.z; bl.poser(z[i]); bo?.poser(z[1 - i]);
			const coup = t > choc ? Math.exp(-(t - choc) * 5) : 0;
			pL.forEach((q, k) => { const a = k === 0 ? at(t, choc - 0.9, 0.5) : at(t, choc + 0.42 + k * 0.17, 0.3), fl = k === 0 ? coup : Math.exp(-Math.pow((t - choc - 0.5 - k * 0.17) / 0.14, 2)); q.lm.opacity = lerp(0.3, 1, a); q.hm.opacity = 0.14 + 0.36 * a + fl * 0.6; q.tm.opacity = lerp(0.25, 1, a); q.e.scale.setScalar(1 + 0.3 * fl); });
			pO.forEach((q, k) => { const f = at(t, (lib as number) + k * 0.13, 0.22, E.lin), a = k === 0 ? 1 : at(t, choc + 0.42 + k * 0.17, 0.3), o = (1 - f) * lerp(0.3, 1, a); q.q.visible = f < 1; q.lm.opacity = o; q.hm.opacity = 0.45 * o + (f > 0 && f < 1 ? 0.8 : 0); q.tm.opacity = o; q.pm.opacity = 1 - f; });
			const l0 = lib ?? 1e9; eclats.visible = t > l0;
			if (eclats.visible) { de.forEach((q, j) => { const k = Math.floor(j / HS), u = t - l0 - k * 0.13; if (u <= 0 || u > 1.5) M.makeScale(0, 0, 0); else { const e = (1 - Math.exp(-u * 2.6)) / 2.6; P.set(xo + q.x + q.v[0] * e, Math.max(0.04, q.y + q.v[1] * e - 1.6 * u * u), -PAS * (k + 1) + q.v[2] * e); EU.set(q.r + u * 5, q.r * 2 + u * 4, 0); M.compose(P, Q.setFromEuler(EU), S.setScalar(q.s * Math.max(0, 1 - u / 1.5))); } eclats.setMatrixAt(j, M); }); eclats.instanceMatrix.needsUpdate = true; }
			const v = clamp((t - l0 - 0.2) / 0.5); trainee.visible = traits.visible = v > 0; const L = 0.1 + v * 9; trainee.scale.set(1, L, 1); trainee.position.set(xo, 0.05, z[1 - i] + L / 2); (trainee.material as THREE.MeshBasicMaterial).opacity = v;
			if (v > 0) { dv.forEach((q, j) => { M.compose(P.set(q[0], q[1], cz - (((q[2] + ((cz * 0.35) % 60) + 120) % 60))), Q.identity(), S.set(1, 1, 1 + 6 * v)); traits.setMatrixAt(j, M); }); traits.instanceMatrix.needsUpdate = true; (traits.material as THREE.MeshBasicMaterial).opacity = v * 0.7; }
		}};
	};
	const duree = (p: Plan): Vue => {
		const g = new THREE.Group(), vals = p.vals as number[], m = Math.max(...vals), bs = [boule(g, 0), boule(g, 1)], t1 = p.t1 as number, t2 = p.t2 as number;
		[-1.1, 1.1].forEach((x, k) => voie(g, x, clairs[k], 6, -LONG - 3));
		const faits = [-1.1, 1.1].map((x, k) => { const q = plat(1.56, 1, new THREE.MeshBasicMaterial({color: clairs[k], transparent: true, opacity: 0.75, toneMapped: false, depthWrite: false})); q.position.set(x, 0.015, 0); g.add(q); return q; });
		const noms2: {e: THREE.Mesh; z: number}[] = [];
		(p.reperes as [number, string][]).forEach(([v, n]) => {
			const z = (-LONG * v) / m, l = plat(4.1, 0.07, new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.85, toneMapped: false})); l.position.set(0, 0.03, z); g.add(l);
			const tx = toile(512, 200, (x) => { ajuste(x, n, 800, 150, 480); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 256, 106); });
			const e = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.9), new THREE.MeshBasicMaterial({map: tx, transparent: true, toneMapped: false, depthWrite: false})); e.position.set(0, 2.3, z); e.renderOrder = 4; g.add(e); noms2.push({e, z});
		});
		const fl = [0, 1].map((k) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), lueur(clairs[k], 0)); g.add(q); return q; });
		nuit.add(g);
		return {scene: 'nuit', g, maj: (t) => {
			const haut = at(t, t2 + 0.12, 1.3, E.pose), c = poseCamN(p, t);
			// Au-dessus de la ligne pendant la course, puis à plat face à la caméra vue d'en haut.
			const tete = Math.min(...boules(p, t));
			noms2.forEach(({e, z}) => {
				// Seul le prochain repère est lisible pendant la course ; il s'efface en passant, et tous reviennent à la fin.
				const pres = Math.max(0, Math.min(1, (z - tete + 13) / 4)) * Math.max(0, Math.min(1, (tete + 1.2 - z) / 1.6));
				(e.material as THREE.MeshBasicMaterial).opacity = Math.max(pres * (1 - haut), haut); e.visible = pres > 0.01 || haut > 0.01;
				e.position.set(0, lerp(2.3, 0.4, haut), z - 2.7 * haut); e.scale.setScalar(lerp(1, 1.5, haut)); e.quaternion.copy(c.quaternion); });
			const z = boules(p, t); bs.forEach((b, k) => {
				const tk = vals[k] === m ? t2 : t1, fini = vals[k] < m ? at(t, tk, 0.5) : 0; b.poser(z[k], 1 - fini * 0.8);
				const q = faits[k], L = Math.max(0.001, 3 - z[k]); q.scale.y = L; q.position.z = 3 - L / 2; (q.material as THREE.MeshBasicMaterial).opacity = lerp(0.72, 0.4, fini);
				fl[k].position.set(k ? 1.1 : -1.1, 0.8, z[k] + 0.8); (fl[k].material as THREE.MeshBasicMaterial).opacity = t > tk ? Math.exp(-(t - tk) * 5) * 0.9 : 0;
			});
		}};
	};

	const vues = d.plans.map((p, i): Vue | null => { const suivi = STU.has(d.plans[i + 1]?.type ?? ''); return p.type === 'tours' ? tours(p, suivi) : p.type === 'tubes' ? tubes(p, suivi) : p.type === 'carte' ? carte(p) : p.type === 'limite' ? limite(p) : p.type === 'duree' ? duree(p) : null; });

	// ---------- noms : panneaux, socles, ou départ avec les panneaux
	const majNoms = (t: number, k: number) => {
		const p = d.plans[k], stu = STU.has(p.type), pan = PAN.has(p.type); noms.forEach((m) => { m.g.visible = false; });
		let k0 = k; while (k0 > 0 && d.plans[k0].tr === 'suite') k0--;
		const deb = d.plans[k0], av = d.plans[k0 - 1];
		[socles, ombres].flat().forEach((m) => { m.visible = stu; });
		if (stu) socles.forEach((m, i) => { const q = at(t, deb.sw + (deb.tr === 'ouvre' ? 0.3 : 0.05) + i * 0.08, 0.6); m.scale.y = Math.max(0.001, q); m.position.y = (SO / 2) * q; });
		terre.visible = stu && !(deb.tr === 'ouvre' && t < deb.sw + 0.45);
		if (pan) {
			const premier = k0 === 0, vb = Math.sin(t * 1.9);
			([0, 1] as const).forEach((i) => {
				const {y, s} = surPanneau(t, i), sens = i ? -1 : 1;
				const e: Entree = premier
					? (j) => { const q = at(t, (i ? (d.plans[0].tb as number) + 0.02 : -0.42) + j * 0.05, 0.75); return [-sens * (1 - q) * 3.4, 0, (1 - q) * 2.2, -sens * (1 - q) * 2.6]; }
					: (j) => { const q = at(t, deb.a + 0.34 + j * 0.04, 0.7); return [0, sens * (1 - q) * 2.6, 0, (1 - q) * 2.4 * sens]; };
				if (premier && i && t < (d.plans[0].tb as number)) return;
				poserMot(i, 0, y, 0, s, 0, (i ? Math.sin(t * 1.9 + 2) * 0.11 : vb * 0.13), e);
			});
		} else if (stu || (deb.tr === 'ouvre' && k === k0 && t < deb.sw + 0.8 && !estNuit(p))) {
			const o = deb.tr === 'ouvre' ? at(t, deb.sw, 0.75, E.pose) : 1;
			([0, 1] as const).forEach((i) => {
				const av0 = av && PAN.has(av.type) ? surPanneau(deb.sw - 0.001, i) : {y: 0, s: 1}, pied = Math.min(0.8, 2.2 / noms[i].w);
				if (stu) { const q = deb.tr === 'ouvre' ? 1 : at(t, deb.sw + 0.2 + i * 0.08, 0.6); poserMot(i, lerp(0, i ? XU : XP, o), lerp(av0.y, 0.1 + (0.8 - pied) * 0.32, o), lerp(0, 1.32, o), Math.max(0.001, lerp(av0.s, pied, o) * q), o, 0, fixe); }
				else poserMot(i, 0, av0.y + (i ? -1 : 1) * o * 13, 0, av0.s, 0, 0, fixe);
			});
		}
	};
	return {toile: r.domElement, rendre: (t: number) => {
		const k = indexe(d, t), p = d.plans[k], v = vues[k], av = vues[k - 1];
		vues.forEach((q) => { if (q) q.g.visible = false; });
		if (v) { v.g.visible = true; v.maj(t); }
		if (p.tr === 'suite' && av && STU.has(p.type) && t < p.a + 0.45) { av.g.visible = true; av.maj(t); }
		r.setClearColor(0, 0);
		if (estNuit(p)) { const c = poseCamN(p, t); (sg.material as THREE.ShaderMaterial).uniforms.zc.value = p.type === 'duree' ? c.position.z - 9 - at(t, (p.t2 as number) + 0.12, 1.3) * 8 : c.position.z - 9; r.render(nuit, c); return; }
		majNoms(t, k);
		if (!v && !noms.some((m) => m.g.visible)) { r.clear(); return; }
		r.render(jour, poseCam(d, t));
	}};
};

let monde: ReturnType<typeof construire> | null = null, pret: Promise<void> | null = null;
const preparer = (d: Donnees) => (pret ??= (async () => {
	const b: Record<string, Int16Array> = {};
	await Promise.all([...d.plans.filter((p) => p.fichier).map(async (p) => { b[p.fichier as string] = new Int16Array(await (await fetch(staticFile(p.fichier as string))).arrayBuffer()); }), ...[500, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px 'Inter Variable'`, 'Aé€'))]);
	monde = construire(d, b);
})());

export const Monde: React.FC<{d: Donnees; style?: React.CSSProperties}> = ({d, style}) => {
	const f = useCurrentFrame(), t = useT(), ref = React.useRef<HTMLDivElement>(null);
	const [ok, setOk] = React.useState(!!monde), [h] = React.useState(() => delayRender('monde 3D', {timeoutInMilliseconds: 110000}));
	React.useEffect(() => { preparer(d).then(() => setOk(true)); }, [d]);
	React.useLayoutEffect(() => { if (!ok || !monde || !ref.current) return; if (monde.toile.parentNode !== ref.current) ref.current.appendChild(monde.toile); monde.rendre(t); continueRender(h); }, [f, ok, t, h]);
	return <div ref={ref} style={{position: 'absolute', inset: 0, ...style}} />;
};
