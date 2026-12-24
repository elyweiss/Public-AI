/** Visage dessiné sur la tête : yeux ovales, sourcils et bouche d'un trait. */
import * as THREE from 'three';
import {TETE, teinte, type Corps} from './corps';
import {clamp} from './outils';
export type Expr = {oeil: number; rire: number; rx: number; ry: number; sg: [number, number, number]; sd: [number, number, number]; sourire: number; large: number; ouvre: number; bx: number};
// sourcils : [hauteur, inclinaison (+ triste, - fâché), courbure] ; sd = côté gauche de l'écran
export const EXPR: Record<string, Expr> = {
	pensif: {oeil: 1, rire: 0, rx: 0.05, ry: 0.05, sd: [0.05, -0.05, 0.05], sg: [0.0, 0.22, 0.03], sourire: -0.35, large: 0.12, ouvre: 0, bx: 0.03},
	reve: {oeil: 1.08, rire: 0, rx: -0.08, ry: 0.09, sd: [0.09, 0.12, 0.07], sg: [0.09, 0.12, 0.07], sourire: 0.5, large: 0.13, ouvre: 0, bx: 0},
	triste: {oeil: 0.88, rire: 0, rx: 0, ry: -0.05, sd: [0.0, 0.34, 0.035], sg: [0.0, 0.34, 0.035], sourire: -0.95, large: 0.16, ouvre: 0, bx: 0},
	soupir: {oeil: 0.12, rire: 0, rx: 0, ry: -0.05, sd: [-0.01, 0.4, 0.03], sg: [-0.01, 0.4, 0.03], sourire: -0.8, large: 0.12, ouvre: 0, bx: 0},
	fache: {oeil: 0.86, rire: 0, rx: 0, ry: 0, sd: [-0.075, -0.42, 0.01], sg: [-0.06, -0.42, 0.01], sourire: -0.8, large: 0.16, ouvre: 0, bx: 0},
	content: {oeil: 1, rire: 0, rx: 0, ry: 0, sd: [0.06, 0.06, 0.07], sg: [0.06, 0.06, 0.07], sourire: 1, large: 0.2, ouvre: 0, bx: 0},
	ravi: {oeil: 1, rire: 1, rx: 0, ry: 0, sd: [0.09, 0.08, 0.08], sg: [0.09, 0.08, 0.08], sourire: 1.1, large: 0.27, ouvre: 0.75, bx: 0},
	concentre: {oeil: 0.92, rire: 0, rx: 0, ry: -0.07, sd: [0.01, -0.08, 0.05], sg: [0.03, -0.04, 0.05], sourire: 0.8, large: 0.17, ouvre: 0, bx: 0},
};
export const melExpr = (a: Expr, b: Expr, p: number): Expr => { const m = (x: number, y: number) => x + (y - x) * p, m3 = (x: number[], y: number[]) => x.map((v, i) => m(v, y[i])) as [number, number, number]; return {oeil: m(a.oeil, b.oeil), rire: m(a.rire, b.rire), rx: m(a.rx, b.rx), ry: m(a.ry, b.ry), sg: m3(a.sg, b.sg), sd: m3(a.sd, b.sd), sourire: m(a.sourire, b.sourire), large: m(a.large, b.large), ouvre: m(a.ouvre, b.ouvre), bx: m(a.bx, b.bx)}; };
const T = 1536, R = 1.2, NOIR = '#17120f', PEAU = '#ffffff';
export class Tete {
	c = document.createElement('canvas'); tex: THREE.CanvasTexture; mesh: THREE.Mesh; base: Float32Array;
	constructor(mat: THREE.MeshPhysicalMaterial) {
		this.c.width = this.c.height = T; this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
		const g = new THREE.SphereGeometry(TETE, 110, 80, -Math.PI, Math.PI * 2); const p = g.attributes.position, uv = g.attributes.uv;
		for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let lo = Math.atan2(x, z); if (Math.abs(x) < 1e-6 && z < 0) lo = 3; uv.setXY(i, 0.5 + clamp(lo, -R, R) / R / 2, 0.5 + clamp(Math.asin(clamp(y / TETE, -1, 1)), -R, R) / R / 2); }
		g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); this.base = p.array as Float32Array;
		const m = mat.clone(); m.map = this.tex; m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= mix(0.1, 1.0, smoothstep(0.0, 0.6, texture2D(map, vMapUv).g));\n#include <opaque_fragment>'); }; this.mesh = new THREE.Mesh(g, m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.rotation.order = 'YXZ'; this.mesh.scale.set(1, 1.035, 1);
	}
	ombre(c: Corps) {
		const me = this.mesh; me.updateMatrixWorld(); const a = me.geometry.attributes.color, col = a.array as Float32Array, v = new THREE.Vector3(), n = new THREE.Vector3();
		for (let i = 0; i < a.count; i++) { n.fromArray(this.base, i * 3); v.copy(n).applyMatrix4(me.matrixWorld); n.normalize().applyQuaternion(me.quaternion); teinte(col, i * 3, c.ao(v.x, v.y, v.z, n.x, n.y, n.z, true, false)); }
		a.needsUpdate = true;
	}
	dessiner(e: Expr) {
		const g = this.c.getContext('2d') as CanvasRenderingContext2D, k = T / 2 / R, X = (x: number) => T / 2 + x * k, Y = (y: number) => T / 2 - y * k;
		g.fillStyle = PEAU; g.fillRect(0, 0, T, T); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = NOIR;
		for (const s of [-1, 1]) {
			const x = s * 0.3 + e.rx, y = 0.0 + e.ry, ferme = Math.max(e.rire, clamp(1 - e.oeil * 1.6));
			if (e.rire > 0.5) { g.lineWidth = 0.034 * k; g.beginPath(); g.moveTo(X(x - 0.085), Y(y - 0.02)); g.quadraticCurveTo(X(x), Y(y + 0.1), X(x + 0.085), Y(y - 0.02)); g.stroke(); }
			else if (ferme > 0.6) { g.lineWidth = 0.03 * k; g.beginPath(); g.moveTo(X(x - 0.07), Y(y - 0.01)); g.quadraticCurveTo(X(x), Y(y - 0.05), X(x + 0.07), Y(y - 0.01)); g.stroke(); }
			else {
				const ry = 0.108 * Math.min(1.1, e.oeil) * (1 - e.rire * 1.4); g.beginPath(); g.ellipse(X(x), Y(y), 0.061 * k, Math.max(0.015, ry) * k, 0, 0, 7); g.fill();
				if (ry > 0.05) { g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(X(x - 0.018), Y(y + ry * 0.45), 0.014 * k, 0.02 * k, 0, 0, 7); g.fill(); g.fillStyle = NOIR; }
			}
			const [h, a, c] = s < 0 ? e.sd : e.sg, yb = 0.27 + h, xi = s * 0.2 + e.rx * 0.4, xo = s * 0.42 + e.rx * 0.4, yi = yb + a * 0.13, yo = yb - a * 0.13;
			// sourcil : un trait plus épais au milieu
			const pts = Array.from({length: 25}, (_, i) => { const p = i / 24; return [xi + (xo - xi) * p, yi + (yo - yi) * p + c * 4 * p * (1 - p), 0.011 + 0.012 * Math.sin(Math.PI * (0.12 + p * 0.78))]; });
			for (const [px, py, r] of pts.flatMap((p, i) => (i ? [0.25, 0.5, 0.75, 1].map((q) => p.map((v, j) => pts[i - 1][j] + (v - pts[i - 1][j]) * q)) : [p]))) { g.beginPath(); g.arc(X(px), Y(py), r * k, 0, 7); g.fill(); }
		}
		const my = -0.36, w = e.large, c = e.sourire * w * 0.55, x = e.bx;
		if (e.ouvre > 0.08) {
			const b = w * 0.95 * e.ouvre; g.save(); const l = new Path2D(); l.moveTo(X(x - w), Y(my + 0.045)); l.quadraticCurveTo(X(x), Y(my + 0.0), X(x + w), Y(my + 0.045)); l.bezierCurveTo(X(x + w * 0.85), Y(my - b), X(x - w * 0.85), Y(my - b), X(x - w), Y(my + 0.045)); l.closePath(); g.fillStyle = '#3a1512'; g.fill(l); g.clip(l);
			g.fillStyle = '#e0645c'; g.beginPath(); g.ellipse(X(x), Y(my - b * 0.86), w * 0.62 * k, b * 0.42 * k, 0, 0, 7); g.fill(); g.restore(); g.strokeStyle = NOIR; g.lineWidth = 0.022 * k; g.stroke(l);
		} else { g.lineWidth = 0.027 * k; g.beginPath(); g.moveTo(X(x - w), Y(my + c / 2)); g.quadraticCurveTo(X(x), Y(my - c * 1.5), X(x + w), Y(my + c / 2)); g.stroke(); }
		this.tex.needsUpdate = true;
	}
}
