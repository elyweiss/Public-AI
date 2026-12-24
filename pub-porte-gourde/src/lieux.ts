/** Salle de sport et parc. Le banc reprend la forme de celui de la photo. */
import * as THREE from 'three';
import {add, cro, nor, type Main, type V} from './avatar/corps';
import {bois, CYAN, bande, halo, lum, Piece, std, type Lieu} from './decor';
import {alea, clamp, doux, E, toile} from './outils';
import {bandouliere, ECH, gourde, ruban, majRuban, courbe, telephone} from './accessoires';
import {anneau, ondes, Photo} from './produit';
/** Centre du poing et axe de la prise, pour une main donnée (sg : 1 droite, -1 gauche). */
export const prise = (m: Main, sg: number) => { const f = nor(m.f), k = f[0] * m.n[0] + f[1] * m.n[1] + f[2] * m.n[2], n = nor(add(m.n, f, -k)), s0 = cro(f, n), s: V = [s0[0] * sg, s0[1] * sg, s0[2] * sg]; return {c: add(add(m.p, f, 0.135), n, 0.045), f, n, s}; };
const oriente = (o: THREE.Object3D, x: V, y: V, z: V) => o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)));
const BLEU = 0x2c2c31, sol = toile(1024, 1024, (g) => { const r = alea(3); g.fillStyle = '#333336'; g.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 9000; i++) { g.fillStyle = ['#4d525c', '#23252a', '#8a7a4a'][Math.floor(r() * 3)]; g.globalAlpha = 0.5; g.fillRect(r() * 1024, r() * 1024, 2 + r() * 3, 2 + r() * 3); } g.globalAlpha = 0.6; g.fillStyle = '#15161a'; for (let i = 0; i < 2; i++) { g.fillRect(i * 512, 0, 3, 1024); g.fillRect(0, i * 512, 1024, 3); } }); sol.wrapS = sol.wrapT = THREE.RepeatWrapping; sol.repeat.set(7, 7);
const jour = toile(512, 768, (g) => { const q = g.createLinearGradient(0, 0, 0, 768); q.addColorStop(0, '#d5e8ff'); q.addColorStop(0.55, '#fff4e0'); q.addColorStop(1, '#a9c48f'); g.fillStyle = q; g.fillRect(0, 0, 512, 768); const r = alea(12); for (let i = 0; i < 90; i++) { g.fillStyle = r() > 0.5 ? '#7fa565' : '#a6c287'; g.globalAlpha = 0.4; g.beginPath(); g.arc(r() * 512, 520 + r() * 260, 20 + 50 * r(), 0, 7); g.fill(); } });

export class Salle extends Piece {
	fer = std(0x1a1c21, 0.45, 0.6); acier = std(0xb9bdc6, 0.28, 0.9); gomme = std(0x15161a, 0.7); noirM = std(0x17181c, 0.6); bleu = std(BLEU, 0.35, 0.25);
	constructor(cote = 1) {
		super(); const zf = -2.6, mur = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), std(0x77777f, 0.9)); this.add(mur, 0, 3, zf); mur.castShadow = false;
		const s = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), std(0xffffff, 0.62, 0, {map: sol})); s.rotation.x = -Math.PI / 2; s.receiveShadow = true; s.position.z = 1; this.s.add(s);
		this.bloc(14, 0.03, 0.03, lum(CYAN, 4), 0, 0.16, zf + 0.03); this.lueur(CYAN, 0.45, 0, 0.16, zf + 0.012, 14, 1.2, bande); this.lueur(CYAN, 0.35, 0, 0.004, zf + 0.35, 14, 1.4, bande, -Math.PI / 2);
		// fenêtre et soleil sur le mur
		const fx = -1.25 * cote, v = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.3), new THREE.MeshBasicMaterial({map: jour, color: new THREE.Color(1.25, 1.25, 1.25)})); v.position.set(fx, 1.95, zf + 0.01); this.s.add(v); for (const x of [-0.75, 0, 0.75]) this.bloc(0.05, 2.35, 0.07, this.fer, fx + x, 1.95, zf + 0.03); for (const y of [0.78, 1.95, 3.12]) this.bloc(1.55, 0.05, 0.07, this.fer, fx, y, zf + 0.03); this.lueur(0xfff0d8, 0.35, fx, 1.95, zf + 0.1, 3.2, 4);
		// cage, barre et disques
		const cx = 0.95 * cote; for (const x of [-0.55, 0.55]) this.bloc(0.1, 2.7, 0.1, this.fer, cx + x, 1.35, -1.75); this.bloc(1.2, 0.1, 0.1, this.fer, cx, 2.65, -1.75); const b = this.cyl(0.022, 0.022, 2.1, this.acier, cx, 1.62, -1.64); b.rotation.z = Math.PI / 2;
		for (const x of [-0.8, -0.72, 0.72, 0.8]) { const d = this.cyl(0.25, 0.25, 0.06, x % 0.8 ? this.gomme : std(0xffb400, 0.5), cx + x, 1.62, -1.64); d.rotation.z = Math.PI / 2; }
		// haltères sur leur rack
		for (const y of [0.35, 0.72]) { this.bloc(1.5, 0.05, 0.36, this.fer, fx, y, -1.95); for (let i = 0; i < 4; i++) this.haltere(fx - 0.54 + i * 0.36, y + 0.13, -1.92); } for (const x of [-0.72, 0.72]) this.bloc(0.06, 0.78, 0.34, this.fer, fx + x, 0.39, -1.95);
		this.lampe(CYAN, 1.6, -0.9, 0.3, -1.8, 4); this.lampe(CYAN, 1.6, 0.9, 0.3, -1.8, 4);
	}
	haltere(x: number, y: number, z: number, axeX = false) { const g = new THREE.Group(), m = this.gomme; const a = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.26, 18), this.acier); g.add(a); for (const s of [-1, 1]) for (const [d, r, h] of [[0.105, 0.075, 0.04], [0.143, 0.062, 0.03]]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32), m); q.position.y = s * d; g.add(q); const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, h * 1.04, 28), this.acier); c.position.y = s * d; g.add(c); } this.add(g, x, y, z); if (axeX) g.rotation.z = Math.PI / 2; else g.rotation.x = Math.PI / 2; return g; }
	/** Banc : assise le long de x, dossier relevé à gauche, bras à mousses à droite. */
	banc(x: number, z: number, ry = 0) {
		const g = new THREE.Group(), B = (w: number, h: number, d: number, m: THREE.Material, px: number, py: number, pz: number, rz = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(px, py, pz); q.rotation.z = rz; g.add(q); return q; };
		B(1.7, 0.07, 0.08, this.bleu, 0, 0.05, 0); for (const s of [-0.85, 0.8]) { B(0.08, 0.07, 0.6, this.bleu, s, 0.05, 0); for (const e of [-0.3, 0.3]) B(0.1, 0.09, 0.05, this.noirM, s, 0.05, e); } B(0.08, 0.36, 0.08, this.bleu, 0.3, 0.22, 0); B(0.08, 0.4, 0.08, this.bleu, -0.45, 0.22, 0, 0.25); B(1.15, 0.06, 0.08, this.bleu, -0.05, 0.375, 0);
		const pad = (w: number, px: number, py: number, rz: number) => { const p = this.bloc(w, 0.085, 0.4, this.noirM, 0, 0, 0, 0.035); this.s.remove(p); p.position.set(px, py, 0); p.rotation.z = rz; g.add(p); }; pad(0.72, 0.05, 0.415, 0); pad(0.75, -0.55, 0.66, -0.98);
		B(0.06, 0.85, 0.07, this.bleu, 0.62, 0.5, 0, 0.35); for (const [a, b] of [[0.75, 0.18], [0.5, 0.86]]) for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.2, 30), this.gomme); r.rotation.x = Math.PI / 2; r.position.set(a, b, s * 0.15); g.add(r); } const d = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 44), this.acier); d.rotation.z = 0.35; d.position.set(0.86, 0.5, 0); g.add(d);
		return this.add(g, x, 0, z, ry);
	}
	montant(x: number, z: number) { this.bloc(0.17, 3.4, 0.14, std(0xb4b8bd, 0.42, 0.35), x, 1.7, z, 0.012); for (let i = 0; i < 14; i++) { const t = this.cyl(0.014, 0.014, 0.145, this.fer, x, 0.3 + i * 0.2, z, 18); t.rotation.x = Math.PI / 2; } }
	fini(cle: [number, number, number, number, number], contre: [number, number, number, number, number], bouge: Lieu['bouge'], cible: V = [0, 1.2, 0.1]): Lieu { const k = this.base(cle, cible, contre); return {s: this.s, cle: k, bouge, boites: this.boites, env: 0.6}; }
}
const CLE: [number, number, number, number, number] = [-2.0, 3.1, 3.2, 0xffeedd, 27], CONTRE: [number, number, number, number, number] = [2.2, 2.7, -1.5, 0xf2f4ff, 22];

/** Les mains pleines ; `chute` = moment où le téléphone lui échappe (ou null), `lache` = la main à cet instant. */
export const mainsPleines = (chute: number | null, lache?: Main): Lieu => {
	const p = new Salle(1), g = gourde(), tel = telephone(), hal = new THREE.Group(); p.banc(0.75, -1.05, -0.5); for (const o of [g, tel, hal]) p.s.add(o); g.scale.setScalar(ECH * 0.95); tel.scale.setScalar(ECH * 0.95);
	const serv = std(0xf1eeec, 0.95, 0, {side: THREE.DoubleSide}), ser = ruban([[0, 0, 0], [0, 1, 0], [0, 2, 0]], 0.15, [1, 0, 0], serv, 0.02); void hal;
	p.s.add(ser);
	/** Téléphone à plat devant la paume et les doigts, tenu au bord par le pouce : rien ne le traverse. */
	const vis = (q: Main, inc: number) => { const {f, n, s} = prise(q, -1), x = cro(f, n); tel.position.set(...add(add(add(q.p, f, 0.15), n, 0.0605), s, -0.043)); oriente(tel, x, f, n); tel.rotateZ(inc); };
	return p.fini(CLE, CONTRE, (t, pose) => {
		// gourde tenue par l'anse : l'anse (x = -10 cm) est dans le poing
		const a = prise(pose.d, 1), q = 0.32 + Math.sin(t * 2.1) * 0.03; g.rotation.set(0.05, q, -0.05); const h = new THREE.Vector3(-10.1, 20.2, 0).multiplyScalar(ECH * 0.95).applyEuler(g.rotation); g.position.set(a.c[0] - h.x, a.c[1] - h.y, a.c[2] - h.z);
		// serviette pendue à l'avant-bras gauche
		const co: V = [pose.g.p[0] + 0.07, pose.g.p[1] - 0.015, pose.g.p[2] - 0.12]; majRuban(ser, courbe([[co[0], co[1] - 0.36, co[2] + 0.1 + Math.sin(t * 3) * 0.012], [co[0], co[1] - 0.12, co[2] + 0.095], [co[0], co[1] + 0.07, co[2] + 0.045], [co[0], co[1] + 0.07, co[2] - 0.045], [co[0], co[1] - 0.12, co[2] - 0.09], [co[0], co[1] - 0.3, co[2] - 0.1]] as V[]), 0.15, [1, 0, 0], 0.016);
		if (chute === null || !lache || t < chute) { vis(pose.g, chute !== null ? 0.08 * clamp((t - chute + 0.2) / 0.2) : 0); return; }
		vis(lache, 0.08); const dep = tel.position.clone(), q0 = tel.quaternion.clone();
		const D = 0.42, u = t - chute, y0 = dep.y, G = (2 * (y0 - 0.02)) / (D * D); let y: number, r: number;
		if (u < D) { y = y0 - 0.5 * G * u * u; r = (u / D) ** 2; } else { const w = u - D, b1 = 0.3; y = w < b1 ? 0.02 + 0.55 * w * (1 - w / b1) : w < b1 + 0.16 ? 0.02 + 0.12 * (w - b1) * (1 - (w - b1) / 0.16) : 0.02; r = 1; }
		const k = doux(clamp(u / (D + 0.3))); tel.position.set(dep.x - 0.12 * k, y, dep.z + 0.2 * k + 0.05 * clamp(u / 0.15)); tel.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2 * r - (u >= D && u < D + 0.3 ? 0.35 * Math.sin(((u - D) / 0.3) * Math.PI) : 0), 0.0, 0.08 + 0.57 * k)); if (u < 0.2) tel.quaternion.slerpQuaternions(q0, tel.quaternion.clone(), u / 0.2);
	});
};
/** Montant des plans produit : la photo est posée juste devant, ses pixels ne changent pas. */
export const OU: V = [0.17, 1.12, 0.3], HA = 0.66;
export const montant = (rond?: [number, number, number]): Lieu => {
	const p = new Salle(1), a = new Photo('noire-complete', HA); p.banc(-0.9, -1.2, 0.5); p.montant(OU[0] - 0.03, OU[2]); a.g.position.set(OU[0], OU[1], OU[2] + 0.2); p.s.add(a.g); const r = rond ? [anneau(a, 285, 105, 215, 128), anneau(a, 505, 560, 158, 118)] : [];
	return p.fini(CLE, CONTRE, (t) => { if (!rond) return; const [g, q, f] = rond; r[0].trace(t, g, q - 0.12); r[1].trace(t, q, f); }, [0.1, 1.3, 0.2]);
};
/** La séance ; la sacoche arrive par la droite et l'aimant la colle au montant au moment `colle`. */
export const entrainement = (colle: number): Lieu => {
	const p = new Salle(-1), a = new Photo('noire-complete', 0.6); p.banc(0.02, -0.06, 0); p.montant(0.43, 0.16); a.g.position.set(0.43, 1.02, 0.34); p.s.add(a.g); const h = p.haltere(0, 0, 0), o = ondes(a, 330, 480);
	return p.fini(CLE, CONTRE, (t, pose) => {
		const b = prise(pose.d, 1); h.position.set(...b.c); oriente(h, b.f, b.s, cro(b.f, b.s));
		const f = 1 - clamp((t - colle + 0.32) / 0.32) ** 2.2, c = t > colle ? 0.01 * Math.sin((t - colle) * 60) * Math.exp(-(t - colle) * 14) : 0; a.g.position.set(0.43 + 0.5 * f + c, 1.02 + 0.06 * f, 0.34 + 0.12 * f); a.g.userData.roulis = -0.2 * f + c; o(t, colle);
	});
};
const Y = 0.92, comptoir = () => { const p = new Salle(1); p.banc(0.9, -1.25, -0.4); p.table(1.5, 0.3, 0.88, Y, bois('#d9d4d0', '#a9a29c', 21, 1, 1.2, 0.6), 'plein'); return p; }, TABLE = {y: Y, z: [0.3, 0.88] as [number, number], x: 0.75};
/** La sacoche complète s'ouvre en deux : l'étui et la pochette. */
export const deuxEnUn = (q: number): Lieu => {
	const p = comptoir(), a = new Photo('noire-complete', 0.66), e = new Photo('noire-etui', 0.56), c = new Photo('noire-pochette', 0.43); for (const o of [a, e, c]) p.s.add(o.g);
	return {...p.fini(CLE, CONTRE, (t) => { const v = clamp((t - q) / 0.12), k = E.rebond(clamp((t - q - 0.06) / 0.6)), s = Math.sin(Math.PI * clamp((t - q - 0.06) / 0.3)); a.g.visible = v < 1; a.g.position.set(0.02, Y, 0.6); a.g.scale.setScalar(1 - 0.25 * v); a.opacite(1 - v); for (const [o, x, z] of [[c, -0.27, 0.66], [e, 0.25, 0.56]] as [Photo, number, number][]) { o.g.visible = t > q + 0.05; o.g.position.set(x * k, Y + 0.09 * s, z); o.g.scale.setScalar(0.6 + 0.4 * Math.min(1.06, k)); o.opacite(clamp((t - q - 0.05) / 0.1)); } }), table: TABLE};
};
/** Les trois couleurs : chacune saute quand la voix la nomme. */
export const choix = (q: [number, number, number]): Lieu => {
	const p = comptoir(), S1 = (t: number, d: number) => Math.sin(Math.PI * clamp((t - d) / 0.35));
	const l: [Photo, number, number, number][] = [[new Photo('noire-complete', 0.55), -0.4, 0.6, q[0]], [new Photo('grise-etui', 0.42), 0.03, 0.5, q[1]], [new Photo('grise-pochette', 0.3), -0.09, 0.7, q[1] + 0.07], [new Photo('sauge-etui', 0.42), 0.43, 0.5, q[2]], [new Photo('sauge-pochette', 0.3), 0.3, 0.7, q[2] + 0.07]]; for (const [o] of l) p.s.add(o.g);
	return {...p.fini(CLE, CONTRE, (t) => { for (const [o, x, z, d] of l) o.g.position.set(x, Y + 0.05 * S1(t, d), z); }), table: TABLE};
};
/** Parc : le décor recule pendant qu'il marche vers nous. */
export const VIT = 1.15, HB: V = [0.4, 0.56, 0.27];
export const parc = (): Lieu => {
	const p = new Piece(), dec = new THREE.Group(), r = alea(44); const ciel = new THREE.Mesh(new THREE.PlaneGeometry(26, 14), new THREE.MeshBasicMaterial({map: toile(64, 512, (g) => { const q = g.createLinearGradient(0, 0, 0, 512); q.addColorStop(0, '#5d93d6'); q.addColorStop(0.5, '#bcd4ea'); q.addColorStop(0.72, '#ffe3bd'); q.addColorStop(1, '#ffd9a6'); g.fillStyle = q; g.fillRect(0, 0, 64, 512); }), color: 0xe8e8e8})); ciel.position.set(0, 3, -11.5); p.s.add(ciel);
	const herbe = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), std(0x55753a, 0.95)); herbe.rotation.x = -Math.PI / 2; herbe.position.y = -0.012; herbe.receiveShadow = true; p.s.add(herbe);
	const dal = toile(512, 512, (g) => { g.fillStyle = '#b5a894'; g.fillRect(0, 0, 512, 512); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = `hsl(35,${14 + r() * 8}%,${58 + r() * 9}%)`; g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122); } }); dal.wrapS = dal.wrapT = THREE.RepeatWrapping; dal.repeat.set(2, 16); const al = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 20.8), std(0xffffff, 0.85, 0, {map: dal})); al.rotation.x = -Math.PI / 2; al.position.z = -4; al.receiveShadow = true; dec.add(al);
	const tr = std(0x5a3f2a, 0.9), boule = new THREE.IcosahedronGeometry(1, 4); { const q = boule.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = 1 + 0.07 * Math.sin(x * 9 + 1) * Math.sin(y * 8) + 0.05 * Math.sin(z * 13 + x * 5); q.setXYZ(i, x * k, y * k, z * k); } boule.computeVertexNormals(); }
	for (let i = 0; i < 14; i++) { const s = i % 2 ? 1 : -1, x = s * (2.0 + r() * 0.9), z = 2.2 - i * 0.85, h = 1.5 + r() * 0.7, t = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, h, 14), tr); t.position.set(x, h / 2, z); t.castShadow = true; dec.add(t); for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(boule, std(new THREE.Color().setHSL(0.25 + 0.05 * r(), 0.42, 0.27 + 0.1 * r()).getHex(), 0.9)); const e = 0.42 + 0.28 * r(); f.scale.setScalar(e); f.position.set(x + (r() - 0.5) * 0.8, h + 0.1 + r() * 0.7, z + (r() - 0.5) * 0.7); f.castShadow = true; dec.add(f); } }
	for (let i = 0; i < 22; i++) { const f = new THREE.Mesh(boule, std(new THREE.Color().setHSL(0.27, 0.4, 0.24 + 0.08 * r()).getHex(), 0.9)); f.scale.set(0.45, 0.3, 0.45); f.position.set((i % 2 ? 1 : -1) * 1.6, 0.16, 2.2 - i * 0.6); f.castShadow = true; dec.add(f); }
	for (const z of [-1.5, -5.5]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.6, 14), std(0x20242a, 0.4, 0.5)); l.position.set(1.32, 1.3, z); dec.add(l); const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 18), lum(0xfff0d0, 1.6)); b.position.set(1.32, 2.7, z); dec.add(b); } p.s.add(dec);
	const b = new Photo('noire-complete', 0.56); p.s.add(b.g); const web = new THREE.MeshPhysicalMaterial({color: 0x1b1d22, roughness: 0.75, side: THREE.DoubleSide}), bd = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({color: 0x1b1d22, roughness: 0.75, side: THREE.DoubleSide})); bd.castShadow = bd.receiveShadow = true; p.s.add(bd); const lien = [0, 1].map(() => { const m = ruban([[0, 0, 0], [0, 1, 0], [0, 2, 0]], 0.05, [1, 0, 0], web, 0.008); p.s.add(m); return m; });
	const k = p.base([-2.4, 3.6, 3.4, 0xffe6c4, 40], [0, 1.1, 0], [2.4, 3, -2, 0xffd9a0, 40]); p.s.add(new THREE.HemisphereLight(0xcfe2ff, 0x8a9a60, 1.3)); void halo;
	return {s: p.s, cle: k, env: 0.75, boites: [], bouge: (t, pose, corps) => {
		dec.position.z = 1.2 - VIT * t; const bal = Math.sin((t * Math.PI * 2) / 0.7), dy = pose.hanche[1] - 0.84;
		b.g.position.set(HB[0] + 0.006 * bal, HB[1] + dy, HB[2]); b.g.userData.roulis = 0.03 + 0.03 * bal;
		const c = Math.cos(pose.tourne), s = Math.sin(pose.tourne), haut: V = [-0.115 * c, pose.buste[1] + 0.06, 0.115 * s + pose.buste[2]], bas: V = [0.2, 0.93 + dy, 0]; bandouliere(bd, corps, haut, bas);
		majRuban(lien[0], courbe([[0.13, 1.13 + dy, 0.2], [0.24, 1.0 + dy, 0.23], [HB[0] - 0.02, 0.88 + dy, HB[2] - 0.03]], 10), 0.055, [0.8, 0.5, -0.2], 0.008); majRuban(lien[1], courbe([[0.23, 1.06 + dy, -0.08], [0.3, 0.98 + dy, 0.0], [HB[0] + 0.05, 0.86 + dy, HB[2] - 0.05]], 10), 0.05, [0.3, 0, 1], 0.008);
	}};
};
