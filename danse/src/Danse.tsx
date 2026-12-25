import React from 'react';
import {AbsoluteFill, continueRender, delayRender, getInputProps, staticFile, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {ambiance} from './lumiere';
import {MOMENTS, lieu} from './Lieux';
import {FPS, H, W, clamp, doux} from './outils';
import {Public} from './Public';
import {Danseur, TAILLE} from './tenue/Danseur';
import {type Plan, configurer, lire, mesure, pose} from './tenue/mouvement';
import {EXPR, melExpr} from './tenue/visage';

const construire = async () => {
	// tissu : seulement les images de cette partie ; « premiere » est le numéro de la première
	const e = getInputProps() as {tissu?: string; premiere?: number}, plan: Plan = await (await fetch(staticFile('plan.json'))).json(), tissu = new Int16Array(await (await fetch(staticFile(e.tissu ?? 'tissu.bin'))).arrayBuffer()), premiere = e.premiere ?? 0, C = MOMENTS[plan.moment] ?? MOMENTS.jour; configurer(plan);
	const r = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true}); r.setPixelRatio(1); r.setSize(W, H); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = C.expo; r.shadowMap.enabled = true;
	const l = lieu(plan.lieu, plan.moment), s = new THREE.Scene(); s.background = l.ciel; s.fog = new THREE.Fog(C.brume, C.pres, C.loin); s.environment = ambiance(r); s.environmentIntensity = C.env;
	const k = new THREE.DirectionalLight(C.soleil, C.force); k.position.set(...C.dir); k.target.position.set(0, 0.8, -0.6); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.radius = 2.6; k.shadow.normalBias = 0.012; Object.assign(k.shadow.camera, {left: -2.7, right: 2.7, top: 2.6, bottom: -2.6, near: 1, far: 14});
	const contre = new THREE.DirectionalLight(C.contre, C.fcontre); contre.position.set(2.5, 4, -5); s.add(k, k.target, contre, new THREE.HemisphereLight(C.ciel, C.sol, C.hemi));
	const d = new Danseur(plan.couleurs, plan.lunettes), p = new Public(plan.public.nombre, plan.public.tape, plan.public.voiles), cam = new THREE.PerspectiveCamera(29, W / H, 0.5, 60); s.add(l.groupe, d.groupe, p.groupe);
	/** Moyenne douce d'une grandeur de la danse autour de t : la caméra et le visage ne sursautent pas. */
	const moyenne = (t: number, large: number, f: (k: number[]) => number) => { let a = 0, b = 0; for (let i = -6; i <= 6; i++) { const w = 1 + Math.cos((i / 7) * Math.PI); a += w * f(lire(t + (i / 6) * large)); b += w; } return a / b; };
	return {toile: r.domElement, dessiner: (f: number) => {
		const t = f / FPS, q = pose(t), m = mesure(t), n = f - premiere; if (n < 0 || (n + 1) * TAILLE > tissu.length) throw new Error('tissu manquant pour l’image ' + f);
		// il sourit, et rit quand les bras s'ouvrent ou pendant un tour
		const tourne = Math.abs(lire(t + 0.3)[0] - lire(t - 0.3)[0]) / 0.6, joie = clamp(moyenne(t, 0.5, (x) => doux((Math.max(x[4], x[7]) + 0.3) / 0.35)) * 0.9 + doux((tourne - 60) / 120) * 0.6), e = melExpr(EXPR.content, {...EXPR.ravi, rire: 0}, joie), cl = (t * 0.37 + 0.4) % 1; e.oeil *= cl < 0.045 ? Math.abs(cl / 0.0225 - 1) : 1; e.ouvre += 0.12 * joie * Math.max(0, Math.sin(m * Math.PI));
		d.maj(q, e, tissu, n); p.maj(t); l.maj(t);
		// caméra : elle tourne doucement, s'approche quand il se penche et le suit un peu quand il se déplace
		const a = 0.15 * Math.sin(t * 0.17 - 1.05) + 0.03 * Math.sin(t * 0.7), pres = doux(moyenne(t, 1.4, (x) => x[1]) / 38), dist = 5.4 - 0.75 * pres + 0.06 * Math.sin(t * 0.9), cy = 1.0 - 0.03 * pres, cx = 0.7 * moyenne(t, 0.8, (x) => x[10]);
		cam.position.set(cx + Math.sin(a) * dist, cy + 0.32 + 0.02 * Math.sin(t * 1.1), Math.cos(a) * dist); cam.lookAt(cx + 0.02 * Math.sin(t * 0.8), cy, 0); r.render(s, cam);
	}};
};
let monde: ReturnType<typeof construire> | undefined;
export const Danse: React.FC = () => {
	const f = useCurrentFrame(), hote = React.useRef<HTMLDivElement>(null);
	React.useLayoutEffect(() => { const h = delayRender('image ' + f); monde ??= construire(); monde.then((m) => { if (hote.current && m.toile.parentNode !== hote.current) hote.current.appendChild(m.toile); m.dessiner(f); continueRender(h); }); }, [f]);
	return <AbsoluteFill><div ref={hote} /></AbsoluteFill>;
};
