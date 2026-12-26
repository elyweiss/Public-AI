import {Easing} from 'remotion';
export const W = 1080, H = 1920, FPS = 30;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const doux = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const E = {pose: Easing.bezier(0.5, 0, 0.15, 1), arrive: Easing.bezier(0.16, 1, 0.3, 1), rebond: (x: number) => (x >= 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(9 * x))};
/** Avancement de 0 à 1 entre a et a + d. */
export const at = (t: number, a: number, d: number, e: (x: number) => number = E.pose) => e(clamp((t - a) / d));
/** Suit des étapes [instant, valeur] : chaque changement prend d secondes. */
export const etapes = (t: number, l: [number, number][], d = 0.4) => l.slice(1).reduce((v, [a, x]) => lerp(v, x, at(t, a, d)), l[0][1]);
