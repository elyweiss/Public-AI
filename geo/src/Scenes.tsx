import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {geoGraticule10, geoInterpolate, geoOrthographic, geoPath} from 'd3-geo';
import {C, E, FONT, GrandNombre, H, W, at, clamp, compter, lerp, useT} from './base';
import type {Donnees, MotVoix, Nombre, P2, Plan} from './types';
import {chemin} from './Atlas';

const plein: React.CSSProperties = {position: 'absolute', width: '100%', height: '100%', objectFit: 'cover'};
const Vue: React.FC<{src: string; t: number; a: number; b: number; sens: number}> = ({src, t, a, b, sens}) => {
	const k = (t - a) / Math.max(1.5, b - a + 0.8);
	return <Img src={staticFile(src)} style={{...plein, transform: `scale(${1.1 + 0.1 * k}) translate(${sens * (14 - 28 * k)}px,${-10 + 20 * k}px)`}} />;
};
const Voile: React.FC = () => <AbsoluteFill style={{background: 'linear-gradient(rgba(6,8,14,.72) 0%,rgba(6,8,14,.5) 17%,rgba(6,8,14,0) 36%,rgba(6,8,14,0) 72%,rgba(6,8,14,.45) 100%)'}} />;

/** Images : trois mises en scène qui alternent d'une fois à l'autre. */
export const Photos: React.FC<{d: Donnees; p: Plan}> = ({p}) => {
	const t = useT(), l = p.images ?? [], fin = p.b;
	const bout = (i: number) => l[i + 1]?.t ?? fin;
	let corps: React.ReactNode;
	if (p.mode === 0) {
		// Lamelles verticales qui montent l'une après l'autre.
		const B = 6;
		corps = l.map((im, i) => (i === 0 || t > im.t - 0.05 ? (
			<React.Fragment key={i}>{(i === 0 ? [0] : Array.from({length: B}, (_, k) => k)).map((k) => {
				const e = i === 0 ? 1 : at(t, im.t + k * 0.055, 0.7, E.pose), w = i === 0 ? W : W / B;
				if (e <= 0) return null;
				return <div key={k} style={{position: 'absolute', left: k * w, top: 0, width: w + (i ? 1 : 0), height: H, overflow: 'hidden', transform: `translateY(${(1 - e) * (k % 2 ? -H : H)}px)`}}><div style={{position: 'absolute', left: -k * w, top: 0, width: W, height: H}}><Vue src={im.src} t={t} a={im.t} b={bout(i)} sens={i % 2 ? -1 : 1} /></div></div>;
			})}</React.Fragment>
		) : null));
	} else if (p.mode === 1) {
		// Cartes en profondeur : la nouvelle passe devant, les autres reculent.
		const act = l.reduce((n, im, i) => (t >= im.t ? i : n), 0);
		corps = (
			<>
				<div style={{position: 'absolute', inset: -80, filter: 'blur(38px) brightness(.42) saturate(1.2)'}}>{l.map((im, i) => (i <= act ? <Img key={i} src={staticFile(im.src)} style={{...plein, opacity: i ? at(t, im.t, 0.6) : 1}} /> : null))}</div>
				{l.map((im, i) => {
					if (t < im.t - 0.02) return null;
					const e = i === 0 ? at(t, p.a + 0.15, 0.9) : at(t, im.t, 0.95), r = l.slice(i + 1).reduce((n, x) => n + at(t, x.t, 0.8, E.pose), 0), vit = Math.sin(t * 0.8 + i) * 2.2;
					return <div key={i} style={{position: 'absolute', left: 130, top: 440, width: 820, height: 1010, transform: `perspective(1700px) translateY(${(1 - e) * 1200 - r * 74}px) translateZ(${-r * 190}px) rotateX(${(1 - e) * -34 + r * 3}deg) rotateY(${vit + (1 - e) * 16 * (i % 2 ? -1 : 1)}deg) rotateZ(${(i % 2 ? 1 : -1) * r * 2.6}deg)`, borderRadius: 48, overflow: 'hidden', boxShadow: '0 70px 120px rgba(0,0,0,.55), 0 0 0 1.5px rgba(255,255,255,.16)', filter: r > 0.01 ? `brightness(${1 - 0.3 * Math.min(1.6, r)})` : undefined}}><Vue src={im.src} t={t} a={im.t} b={fin} sens={i % 2 ? -1 : 1} /></div>;
				})}
			</>
		);
	} else {
		// Bandes empilées : chacune s'ouvre à son mot et pousse les autres.
		const poids = l.map((im, i) => (i === 0 ? 1 : at(t, im.t, 0.85, E.pose)) * (1 + 0.55 * (at(t, im.t, 0.7, E.pose) - at(t, bout(i), 0.7, E.pose)))), tot = poids.reduce((a, b) => a + b, 0);
		let y = 0;
		corps = l.map((im, i) => { const h = (poids[i] / tot) * H, y0 = y; y += h; return h > 1 ? <div key={i} style={{position: 'absolute', left: 0, width: W, top: y0 + (i ? 5 : 0), height: Math.max(0, h - (i ? 5 : 0)), overflow: 'hidden'}}><div style={{position: 'absolute', left: 0, right: 0, top: (h - H) / 2, height: H}}><Vue src={im.src} t={t} a={p.a} b={fin} sens={i % 2 ? -1 : 1} /></div></div> : null; });
	}
	return <AbsoluteFill style={{background: '#0b0c10'}}>{corps}<Voile />{p.credit ? <div style={{position: 'absolute', left: 72, top: 1486, fontFamily: FONT, fontSize: 20, fontWeight: 500, color: 'rgba(255,255,255,.7)'}}>{p.credit}</div> : null}</AbsoluteFill>;
};

/** Phrase courte : les mots eux-mêmes remplissent l'écran. */
export const Texte: React.FC<{p: Plan}> = ({p}) => {
	const t = useT(), tous = p.mots ?? [];
	// Une phrase longue passe en plusieurs écrans, coupés de préférence à la ponctuation.
	const ecrans: MotVoix[][] = [[]];
	tous.forEach((m, i) => {
		const e = ecrans[ecrans.length - 1], n = e.map((x) => x.t).join(' ').length, reste = tous.slice(i).map((x) => x.t).join(' ').length;
		if (e.length && ((n > 22 && /[,.?!;:]$/.test(e[e.length - 1].t) && reste > 9) || n + m.t.length > 42)) ecrans.push([]);
		ecrans[ecrans.length - 1].push(m);
	});
	const no = ecrans.reduce((r, e, i) => (i && t >= e[0].a - 0.12 ? i : r), 0), mots = ecrans[no];
	const debut = no ? mots[0].a - 0.12 : p.a, fin = ecrans[no + 1] ? ecrans[no + 1][0].a - 0.12 : p.b;
	const l: MotVoix[][] = [];
	let c: MotVoix[] = [];
	for (const m of mots) {
		if (c.length && [...c, m].map((x) => x.t).join(' ').length > 11) { l.push(c); c = []; }
		c.push(m);
	}
	if (c.length) l.push(c);
	const long = Math.max(...l.map((x) => x.map((m) => m.t).join(' ').length)), taille = Math.min(196, 1650 / long, 1080 / l.length / 1.02);
	const k = (t - debut) / Math.max(1, fin - debut);
	const s = at(t, fin - 0.2, 0.2, E.part);
	return (
		<AbsoluteFill style={{background: C.rouge}}>
			<AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 40%,rgba(255,120,110,.5),rgba(90,0,20,.35) 85%)'}} />
			<div style={{position: 'absolute', left: 76, right: 60, top: 400, height: 1080, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: FONT, fontWeight: 700, fontSize: taille, letterSpacing: '-0.055em', lineHeight: 1.02, color: '#fff', transform: `scale(${1 + 0.045 * k}) translateY(${-s * 120}px)`, transformOrigin: '0% 50%', opacity: 1 - s}}>
				{l.map((q, i) => <div key={i} style={{whiteSpace: 'nowrap', display: 'flex', gap: '0.22em'}}>{q.map((m, j) => {
					const e = at(t, m.a - 0.08, 0.5), dit = at(t, m.b, 0.5);
					return <span key={j} style={{display: 'inline-block', overflow: 'hidden', padding: '0.06em 0.05em 0.16em 0', margin: '-0.06em -0.05em -0.16em 0'}}><span style={{display: 'inline-block', transform: `translateY(${(1 - e) * 105}%) rotate(${(1 - e) * 7}deg)`, opacity: e > 0 ? lerp(1, 0.86, dit) : 0}}>{m.t}</span></span>;
				})}</div>)}
			</div>
		</AbsoluteFill>
	);
};

/** Distance : un arc lumineux sur le globe, la nuit. */
const graticule = geoGraticule10();
export const Distance: React.FC<{d: Donnees; p: Plan}> = ({d, p}) => {
	const t = useT(), n = p.nombre as Nombre, vers = p.vers;
	const q = at(t, Math.max(p.a + 0.5, n.a - 0.35), Math.max(1, n.b - n.a + 0.7), E.pose);
	const k = clamp((t - p.a) / Math.max(2, p.b - p.a)), inter = vers ? geoInterpolate(d.centre, vers) : null;
	const m = inter ? inter(0.5) : d.centre;
	const proj = geoOrthographic().rotate([-m[0] + 26 - 34 * k, -m[1] * 0.8 - 6]).translate([540, 830]).scale(400 + 40 * k).clipAngle(90).precision(0.5);
	const path = geoPath(proj), arc = inter ? Array.from({length: 61}, (_, i) => { const u = (i / 60) * q, g = inter(u), v = proj(g) ?? [0, 0], h = 1 + 0.16 * Math.sin(Math.PI * (i / 60) * q); return [540 + (v[0] - 540) * h, 830 + (v[1] - 830) * h]; }) : [];
	const bout = arc[arc.length - 1], o = proj(d.centre) ?? [0, 0];
	const s = at(t, p.b - 0.1, 0.3, E.part);
	return (
		<AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 42%,#1c2233 0%,#07080c 65%)'}}>
			<svg width={W} height={H} style={{position: 'absolute'}}>
				<defs><radialGradient id="nuitG" cx="0.4" cy="0.3" r="0.8"><stop offset="0" stopColor="#2a3246" /><stop offset="1" stopColor="#0d1018" /></radialGradient><filter id="hal" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="10" /></filter></defs>
				<circle cx={540} cy={830} r={proj.scale() + 10} fill="#5d7bc4" opacity={0.35} filter="url(#hal)" />
				<circle cx={540} cy={830} r={proj.scale()} fill="url(#nuitG)" />
				<path d={path(graticule) ?? ''} fill="none" stroke="#fff" strokeOpacity={0.07} strokeWidth={1.4} />
				<path d={path({type: 'MultiPolygon', coordinates: d.terres} as never) ?? ''} fill="#454d63" stroke="#0d1018" strokeWidth={1.5} />
				<path d={path({type: 'MultiPolygon', coordinates: d.ctx.moi.rings.map((r) => [r.ll])} as never) ?? ''} fill={C.rouge} stroke={C.rouge} strokeWidth={5} strokeLinejoin="round" />
				{[0, 0.8].map((r) => { const u = ((t + r) % 1.6) / 1.6; return <circle key={r} cx={o[0]} cy={o[1]} r={14 + 60 * u} fill="none" stroke={C.rouge} strokeWidth={4} opacity={1 - u} />; })}
				{arc.length && q > 0 ? <>
					<path d={'M' + arc.map((v) => v.map((z) => z.toFixed(1)).join(',')).join('L')} fill="none" stroke={C.ambre} strokeWidth={16} strokeLinecap="round" opacity={0.6} filter="url(#hal)" />
					<path d={'M' + arc.map((v) => v.map((z) => z.toFixed(1)).join(',')).join('L')} fill="none" stroke="#ffe2a6" strokeWidth={7} strokeLinecap="round" />
					<circle cx={bout[0]} cy={bout[1]} r={13} fill="#fff" /></> : null}
			</svg>
			<GrandNombre n={n} y={1200} clair={1} sortie={s} depuis={p.a + 0.3} taille={150} />
		</AbsoluteFill>
	);
};

// ------------------------------------------------------------------ ticket
export const FENTE_Y = 1452;
const LARG = 700;
const Ligne: React.FC<{y: number; a: string; b: string}> = ({y, a, b}) => (
	<div style={{position: 'absolute', left: 54, right: 54, top: y, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 38, fontWeight: 500, whiteSpace: 'nowrap'}}><span style={{color: C.doux}}>{a}</span><span style={{fontWeight: 600}}>{b}</span></div>
);
export const Ticket: React.FC<{d: Donnees; p: Plan; avale: string | null}> = ({d, p, avale}) => {
	const t = useT(), l = p.lignes ?? [], total = p.total as Nombre, par = p.par;
	// Le papier sort d'un cran à chaque élément de la phrase ; les crans restent dans l'ordre.
	const yT = 476 + l.length * 80, etapes: [number, number, number][] = [];
	const pas = (a: number, h: number, dur: number) => etapes.push([Math.max(a, etapes.length ? etapes[etapes.length - 1][0] + 0.22 : 0), h, dur]);
	pas(p.a + 0.55, 190, 0.4); pas(p.a + 0.8, 470, 0.9);
	[...l].forEach((x, i) => pas(x.t, 562 + i * 80, 0.3));
	pas(total.a - 0.35, yT + 168, 0.45);
	const tPar = par ? Math.max(etapes[etapes.length - 1][0] + 0.6, par.a - 1.0) : 0;
	if (par) pas(tPar, yT + 294, 0.4);
	const detache = etapes[etapes.length - 1][0] + 0.5 + (par ? 0 : Math.max(0.7, total.b - total.a));
	const haut = etapes[etapes.length - 1][1] + 30;
	const sorti = etapes.reduce((h, [a, v, dur], i) => h + (v - (i ? etapes[i - 1][1] : 0)) * at(t, a, dur, E.pose), 0);
	const libre = at(t, detache, 0.75, E.pose), pousse = at(t, total.a - 0.3, 1.1, E.pose) * (1 - at(t, (par ? tPar : detache) - 0.25, 0.7, E.pose));
	const fente = at(t, p.a - 0.05, 0.5) * (1 - libre), n = at(t, total.a - 0.05, 1.5, E.pose);
	const boite = d.ctx.moi, s = Math.min(560 / boite.w, 250 / boite.h);
	const tampon = etapes[1 + l.length][0] + 0.35, tp = at(t, tampon, 0.24, E.part);
	const fond = at(t, p.a - 0.05, 0.25, E.lin);
	const cents = par && par.unite === '¢' ? Math.min(5, Math.round(par.val)) : 0;
	const suc = at(t, p.a - 0.05, 0.62, E.pose);
	return (
		<AbsoluteFill style={{background: avale ? undefined : C.page}}>
			{avale ? <AbsoluteFill style={{background: C.page, opacity: fond}} /> : null}
			{avale && suc < 1 ? <svg width={W} height={H} style={{position: 'absolute'}}><defs><clipPath id="fente"><rect x={-200} y={-200} width={1500} height={FENTE_Y + 200} /></clipPath></defs><g clipPath="url(#fente)"><path d={avale} fill={C.rouge} transform={`translate(540 ${lerp(0, FENTE_Y, suc)}) scale(${lerp(1, 0.6, at(t, p.a - 0.05, 0.4, E.pose))}) translate(-540 ${lerp(0, -430, suc)})`} /></g></svg> : null}
			<AbsoluteFill style={{fontFamily: FONT, color: C.encre, transformOrigin: '540px 1400px', transform: `scale(${1 + 0.18 * pousse}) translateY(${-40 * pousse}px)`}}>
				<div style={{position: 'absolute', left: 0, top: 0, width: W, height: FENTE_Y + libre * 700, overflow: 'hidden'}}>
					<div style={{position: 'absolute', left: (W - LARG) / 2, top: FENTE_Y - sorti - libre * 25, width: LARG, height: haut, transform: `perspective(1800px) rotateX(${lerp(5, 2, libre)}deg) rotateZ(${Math.sin(t * 1.5) * 0.32 * (0.3 + libre)}deg) scale(${lerp(1, 0.88, libre)})`, transformOrigin: '50% 0%', background: 'linear-gradient(90deg,#eeeef1 0%,#ffffff 9%,#ffffff 88%,#ececf0 100%)', boxShadow: '0 50px 90px rgba(15,15,30,.18), 0 8px 20px rgba(15,15,30,.10)', borderRadius: '10px 10px 0 0', clipPath: libre > 0 ? 'polygon(-20% -10%,120% -10%,120% 99.2%,100% 99.2%,' + Array.from({length: 41}, (_, i) => `${100 - i * 2.5}% ${i % 2 ? 99.2 : 98}%`).join(',') + ',-20% 99.2%)' : undefined}}>
						<div style={{position: 'absolute', top: 40, left: 0, right: 0, textAlign: 'center'}}>
							<div style={{fontSize: 52, fontWeight: 700, letterSpacing: '-0.035em'}}>{d.nom}</div>
							<div style={{fontSize: 34, fontWeight: 500, color: C.doux, marginTop: 8}}>{p.annee || d.textes.recu}</div>
						</div>
						<svg style={{position: 'absolute', left: 0, top: 172}} width={LARG} height={280}><path d={chemin(boite, {x: LARG / 2, y: 140, s})} fill={C.encre} /></svg>
						{l.map((x, i) => <Ligne key={i} y={476 + i * 80} a={x.titre} b={x.valeur} />)}
						<div style={{position: 'absolute', left: 54, right: 54, top: yT - 4, borderTop: '4px dashed #cfd1d8'}} />
						<div style={{position: 'absolute', left: 54, right: 54, top: yT + 30, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', whiteSpace: 'nowrap'}}>
							<span style={{fontSize: 44, fontWeight: 700}}>{d.textes.total}</span>
							<span style={{fontSize: Math.min(82, 900 / total.texte.length), fontWeight: 700, letterSpacing: '-0.05em', fontVariantNumeric: 'tabular-nums', color: C.rouge}}>{compter(total.texte, total.val, n)}</span>
						</div>
						{par ? <div style={{position: 'absolute', left: 32, right: 32, top: yT + 174, height: 92, borderRadius: 22, background: C.encre, color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 28px', fontSize: 40, fontWeight: 600, letterSpacing: '-0.02em', whiteSpace: 'nowrap'}}><span>{par.titre}</span><span style={{color: C.or}}>{[par.prefixe, par.texte].filter(Boolean).join(' ')}</span></div> : null}
						{t > tampon ? <div style={{position: 'absolute', left: 452, top: 360, border: `7px solid ${C.rouge}`, borderRadius: 18, color: C.rouge, fontWeight: 700, fontSize: 58, letterSpacing: '0.02em', padding: '4px 24px', transform: `rotate(-11deg) scale(${lerp(2.3, 1, tp)})`, opacity: tp * 0.92, background: 'rgba(255,255,255,.88)'}}>{d.textes.vendu}</div> : null}
					</div>
				</div>
				<div style={{position: 'absolute', left: 110, top: FENTE_Y - 14, width: 860, height: 34, borderRadius: 17, background: 'linear-gradient(#33353c,#0d0d0f)', boxShadow: '0 24px 50px rgba(15,15,30,.28), 0 1px 0 rgba(255,255,255,.25) inset', opacity: clamp(fente * 2), transform: `translateY(${(1 - fente) * 120}px) scaleX(${lerp(0.7, 1, fente)})`}} />
				{Array.from({length: cents}, (_, i) => <Piece key={i} t={t} d={(par as Nombre).a - 0.2 + 0.24 * i} x={540 + (i - (cents - 1) / 2) * 235} />)}
			</AbsoluteFill>
		</AbsoluteFill>
	);
};
/** Pièce de cuivre : tourne en tombant, se pose, garde une légère vie. */
const Piece: React.FC<{t: number; d: number; x: number}> = ({t, d, x}) => {
	if (t < d) return null;
	const p = at(t, d, 0.95), a = (1 - p) * 900 + 14 * Math.sin((t - d) * 2.2) * p;
	const c = Math.cos((a * Math.PI) / 180), ep = 20 * Math.sin((a * Math.PI) / 180), R = 108, y = lerp(-250, 1420, E.rebond(clamp((t - d) / 0.95)));
	return (
		<>
			<div style={{position: 'absolute', left: x - 100, top: 1535, width: 200, height: 30, borderRadius: '50%', background: 'rgba(15,15,30,.4)', filter: 'blur(14px)', opacity: p}} />
			<svg style={{position: 'absolute', left: x - 150, top: y - 150, overflow: 'visible'}} width={300} height={300} viewBox="-150 -150 300 300">
				<defs><linearGradient id="cu" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd9b8" /><stop offset="0.35" stopColor="#e08c52" /><stop offset="0.62" stopColor="#b4602b" /><stop offset="1" stopColor="#f3b083" /></linearGradient></defs>
				{Array.from({length: 12}, (_, i) => <ellipse key={i} cx={ep * (i / 11 - 0.5)} rx={Math.max(1.5, R * Math.abs(c))} ry={R} fill="#8a4319" />)}
				<g transform={`translate(${(-ep / 2) * Math.sign(c || 1)} 0) scale(${Math.max(0.014, Math.abs(c))} 1)`}>
					<circle r={R} fill="url(#cu)" /><circle r={R - 11} fill="none" stroke="#8a4319" strokeOpacity={0.55} strokeWidth={4} />
					<text textAnchor="middle" y={34} fontFamily={FONT} fontWeight={700} fontSize={100} letterSpacing="-0.05em" fill="#7a3a14">1¢</text>
					<text textAnchor="middle" y={31} fontFamily={FONT} fontWeight={700} fontSize={100} letterSpacing="-0.05em" fill="#ffe0c4" opacity={0.65}>1¢</text>
				</g>
			</svg>
		</>
	);
};
export type {P2};
