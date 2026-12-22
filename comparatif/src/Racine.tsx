import React, {useMemo} from 'react';
import {AbsoluteFill, Composition, staticFile} from 'remotion';
import {C, E, FONT, H, SousTitres, at, clamp, faireLignes, lerp, mel, piste, tenir, useT} from './base';
import {Monde} from './Monde';
import {HP, SO, XP, XU, boules, estNuit, indexe, poseA, poseCam, poseCamN, proj} from './scene';
import {PAN, STU, type Donnees, type Plan} from './types';

const FPS = 60;
type P = {d: Donnees; p: Plan};
const abs = (x: number, y: number, p: number, dy = 34): React.CSSProperties => ({position: 'absolute', left: x, top: y, transform: `translate(-50%,-50%) translateY(${(1 - p) * dy}px) scale(${lerp(0.8, 1, p)})`, opacity: clamp(p * 1.5), whiteSpace: 'nowrap', fontFamily: FONT, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums'});
const ombre = '0 18px 44px rgba(10,10,30,.16), 0 2px 6px rgba(10,10,30,.08)';
const fondu = (t: number, p: Plan) => p.couvert ? 1 : 1 - at(t, p.b - 0.02, 0.22, E.part);

// ---------- étiquettes du studio
const Badge: React.FC<{p: Plan; x: number; y: number}> = ({p, x, y}) => {
	const t = useT(); if (!p.ratio || t < p.ratio.t) return null;
	return <div style={{...abs(x, y, 1), transform: `translate(-50%,-50%) rotate(-7deg) scale(${at(t, p.ratio.t, 0.5, E.rebond)})`, background: C.encre, color: '#fff', fontSize: 124, fontWeight: 800, padding: '8px 44px 14px', borderRadius: 44, boxShadow: '0 40px 80px rgba(10,10,30,.3)'}}>{p.ratio.texte}</div>;
};
const Tours: React.FC<P> = ({d, p}) => {
	const t = useT(), c = poseCam(d, t), cs = p.cotes as NonNullable<Plan['cotes']>, hs = cs.map((k) => (k.n - 1 + (k.part as number)) * HP), petit = hs[0] <= hs[1] ? 0 : 1, serre = Math.min(...hs) > 0.55 * Math.max(...hs);
	return <AbsoluteFill style={{opacity: fondu(t, p)}}>
		{cs.map((k, i) => {
			const n = Array.from({length: k.n}, (_, j) => j).filter((j) => t >= k.t + j * (p.pas as number)).length, fin = k.t + (k.n - 1) * (p.pas as number);
			const h = piste(t, 0.4, ...Array.from({length: k.n}, (_, j) => [k.t + j * (p.pas as number) - 0.05, 0.2, Math.min(hs[i], (j + 1) * HP), E.arrive] as [number, number, number, (x: number) => number]));
			const q = proj(c, i ? XU : XP, SO + h + lerp(k.n > 1 ? 1.15 : 0.55, 0.55, at(t, fin - 0.02, 0.35)), 0), s = (k.compte as string[])[Math.max(0, n - 1)];
			return n ? <div key={i} style={{...abs(q.x, q.y, at(t, k.t, 0.45)), fontSize: tenir(k.texte, 430, 104), fontWeight: 700, color: C.encre}}>{s}</div> : null;
		})}
		{serre ? <Badge p={p} x={540} y={1600} /> : <Badge p={p} x={proj(c, petit ? XU : XP, 0, 0).x} y={proj(c, 0, SO + Math.max(2.5, hs[petit] + 1.9), 0).y} />}
	</AbsoluteFill>;
};
const Tubes: React.FC<P> = ({d, p}) => {
	const t = useT(), c = poseCam(d, t), cs = p.cotes as NonNullable<Plan['cotes']>, sous = p.multiple ? [p.titre, p.periode].filter(Boolean).join(' ').trim() : '', petit = cs[0].n <= cs[1].n ? 0 : 1;
	return <AbsoluteFill style={{opacity: fondu(t, p)}}>
		{cs.map((k, i) => { const q = proj(c, i ? XU : XP, SO + 5.35, 0), v = at(t, k.t, 0.45); return <div key={i} style={{...abs(q.x, q.y - (sous ? 20 : 4), v), textAlign: 'center'}}><div style={{fontSize: tenir(k.texte, 430, 84), fontWeight: 700, color: C.encre, lineHeight: 1}}>{k.texte}</div>{sous ? <div style={{fontSize: tenir(sous, 420, 34), fontWeight: 500, color: C.doux, marginTop: 6, letterSpacing: '-0.02em'}}>{sous.toLowerCase()}</div> : null}</div>; })}
		<div style={{...abs(540, 1600, at(t, Math.max(cs[0].t, cs[1].t) + 0.2, 0.5)), fontSize: tenir(p.legende as string, 900, 34), fontWeight: 500, color: C.doux, letterSpacing: '-0.015em'}}>{p.legende}</div>
		{p.parts ? p.parts.n.flatMap((n, i) => Array.from({length: n}, (_, j) => { const v = at(t, (p.parts as {t: number}).t + j * 0.075, 0.4), pas = 4.4 / Math.max(...(p.parts as {n: number[]}).n), q = proj(c, i ? XU : XP, SO + 0.1 + (j + 0.5) * pas, 1.1); return v > 0 ? <div key={`${i}-${j}`} style={{...abs(q.x, q.y, v, 0), width: 236, height: Math.min(58, pas * 130), borderRadius: 29, background: '#fff', color: C.encre, display: 'grid', placeItems: 'center', fontSize: tenir((p.parts as {texte: string}).texte, 200, 40), fontWeight: 700, boxShadow: ombre}}>{(p.parts as {texte: string}).texte}</div> : null; })) : null}
		<Badge p={p} x={proj(c, petit ? XU : XP, 0, 0).x} y={proj(c, 0, SO + 3.4, 0).y} />
	</AbsoluteFill>;
};

// ---------- nuit
const pastille: React.CSSProperties = {display: 'flex', gap: 20, alignItems: 'center', background: '#fff', color: C.encre, padding: '16px 34px', borderRadius: 60, fontWeight: 600, boxShadow: '0 20px 60px rgba(0,0,0,.6)'};
const Limite: React.FC<P> = ({d, p}) => {
	const t = useT(), c = poseCamN(p, t), i = p.qui === 'a' ? 0 : 1, choc = p.choc as number, lib = p.libre ?? 1e9;
	const v = at(t, choc + 0.02, 0.45), out = 1 - at(t, lib - 0.1, 0.25, E.part), s = proj(c, i ? 1.1 : -1.1, 0.72, boules(p, t)[i] + 0.7), w = at(t, lib + 0.4, 0.45), txt = p.texte as string, l = tenir(txt, 420, 42);
	return <AbsoluteFill style={{opacity: fondu(t, p)}}>
		{v > 0 && out > 0 ? <div style={{...abs(clamp(s.x, 290, 790), s.y + 190, v * out), ...pastille, paddingLeft: 18, fontSize: l}}><div style={{width: 58, height: 58, borderRadius: 29, background: `conic-gradient(${d.couleurs[i]} ${clamp((t - choc) / 1.9) * 360}deg,#e3e3e8 0)`, display: 'grid', placeItems: 'center'}}><div style={{width: 34, height: 34, borderRadius: 17, background: '#fff'}} /></div>{txt}</div> : null}
		{w > 0 ? <div style={{...abs(540, 1440, w), ...pastille, borderRadius: 48, padding: '28px 52px 32px', fontSize: tenir(p.libre_texte as string, 820, 70), fontWeight: 700}}>{p.libre_texte}</div> : null}
	</AbsoluteFill>;
};
const Duree: React.FC<P> = ({d, p}) => {
	const t = useT(), c = poseCamN(p, t), z = boules(p, t), vals = p.vals as number[], m = Math.max(...vals), haut = at(t, (p.t2 as number) + 0.12, 1.3, E.pose);
	return <AbsoluteFill style={{opacity: fondu(t, p)}}>
		{p.titre ? <div style={{...abs(540, 440, at(t, p.sw + 0.3, 0.5)), color: '#fff', opacity: 0.75 * at(t, p.sw + 0.3, 0.5), fontSize: tenir(p.titre, 800, 46), fontWeight: 600}}>{p.titre}</div> : null}
		{vals.map((v, i) => { const tk = v === m ? (p.t2 as number) : (p.t1 as number), k = at(t, tk + 0.05, 0.45), s = proj(c, i ? 1.1 : -1.1, 0.72, z[i] + 0.7); if (k <= 0 || s.y > 2100) return null; const x = lerp(s.x, i ? 850 : 230, haut * 0.95);
			return <div key={i} style={{...abs(x, s.y + lerp(185, 0, haut), k), ...pastille, padding: '14px 32px 18px', fontSize: tenir((p.textes as string[])[i], 260, 54), fontWeight: 700}}><i style={{width: 24, height: 24, borderRadius: 12, background: d.couleurs[i]}} />{(p.textes as string[])[i]}</div>; })}
		{p.ratio && t > p.ratio.t ? <div style={{...abs(540, 1500, 1), transform: `translate(-50%,-50%) rotate(-6deg) scale(${at(t, p.ratio.t, 0.5, E.rebond)})`, background: '#fff', color: C.encre, fontSize: 120, fontWeight: 800, padding: '8px 44px 14px', borderRadius: 44, boxShadow: '0 40px 80px rgba(0,0,0,.6)'}}>{p.ratio.texte}</div> : null}
	</AbsoluteFill>;
};

// ---------- carte : le chiffre défile sous la carte
const Carte: React.FC<P> = ({d, p}) => {
	const t = useT(), v = p.valeur; if (!v) return null;
	const k = at(t, v.t, 0.5), u = at(t, v.t, 0.85, E.pose), dec = Number.isInteger(v.val) ? 0 : 2, n = u >= 1 || v.val >= 1e6 ? v.texte : v.avant + (v.val * u).toLocaleString(d.fr ? 'fr-FR' : 'en-US', {minimumFractionDigits: dec, maximumFractionDigits: dec}) + v.s, m = p.eventail ? at(t, p.eventail, 0.5) : p.periode ? k : 0;
	return <AbsoluteFill style={{opacity: fondu(t, p)}}>
		<div style={{...abs(540, 1385, k), color: '#fff', fontSize: tenir(v.texte, 940, 210), fontWeight: 800, letterSpacing: '-0.055em'}}>{n}</div>
		{p.periode ? <div style={{...abs(540, 1530, m), color: '#fff', fontSize: 48, fontWeight: 600}}>{p.periode}</div> : null}
	</AbsoluteFill>;
};

// ---------- commun : un panneau qui se dédouble
const Commun: React.FC<P> = ({d, p}) => {
	const t = useT(), v = at(t, p.sw + 0.02, 0.8), dd = at(t, p.t as number, 0.75, E.pose), t0 = p.t as number, txt = p.texte as string, lignes = txt.length > 16 ? 2 : 1;
	return <AbsoluteFill style={{perspective: 2200, opacity: fondu(t, p)}}>
		{[1, 0].map((i) => { const s = i ? 1 : -1, l = at(t, t0 + 0.4 + i * 0.12, 0.45), c = d.couleurs[i]; return (
			<div key={i} style={{position: 'absolute', left: 130, top: 750, transform: `translateY(${(1 - v) * 900 + s * 285 * dd}px) translateZ(${-60 * dd}px) rotateX(${lerp(38, 9, v) - 3 * dd}deg) rotateY(${lerp(-26, -12, v) + dd * (i ? 24 : 0) + Math.sin(t * 1.4) * 2}deg)`, transformStyle: 'preserve-3d'}}>
				<div style={{width: 820, height: 490, borderRadius: 44, background: 'linear-gradient(#1c1d27,#0e0f15)', boxShadow: '0 60px 120px rgba(15,15,40,.32), 0 0 0 1px rgba(255,255,255,.08) inset', color: '#fff', fontFamily: FONT, padding: '54px 56px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between'}}>
					<div style={{fontSize: Math.min(108, (708 * lignes * 0.9) / (txt.length * 0.56)), fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.06}}>{txt}</div>
					<div style={{display: 'grid', gap: 22}}>{[0.92, 0.68].map((w, j) => <i key={j} style={{display: 'block', height: 22, borderRadius: 11, width: `${w * 100 * at(t, p.sw + 0.35 + j * 0.14, 0.8)}%`, background: j ? 'rgba(255,255,255,.14)' : dd < 0.05 ? 'rgba(255,255,255,.3)' : mel(c, '#fff', 82)}} />)}</div>
				</div>
				<div style={{position: 'absolute', right: -14, top: -40, transform: `translateZ(70px) scale(${l})`, opacity: clamp(l * 2), background: c, color: '#fff', fontFamily: FONT, fontSize: tenir(d.noms[i], 420, 56), fontWeight: 700, letterSpacing: '-0.03em', padding: '14px 38px 18px', borderRadius: 50, boxShadow: '0 24px 50px rgba(10,10,40,.3)', display: 'flex', gap: 18, alignItems: 'center', whiteSpace: 'nowrap'}}>
					<svg width={46} height={46} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5l5.5 5.5L20 6.5" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - at(t, t0 + 0.6 + i * 0.12, 0.35)} /></svg>{d.noms[i]}
				</div>
			</div>); })}
	</AbsoluteFill>;
};

// ---------- texte animé : la phrase en grand, mot par mot
const Texte: React.FC<P> = ({d, p}) => {
	const t = useT(), ms = p.mots ?? [], len = ms.map((m) => m.t).join(' ').length, plusLong = Math.max(...ms.map((m) => m.t.length));
	const taille = Math.min(len <= 24 ? 168 : len <= 45 ? 142 : len <= 70 ? 120 : len <= 110 ? 100 : 82, 900 / (plusLong * 0.58)), u = clamp((t - p.sw) / Math.max(1, p.b - p.sw));
	return <AbsoluteFill style={{opacity: fondu(t, p), justifyContent: 'center', padding: '0 90px 160px'}}>
		<div style={{display: 'flex', flexWrap: 'wrap', gap: '0.02em 0.24em', fontFamily: FONT, fontSize: taille, fontWeight: 700, letterSpacing: '-0.045em', lineHeight: 1.08, color: p.sombre ? '#fff' : C.encre, transform: `scale(${1 + 0.035 * u}) rotate(${lerp(-1.2, 0.4, u)}deg)`, transformOrigin: '0% 50%'}}>
			{ms.map((m, i) => { const k = at(t, m.a - 0.08, 0.5), nu = m.t.replace(/[^\p{L}\p{N}+]/gu, '').toLowerCase(), e = m.n ? d.noms.findIndex((n) => n.toLowerCase().split(' ').includes(nu)) : -1;
				return <span key={i} style={{display: 'inline-block', overflow: 'hidden', padding: '0.04em 0.03em 0.12em', margin: '-0.04em -0.03em -0.12em'}}><span style={{display: 'inline-block', transform: `translateY(${(1 - k) * 105}%) rotate(${(1 - k) * 8}deg)`, transformOrigin: '0 100%', color: e >= 0 ? (p.sombre ? mel(d.couleurs[e], '#fff', 72) : d.couleurs[e]) : undefined}}>{m.t}</span></span>; })}
		</div>
		<div style={{position: 'absolute', left: 90, bottom: 420, height: 12, borderRadius: 6, width: 900 * u, background: `linear-gradient(90deg,${d.couleurs[0]},${d.couleurs[1]})`}} />
	</AbsoluteFill>;
};

// ---------- panneaux de couleur
const Panneaux: React.FC<{d: Donnees; k: number}> = ({d, k}) => {
	const t = useT(), p = d.plans[k], suiv = d.plans[k + 1], [ca, cb] = d.couleurs;
	const entre = suiv?.tr === 'volet' && t >= suiv.a, pan = PAN.has(p.type), sort = p.tr === 'ouvre' && t < p.sw + 0.75;
	if (!entre && !pan && !sort) return null;
	const q = sort ? p : null, z = poseA(d, q ? q.sw - 0.001 : entre ? suiv.sw : t);
	const der = d.plans[d.plans.length - 1], bal = pan && p.type === 'question' && t > (der.t as number) + 0.6 ? Math.sin((t - (der.t as number) - 0.6) * 2.6) * 95 * at(t, (der.t as number) + 0.6, 0.8) : 0;
	const u0 = k === 0 && pan ? at(t, p.tb as number, 0.45, E.pose) : 1, s = lerp(2100, z.s, u0) + bal;
	const dv = pan && p.tr === 'volet' && t > p.sw ? Math.exp(-(t - p.sw) * 8) * Math.sin((t - p.sw) * 40) * 18 : 0;
	const ec = entre ? 1 - at(t, suiv.a, suiv.sw - suiv.a, E.part) : q ? at(t, q.sw, 0.7, E.pose) : 0;
	const sO = lerp(s, -160, ec) + dv, sV = lerp(s, 2100, ec) + dv, pe = lerp(-70, 70, (Math.sin(t * 0.9) + 1) / 2) * 0.35 + 80;
	return <>
		<AbsoluteFill style={{background: `radial-gradient(120% 60% at 60% 100%,${mel(cb, '#fff', 86)},${cb} 55%,${mel(cb, '#000', 86)})`, clipPath: `polygon(0 ${sV + pe}px,1080px ${sV - pe}px,1080px 1920px,0 1920px)`}} />
		<AbsoluteFill style={{background: `radial-gradient(120% 60% at 35% 0%,${mel(ca, '#fff', 86)},${ca} 55%,${mel(ca, '#000', 88)})`, clipPath: `polygon(0 0,1080px 0,1080px ${sO - pe + 1}px,0 ${sO + pe + 1}px)`}} />
	</>;
};
const Verdict: React.FC<P> = ({d, p}) => {
	const t = useT(), d0 = (p.t as number) + 0.35, i = p.qui === 'a' ? 0 : 1;
	return <AbsoluteFill style={{opacity: fondu(t, p)}}>{(p.puces ?? []).map((x, k) => { const v = at(t, d0 + k * 0.13, 0.5); return v > 0 ? <div key={k} style={{...abs(540, (i ? 1085 : 1010) + k * 116, v, 60), background: '#fff', color: d.couleurs[i], fontSize: tenir(x, 860, 48), fontWeight: 700, padding: '18px 40px 22px', borderRadius: 50, boxShadow: '0 24px 60px rgba(0,0,0,.22)'}}>{x}</div> : null; })}</AbsoluteFill>;
};
const Question: React.FC<P> = ({d, p}) => {
	const t = useT(), t0 = p.t as number, v = at(t, t0, 0.6), txt = p.texte as string, n = Math.floor(clamp((t - t0 - 0.5) / (txt.length * 0.055)) * txt.length), tf = t0 + 0.7 + txt.length * 0.055;
	return <>
		<div style={{...abs(540, 965, v), width: 860, height: 136, borderRadius: 68, background: '#fff', color: C.encre, display: 'flex', alignItems: 'center', padding: '0 24px 0 52px', boxSizing: 'border-box', boxShadow: '0 40px 100px rgba(20,0,60,.4)', fontSize: tenir(txt, 640, 58), fontWeight: 600, letterSpacing: '-0.035em'}}>
			<span style={{flex: 1}}>{txt.slice(0, n)}<i style={{display: 'inline-block', width: 5, height: 60, background: d.couleurs[1], marginLeft: 6, verticalAlign: '-11px', opacity: n < txt.length || Math.sin(t * 7) > 0 ? 1 : 0}} /></span>
			<div style={{width: 90, height: 90, borderRadius: 45, background: C.encre, display: 'grid', placeItems: 'center', transform: `scale(${1 + 0.14 * Math.exp(-Math.pow((t - tf) / 0.1, 2))})`}}><svg width={42} height={42} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M12 20V4M5 11l7-7 7 7" /></svg></div>
		</div>
		{d.note ? <div style={{position: 'absolute', left: 90, right: 90, top: 1550, textAlign: 'center', fontFamily: FONT, fontSize: 28, lineHeight: 1.4, fontWeight: 500, color: '#fff', opacity: 0.88 * at(t, t0 + 0.2, 0.4)}}>{d.note}</div> : null}
	</>;
};

// ---------- montage
const fond = (d: Donnees, p: Plan): string => estNuit(p) ? `radial-gradient(ellipse 90% 34% at 50% 40%,${mel(d.couleurs[1], C.nuit, 26)},${C.nuit} 100%)`
	: p.type === 'carte' ? ((c) => `radial-gradient(90% 55% at 50% 46%,${mel(c, '#fff', 80)},${c} 58%,${mel(c, '#000', 82)})`)(d.couleurs[p.qui === 'a' ? 0 : 1])
	: p.type === 'texte' && p.sombre ? 'radial-gradient(ellipse at 50% 45%,#1b1c26 0%,#0b0b11 70%)' : `radial-gradient(ellipse at 50% 48%,#fff 0%,${C.page} 60%)`;
const SCENES: Partial<Record<Plan['type'], React.FC<P>>> = {tours: Tours, tubes: Tubes, limite: Limite, duree: Duree, carte: Carte, commun: Commun, texte: Texte, verdict: Verdict, question: Question};

const Film: React.FC<{d: Donnees}> = ({d}) => {
	const t = useT(), k = indexe(d, t), p = d.plans[k], av = d.plans[k - 1], suiv = d.plans[k + 1], lignes = useMemo(() => faireLignes(d.phrases), [d]);
	const passe = suiv && t >= suiv.a ? suiv : null, volet = passe?.tr === 'volet';
	const filer = [p, suiv].find((q) => q?.tr === 'file' && t >= q.a && t < q.a + 0.95), file = filer ? Math.max(0, Math.sin(clamp((t - filer.a - 0.1) / 0.75) * Math.PI)) * 46 : 0;
	const versNuit = passe?.tr === 'file' ? at(t, passe.a + 0.1, 0.28, E.pose) : 0;
	const Html = SCENES[p.type], Avant = p.tr === 'suite' && av && t < p.a + 0.25 && !(PAN.has(p.type) && av.type === 'intro') ? SCENES[av.type] : undefined;
	// Origine du cercle : la boule la plus avancée, sinon le centre de l'écran.
	let cercle = {x: 540, y: 960};
	if (passe?.tr === 'cercle' && estNuit(p)) { const z = boules(p, t), i = z[0] < z[1] ? 0 : 1, q = proj(poseCamN(p, t), i ? 1.1 : -1.1, 0.72, z[i]); cercle = {x: clamp(q.x, 0, 1080), y: clamp(q.y, 0, 1920)}; }
	const cp = passe && (passe.tr === 'cercle' || passe.tr === 'rideau') ? at(t, passe.a, passe.sw - passe.a, E.pose) : 0;
	const vu = passe && t > passe.sw - 0.14 && passe.tr !== 'suite' ? passe : p, blanc = PAN.has(vu.type) || estNuit(vu) || vu.type === 'carte' || !!vu.sombre || (p.tr === 'ouvre' && t < p.sw + 0.3);
	const couches = <><Monde d={d} style={{filter: file > 0.5 ? 'url(#file)' : undefined}} />{Avant ? <Avant d={d} p={av} /> : null}{Html ? <Html d={d} p={p} /> : null}</>;
	const sousTitre = p.type !== 'texte' && !(passe?.type === 'texte' && t > passe.a) && !(av?.type === 'texte' && t < p.voix - 0.07);
	return (
		<AbsoluteFill style={{background: fond(d, p)}}>
			<svg width={0} height={0} style={{position: 'absolute'}}><filter id="file" x="0" y="-10%" width="100%" height="120%"><feGaussianBlur stdDeviation={`0 ${file}`} /></filter></svg>
			{versNuit > 0 ? <AbsoluteFill style={{background: fond(d, passe as Plan), opacity: versNuit}} /> : null}
			<div style={{position: 'absolute', inset: 0, zIndex: volet ? 2 : 0}}><Panneaux d={d} k={k} /></div>
			<div style={{position: 'absolute', inset: 0, zIndex: 1}}>{couches}</div>
			{cp > 0 && passe ? <AbsoluteFill style={{zIndex: 3, background: fond(d, passe), ...(passe.tr === 'cercle' ? {clipPath: `circle(${cp * 2250}px at ${cercle.x}px ${cercle.y}px)`} : {transform: `translateY(${(1 - cp) * H}px)`, borderRadius: `${90 * Math.min(1, (1 - cp) * 3)}px`})}} /> : null}
			<div style={{position: 'absolute', inset: 0, zIndex: 4}}>{sousTitre ? <SousTitres lignes={lignes} couleur={blanc ? '#fff' : C.encre} accent={blanc ? '#ffd27a' : d.couleurs[1]} /> : null}</div>
		</AbsoluteFill>
	);
};
void STU;
const Charge: React.FC<{d: Donnees | null}> = ({d}) => (d ? <Film d={d} /> : null);
export const Racine: React.FC = () => <Composition id="Comparatif" component={Charge} width={1080} height={1920} fps={FPS} durationInFrames={60} defaultProps={{d: null as Donnees | null}}
	calculateMetadata={async () => { const d = (await (await fetch(staticFile('donnees.json'))).json()) as Donnees; return {props: {d}, durationInFrames: Math.round(d.fin * FPS)}; }} />;
