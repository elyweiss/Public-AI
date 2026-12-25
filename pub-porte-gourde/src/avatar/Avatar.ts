/**
 * Avatar Yellosco, prêt à poser dans n'importe quelle scène Three.js :
 *   const avatar = new Avatar(); scene.add(avatar.groupe);
 *   avatar.maj(pose, expression, [min, max], boites);   // à chaque image
 */
import * as THREE from 'three';
import {Corps, Peau, type Pose, type V} from './corps';
import {logo} from './logo';
import {Tete, type Expr} from './visage';
export {TETE, type Pose, type Main, type V} from './corps';
export {EXPR, melExpr, type Expr} from './visage';

/** Couleurs relevées sur la planche : tout se règle ici. */
export const COULEURS = {peau: '#d39a74', cheveux: '#2a1610', sweat: '#f2a40c', jogging: '#56555a', basket: '#f4f2ef', semelle: '#dedad4', tshirt: '#f3f1ee', logoSweat: '#ffffff', logoJaune: '#f5ac10'};
export type Couleurs = typeof COULEURS;

const motif = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d') as CanvasRenderingContext2D; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; g.lineJoin = g.lineCap = 'round'; f(g); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; };
// rouge = logo, vert = coutures. Devant du sweat : 50 x 60 cm
const DEVANT = () => motif(1000, 1200, (g) => {
	g.fillStyle = '#f00'; logo(g, 722, 345, 185); g.strokeStyle = '#0f0'; g.lineWidth = 5;
	const poche = (d: number) => { g.beginPath(); g.moveTo(330 + d, 700 + d); g.lineTo(670 - d, 700 + d); g.quadraticCurveTo(700 - d, 860, 790 - d, 915); g.lineTo(790 - d, 1060); g.moveTo(330 + d, 700 + d); g.quadraticCurveTo(300 + d, 860, 210 + d, 915); g.lineTo(210 + d, 1060); g.stroke(); };
	poche(0); g.lineWidth = 2; g.globalAlpha = 0.6; poche(11);
});
const LOGO = () => motif(512, 384, (g) => { g.fillStyle = '#f00'; logo(g, 256, 175, 440); });

export class Avatar {
	groupe = new THREE.Group(); corps = new Corps(); tete: Tete; private peau = new Peau(); private u: Record<string, THREE.IUniform>; private cordons: THREE.Mesh[] = []; private lacets: THREE.Mesh[] = [];
	constructor(couleurs: Partial<Couleurs> = {}, public finesse = 0.0095) {
		const C = {...COULEURS, ...couleurs}, vec = () => Array.from({length: 6}, () => new THREE.Vector3());
		this.u = {mO: {value: vec()}, mR: {value: vec()}, mH: {value: vec()}, mF: {value: vec()}, tD: {value: DEVANT()}, tL: {value: LOGO()}, hY: {value: 0}};
		for (const [k, v] of Object.entries(C)) this.u['c_' + k] = {value: new THREE.Color(v)};
		const m = new THREE.MeshPhysicalMaterial({color: 0xffffff, roughness: 0.6, vertexColors: true, specularIntensity: 0.4});
		m.onBeforeCompile = (s) => {
			Object.assign(s.uniforms, this.u);
			s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 zone,loc;attribute float bras;varying vec4 vZ,vL;varying float vB;varying vec3 vO,vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ=zone;vL=loc;vB=bras;vO=position;vNo=normal;');
			s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
				varying vec4 vZ,vL;varying float vB;varying vec3 vO,vNo;uniform vec3 mO[6],mR[6],mH[6],mF[6],${Object.keys(C).map((k) => 'c_' + k).join(',')};uniform sampler2D tD,tL;uniform float hY;float rug=.5,tissu=0.;
				float cou(float v){float w=fwidth(v)*.8+1e-5;return smoothstep(-w,w,v);}
				float h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
				float br(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 o=vec2(0.,1.);return mix(mix(mix(h3(i),h3(i+o.yxx),f.x),mix(h3(i+o.xyx),h3(i+o.yyx),f.x),f.y),mix(mix(h3(i+o.xxy),h3(i+o.yxy),f.x),mix(h3(i+o.xyy),h3(i+o.yyy),f.x),f.y),f.z);}
				vec4 mo(int i,vec2 t,sampler2D x,float pr){vec3 d=vO-mO[i];vec2 q=vec2(dot(d,mR[i]),dot(d,mH[i]))/t+.5;vec4 c=texture2D(x,q);float ok=step(abs(q.x-.5),.495)*step(abs(q.y-.5),.495)*smoothstep(.1,.3,dot(normalize(vNo),mF[i]))*step(abs(dot(d,mF[i])),pr);return c*ok;}`)
				.replace('#include <color_fragment>', `float net=1.-smoothstep(1.7,2.6,length(fwidth(vL.xyz))/(length(fwidth(vO))+1e-6));float hm=cou(vZ.x),pm=cou(vZ.y),sm0=cou(vZ.z),corpsv=1.-cou(vB),om=1.;
				vec3 q=c_peau;q=mix(q,c_tshirt,cou(vZ.w)*(1.-hm)*(1.-pm));
				float ch=mix(.5,br(vec3(vL.x*260.,vL.y*420.,vL.z*260.)),net);q=mix(q,c_sweat*(.95+.1*ch),hm);
				float chine=br(vec3(vL.x*230.,vL.y*130.,vL.z*230.))*.6+br(vL.xyz*480.)*.4;chine=mix(.5,chine,net);q=mix(q,c_jogging*(.62+.76*chine),pm);
				om*=1.-.35*(hm-cou(vZ.x-.006))*(1.-pm);om*=1.-.5*(pm-cou(vZ.y-.007));
				// bords-côtes : poignets, taille, chevilles
				float cm=hm*(1.-pm)*(1.-corpsv)*cou(.075-vZ.x),yb=vO.y-hY,ct=hm*(1.-pm)*corpsv*cou(.05-yb)*(1.-sm0),cc=pm*(1.-sm0)*cou(vZ.z+.05);
				float cote=.5+.5*sin(atan(vL.z,vL.x)*mix(46.,110.,ct));om*=1.-.2*(cm+ct+cc)*cote;
				om*=1.-.3*hm*(1.-pm)*(1.-corpsv)*(cou(.079-vZ.x)-cou(.073-vZ.x));om*=1.-.3*hm*corpsv*(1.-pm)*(cou(.054-yb)-cou(.048-yb));om*=1.-.35*pm*(1.-sm0)*(cou(vZ.z+.054)-cou(vZ.z+.048));
				om*=1.-.55*hm*(1.-pm)*exp(-vZ.w*vZ.w/.00005);
				vec4 a=mo(0,vec2(.5,.6),tD,.4)*hm*corpsv*(1.-pm);q=mix(q,c_logoSweat,a.r);om*=1.-.42*a.g;
				a=mo(1,vec2(.115,.086),tL,.2)*pm*corpsv*(1.-sm0);q=mix(q,c_logoJaune,a.r);
				q=mix(q,c_basket,sm0);om*=1.-.4*(sm0-cou(vZ.z-.006));
				vec2 p0=vO.xz-mO[2].xz,p1=vO.xz-mO[3].xz;float ys=vO.y-(dot(p0,p0)<dot(p1,p1)?mO[2].y:mO[3].y)+.051,sem=cou(-ys);a=(mo(2,vec2(.125,.094),tL,.13)+mo(3,vec2(.125,.094),tL,.13))*sm0*(1.-sem);q=mix(q,c_logoJaune,a.r);
				om*=1.-.4*sm0*(cou(.004-ys)-cou(-.002-ys));q=mix(q,c_semelle,sem);
				tissu=max(hm,pm)*(1.-sm0);rug=mix(.52,mix(.93,.42,sm0),max(max(hm,pm),sm0));diffuseColor.rgb*=q*om;`+'\n#include <color_fragment>')
				.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=rug;')
				.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
				{vec3 p=vL.xyz;float w=br(vec3(p.x*7.,p.y*9.,p.z*7.)+3.),pl=br(vec3(p.x*9.+w*2.,p.y*30.+w*5.,p.z*9.+w*2.))+.35*br(vec3(p.x*20.,p.y*64.,p.z*20.));float ht=(pl*.011*min(vL.w,1.6)+.0009*br(p*300.))*tissu*net*(1.-.75*(cm+ct+cc));
				vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float de=dot(sx,r1);vec2 dh=clamp(vec2(dFdx(ht),dFdy(ht)),-.0035,.0035);vec3 gd=sign(de)*(dh.x*r1+dh.y*r2);normal=normalize(abs(de)*normal-gd);}`);
		};
		const me = new THREE.Mesh(this.peau.geo, m); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; this.tete = new Tete(C.peau, C.cheveux); this.groupe.add(me, this.tete.groupe);
		const mc = new THREE.MeshStandardMaterial({color: new THREE.Color(C.sweat).multiplyScalar(0.92), roughness: 0.8}), ml = new THREE.MeshStandardMaterial({color: 0xe4e0da, roughness: 0.75}), bout = new THREE.MeshStandardMaterial({color: 0xb9b2a6, metalness: 0.9, roughness: 0.3});
		for (let i = 0; i < 14; i++) { const c = new THREE.Mesh(new THREE.BufferGeometry(), i < 2 ? mc : i < 4 ? bout : ml); c.castShadow = c.receiveShadow = true; c.frustumCulled = false; (i < 4 ? this.cordons : this.lacets).push(c); this.groupe.add(c); }
	}
	/** boite : volume qui contient tout le corps ; boites : meubles proches, pour les ombres de contact. */
	maj(pose: Pose, e: Expr, boite: [V, V], boites: [V, V][] = []) {
		const c = this.corps; c.poser(pose); c.boites = boites; this.peau.maj(c, boite[0], boite[1], this.finesse);
		this.u.hY.value = pose.hanche[1] - 0.035; c.motifs.forEach((m, i) => { (this.u.mO.value[i] as THREE.Vector3).set(...m.o); (this.u.mR.value[i] as THREE.Vector3).set(...m.r); (this.u.mH.value[i] as THREE.Vector3).set(...m.h); (this.u.mF.value[i] as THREE.Vector3).set(...m.f); });
		const t = this.tete; t.groupe.position.set(pose.tete[0], pose.tete[1] - 0.01, pose.tete[2]); t.groupe.rotation.set(...pose.rot, 'YXZ'); t.dessiner(e); t.ombre(c);
		const pose3 = (m: THREE.Mesh, g: THREE.BufferGeometry) => { m.geometry.dispose(); m.geometry = g; };
		// lacets : cinq brins posés sur chaque basket
		this.lacets.forEach((m, n) => { const M = c.motifs[4 + (n < 5 ? 0 : 1)], i = n % 5, l = 0.036 - i * 0.001, p = Array.from({length: 7}, (_, k) => { const s = (k / 3 - 1) * l, a = -0.012 + i * 0.0165, x = M.o[0] + M.r[0] * s + M.h[0] * a, z = M.o[2] + M.r[2] * s + M.h[2] * a; let y = M.o[1] + 0.045; for (let q = 0; q < 30; q++) { const d = c.f(x, y, z); if (d < 0.0008) break; y -= d; } return new THREE.Vector3(x, y + (Math.abs(k - 3) === 3 ? -0.002 : 0.0045), z); }); pose3(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 14, 0.0056, 7)); });
		// cordons de la capuche : ils suivent la surface du sweat
		const f = c.avant, surf = (l: number, h: number): THREE.Vector3 => { const o: V = [c.cap[0] + c.cote[0] * l + c.haut[0] * h, c.cap[1] + c.haut[1] * h, c.cap[2] + c.cote[2] * l + c.haut[2] * h]; let q = 0.5; for (let i = 0; i < 40; i++) { const d = c.tronc(o[0] + f[0] * q, o[1], o[2] + f[2] * q); if (d < 0.0008) break; q -= d; } q += 0.0095; return new THREE.Vector3(o[0] + f[0] * q, o[1], o[2] + f[2] * q); };
		[-1, 1].forEach((s, i) => { const L = s < 0 ? 0.2 : 0.17, p = Array.from({length: 9}, (_, k) => surf(s * (0.05 + 0.008 * Math.sin(k * 0.5)), -0.045 - (k / 8) * L)), v = p[8], d = v.clone().sub(p[7]).normalize(); 
			pose3(this.cordons[i], new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 28, 0.0056, 8)); pose3(this.cordons[i + 2], new THREE.TubeGeometry(new THREE.LineCurve3(v.clone().addScaledVector(d, -0.004), v.clone().addScaledVector(d, 0.022)), 1, 0.0068, 10)); });
	}
}
