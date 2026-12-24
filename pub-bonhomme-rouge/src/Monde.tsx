import React from 'react';
import {continueRender, delayRender, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {Corps, Peau, TETE, type V} from './corps';
import type {Lieu} from './decor';
import {alea, doux, FPS, H, W} from './outils';
import type {Plan} from './plans';
import {PROF} from './produit';
import {ROUGE, type Tenue} from './tenues';
import {Tete} from './visage';

const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const quad = (fs: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: 'varying vec2 u;' + fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false});
const LIN = 'uniform float n,f;float lin(float d){return n*f/(f-d*(f-n));}';

/** Lumière indirecte : une petite pièce sombre, un panneau chaud d'un côté, un bleu de l'autre. */
const ambiance = (r: THREE.WebGLRenderer) => {
	const s = new THREE.Scene(); s.background = new THREE.Color(0x141416); const b = (x: number, y: number, z: number, w: number, h: number, c: number, i: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide})); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
	b(-6, 5, 6, 6, 5, 0xffe0c0, 2.6); b(6, 4, 4, 4, 6, 0xffffff, 0.9); b(0, 8, 0, 8, 8, 0xffffff, 0.7); b(0, 1, -8, 16, 5, 0xff4a40, 0.35); b(0, -5, 0, 14, 14, 0x6a4a38, 0.35);
	return new THREE.PMREMGenerator(r).fromScene(s, 0.05).texture;
};

/** Habille le corps : chaque couture est nette, calculée au pixel près. */
const habiller = (m: THREE.Material, T: Tenue) => { m.onBeforeCompile = (s) => {
	for (const k of ['haut', 'bas', 'chaussures', 'semelle'] as const) s.uniforms['c_' + k] = {value: new THREE.Color(T[k])};
	s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 zone;varying vec4 vZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ=zone;');
	s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
		varying vec4 vZ;uniform vec3 c_haut,c_bas,c_chaussures,c_semelle;float cou(float v){float w=fwidth(v)*.8+1e-5;return smoothstep(-w,w,v);}`)
		.replace('#include <color_fragment>', `vec3 peauC=diffuseColor.rgb,q=peauC;float om=1.;
		q=mix(q,c_haut,cou(vZ.x));${T.manche ? 'om*=1.-.45*(cou(vZ.x)-cou(vZ.x-.006));om*=1.-.22*(cou(vZ.x-.024)-cou(vZ.x-.028));' : ''}
		${T.veste ? 'float lap=cou(vZ.w+.034)*cou(vZ.x);q=mix(q,c_haut*2.6,lap);om*=1.-.5*(cou(vZ.w+.038)-cou(vZ.w+.031));q=mix(q,peauC,cou(vZ.w));' : ''}
		q=mix(q,c_bas,cou(vZ.y));${T.pantalon ? 'om*=1.-.5*(cou(vZ.y)-cou(vZ.y-.007));' : ''}
		q=mix(q,c_chaussures,cou(vZ.z));om*=1.-.4*(cou(vZ.z)-cou(vZ.z-.006));q=mix(q,c_semelle,cou(vZ.z-.115));diffuseColor.rgb=q*om;
		#include <color_fragment>`);
}; };
const construire = (plans: Plan[], T: Tenue, bouche: number[]) => {
	const r = new THREE.WebGLRenderer({antialias: false, preserveDrawingBuffer: true}); r.setPixelRatio(1); r.setSize(W, H); r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.outputColorSpace = THREE.LinearSRGBColorSpace;
	const env = ambiance(r), lieux: (Lieu | undefined)[] = [], cam = new THREE.PerspectiveCamera(36, W / H, 0.6, 16);
	const mat = new THREE.MeshPhysicalMaterial({color: 0xf4f1f0, roughness: 0.66, vertexColors: true, specularIntensity: 0.5});
	habiller(mat, T); const corps = new Corps(); corps.tenue = T; const peau = new Peau(), tete = new Tete(mat), corpsM = new THREE.Mesh(peau.geo, mat); corpsM.castShadow = corpsM.receiveShadow = true; corpsM.frustumCulled = false;
	// cravate posée sur le buste
	const NX = 9, NY = 34, cg = new THREE.PlaneGeometry(1, 1, NX - 1, NY - 1), cravate = new THREE.Mesh(cg, new THREE.MeshPhysicalMaterial({color: ROUGE, roughness: 0.55, side: THREE.DoubleSide, sheen: 0.6, sheenColor: new THREE.Color(0xff8a80)})); cravate.castShadow = cravate.receiveShadow = true; cravate.frustumCulled = false;
	const noeud = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.03, 0.085, 28), (cravate.material as THREE.Material)); noeud.castShadow = true; noeud.scale.z = 0.62;
	const poserCravate = (y0: number, y1: number) => {
		const p = cg.attributes.position, z = (x: number, y: number) => { let q = 0.6; for (let i = 0; i < 40; i++) { const d = corps.tronc(x, y, q); if (d < 0.0008) break; q -= d; } return q; }, cx = corps.trunk[2][0];
		for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const v = j / (NY - 1), a = (i / (NX - 1)) * 2 - 1, l = v < 0.86 ? 0.03 + 0.04 * (v / 0.86) : 0.07 * (1 - (v - 0.86) / 0.14), x = cx + a * l, y = y0 + (y1 - y0) * v; p.setXYZ(j * NX + i, x, y, z(x, y) + 0.009 + 0.012 * (1 - a * a)); }
		p.needsUpdate = true; cg.computeVertexNormals(); noeud.position.set(cx, y0 + 0.02, z(cx, y0 + 0.02) + 0.022);
	};
	// ombres de contact sur la table et le sol
	const contact = (w: number, h: number) => { const d = new Uint8Array(w * h * 4), t = new THREE.DataTexture(d, w, h); t.magFilter = t.minFilter = THREE.LinearFilter; const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map: t, transparent: true, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; return {m, maj: (x0: number, x1: number, z0: number, z1: number, y: number) => {
		for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 + ((x1 - x0) * (i + 0.5)) / w, z = z1 + ((z0 - z1) * (j + 0.5)) / h; let o = 0, k = 1; for (const q of [0.025, 0.07, 0.16]) { o += k * Math.max(0, Math.min(1, (q - corps.f(x, y + q, z)) / q)); k *= 0.75; } const e = Math.min(1, 14 * Math.min((i + 0.5) / w, 1 - (i + 0.5) / w, (j + 0.5) / h, 1 - (j + 0.5) / h)), n = (j * w + i) * 4; d[n] = 8; d[n + 1] = 3; d[n + 2] = 2; d[n + 3] = 255 * Math.min(0.88, o * 0.55) * e; }
		t.needsUpdate = true; m.scale.set(x1 - x0, z1 - z0, 1); m.position.set((x0 + x1) / 2, y + 0.0015, (z0 + z1) / 2);
	}}; };
	const cTable = contact(120, 60), cSol = contact(72, 60);

	// ---------- image finale : profondeur de champ, halo, étalonnage
	const D = new THREE.DepthTexture(W, H, THREE.FloatType), A = new THREE.WebGLRenderTarget(W, H, {type: THREE.HalfFloatType, samples: 4, depthTexture: D});
	const cible = (k: number) => new THREE.WebGLRenderTarget(Math.round(W / k), Math.round(H / k), {type: THREE.HalfFloatType, depthBuffer: false}), B = cible(2), C1 = cible(8), C2 = cible(8), O1 = cible(2);
	const cq = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sq = new THREE.Scene(), qm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); qm.frustumCulled = false; sq.add(qm);
	const passe = (m: THREE.Material, t: THREE.WebGLRenderTarget | null) => { qm.material = m; r.setRenderTarget(t); r.render(sq, cq); };
	const nf = {n: {value: 0.6}, f: {value: 16}}, F = {value: 4}, COC = `uniform float F;float coc(float z){return clamp(62.*(1.-F/z),-34.,34.);}`;
	const mAO = quad(LIN + `uniform sampler2D d;uniform vec2 k;vec3 P(vec2 q){float z=lin(texture2D(d,q).x);return vec3((q*2.-1.)*k*z,-z);}
		void main(){vec3 p=P(u);vec2 e=vec2(1./${W}.,1./${H}.)*2.;vec3 a=P(u+vec2(e.x,0.))-p,b=p-P(u-vec2(e.x,0.)),c=P(u+vec2(0.,e.y))-p,g=p-P(u-vec2(0.,e.y));vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(g.z)?c:g));
		float o=0.,s=fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))*6.283,R=.30;for(int i=0;i<14;i++){float t=(float(i)+.5)/14.,h=float(i)*2.4+s;vec2 q=u+vec2(cos(h),sin(h))*sqrt(t)*R/(k*2.*-p.z);vec3 v=P(q)-p;float l=length(v);o+=max(0.,dot(v,N)/(l+1e-4)-.12)*smoothstep(R*1.8,R*.4,l);}
		gl_FragColor=vec4(clamp(1.-o/14.*2.1,0.,1.));}`, {...nf, d: {value: D}, k: {value: new THREE.Vector2()}});
	const mDof = quad(LIN + COC + `uniform sampler2D c,d,o;void main(){float z0=lin(texture2D(d,u).x),r0=abs(coc(z0));vec3 s=vec3(0.);float w=0.,near=0.;vec2 px=1./vec2(${W}.,${H}.);float ph=fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))*.9;
		for(int i=0;i<56;i++){float t=sqrt((float(i)+.5)/56.),h=float(i)*2.39996+ph,l=t*34.;vec2 q=u+vec2(cos(h),sin(h))*l*px;float z=lin(texture2D(d,q).x),k=coc(z),a=abs(k);if(z>z0)a=min(a,r0);float m=smoothstep(l-2.,l+1.,a);vec3 g=min(texture2D(c,q).rgb,vec3(9.));s+=g*m;w+=m;if(k<-2.)near+=m;}
		vec3 g=texture2D(c,u).rgb;gl_FragColor=vec4((s+g*.5)/(w+.5),clamp(near/20.,0.,1.));}`, {...nf, F, c: {value: A.texture}, d: {value: D}, o: {value: O1.texture}});
	const mLum = quad(`uniform sampler2D c;void main(){vec3 s=vec3(0.);for(int i=0;i<16;i++){vec2 q=(vec2(mod(float(i),4.),floor(float(i)/4.))-1.5)*2./vec2(${W}.,${H}.);s+=min(texture2D(c,u+q).rgb,vec3(6.));}s/=16.;float l=max(s.r,max(s.g,s.b));gl_FragColor=vec4(s*smoothstep(.75,1.9,l),1.);}`, {c: {value: A.texture}});
	const flou = (x: number, y: number, t: THREE.Texture) => quad(`uniform sampler2D c;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-14;i<=14;i++){float g=exp(-float(i*i)/70.);s+=texture2D(c,u+vec2(${x.toFixed(6)},${y.toFixed(6)})*float(i)).rgb*g;w+=g;}gl_FragColor=vec4(s/w,1.);}`, {c: {value: t}});
	const f1 = flou(8 / W, 0, C1.texture), f2 = flou(0, 8 / H, C2.texture), gr = {value: 0}, noir = {value: 0};
	const mFin = quad(LIN + COC + `uniform sampler2D c,b,h,d,o;uniform float g,no;float ha(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
		vec3 ton(vec3 x){x*=1.12;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
		void main(){vec3 a=texture2D(c,u).rgb;vec4 e=vec4(0.);float fl=0.;for(int i=0;i<9;i++){vec2 q=vec2(mod(float(i),3.),floor(float(i)/3.))-1.;e+=texture2D(b,u+q*2.6/vec2(${W}.,${H}.))/9.;}for(int i=0;i<5;i++){vec2 q=i==0?vec2(0.):i==1?vec2(1.,0.):i==2?vec2(-1.,0.):i==3?vec2(0.,1.):vec2(0.,-1.);fl+=smoothstep(1.2,4.,abs(coc(lin(texture2D(d,u+q/vec2(${W}.,${H}.)).x))))*.2;}float ao=0.;vec2 px=2./vec2(${W}.,${H}.);for(int i=0;i<16;i++)ao+=texture2D(o,u+(vec2(mod(float(i),4.),floor(float(i)/4.))-1.5)*px).r;ao/=16.;
		vec3 x=mix(a,e.rgb,max(fl,smoothstep(.05,.7,e.a)));x*=mix(vec3(.32,.27,.27),vec3(1.),ao);x+=texture2D(h,u).rgb*.42;
		vec2 v=(u-vec2(.5,.56))*vec2(.95,1.05);x*=1.-smoothstep(.18,.95,length(v)*1.35)*.62;x=ton(x*1.06);x=pow(x,vec3(1./2.2));float l=dot(x,vec3(.3,.6,.1));x=mix(vec3(l),x,1.1);x+=(ha(gl_FragCoord.xy+g)-.5)*.018;gl_FragColor=vec4(x*(1.-no),1.);}`, {...nf, F, c: {value: A.texture}, b: {value: B.texture}, h: {value: C1.texture}, d: {value: D}, o: {value: O1.texture}, g: gr, no: noir});

	let courant = -1;
	return {r, dessiner: (t: number, frame: number) => {
		let k = plans.findIndex((p) => t < p.b - 1e-6); if (k < 0) k = plans.length - 1; const p = plans[k];
		const L = (lieux[k] ??= p.lieu()); if (courant !== k) { L.s.environment = env; L.s.environmentIntensity = L.env ?? 0.42; L.s.add(corpsM, tete.mesh, cTable.m, cSol.m, cravate, noeud); courant = k; }
		const lt = t - p.a, {pose, e: e0} = p.jeu(lt, p.b - p.a), v = bouche[frame] ?? 0, parle = Math.max(v, bouche[frame + 3] ?? 0, bouche[Math.max(0, frame - 3)] ?? 0), e = {...e0, ouvre: e0.ouvre * (1 - 0.75 * parle) + 0.62 * v, large: e0.large * (1 - 0.25 * v)}; // la bouche suit la voix
		 corps.poser(pose); corps.boites = L.boites; peau.maj(corps, p.boite[0], p.boite[1]);
		tete.mesh.position.set(...(pose.tete as V)); tete.mesh.rotation.set(...pose.rot, 'YXZ'); tete.dessiner(e); tete.ombre(corps);
		const cr = T.cravate === 'toujours' || (T.cravate === 'debout' && p.cravate); cravate.visible = noeud.visible = cr; if (cr) poserCravate(pose.tete[1] - TETE - 0.075, pose.hanche[1] + 0.0);
		cTable.m.visible = !!L.table; if (L.table) cTable.maj(-L.table.x, L.table.x, L.table.z[0], L.table.z[1], L.table.y); cSol.maj(-0.6, 0.6, -0.35, 0.75, 0.007);
		L.bouge(lt, pose, corps);
		const u = (lt / (p.b - p.a)), q = 0.55 * u + 0.45 * doux(u), c = p.camT ? p.camT(lt) : p.cam(q); cam.fov = c.fov; cam.position.set(c.p[0] + Math.sin(t * 0.9) * 0.008, c.p[1] + Math.sin(t * 1.3 + 1) * 0.007, c.p[2]); cam.lookAt(...c.c); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
		const hv = tete.mesh.position.clone().applyMatrix4(cam.matrixWorldInverse); F.value = -hv.z - 0.2; if (p.net) F.value = -new THREE.Vector3(...p.net).applyMatrix4(cam.matrixWorldInverse).z;
		(mAO.uniforms.k.value as THREE.Vector2).set(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect, Math.tan((cam.fov * Math.PI) / 360));
		gr.value = alea(frame + 11)() * 900; noir.value = 0;
		for (const o of L.s.children) if (o.userData.photo) { o.quaternion.copy(cam.quaternion); o.rotateZ(o.userData.roulis ?? 0); } // la photo fait face à la caméra : aucune déformation
		r.setRenderTarget(A); r.render(L.s, cam); passe(mAO, O1); passe(mDof, B); passe(mLum, C1); passe(f1, C2); passe(f2, C1); passe(mFin, null);
		// les photos du produit passent en dernier, sans éclairage ni étalonnage : couleurs d'origine
		PROF.d.value = D; cam.layers.set(1); r.autoClear = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(null); r.render(L.s, cam); r.shadowMap.autoUpdate = true; r.autoClear = true; cam.layers.set(0);
	}};
};
export const Monde: React.FC<{plans: Plan[]; tenue: Tenue; bouche: number[]}> = ({plans, tenue, bouche}) => {
	const frame = useCurrentFrame(), hote = React.useRef<HTMLDivElement>(null), m = React.useRef<ReturnType<typeof construire>>(null);
	React.useLayoutEffect(() => {
		const h = delayRender('image 3D'); if (!m.current) { m.current = construire(plans, tenue, bouche); m.current.r.domElement.style.cssText = `width:${W}px;height:${H}px;display:block`; hote.current?.appendChild(m.current.r.domElement); }
		m.current.dessiner(frame / FPS, frame); continueRender(h);
	}, [frame, plans, tenue, bouche]);
	return <div ref={hote} style={{position: 'absolute', inset: 0}} />;
};
