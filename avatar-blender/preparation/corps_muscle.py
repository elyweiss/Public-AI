"""Sculpte le corps athlétique de l'avatar : t-shirt ajusté, jogging, mêmes baskets et même visage.

    python corps_muscle.py avatar.json logo.png avatar-muscle.json
Le corps est une surface continue, somme de volumes musculaires fondus entre eux, calculée bras écartés.
Repère : x = sa gauche, y = haut, z = devant. Tout est symétrique : on ne décrit que le côté x > 0.
"""
import base64, json, sys
import numpy as np

src, logo, dest = sys.argv[1:]
D = json.load(open(src))
PAS = 0.0066
V = lambda *a: np.array(a, 'f8')
nor = lambda v: v / np.linalg.norm(v)

# ---- squelette
HANCHE_Y, EPAULES_Y, TETE_Y, K_TETE = 1.005, 1.555, 1.9, 0.74
S = V(.247, EPAULES_Y - .012, -.005); A = np.radians(48); DB = V(np.cos(A), -np.sin(A), 0)
COUDE = S + DB * .325 + V(0, 0, -.022); POIGNET = S + DB * .615 + V(0, 0, .012)
AV = nor(POIGNET - COUDE)
H, G, C = V(.094, HANCHE_Y - .03, 0), V(.125, .54, .035), V(.13, .1, 0)
MANCHE = .205   # longueur de la manche, depuis l'épaule
OURLET = HANCHE_Y - .055


def sm(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0); return np.minimum(a, b) - h * h / (4 * k)


class Champ:
    def __init__(s, P): s.p = P.astype('f4')
    def cone(s, a, b, ra, rb):
        a, b = np.asarray(a, 'f4'), np.asarray(b, 'f4'); v = b - a; q = s.p - a
        h = np.clip(q @ v / (v @ v), 0, 1); return np.sqrt(((q - h[:, None] * v) ** 2).sum(1)) - (ra + (rb - ra) * h), h
    def oeuf(s, c, r, haut=(0, 1, 0), avant=(0, 0, 1)):
        """Ellipsoïde : r = (large, long, profond), long suivant haut."""
        u = nor(np.asarray(haut, 'f8')); f = np.asarray(avant, 'f8'); f = nor(f - u * (f @ u)); x = np.cross(u, f)
        q = (s.p - np.asarray(c, 'f4')) @ np.array([x, u, f], 'f4').T; r = np.asarray(r, 'f4')
        k0 = np.sqrt(((q / r) ** 2).sum(1)); k1 = np.sqrt(((q / r ** 2) ** 2).sum(1)) + 1e-6; return k0 * (k0 - 1) / k1


# ---- main et basket : celles de l'avatar d'origine, posées au nouveau poignet
KM = .93
f = AV; n0 = V(-np.sin(A) * .8, -np.cos(A) * .8, -.1); n = nor(n0 - f * (n0 @ f)); lat = -np.cross(f, n)
L = lambda a, b, c: POIGNET + (lat * a + f * b + n * c) * KM
di = lambda a, b, c: lat * a + f * b + n * c
DOIGTS = []
for i, (lg, lo, c) in enumerate(zip((.054, .019, -.016, -.049), (.92, 1.05, 1, .8), (.12, .13, .14, .16))):
    t1, t2, ec = c * 1.45, c * 2.95 + .12, (1 - c) * (1.2 - i) * .09
    k = L(lg, .125 - abs(i - 1.2) * .006, 0); a = k + di(ec, np.cos(t1), np.sin(t1)) * .058 * lo * KM; b = a + di(ec * .6, np.cos(t2), np.sin(t2)) * .052 * lo * KM
    DOIGTS += [(k, a, .0305 * KM, .029 * KM), (a, b, .029 * KM, .026 * KM)]
pb = L(.04, .042, .018); pd = nor(di(.75, .75, .12)); pm = pb + pd * .062 * KM; DOIGTS += [(pb, pm, .037 * KM, .032 * KM), (pm, pm + nor(pd + di(.12, .1, 0)) * .055 * KM, .032 * KM, .0285 * KM)]
ORT = V(.03, 0, .17); t_ = nor(ORT)

bosse = lambda x, c, l: np.exp(-((x - c) / l) ** 2)


def corps(P):
    """Distance signée au corps, et de quoi reconnaître les membres."""
    c = Champ(P); y, z = c.p[:, 1], c.p[:, 2]; o = c.oeuf
    # tronc : cage large, taille fine
    d = o((0, 1.375, -.012), (.213, .25, .14)); d = sm(d, o((0, 1.13, 0), (.182, .23, .124)), .1); d = sm(d, o((0, .985, -.004), (.165, .12, .122)), .09)
    d = sm(d, c.cone((.158, 1.43, -.045), (.115, 1.2, -.03), .094, .05)[0], .06)                              # grand dorsal
    d = sm(d, c.cone((.035, 1.7, -.035), (.215, 1.592, -.016), .066, .07)[0], .06)                             # trapèze
    pec = o((.098, 1.425, .083), (.122, .1, .08), (.25, 1, -.18), (.18, .18, 1)); d = sm(d, pec, .026)            # pectoral
    for yy, k in ((1.268, 1), (1.192, .96), (1.115, .9)): d = sm(d, o((.04 * k, yy, .116 if yy > 1.2 else .115), (.038, .035, .025)), .012)  # abdominaux
    d = sm(d, o((.076, .97, -.08), (.084, .1, .078)), .04)                                                   # fessier
    cou, _ = c.cone((0, 1.54, -.02), (0, 1.76, .004),   .094, .086); d = sm(d, cou, .035)
    tronc = d
    # bras
    dev = np.cross(DB, V(0, 0, 1)); m = lambda t, a, b=0: S + (COUDE - S) * t + V(0, 0, 1) * a + dev * b
    b1, h1 = c.cone(S, COUDE, .08, .06)
    b = sm(b1, o(S + DB * .05, (.098, .12, .102), DB), .03)                         # deltoïde
    b = sm(b, o(m(.62, .036), (.067, .1, .064), DB), .016); b = sm(b, o(m(.55, -.038, .008), (.069, .12, .063), DB), .018)  # biceps, triceps
    a1, h2 = c.cone(COUDE, POIGNET, .063, .042)
    a = sm(a1, o(COUDE + (POIGNET - COUDE) * .27 + V(0, 0, .008) + lat * .008, (.073, .115, .064), AV), .03)      # avant-bras
    p = sm(c.cone(L(.012, .015, 0), L(.03, .105, 0), .048 * KM, .043 * KM)[0], c.cone(L(-.012, .015, 0), L(-.028, .1, 0), .048 * KM, .043 * KM)[0], .045)
    w = None
    for i in range(0, 10, 2):
        e = sm(c.cone(*DOIGTS[i])[0], c.cone(*DOIGTS[i + 1])[0], .011); w = e if w is None else sm(w, e, .008)
    main = sm(p, w, .02); a = sm(a, main, .035); bras = sm(b, a, .028)
    # jambe : quadriceps, mollet, tissu souple du jogging
    j1, k1 = c.cone(H, G, .104, .08); j1 = sm(j1, o(H + (G - H) * .52 + V(.012, 0, .024), (.1, .17, .094), H - G), .035); j1 = sm(j1, o(H + (G - H) * .72 + V(-.03, 0, .036), (.056, .08, .056), H - G), .02)
    j2, k2 = c.cone(G, C, .077, .062); j2 = sm(j2, o(G + (C - G) * .32 + V(.004, 0, -.03), (.077, .13, .068), G - C), .04); j2 -= .010 * bosse(k2, .74, .1) - .006 * bosse(k2, .9, .05)
    # basket
    a0, b0 = C + V(0, -.082, -.02), C + V(0, -.082, 0) + ORT + V(t_[0] * .012, 0, t_[2] * .012); q = c.p - a0.astype('f4'); v = (b0 - a0).astype('f4'); h = np.clip(q @ v / (v @ v), 0, 1); q = q - h[:, None] * v
    r1, r2 = np.hypot(q[:, 0], q[:, 2]) - .081 + .010 * h + .01, np.abs(q[:, 1]) - .008; sem = np.hypot(np.maximum(r1, 0), np.maximum(r2, 0)) + np.minimum(0, np.maximum(r1, r2)) - .01
    pied = np.minimum(sm(j2, c.cone(C + V(0, -.022, -.022), C + ORT + V(0, -.026, 0), .084, .069)[0], .02), sem); jambe = sm(j1, pied, .035)
    s = np.where(b < a, h1 * .325, .325 + h2 * .29)
    ens = sm(tronc, bras, .05); fus = np.where(y < 1.02, .055, .03) * np.clip((y - .8) / .1, .05, 1); ens = sm(ens, jambe, fus)
    # tissu : épaisseur du t-shirt et bas un peu flottant
    dans_bras = tronc - bras; col = encolure(c.p)
    man = np.where(dans_bras > 0, MANCHE - s, .1); tis = np.minimum(np.minimum(man, col), y - OURLET)
    ens = ens - .0085 * np.clip(tis / .004 + .5, 0, 1) - .002 * bosse(y, OURLET + .03, .03) * (tis > 0) * (dans_bras < 0)
    return ens, dict(tronc=tronc, bras=bras, jambe=jambe, s=s, col=col, main=main, cou=cou)


def encolure(p):
    """Positif du côté du t-shirt : un col rond, plus bas devant."""
    r = np.sqrt((p[:, 0] / 1.05) ** 2 + (p[:, 2] + .008) ** 2 * .8 + ((p[:, 1] - 1.652 + .1 * np.clip(p[:, 2], -.05, .12)) * 1.0) ** 2); return r - .112


def maillage():
    """« Surface nets » : des carrés réguliers, qui se déforment bien."""
    mi, ma = V(-1.0, -.02, -.24), V(1.0, 1.75, .36); n = np.ceil((ma - mi) / PAS).astype(int); n[0] = 2 * (n[0] // 2) + 1; mi[0] = -(n[0] // 2) * PAS
    ax = [mi[i] + np.arange(n[i]) * PAS for i in range(3)]; m0 = n[0] // 2; F = np.full(n, 1.0, 'f4'); B = 12
    for i in range(m0, n[0], B):
        for j in range(0, n[1], B):
            for k in range(0, n[2], B):
                sl = (slice(i, i + B), slice(j, j + B), slice(k, k + B)); g = [ax[q][sl[q]] for q in range(3)]
                ctr = np.array([[x.mean() for x in g]]);
                if abs(corps(ctr)[0][0]) > B * PAS * 1.25 + .03: F[sl] = np.sign(corps(ctr)[0][0]) * .1; continue
                X = np.stack(np.meshgrid(*g, indexing='ij'), -1); F[sl] = corps(X.reshape(-1, 3))[0].reshape(X.shape[:3])
    F[:m0] = F[m0 + 1:][::-1]
    I = F < 0; cel = np.zeros(np.array(n) - 1, bool); co = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]; sub = lambda T, q: T[q[0]:n[0] - 1 + q[0], q[1]:n[1] - 1 + q[1], q[2]:n[2] - 1 + q[2]]
    nb = sum(sub(I, q).astype('i1') for q in co); cel = (nb > 0) & (nb < 8); id_ = np.full(cel.shape, -1); id_[cel] = np.arange(cel.sum()); W = np.argwhere(cel)
    acc, w = np.zeros((len(W), 3)), np.zeros(len(W))
    for a in co:
        for q in range(3):
            if a[q]: continue
            b = list(a); b[q] = 1; fa, fb = sub(F, a)[cel], sub(F, b)[cel]; x = (fa < 0) != (fb < 0); t = np.where(x, fa / np.where(x, fa - fb, 1), 0); e = np.array(a, float) + 0 * acc; e[:, q] = t; acc += e * x[:, None]; w += x
    P = mi + (W + acc / w[:, None]) * PAS; Q = []
    for q in range(3):
        u, v = (q + 1) % 3, (q + 2) % 3; d = np.zeros(3, int); d[q] = 1; T0 = np.argwhere(np.diff(I.astype('i1'), axis=q) != 0); T0 = T0[(T0[:, u] > 0) & (T0[:, v] > 0) & (T0[:, u] < n[u] - 1) & (T0[:, v] < n[v] - 1)]
        du, dv = np.eye(3, dtype=int)[u], np.eye(3, dtype=int)[v]; g = lambda T: id_[T[:, 0], T[:, 1], T[:, 2]]; f4 = np.stack([g(T0), g(T0 - du), g(T0 - du - dv), g(T0 - dv)], 1); s = I[T0[:, 0], T0[:, 1], T0[:, 2]]; Q.append(np.where(s[:, None], f4, f4[:, ::-1]))
    return P, np.concatenate(Q)


P, Q = maillage()
M = P.copy(); sg = np.where(P[:, 0] < 0, -1.0, 1.0); M[:, 0] = np.abs(M[:, 0])
for _ in range(2):  # ramène chaque point sur la surface
    e = .003; g = np.stack([corps(M + np.eye(3)[i] * e)[0] - corps(M - np.eye(3)[i] * e)[0] for i in range(3)], 1) / (2 * e); d = corps(M)[0]; M -= np.clip(d, -.004, .004)[:, None] * g / np.maximum(.3, (g * g).sum(1))[:, None]
P = M * np.stack([sg, 1 + 0 * sg, 1 + 0 * sg], 1)
_, I = corps(M); x, y, z = M.T
bras = (I['bras'] < I['tronc']) & (y > .6); jambe = (I['jambe'] < np.minimum(I['tronc'], I['bras'])) | (y < OURLET)
main_ = (I['main'] < .02) & bras
haut = np.where(bras, np.where(main_, -1, np.minimum(MANCHE - I['s'], I['col'])), np.minimum(I['col'], 1)); haut = np.where(y < OURLET, -1, np.minimum(haut, 1))
zone = np.stack([haut, np.where(bras, -1, OURLET - y), np.where(jambe, C[1] + .042 + np.minimum(.016, np.maximum(0, np.hypot(x - C[0], z - C[2]) - .09) * 1.5) - y, -1), np.full(len(P), -1.0)], 1)
plis = np.where(bras, .25 + .5 * bosse(I['s'], .05, .06), .22 + .9 * bosse(y, OURLET + .07, .07) + .5 * bosse(y, 1.24, .05) * np.clip((x - .08) / .06, 0, 1))
plis = np.where(y < OURLET, .35 + 1.1 * bosse(y, .53, .07) + 1.0 * bosse(y, .22, .06) + .6 * bosse(y, .88, .05), plis)
mil = np.where(y < .5, C[0], G[0]) * sg; axe = np.stack([P[:, 0] - np.where(y < .7, mil, 0), y, P[:, 2]], 1)

b64 = lambda a, t='f4': base64.b64encode(np.ascontiguousarray(a, t).tobytes()).decode()
tri = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
D['mailles'] = [m for m in D['mailles'] if m['nom'] not in ('corps', 'm16', 'm17', 'm18', 'm19')]   # plus de cordons de capuche
D['mailles'].insert(0, dict(nom='corps', tete=False, pos=b64(P), idx=b64(tri, 'u4'), a_zone=b64(zone), a_loc=b64(np.c_[P, plis]), a_bras=b64(np.where(bras, 1, -1)), a_axe=b64(axe), mat=dict(c=[1, 1, 1], r=.6, m=0, o=1)))
o0 = np.array(D['pose']['tete']); o1 = V(0, TETE_Y, .012)
for m in D['mailles']:
    if m['tete']: p = np.frombuffer(base64.b64decode(m['pos']), 'f4').reshape(-1, 3); m['pos'] = b64((p - o0) * K_TETE + o1)
po = D['pose']; po['hanche'] = [0, HANCHE_Y, 0]; po['buste'] = [0, EPAULES_Y, 0]; po['tete'] = list(o1)
mir = lambda v, s: [float(v[0] * s), float(v[1]), float(v[2])]
D['os'] = dict(bras=[dict(haut=[mir(S, s), mir(COUDE, s)], bas=[mir(COUDE, s), mir(POIGNET, s)], doigts=[[mir(a, s), mir(b, s)] for a, b, *_ in DOIGTS]) for s in (-1, 1)],
               jambes=[[mir(a, s), mir(b, s)] for s in (-1, 1) for a, b in ((H, G), (G, C), (C + V(0, -.022, -.022), C + ORT + V(0, -.026, 0)))])
D['tenue'] = 'tshirt'; D['ourlet'] = OURLET; D['gabarit'] = dict(torse=.29, tete=.285)
D['couleurs'].update(sweat='#e60023', jogging='#2f2f33')
D['images']['marque'] = 'data:image/png;base64,' + base64.b64encode(open(logo, 'rb').read()).decode()
# logo : sur la poitrine, et en étiquette sur la cuisse gauche
D['motifs'][0].update(o=[0, 1.425, .1], t=[.35, .0875], pr=.17); D['motifs'][1].update(o=[.135, .84, .08], r=[1, 0, 0], h=[0, 1, 0], f=[0, 0, 1], t=[.1, .025], pr=.12)
json.dump(D, open(dest, 'w')); print(len(P), 'points', P.min(0).round(3), P.max(0).round(3))
