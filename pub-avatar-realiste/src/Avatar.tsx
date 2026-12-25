import React from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';
import * as THREE from 'three';
import {clamp, doux, H, lerp, W} from './outils';

/* Le dessin de l'avatar, éclairé par preparation/volume.py, est posé sur une grille de points, et ce sont les points qui bougent.
   Toutes les coordonnées sont celles de actifs/face.png (1170 x 2835, y vers le bas). */
const LA = 1170, HA = 2835;
type P2 = [number, number];
/** poing : bras du dessin ; telephone et prise : avant-bras levé, avec le téléphone ou avec un objet passé entre la paume et les doigts. */
export type Main = 'poing' | 'telephone' | 'prise';
export type Bras = {epaule: number; coude: number; poignet: number; main: Main};
export type Pose = {x: number; y: number; k: number; tete: number; bascule: number; saut: number; g: Bras; d: Bras; bouche: number; clin: number; sangle?: 'g' | 'd'; balance: number; couches?: Couche[]};
/** Photo du produit ou du décor : à l'écran (x, y : coin haut gauche ; w : largeur), sur le corps (accroche : point du dessin) ou dans une main levée (main). pivot : point de l'image posé là, de 0 à 1.
 *  rang : 0 derrière l'avatar, 1 devant son corps, 2 devant ses bras mais derrière les doigts, 3 devant tout. ombre : force de l'ombre portée. */
export type Couche = {img: string; w: number; x?: number; y?: number; accroche?: P2; main?: 'g' | 'd'; pivot?: P2; rot?: number; rang: 0 | 1 | 2 | 3; ombre?: number; miroir?: boolean};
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
/** Bras levé : un dessin à part (bras-telephone, bras-prise, bras-doigts), déjà plié, dans le repère de face.png. Celui de droite est le même, en miroir. */
const TEL = {x0: -90, y0: 380, x1: 470, y1: 1180, epaule: [225, 700] as P2, coude: [100, 1070] as P2, paume: [41, 631] as P2};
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


const AX = LA + 4, VX = 400, VY = 180, VL = 270, VH = 260; // axe du miroir ; zone du visage redessinée à chaque image
export const IMAGES = ['sac', 'pochette', 'porte-gourde', 'haltere'];
const construire = (im: Record<string, HTMLImageElement>) => {
	const face = im.face, r = new THREE.WebGLRenderer({antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true}); r.setPixelRatio(1); r.setSize(W, H); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(0, 0);
	const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, W, 0, -H, -10, 10), tout = new THREE.Group(); s.add(tout); let ordre = 0; // 0 à 9 corps, 12 à 19 bras, 25 doigts
	const pose = (g: THREE.BufferGeometry, m: THREE.Material, dans: THREE.Object3D = tout) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = ordre++; dans.add(o); return o; };
	const zone = (g: CanvasRenderingContext2D, q: 'g' | 'd', marge: number) => { const c = COUTURE[q], e = q === 'g' ? -40 : LA + 40, m = q === 'g' ? marge : -marge; g.beginPath(); g.moveTo(e, 500); for (let y = 540; y <= 1720; y += 10) g.lineTo(xCouture(c, y) + m * clamp(((marge < 0 ? 862 : 900) - y) / 60), y); g.lineTo(e, 1720); g.closePath(); };
	const tronc = toile((g) => { g.drawImage(face, 0, 0); g.globalCompositeOperation = 'destination-out'; for (const q of ['g', 'd'] as const) { zone(g, q, -14); g.fill(); } });
	const mc = grille(39, 90, 0, 0, LA, HA); pose(mc.g, matiere(tronc, r));
	// visage : bouche et paupières dessinées selon la voix
	const vis = toile(() => {}, VL, VH), gv = vis.getContext('2d') as CanvasRenderingContext2D, mv = grille(12, 12, VX, VY, VX + VL, VY + VH), matV = matiere(vis, r); pose(mv.g, matV);
	const visage = (b: number, clin: number) => {
		gv.setTransform(1, 0, 0, 1, 0, 0); gv.clearRect(0, 0, VL, VH); gv.drawImage(face, -VX, -VY); gv.translate(-VX, -VY); gv.lineCap = gv.lineJoin = 'round';
		gv.save(); gv.translate(541, 368); gv.rotate(-0.13);
		const l = 45 - 6 * b, h = 30 * b, haut = () => { gv.moveTo(-l, 0); gv.bezierCurveTo(-l * 0.5, -2 - h * 0.14, l * 0.5, -2 - h * 0.14, l, -4); }, bas = (e: number) => gv.bezierCurveTo(l * 0.75, 7 + h * 0.95 + e, -l * 0.7, 9 + h * 1.1 + e, -l, 0);
		// lèvres : un ton plus rosé que la peau, la lèvre du bas prend la lumière
		gv.filter = 'blur(1.6px)'; gv.fillStyle = 'rgba(176,92,74,.62)'; gv.beginPath(); gv.moveTo(-l - 3, 1); gv.bezierCurveTo(-l * 0.5, -11 - h * 0.14, -8, -13 - h * 0.14, 0, -9 - h * 0.14); gv.bezierCurveTo(8, -14 - h * 0.14, l * 0.5, -12 - h * 0.14, l + 3, -4); bas(9); gv.fill();
		gv.fillStyle = 'rgba(255,214,190,.38)'; gv.beginPath(); gv.ellipse(-3, 11 + h * 0.82, l * 0.42, 3.4, 0, 0, 7); gv.fill(); gv.filter = 'none';
		if (b < 0.07) { gv.strokeStyle = 'rgba(96,38,26,.9)'; gv.lineWidth = 3.4; gv.beginPath(); gv.moveTo(-l - 3, -2); gv.bezierCurveTo(-l * 0.5, 5, l * 0.5, 5, l + 4, -8); gv.stroke(); }
		else {
			const c = () => { gv.beginPath(); haut(); bas(-6); gv.closePath(); };
			c(); gv.fillStyle = '#3d1210'; gv.fill(); gv.save(); c(); gv.clip(); gv.filter = 'blur(1.5px)'; gv.fillStyle = '#b5534a'; gv.beginPath(); gv.ellipse(0, h * 1.02, l * 0.55, h * 0.42, 0, 0, 7); gv.fill(); gv.fillStyle = '#efe9e2'; gv.beginPath(); gv.rect(-l, -14, 2 * l, 13 + Math.min(10, 2 + h * 0.36)); gv.fill();
			gv.fillStyle = 'rgba(40,10,8,.45)'; gv.fillRect(-l, -14, 2 * l, 11); gv.restore(); gv.strokeStyle = 'rgba(96,38,26,.75)'; gv.lineWidth = 2.4; c(); gv.stroke();
		}
		gv.restore();
		if (clin > 0.02) for (const [x, y, l2, h2, a, peau] of [[469, 272, 31, 21, -0.12, '#ffd195'], [582, 257, 34, 20, 0.02, '#e6a672']] as const) { // la paupière descend sur l'œil
			gv.save(); gv.translate(x, y); gv.rotate(a); gv.save(); gv.beginPath(); gv.ellipse(0, 0, l2, h2, 0, 0, 7); gv.clip(); const d = gv.createLinearGradient(0, -h2, 0, h2); d.addColorStop(0, peau); d.addColorStop(1, '#b98a68'); gv.fillStyle = d; gv.fillRect(-l2, -h2, 2 * l2, 2 * h2 * clin); gv.restore();
			const yy = -h2 + 2 * h2 * clin * 0.86; gv.strokeStyle = '#1a0f0a'; gv.lineWidth = 5; gv.beginPath(); gv.moveTo(-l2 + 2, yy * 0.4); gv.quadraticCurveTo(0, yy * 1.5 + 2, l2 - 2, yy * 0.35); gv.stroke(); gv.restore();
		}
		(matV.map as THREE.Texture).needsUpdate = true;
	};
	// sangle, en travers du buste, avec son ombre sur le tissu
	const sangle = toile((g) => { const c = (d = 0) => { g.beginPath(); g.moveTo(790 + d, 470 + d); g.bezierCurveTo(745 + d, 660 + d, 540 + d, 1000 + d, 285 + d, 1330 + d); }; g.filter = 'blur(9px)'; g.lineWidth = 50; g.strokeStyle = 'rgba(0,10,40,.5)'; c(9); g.stroke(); g.filter = 'none'; g.lineWidth = 42; g.strokeStyle = '#121315'; c(); g.stroke(); g.lineWidth = 36; g.strokeStyle = '#24262a'; c(); g.stroke(); g.lineWidth = 34; g.strokeStyle = '#31343a'; g.setLineDash([2, 4]); c(); g.stroke(); g.setLineDash([]); g.globalAlpha = 0.25; g.lineWidth = 9; g.strokeStyle = '#8a9099'; c(-6); g.stroke(); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(face, 0, 0); });
	const ms = grille(12, 40, 0, 0, LA, HA), sangleM = pose(ms.g, matiere(sangle, r));
	const msd = grille(12, 40, 0, 0, LA, HA), sangleD = pose(msd.g, matiere(toile((g) => { g.translate(AX, 0); g.scale(-1, 1); g.drawImage(sangle, 0, 0); }), r));
	// bras : le bras du dessin, puis le bras levé (dos de la main, et doigts qui passent devant l'objet)
	const leve = (n: string) => matiere(toile((g) => { // coupé le long de la couture, comme le bras du dessin
		g.scale(2, 2); g.translate(-TEL.x0, -TEL.y0); g.beginPath(); g.moveTo(-90, 300); for (let y = 300; y <= 1180; y += 10) g.lineTo(y > 925 ? 470 : xCouture(COUTURE.g, y) + 10 * clamp((900 - y) / 60), y); g.lineTo(-90, 1180); g.clip(); g.drawImage(im[n], TEL.x0, TEL.y0, TEL.x1 - TEL.x0, TEL.y1 - TEL.y0); }, 1120, 1600), r);
	const mT = leve('bras-telephone'), mP = leve('bras-prise'), mD = leve('bras-doigts');
	const membre = (q: 'g' | 'd', n: number) => {
		const x0 = q === 'g' ? -90 : 700, x1 = q === 'g' ? 470 : LA + 94, m = grille(26, 90, x0, 500, x1, 2000), l = grille(140, 200, TEL.x0, TEL.y0, TEL.x1, TEL.y1);
		ordre = 12 + n; const bas = pose(m.g, matiere(toile((g) => { g.translate(-x0, -500); zone(g, q, 10); g.clip(); g.drawImage(face, 0, 0); }, x1 - x0, 1500), r)), haut = pose(l.g, mP); ordre = 25 + n; return {m, l, bas, haut, doigts: pose(l.g, mD)};
	};
	const B = {g: membre('g', 0), d: membre('d', 2)};
	/** Point du bras levé, dans le repère du dessin. */
	const surBras = (q: 'g' | 'd', p: P2, b: Bras, o: Pose): P2 => { const [x, y] = brasTel(p, b); return corps(q === 'g' ? [x, y] : [AX - x, y], {...o, tete: 0}); };
	const photos: Record<string, {m: THREE.MeshBasicMaterial; o: THREE.MeshBasicMaterial; h: number}> = {}, FLOU = 40;
	for (const n of IMAGES) { const i = im[n], l = 300, h = Math.round((l * i.naturalHeight) / i.naturalWidth), o = matiere(toile((g) => { g.filter = 'brightness(0) blur(11px)'; g.drawImage(i, FLOU, FLOU, l, h); }, l + 2 * FLOU, h + 2 * FLOU), r); photos[n] = {m: matiere(i, r), o, h: i.naturalHeight / i.naturalWidth}; }
	const plans = Array.from({length: 4}, () => [0, 1].map(() => { const o = pose(new THREE.PlaneGeometry(1, 1), mP, s); o.visible = false; return o; }));
	return {r, dessiner: (o: Pose) => {
		tout.position.set(o.x - 585 * o.k, -o.y, 0); tout.scale.setScalar(o.k); const f = (p: P2) => corps(p, o), ecran = ([u, v]: P2): P2 => [o.x + (u - 585) * o.k, o.y + v * o.k];
		mc.bouge(f); mv.bouge(f); visage(clamp(o.bouche), clamp(o.clin)); sangleM.visible = o.sangle === 'g'; sangleD.visible = o.sangle === 'd'; if (o.sangle) { ms.bouge(f); msd.bouge(f); }
		for (const q of ['g', 'd'] as const) { const b = o[q], n = B[q], l = b.main !== 'poing'; n.bas.visible = !l; n.haut.visible = l; n.doigts.visible = b.main === 'prise'; if (l) { n.haut.material = b.main === 'prise' ? mP : mT; n.l.bouge((p) => surBras(q, p, b, o)); } else n.m.bouge((p) => f(bras(q, p, b))); }
		plans.forEach(([m, ombre], i) => { // photos : posées à plat, sans déformation
			const c = o.couches?.[i]; m.visible = !!c; ombre.visible = !!c?.ombre; if (!c) return; const {m: mat, o: matO, h: ratio} = photos[c.img], h = c.w * ratio, [px, py] = c.pivot ?? [0, 0]; let x = c.x ?? 0, y = c.y ?? 0, a = c.rot ?? 0;
			if (c.accroche) [x, y] = ecran(f(c.accroche));
			if (c.main) { const [u, v] = TEL.paume, p0 = surBras(c.main, [u, v], o[c.main], o), p1 = surBras(c.main, [u, v - 90], o[c.main], o); [x, y] = ecran(p0); a += Math.atan2(p1[0] - p0[0], p0[1] - p1[1]); }
			const dx = (0.5 - px) * c.w, dy = (0.5 - py) * h, X = x + dx * Math.cos(a) - dy * Math.sin(a), Y = y + dx * Math.sin(a) + dy * Math.cos(a), z = c.miroir ? -1 : 1; m.material = mat; m.scale.set(c.w * z, h, 1); m.position.set(X, -Y, 0); m.rotation.z = -a; m.renderOrder = [-10, 10, 20, 30][c.rang] + i * 0.1;
			if (c.ombre) { const e = 1 + (2 * FLOU) / 300; ombre.material = matO; matO.opacity = c.ombre; ombre.scale.set(c.w * e * z, h + (c.w * 2 * FLOU) / 300, 1); ombre.position.set(X + c.w * 0.05, -(Y + c.w * 0.07), 0); ombre.rotation.z = -a; ombre.renderOrder = m.renderOrder - 0.05; }
		});
		r.render(s, cam);
	}};
};

const TOUT = ['face', 'bras-telephone', 'bras-prise', 'bras-doigts', ...IMAGES];
const charger = (n: string) => new Promise<HTMLImageElement>((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => non(new Error(n)); i.src = staticFile(`actifs/${n}.png`); });
export const Avatar: React.FC<{pose: Pose}> = ({pose}) => {
	const hote = React.useRef<HTMLDivElement>(null), [m, setM] = React.useState<ReturnType<typeof construire> | null>(null), [h] = React.useState(() => delayRender('avatar'));
	React.useEffect(() => { Promise.all(TOUT.map(charger)).then((l) => { const c = construire(Object.fromEntries(l.map((i, k) => [TOUT[k], i]))); c.r.domElement.style.cssText = `width:${W}px;height:${H}px;display:block`; hote.current?.appendChild(c.r.domElement); setM(c); }); }, []);
	React.useLayoutEffect(() => { if (m) { m.dessiner(pose); continueRender(h); } }, [m, pose, h]);
	return <div ref={hote} style={{position: 'absolute', inset: 0}} />;
};
