import React from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';
import * as THREE from 'three';
import {clamp, doux, H, lerp, W} from './outils';

/* Le dessin de l'avatar est animé tel quel : il est posé sur une grille de points, et ce sont les points qui bougent.
   Toutes les coordonnées sont celles de avatar/face.png (1170 x 2835, y vers le bas). */
const LA = 1170, HA = 2835;
type P2 = [number, number];
export type Main = 'poing' | 'index' | 'pouce' | 'prise' | 'haltere' | 'telephone';
export type Bras = {epaule: number; coude: number; poignet: number; main: Main};
export type Pose = {x: number; y: number; k: number; tete: number; bascule: number; saut: number; g: Bras; d: Bras; bouche: number; clin: number; sangle?: 'g' | 'd'; balance: number; couches?: Couche[]};
/** Image du produit ou du décor, à l'écran (x, y : coin haut gauche ; w : largeur) ou accrochée au corps (accroche : point du dessin). rang : 0 derrière l'avatar, 1 devant son corps, 2 devant ses bras. */
export type Couche = {img: string; w: number; x?: number; y?: number; accroche?: P2; pivot?: P2; rot?: number; rang: 0 | 1 | 2};
export const REPOS: Bras = {epaule: 0, coude: 0, poignet: 0, main: 'poing'};

/** Couture entre le bras et le corps, bras de gauche puis bras de droite (vu de face). */
const COUTURE: Record<'g' | 'd', P2[]> = {
	g: [[330, 540], [320, 580], [300, 670], [290, 740], [294, 830], [299, 915], [301, 935], [303, 955], [292, 1010], [285, 1060], [262, 1200], [232, 1400], [230, 1720]],
	d: [[835, 540], [845, 580], [855, 670], [858, 740], [858, 830], [857, 915], [856, 935], [855, 955], [864, 1010], [874, 1060], [905, 1200], [925, 1400], [928, 1720]],
};
const ART = {g: {s: 1, epaule: [225, 700] as P2, coude: [172, 1080] as P2, poignet: [108, 1440] as P2}, d: {s: -1, epaule: [940, 700] as P2, coude: [1000, 1080] as P2, poignet: [1062, 1440] as P2}};
const xCouture = (c: P2[], y: number) => { if (y <= c[0][1]) return c[0][0]; for (let i = 1; i < c.length; i++) if (y <= c[i][1]) return lerp(c[i - 1][0], c[i][0], (y - c[i - 1][1]) / (c[i][1] - c[i - 1][1])); return c[c.length - 1][0]; };
const tourne = (p: P2, c: P2, a: number): P2 => { const x = p[0] - c[0], y = p[1] - c[1], k = Math.cos(a), s = Math.sin(a); return [c[0] + x * k - y * s, c[1] + x * s + y * k]; };

/** Mouvement commun à tout le corps : respiration, balancement, tête. */
const corps = (p: P2, o: Pose): P2 => {
	let [x, y] = p; const h = doux((525 - y) / 90);
	if (h > 0) [x, y] = tourne([x, y], [580, 505], o.tete * h);
	const torse = Math.exp(-(((y - 760) / 260) ** 2)); x += (x - 580) * 0.012 * o.balance * torse; y -= 7 * o.balance * doux((1250 - y) / 500);
	return tourne([x, y + o.saut], [585, 2700], o.bascule);
};
const bras = (q: 'g' | 'd', p: P2, b: Bras): P2 => {
	const {s, epaule, coude, poignet} = ART[q], y = p[1], ecart = s * (xCouture(COUTURE[q], y) - p[0]);
	const we = doux((ecart + Math.max(0, y - 870) * 0.9) / 100), wc = doux((y - 1010) / 140), wp = doux((y - 1400) / 80);
	let r = p; if (wp) r = tourne(r, poignet, s * b.poignet * wp); if (wc) r = tourne(r, coude, s * b.coude * wc); return tourne(r, epaule, s * b.epaule * we);
};

/** Point de l'écran où arrive un point du bras. */
const surEcran = (q: 'g' | 'd', p: P2, b: Bras, o: Pose): P2 => { const [x, y] = corps(bras(q, p, b), o); return [o.x + (x - 585) * o.k, o.y + y * o.k]; };
/** Cherche l'épaule et le coude qui amènent la main sur un point de l'écran. sens : 1 avant-bras vers l'extérieur, -1 vers l'intérieur. dir : direction de la main, 0 vers le bas, positif vers l'extérieur. */
export const viser = (q: 'g' | 'd', cible: P2, o: Pose, sens: 1 | -1, dir: number, main: Main, bout = 1600): Bras => {
	const P: P2 = [q === 'g' ? 120 : LA + 4 - 120, bout]; let e = 0.3, c = 1.4 * sens, m = {epaule: e, coude: c, poignet: 0, main} as Bras, pas = 0.55;
	for (let n = 0; n < 9; n++, pas *= 0.5) { let d0 = Infinity; const e0 = e, c0 = c; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const ee = clamp(e0 + i * pas * 0.6, -0.35, 2.6), cc = sens * clamp((c0 + j * pas) * sens, 0.05, 2.75), b: Bras = {epaule: ee, coude: cc, poignet: clamp(dir - ee - cc, -0.85, 0.85), main}, [x, y] = surEcran(q, P, b, o), d = (x - cible[0]) ** 2 + (y - cible[1]) ** 2 + 1500 * Math.max(0, ee - 0.45) ** 2 + 30 * (ee - 0.1) ** 2; if (d < d0) { d0 = d; e = ee; c = cc; m = b; } } }
	return m;
};

const toile = (f: (g: CanvasRenderingContext2D) => void, w = LA, h = HA) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d', {willReadFrequently: false}) as CanvasRenderingContext2D); return c; };
const TRAIT = '#7d3606', PEAU = '#ffb77d', OMBRE = '#f0955a';
/** Les deux mains levées, tracées d'après avatar/modele-mains.png. Leurs points sont relevés sur cette image (1 pixel = 10 unités),
    main dressée ; le repère est retourné pour les poser au bout du bras, qui pend sur le dessin. */
type Trace = [number, number][];
const LEVEE = 0.42 + 2.45; // épaule + coude du bras levé : à cet angle, la main est droite comme sur l'image
/** Bout de chaque avant-bras, dans le repère du bras de gauche : milieu, bords, et ce qui reste du dessin (à droite, la montre passe devant la main). */
const BOUT = {g: {x: 107, y: 1384, bords: [157, 60], efface: [[-60, 1384, 330, 390]]}, d: {x: 128, y: 1430, bords: [176, 82], efface: [[119, 1431, 160, 340], [-60, 1456, 180, 320]]}} as const;
const mainLevee = (toileBras: CanvasRenderingContext2D, q: 'g' | 'd', poignet: P2, contour: Trace, traits: Trace[], doux_: Trace[]) => {
	const {x: X, y: Y, bords, efface} = BOUT[q], main = toile(() => {}, 700, 900), g = main.getContext('2d') as CanvasRenderingContext2D; g.translate(200, -1100);
	const courbe = (l: Trace) => { g.moveTo(l[0][0], l[0][1]); for (let i = 1; i < l.length - 1; i++) { const [x, y] = l[i], n = l[i + 1], fin = i === l.length - 2; g.quadraticCurveTo(x, y, fin ? n[0] : (x + n[0]) / 2, fin ? n[1] : (y + n[1]) / 2); } };
	g.lineCap = g.lineJoin = 'round';
	const u = (x: number, y: number): P2 => { const [a, b] = tourne([(x - X) / 0.4929, (y - Y) / 0.4929], [0, 0], LEVEE); return [a + poignet[0], b + poignet[1]]; }, bord = [u(bords[0], Y - 18), ...contour, u(bords[1], Y - 18)]; // le contour repart des deux bords de l'avant-bras
	g.translate(X, Y); g.rotate(-LEVEE); g.scale(0.4929, 0.4929); g.translate(-poignet[0], -poignet[1]);
	g.beginPath(); courbe(bord); g.fillStyle = PEAU; g.fill(); g.strokeStyle = TRAIT; g.lineWidth = 14; g.stroke();
	g.strokeStyle = OMBRE; g.lineWidth = 11; for (const l of doux_) { g.beginPath(); courbe(l); g.stroke(); }
	g.strokeStyle = '#a0521a'; g.lineWidth = 12; for (const l of traits) { g.beginPath(); courbe(l); g.stroke(); }
	toileBras.save(); for (const [a, b, c, d] of efface) toileBras.clearRect(a, b, c, d); if (q === 'd') toileBras.globalCompositeOperation = 'destination-over'; toileBras.drawImage(main, -200, 1100); toileBras.restore();
};
/** Index levé, trois doigts repliés dans la paume, le pouce par-dessus. */
const indexPoing = (g: CanvasRenderingContext2D, q: 'g' | 'd') => mainLevee(g, q, [235, 720],
	[[140, 700], [104, 655], [78, 600], [58, 530], [48, 480], [38, 430], [50, 402], [80, 398], [99, 404], [99, 368], [122, 354], [150, 362], [160, 326], [186, 310], [210, 318], [212, 270], [204, 200], [190, 140], [184, 84], [214, 52], [252, 74], [266, 130], [280, 220], [298, 330], [308, 400], [348, 408], [370, 460], [372, 530], [364, 590], [322, 622], [322, 650], [326, 690]],
	[[[99, 404], [130, 442], [156, 466], [169, 520], [169, 552]], [[150, 362], [190, 382], [204, 430], [212, 465], [228, 478]], [[212, 318], [244, 346], [260, 384], [264, 410]], [[312, 410], [270, 411], [232, 412], [208, 424]], [[254, 470], [270, 482], [290, 490]], [[62, 476], [96, 500], [108, 545], [130, 550], [156, 564], [186, 552], [214, 546], [246, 516], [258, 488]], [[204, 482], [216, 505], [216, 530]]],
	[[[222, 556], [222, 600], [240, 628]], [[136, 684], [186, 696], [236, 664], [312, 628]]]);
/** Pouce levé, quatre doigts repliés sur le côté. */
const poucePoing = (g: CanvasRenderingContext2D, q: 'g' | 'd') => mainLevee(g, q, [175, 720],
	[[84, 690], [66, 620], [72, 548], [60, 490], [64, 410], [84, 372], [66, 338], [86, 296], [140, 290], [190, 288], [202, 244], [184, 190], [190, 132], [206, 100], [226, 98], [262, 104], [274, 150], [282, 200], [270, 246], [274, 290], [312, 308], [324, 350], [298, 386], [324, 412], [318, 448], [290, 458], [326, 492], [306, 528], [282, 540], [304, 560], [292, 594], [258, 622], [258, 655], [262, 690]],
	[[[190, 290], [230, 289], [274, 291]], [[156, 360], [176, 374], [225, 370], [275, 370], [299, 387]], [[152, 446], [200, 450], [250, 451], [291, 458]], [[156, 530], [200, 532], [250, 528], [280, 541]], [[180, 604], [220, 603], [264, 605]]],
	[[[94, 604], [130, 626], [180, 604]], [[90, 650], [145, 690], [200, 680], [250, 642]]]);

const doigts = (g: CanvasRenderingContext2D, x0: number, y: number, l: number[], larg: number) => l.forEach((h, i) => { const x = x0 + i * larg; g.beginPath(); g.roundRect(x, y, larg, h, larg * 0.46); g.fillStyle = PEAU; g.fill(); g.lineWidth = 6; g.stroke(); g.fillStyle = OMBRE; g.globalAlpha = 0.55; g.fillRect(x + 6, y + 18, 7, h - 40); g.globalAlpha = 1; });
const paume = (g: CanvasRenderingContext2D) => { g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = TRAIT; g.lineWidth = 7; g.clearRect(0, 1478, 236, 240); g.clearRect(160, 1430, 76, 50); g.clearRect(0, 1442, 62, 40); g.beginPath(); g.moveTo(66, 1440); g.bezierCurveTo(62, 1480, 34, 1500, 34, 1540); g.lineTo(36, 1590); g.lineTo(206, 1590); g.lineTo(206, 1535); g.bezierCurveTo(204, 1490, 176, 1470, 158, 1436); g.fillStyle = PEAU; g.fill(); g.stroke(); };
/** Main posée à plat sur le bord du sac : quatre doigts devant le tissu. */
const prise = (g: CanvasRenderingContext2D) => { paume(g); doigts(g, 36, 1562, [112, 128, 132, 118], 42.5); g.fillStyle = PEAU; g.fillRect(42, 1545, 158, 24); g.restore(); };
const haltere = (g: CanvasRenderingContext2D) => {
	paume(g); g.lineWidth = 6; g.strokeStyle = '#0c0d10';
	const disque = (x: number, l: number, h: number, c: string) => { g.beginPath(); g.roundRect(x, 1612 - h / 2, l, h, 14); g.fillStyle = c; g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 8, 1612 - h / 2 + 12, 8, h - 24); };
	g.fillStyle = '#9aa1ab'; g.fillRect(-40, 1598, 320, 28); g.strokeRect(-40, 1598, 320, 28); disque(-28, 34, 150, '#2b2f37'); disque(-74, 46, 204, '#1b1e24'); disque(234, 34, 150, '#2b2f37'); disque(268, 46, 204, '#1b1e24');
	g.strokeStyle = TRAIT; doigts(g, 36, 1562, [92, 98, 98, 92], 42.5); g.restore();
};
/** Bras qui tient le téléphone : un dessin à part (avatar/bras-telephone.png), déjà plié, dans le repère de face.png. */
const TEL = {x0: -90, y0: 380, x1: 470, y1: 1180, epaule: [225, 700] as P2, coude: [100, 1070] as P2};
/** Limite entre l'avant-bras (avec la main et le téléphone) et le haut du bras. */
const PLI: P2[] = [[215, 380], [205, 560], [186, 610], [171, 640], [155, 680], [148, 720], [131, 800], [116, 845], [133, 904], [164, 946], [178, 990], [150, 1100]];
/** coude : ouverture de l'avant-bras à partir du dessin (positif : la main part vers l'extérieur). */
const brasTel = (p: P2, b: Bras): P2 => {
	const y = p[1], l = 6 + 114 * clamp((y - 850) / 150), avant = doux((xCouture(PLI, y) - p[0]) / l + 0.5) * doux((1130 - y) / 200), r = avant ? tourne(p, TEL.coude, -b.coude * avant) : p;
	return tourne(r, TEL.epaule, b.epaule * doux((xCouture(COUTURE.g, p[1]) - p[0] + Math.max(0, p[1] - 870) * 0.9) / 100));
};

const grille = (nx: number, ny: number, x0: number, y0: number, x1: number, y1: number) => {
	const g = new THREE.PlaneGeometry(1, 1, nx, ny), n = (nx + 1) * (ny + 1), rep: P2[] = [], uv = g.attributes.uv as THREE.BufferAttribute;
	for (let i = 0; i < n; i++) { const u = (i % (nx + 1)) / nx, v = Math.floor(i / (nx + 1)) / ny; rep.push([lerp(x0, x1, u), lerp(y0, y1, v)]); uv.setXY(i, u, 1 - v); }
	return {g, bouge: (f: (p: P2) => P2) => { const a = g.attributes.position as THREE.BufferAttribute; rep.forEach((p, i) => { const r = f(p); a.setXYZ(i, r[0], -r[1], 0); }); a.needsUpdate = true; }};
};
const matiere = (c: HTMLCanvasElement | HTMLImageElement, r: THREE.WebGLRenderer) => { const t = new THREE.Texture(c); t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy(); t.needsUpdate = true; return new THREE.MeshBasicMaterial({map: t, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false}); };

const DESSINS: Record<Exclude<Main, 'poing' | 'telephone'>, (g: CanvasRenderingContext2D, q: 'g' | 'd') => void> = {index: indexPoing, pouce: poucePoing, prise, haltere};
const VX = 400, VY = 180, VL = 270, VH = 260; // zone du visage redessinée à chaque image
const construire = (face: HTMLImageElement, tel: HTMLImageElement, images: Record<string, HTMLImageElement>) => {
	const r = new THREE.WebGLRenderer({antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true}); r.setPixelRatio(1); r.setSize(W, H); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(0, 0);
	const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, W, 0, -H, -10, 10), tout = new THREE.Group(); s.add(tout); let ordre = 0; // l'ordre des calques : 0 à 9 corps, 10 à 19 bras
	const pose = (g: THREE.BufferGeometry, m: THREE.Material, dans: THREE.Object3D = tout) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = ordre++; dans.add(o); return o; };
	const zone = (g: CanvasRenderingContext2D, q: 'g' | 'd', marge: number) => { const c = COUTURE[q], e = q === 'g' ? -40 : LA + 40, m = q === 'g' ? marge : -marge; g.beginPath(); g.moveTo(e, 500); for (let y = 540; y <= 1720; y += 10) g.lineTo(xCouture(c, y) + m * clamp(((marge < 0 ? 862 : 900) - y) / 60), y); g.lineTo(e, 1720); g.closePath(); };
	const tronc = toile((g) => { g.drawImage(face, 0, 0); g.globalCompositeOperation = 'destination-out'; for (const q of ['g', 'd'] as const) { zone(g, q, -14); g.fill(); } });
	const mc = grille(39, 90, 0, 0, LA, HA); pose(mc.g, matiere(tronc, r));
	// visage : sourire effacé, puis bouche et paupières dessinées selon la voix
	const base = toile((g) => { g.drawImage(face, -VX, -VY); g.translate(-VX, -VY); g.fillStyle = PEAU; g.filter = 'blur(3px)'; g.beginPath(); g.ellipse(541, 369, 72, 19, -0.17, 0, 7); g.fill(); g.filter = 'none'; }, VL, VH);
	const vis = toile(() => {}, VL, VH), gv = vis.getContext('2d') as CanvasRenderingContext2D, mv = grille(12, 12, VX, VY, VX + VL, VY + VH), matV = matiere(vis, r); pose(mv.g, matV);
	const visage = (b: number, clin: number) => {
		gv.setTransform(1, 0, 0, 1, 0, 0); gv.clearRect(0, 0, VL, VH); gv.drawImage(base, 0, 0); gv.translate(-VX, -VY); gv.lineCap = 'round'; gv.lineJoin = 'round';
		if (b < 0.07) { gv.strokeStyle = '#9a4b12'; gv.lineWidth = 5; gv.beginPath(); gv.moveTo(486, 377); gv.bezierCurveTo(505, 386, 575, 378, 597, 357); gv.stroke(); }
		else {
			gv.save(); gv.translate(541, 368); gv.rotate(-0.15); const l = 47 - 7 * b, h = 6 + 33 * b, c = () => { gv.beginPath(); gv.moveTo(-l, -2); gv.bezierCurveTo(-l * 0.5, -3 - h * 0.12, l * 0.5, -3 - h * 0.12, l, -4); gv.bezierCurveTo(l * 0.85, h * 0.95, -l * 0.75, h * 1.15, -l, -2); gv.closePath(); };
			c(); gv.fillStyle = '#6b1712'; gv.fill(); gv.save(); c(); gv.clip(); gv.fillStyle = '#e8685a'; gv.beginPath(); gv.ellipse(0, h * 1.0, l * 0.55, h * 0.42, 0, 0, 7); gv.fill(); gv.fillStyle = '#fff'; gv.beginPath(); gv.rect(-l, -14, 2 * l, 14 + Math.min(10, 2 + h * 0.3)); gv.fill(); gv.restore();
			c(); gv.strokeStyle = TRAIT; gv.lineWidth = 4.5; gv.stroke(); gv.restore();
		}
		if (clin > 0.02) for (const [x, y, l, h, a] of [[469, 272, 31, 21, -0.12], [582, 257, 34, 20, 0.02]] as const) { // la paupière descend sur l'œil
			gv.save(); gv.translate(x, y); gv.rotate(a); gv.save(); gv.beginPath(); gv.ellipse(0, 0, l, h, 0, 0, 7); gv.clip(); gv.fillStyle = PEAU; gv.fillRect(-l, -h, 2 * l, 2 * h * clin); gv.restore();
			const yy = -h + 2 * h * clin * 0.86; gv.strokeStyle = '#120a06'; gv.lineWidth = 6; gv.beginPath(); gv.moveTo(-l + 2, yy * 0.4); gv.quadraticCurveTo(0, yy * 1.5 + 2, l - 2, yy * 0.35); gv.stroke(); gv.restore();
		}
		(matV.map as THREE.Texture).needsUpdate = true;
	};
	// sangle, en travers du buste
	const sangle = toile((g) => { const c = () => { g.beginPath(); g.moveTo(790, 470); g.bezierCurveTo(745, 660, 540, 1000, 285, 1330); }; g.lineWidth = 46; g.strokeStyle = '#0b0b0d'; c(); g.stroke(); g.lineWidth = 38; g.strokeStyle = '#26272b'; c(); g.stroke(); g.lineWidth = 34; g.strokeStyle = '#303238'; g.setLineDash([3, 4]); c(); g.stroke(); g.setLineDash([]); g.globalCompositeOperation = 'destination-in'; g.drawImage(face, 0, 0); });
	const ms = grille(12, 40, 0, 0, LA, HA), sangleM = pose(ms.g, matiere(sangle, r));
	const sangleD = pose(ms.g, matiere(toile((g) => { g.translate(LA + 4, 0); g.scale(-1, 1); g.drawImage(sangle, 0, 0); }), r)), msd = grille(12, 40, 0, 0, LA, HA); sangleD.geometry = msd.g;
	// bras : une grille par bras, un dessin par position de main
	ordre = 12;
	const by0 = 500, by1 = 2000, membre = (q: 'g' | 'd') => {
		const x0 = q === 'g' ? -90 : 700, x1 = q === 'g' ? 470 : LA + 94;
		const dessin = (main: Bras['main']) => toile((g) => { g.translate(-x0, -by0); g.save(); zone(g, q, 10); g.clip(); g.drawImage(face, 0, 0); g.restore();
			if (main !== 'poing' && main !== 'telephone') { if (q === 'd') { g.translate(LA + 4, 0); g.scale(-1, 1); } DESSINS[main](g, q); } }, x1 - x0, by1 - by0);
		const m = grille(26, 90, x0, by0, x1, by1), mats = Object.fromEntries((['poing', 'index', 'pouce', 'prise', 'haltere'] as const).map((n) => [n, matiere(dessin(n), r)])) as Record<Exclude<Main, 'telephone'>, THREE.MeshBasicMaterial>, o = pose(m.g, mats.poing);
		return {m, mats, o};
	};
	const B = {g: membre('g'), d: membre('d')};
	const mt = grille(140, 200, TEL.x0, TEL.y0, TEL.x1, TEL.y1), telO = pose(mt.g, matiere(toile((g) => { // coupé le long de la couture, comme les autres bras
		g.scale(2, 2); g.translate(-TEL.x0, -TEL.y0); g.beginPath(); g.moveTo(-90, 300); for (let y = 300; y <= 1180; y += 10) g.lineTo(y > 925 ? 470 : xCouture(COUTURE.g, y) + 10 * clamp((900 - y) / 60), y); g.lineTo(-90, 1180); g.clip(); g.drawImage(tel, TEL.x0, TEL.y0, TEL.x1 - TEL.x0, TEL.y1 - TEL.y0); }, 1120, 1600), r));
	const reserve: Record<string, THREE.MeshBasicMaterial> = {}, plans = Array.from({length: 5}, () => { const o = pose(new THREE.PlaneGeometry(1, 1), B.g.mats.poing, s); o.visible = false; return o; });
	return {r, dessiner: (o: Pose) => {
		tout.position.set(o.x - 585 * o.k, -o.y, 0); tout.scale.setScalar(o.k); const f = (p: P2) => corps(p, o);
		mc.bouge(f); mv.bouge(f); visage(clamp(o.bouche), clamp(o.clin)); sangleM.visible = o.sangle === 'g'; sangleD.visible = o.sangle === 'd'; if (o.sangle) { ms.bouge(f); msd.bouge(f); }
		for (const q of ['g', 'd'] as const) { const b = o[q], t = b.main === 'telephone'; B[q].o.visible = !t; if (q === 'g') telO.visible = t; if (b.main === 'telephone') { mt.bouge((p) => corps(brasTel(p, b), {...o, tete: 0})); continue; } B[q].o.material = B[q].mats[b.main]; B[q].m.bouge((p) => corps(bras(q, p, b), {...o, tete: 0})); /* une main levée ne penche pas avec la tête */ }
		plans.forEach((m, i) => { // photos : posées à plat, sans déformation
			const c = o.couches?.[i]; m.visible = !!c; if (!c) return; const im = images[c.img]; m.material = reserve[c.img] ??= matiere(im, r); const h = (c.w * im.naturalHeight) / im.naturalWidth, [px, py] = c.pivot ?? [0, 0]; let x = c.x ?? 0, y = c.y ?? 0;
			if (c.accroche) { const [u, v] = f(c.accroche); x = o.x + (u - 585) * o.k; y = o.y + v * o.k; }
			const a = c.rot ?? 0, dx = (0.5 - px) * c.w, dy = (0.5 - py) * h; m.scale.set(c.w, h, 1); m.position.set(x + dx * Math.cos(a) - dy * Math.sin(a), -(y + dx * Math.sin(a) + dy * Math.cos(a)), 0); m.rotation.z = -a; m.renderOrder = [-10, 10, 20][c.rang] + i * 0.1;
		});
		r.render(s, cam);
	}};
};

const charger = (u: string) => new Promise<HTMLImageElement>((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => non(new Error(u)); i.src = staticFile(u); });
const IMAGES = ['objets/gourde.png', 'plans/table.png', 'plans/ombre.png', 'photos/noire-complete.png', 'photos/noire-etui.png', 'photos/noire-pochette.png'];
export const Avatar: React.FC<{pose: Pose}> = ({pose}) => {
	const hote = React.useRef<HTMLDivElement>(null), [m, setM] = React.useState<ReturnType<typeof construire> | null>(null), [h] = React.useState(() => delayRender('avatar'));
	React.useEffect(() => { Promise.all([charger('avatar/face.png'), charger('avatar/bras-telephone.png'), ...IMAGES.map(charger)]).then(([a, b, ...l]) => { const c = construire(a, b, Object.fromEntries(l.map((im, i) => [IMAGES[i], im]))); c.r.domElement.style.cssText = `width:${W}px;height:${H}px;display:block`; hote.current?.appendChild(c.r.domElement); setM(c); }); }, []);
	React.useLayoutEffect(() => { if (m) { m.dessiner(pose); continueRender(h); } }, [m, pose, h]);
	return <div ref={hote} style={{position: 'absolute', inset: 0}} />;
};
