/** Le danseur habillé : corps, tête, turban, daraa et pan du turban. */
import * as THREE from 'three';
import {Corps, ECHELLE, Peau, type Pose, type V} from './corps';
import {DARAA, PAN, encolure, patron} from './tissu';
import {tissuBlanc, turbanCou, turbanTete} from './turban';
import {Tete, type Expr} from './visage';
export const COULEURS = {peau: '#8f6248', blanc: '#f4f3f0', cuir: '#1d1a19', semelle: '#141211', daraa: '#79aef2', broderie: '#7f441e'};
export const TAILLE = (DARAA.nu * DARAA.nv + PAN.nu * PAN.nv) * 3;

/** Broderies de la daraa, vues de face. Le dessin couvre 76 cm de large et 120 cm de haut (95 devant, 25 derrière). */
const LX = 0.76, H0 = -0.95, LY = 1.2;
const broderie = () => {
	const c = document.createElement('canvas'); c.width = 1520; c.height = 2400; const g = c.getContext('2d') as CanvasRenderingContext2D, k = 2000, X = (x: number) => (x + LX / 2) * k, Y = (s: number) => (0.25 - s) * k; g.lineJoin = g.lineCap = 'round';
	const forme = (p: [number, number][], courbe = false) => { const f = new Path2D(); if (!courbe) p.forEach(([x, s], i) => (i ? f.lineTo(X(x), Y(s)) : f.moveTo(X(x), Y(s)))); else { const n = p.length, m = (i: number): [number, number] => [(p[i % n][0] + p[(i + 1) % n][0]) / 2, (p[i % n][1] + p[(i + 1) % n][1]) / 2]; f.moveTo(X(m(n - 1)[0]), Y(m(n - 1)[1])); for (let i = 0; i < n; i++) f.quadraticCurveTo(X(p[i][0]), Y(p[i][1]), X(m(i)[0]), Y(m(i)[1])); } f.closePath(); return f; };
	const rond = (x: number, s: number, r: number) => { const f = new Path2D(); f.arc(X(x), Y(s), r * k, 0, 7); return f; }, goutte = (x: number, s: number, r: number) => forme([[x, s + r * 1.7], [x + r, s], [x, s - r * 1.7], [x - r, s]], true);
	const L: Path2D[] = [
		forme([[-0.118, 0.03], [-0.03, 0.03], [-0.03, -0.3], [0.03, -0.3], [0.108, 0.02], [0.168, 0.02], [0.128, -0.12], [0.088, -0.23], [0.098, -0.278], [0.225, -0.335], [0.23, -0.375], [0.1, -0.33], [0.052, -0.318], [0.058, -0.375], [0.03, -0.42], [0.002, -0.43], [-0.022, -0.405], [-0.03, -0.45], [-0.012, -0.56], [0.03, -0.65], [0.082, -0.765], [-0.02, -0.68], [-0.178, -0.575], [-0.16, -0.36], [-0.128, -0.16]]),
		forme([[0.205, -0.33], [0.232, -0.33], [0.252, -0.42], [0.238, -0.5], [0.195, -0.525], [0.158, -0.51], [0.16, -0.497], [0.195, -0.507], [0.222, -0.485], [0.23, -0.42]], true),
		rond(0.118, -0.555, 0.058), goutte(0.118, -0.482, 0.011), goutte(0.118, -0.628, 0.011), goutte(0.024, -0.452, 0.012), forme([[0.024, -0.468], [0.048, -0.495], [0.024, -0.53], [0.0, -0.495]]), goutte(0.024, -0.55, 0.009),
		rond(-0.225, -0.115, 0.05), rond(0.235, -0.115, 0.05), goutte(-0.225, -0.182, 0.011), goutte(0.235, -0.182, 0.011), goutte(-0.225, -0.05, 0.01), goutte(0.235, -0.05, 0.01),
		forme([[0.172, -0.165], [0.19, -0.2], [0.176, -0.2], [0.152, -0.268], [0.142, -0.264], [0.164, -0.196], [0.152, -0.196]]),
	];
	g.fillStyle = '#f00'; g.strokeStyle = '#0f0'; g.globalCompositeOperation = 'lighter'; for (const f of L) g.fill(f);
	// surpiqûres : un filet tout autour, et des points rayonnants
	g.lineWidth = 5; for (const f of L) g.stroke(f); g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#090'; g.lineWidth = 3; g.setLineDash([9, 8]); for (const f of L.slice(0, 3)) { g.save(); g.lineWidth = 26; g.globalAlpha = 0.45; g.setLineDash([3, 9]); g.globalCompositeOperation = 'lighter'; g.stroke(f); g.restore(); }
	// fronton du dos, une fine boucle brodée sous la nuque
	g.globalCompositeOperation = 'source-over'; g.setLineDash([]); g.strokeStyle = '#f00'; g.lineWidth = 15; g.beginPath(); g.moveTo(X(-0.15), Y(0.03)); g.quadraticCurveTo(X(-0.09), Y(0.1), X(0), Y(0.1)); g.quadraticCurveTo(X(0.09), Y(0.1), X(0.15), Y(0.03)); g.moveTo(X(0), Y(0.1)); g.quadraticCurveTo(X(-0.012), Y(0.16), X(-0.06), Y(0.185)); g.moveTo(X(0), Y(0.1)); g.quadraticCurveTo(X(0.012), Y(0.16), X(0.06), Y(0.185)); g.stroke();
	const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = true; return t;
};

/** Surface de tissu : la forme de chaque image vient de la simulation. */
class Toile {
	mesh: THREE.Mesh; private p: Float32Array; private n: Float32Array; private o: Float32Array; private ix: number[] = []; private g = new THREE.BufferGeometry();
	constructor(private nu: number, private nv: number, m: THREE.Material, uv: (i: number, j: number) => [number, number], garder: (i: number, j: number) => boolean, private creux: number) {
		const N = nu * nv; this.p = new Float32Array(N * 3); this.n = new Float32Array(N * 3); this.o = new Float32Array(N * 3).fill(1); const u = new Float32Array(N * 2);
		for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { u.set(uv(i, j), (j * nu + i) * 2); if (i && j && garder(i, j) && garder(i - 1, j) && garder(i, j - 1) && garder(i - 1, j - 1)) { const a = j * nu + i, b = a - 1, c = a - nu, d = c - 1; this.ix.push(d, c, a, d, a, b); } }
		this.g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); this.g.setAttribute('normal', new THREE.BufferAttribute(this.n, 3)); this.g.setAttribute('color', new THREE.BufferAttribute(this.o, 3)); this.g.setAttribute('patron', new THREE.BufferAttribute(u, 2)); this.g.setIndex(this.ix);
		this.mesh = new THREE.Mesh(this.g, m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
	}
	maj(b: Int16Array, d: number) {
		const {p, o, nu, nv} = this; for (let i = 0; i < p.length; i++) p[i] = b[d + i] / 12000;
		this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals(); const n = this.n;
		// les creux des plis reçoivent moins de lumière
		for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = (j * nu + i) * 3; let s = 0; for (const e of [3, 7]) { const a = (j * nu + Math.max(0, i - e)) * 3, c = (j * nu + Math.min(nu - 1, i + e)) * 3; let q = 0; for (let x = 0; x < 3; x++) q += ((p[a + x] + p[c + x]) / 2 - p[k + x]) * n[k + x]; s += q / e; } const v = Math.max(0.45, Math.min(1.08, 1 - Math.max(-0.08, s) * this.creux)); o[k] = v ** 1.15; o[k + 1] = v ** 1.05; o[k + 2] = v; }
		this.g.attributes.color.needsUpdate = true;
	}
}

export class Danseur {
	groupe = new THREE.Group(); corps = new Corps(); tete: Tete; private peau = new Peau(); private cou: THREE.Mesh; private daraa: Toile; private pan: Toile;
	constructor(couleurs: Partial<typeof COULEURS & {turban: string}> = {}, lunettes = true, public finesse = 0.0095) {
		const COUL = {...COULEURS, turban: COULEURS.blanc, ...couleurs}; this.tete = new Tete(COUL.peau, lunettes ? 'soleil' : 'nu');
		const m = new THREE.MeshPhysicalMaterial({color: 0xffffff, roughness: 0.7, vertexColors: true, specularIntensity: 0.4}), C = Object.fromEntries(Object.entries(COUL).map(([k, v]) => ['c_' + k, {value: new THREE.Color(v)}]));
		const BRUIT = `float cou(float v){float w=fwidth(v)*.8+1e-5;return smoothstep(-w,w,v);}
			float h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
			float br(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 o=vec2(0.,1.);return mix(mix(mix(h3(i),h3(i+o.yxx),f.x),mix(h3(i+o.xyx),h3(i+o.yyx),f.x),f.y),mix(mix(h3(i+o.xxy),h3(i+o.yxy),f.x),mix(h3(i+o.xyy),h3(i+o.yyy),f.x),f.y),f.z);}
			vec3 relief(vec3 n,vec3 vp,float ht,float mx){vec3 sx=dFdx(-vp),sy=dFdy(-vp),r1=cross(sy,n),r2=cross(n,sx);float de=dot(sx,r1);vec2 dh=clamp(vec2(dFdx(ht),dFdy(ht)),-mx,mx);vec3 gd=sign(de)*(dh.x*r1+dh.y*r2);return normalize(abs(de)*n-gd);}`;
		m.onBeforeCompile = (s) => {
			Object.assign(s.uniforms, C);
			s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 zone,loc;attribute float bras;varying vec4 vZ,vL;varying float vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ=zone;vL=loc;vB=bras;').replace('#include <project_vertex>', '#include <project_vertex>\n// sous la daraa, le corps recule un peu : il ne perce jamais le tissu\n{float re=.035*step(0.,max(zone.x,zone.y));vec4 q=projectionMatrix*vec4(mvPosition.xy,mvPosition.z-re,1.);gl_Position.z=q.z/q.w*gl_Position.w;}');
			s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vZ,vL;varying float vB;uniform vec3 c_peau,c_blanc,c_cuir,c_semelle;float rug=.5,tis=0.,cuir=0.;${BRUIT}`)
				.replace('#include <color_fragment>', `float hm=cou(vZ.x),pm=cou(vZ.y),sg=cou(vZ.z),se=cou(vZ.w);tis=max(hm,pm);cuir=sg*(1.-se);
				vec3 q=mix(c_peau,c_blanc,tis);float om=1.;
				om*=1.-.22*hm*cou(vB-.0)*exp(-pow((vZ.x-.012)/.0022,2.));
				// chemise : tresse brodée ton sur ton sur la poitrine
				float dv=hm*(1.-cou(vB))*step(.0,vL.z);float zx=abs(vL.x),tr=abs(fract(vL.y*38.+zx*26.)-.5)*2.;om*=1.-dv*.2*(cou(.036-zx)-cou(.004-zx))*smoothstep(.55,.9,tr);om*=1.-dv*.25*(cou(.04-zx)-cou(.037-zx)+cou(.0025-zx));
				q=mix(q,c_cuir,sg);om*=1.-.45*(sg-cou(vZ.z-.0025));om*=mix(1.,.8+.5*smoothstep(.0,.6,1.-abs(fract(vZ.z*180.)-.5)*2.)*0.,cuir);q=mix(q,c_semelle,se);
				rug=mix(.5,.85,tis);rug=mix(rug,.38,cuir);rug=mix(rug,.7,se);diffuseColor.rgb*=q*om;\n#include <color_fragment>`)
				.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=rug;')
				.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{vec3 p=vL.xyz;float w=br(vec3(p.x*7.,p.y*9.,p.z*7.)+3.),pl=br(vec3(p.x*9.+w*2.,p.y*28.+w*5.,p.z*9.+w*2.))+.35*br(vec3(p.x*20.,p.y*60.,p.z*20.));float ht=(pl*.012*min(vL.w,1.6)+.0004*br(p*320.))*tis;normal=relief(normal,vViewPosition,ht,.0035);}`);
		};
		const me = new THREE.Mesh(this.peau.geo, m); me.castShadow = me.receiveShadow = true; me.frustumCulled = false;
		const md = new THREE.MeshPhysicalMaterial({color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: 0.47, sheen: 0.5, sheenRoughness: 0.35, sheenColor: new THREE.Color(COUL.daraa).lerp(new THREE.Color(0xffffff), 0.55), specularIntensity: 0.55}), tx = broderie();
		md.onBeforeCompile = (s) => {
			Object.assign(s.uniforms, C, {tB: {value: tx}}); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 patron;varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=patron;');
			s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP;uniform vec3 c_daraa,c_broderie;uniform sampler2D tB;float brod=0.,rel=0.;${BRUIT}
				float enc(vec2 p){float x=abs(p.x);return p.y>0.?(length(vec2(x/.112,p.y/.05))-1.)*.05:max((x-(.112+p.y*.29))*.96,-.31-p.y);}`)
				.replace('#include <color_fragment>', `float en=enc(vP);if(en<0.)discard;
				vec2 bu=vec2((vP.x+${LX / 2})/${LX},(vP.y-(${H0}))/${LY.toFixed(2)});vec4 b=(abs(bu.x-.5)<.499&&abs(bu.y-.5)<.499)?texture2D(tB,bu):vec4(0.);brod=smoothstep(.35,.65,b.r);
				float net=1.-smoothstep(.0012,.0035,length(fwidth(vP)));float ray=.5+.5*sin(vP.x*1050.);float dam=smoothstep(.45,.6,br(vec3(vP*26.,1.)));
				vec3 q=c_daraa*(1.-.075*ray*net-.03*dam);q=mix(q,c_broderie*(.88+.24*mix(.5,br(vec3(vP.x*900.,vP.y*160.,2.)),net)),brod);q=mix(q,q*.72,b.g*(1.-brod)*.8);q*=1.-.3*b.g*brod;
				float ou=${DARAA.long.toFixed(2)}-abs(vP.y);q*=1.-.25*exp(-pow((ou-.028)/.0022,2.));q*=1.-.3*(1.-smoothstep(.0,.006,en))*(1.-brod);rel=brod*.0012+.00022*ray*net;
				if(!gl_FrontFacing)q*=.86;diffuseColor.rgb*=q;\n#include <color_fragment>`)
				.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.82,brod);')
				.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{float w=br(vec3(vP*5.,4.));float ht=rel+.0035*br(vec3(vP.x*34.+w*6.,vP.y*7.,1.))+.002*br(vec3(vP*22.+w*4.,7.));normal=relief(normal,vViewPosition,ht,.0012);}');
		};
		const bl = tissuBlanc(COUL.turban), bp = tissuBlanc(COUL.turban); bp.vertexColors = true;
		this.daraa = new Toile(DARAA.nu, DARAA.nv, md, patron, (i, j) => encolure(...patron(i, j)) >= -0.022, 1.9); this.pan = new Toile(PAN.nu, PAN.nv, bp, (i, j) => [i, j], () => true, 1.2);
		this.cou = turbanCou(bl); this.tete.groupe.add(turbanTete(bl)); this.tete.groupe.scale.setScalar(ECHELLE); this.groupe.add(me, this.tete.groupe, this.cou, this.daraa.mesh, this.pan.mesh);
	}
	/** tissu : tableau de la simulation ; image : numéro de l'image. */
	maj(p: Pose, e: Expr, tissu: Int16Array, image: number) {
		const c = this.corps; c.poser(p); let a: V = [1e3, 0, 1e3], b: V = [-1e3, 2.1, -1e3]; for (const q of [p.hanche, p.buste, ...p.pieds, p.d.p, p.g.p]) for (const i of [0, 2]) { a[i] = Math.min(a[i], q[i] - 0.33); b[i] = Math.max(b[i], q[i] + 0.33); } a = [a[0], -0.03, a[2]]; b[1] = Math.max(p.buste[1] + 0.3, p.d.p[1] + 0.3, p.g.p[1] + 0.3);
		this.peau.maj(c, a, b, this.finesse); const t = this.tete; t.groupe.position.set(...p.tete); t.groupe.rotation.set(...p.rot, 'YXZ'); t.dessiner(e); t.ombre(c);
		this.cou.matrixAutoUpdate = false; this.cou.matrix.makeBasis(new THREE.Vector3(...c.cote), new THREE.Vector3(...c.haut), new THREE.Vector3(...c.avant)).setPosition(...p.buste);
		const d = image * TAILLE; this.daraa.maj(tissu, d); this.pan.maj(tissu, d + DARAA.nu * DARAA.nv * 3);
	}
}
