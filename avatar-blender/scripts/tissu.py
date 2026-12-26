"""Simulation de tissu (XPBD) : fils tendus, pliure, pesanteur, contact avec le corps, et laisse autour du corps.

Chaque point du vêtement reste à moins de `laisse` de sa place sur le corps : les plis se forment librement,
mais le vêtement ne peut ni s'enfuir ni se retourner.
"""
import numpy as np
from numba import njit
from scipy.spatial import cKDTree


def liens(faces, V):
    """Fils (arêtes), biais (diagonales) et pliure (deux fils bout à bout), avec leur longueur au repos."""
    f = faces[faces[:, 3] >= 0]; t = faces[faces[:, 3] < 0][:, :3]
    A = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]], t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); A = np.unique(A, axis=0)
    D = np.concatenate([f[:, [0, 2]], f[:, [1, 3]]])
    # pliure : dans deux carrés voisins, les points qui se font face de part et d'autre de l'arête commune
    d = {}; P = []
    for q in f:
        for i in range(4):
            a, b, c, e = q[i], q[(i + 1) % 4], q[(i + 2) % 4], q[(i + 3) % 4]
            k = (min(a, b), max(a, b)); o = (e, c) if a < b else (c, e)
            if k in d: P += [(d[k][0], o[0]), (d[k][1], o[1])]
            else: d[k] = o
    P = np.unique(np.sort(np.array(P), 1), axis=0); P = P[P[:, 0] != P[:, 1]]
    L = lambda E: np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1).astype('f4')
    return [(E.astype('i4'), L(E)) for E in (A, D, P)]


@njit(cache=False, fastmath=True)
def tendre(x, w, E, L, alpha, comp):
    """comp : raideur relative quand le lien est comprimé (le tissu plisse au lieu de pousser)."""
    for k in range(len(E)):
        i, j = E[k, 0], E[k, 1]
        dx = x[i, 0] - x[j, 0]; dy = x[i, 1] - x[j, 1]; dz = x[i, 2] - x[j, 2]
        l = (dx * dx + dy * dy + dz * dz) ** .5 + 1e-9; c = l - L[k]; s = w[i] + w[j]
        if s <= 0: continue
        g = -c / (s + alpha) / l
        if c < 0: g *= comp
        a = g * w[i]; b = g * w[j]
        x[i, 0] += dx * a; x[i, 1] += dy * a; x[i, 2] += dz * a
        x[j, 0] -= dx * b; x[j, 1] -= dy * b; x[j, 2] -= dz * b


@njit(cache=False, fastmath=True)
def bornes(x, y, S, la, B, N, ep, frot, dB):
    """Laisse autour de la place naturelle, puis contact avec le corps (et frottement)."""
    for i in range(len(x)):
        d0 = x[i, 0] - S[i, 0]; d1 = x[i, 1] - S[i, 1]; d2 = x[i, 2] - S[i, 2]; d = (d0 * d0 + d1 * d1 + d2 * d2) ** .5
        if d > la[i]:
            k = la[i] / d; x[i, 0] = S[i, 0] + d0 * k; x[i, 1] = S[i, 1] + d1 * k; x[i, 2] = S[i, 2] + d2 * k
        h = (x[i, 0] - B[i, 0]) * N[i, 0] + (x[i, 1] - B[i, 1]) * N[i, 1] + (x[i, 2] - B[i, 2]) * N[i, 2] - ep[i]
        if h < 0:
            for k in range(3): x[i, k] -= h * N[i, k]
            v0 = x[i, 0] - y[i, 0] - dB[i, 0]; v1 = x[i, 1] - y[i, 1] - dB[i, 1]; v2 = x[i, 2] - y[i, 2] - dB[i, 2]
            n = v0 * N[i, 0] + v1 * N[i, 1] + v2 * N[i, 2]
            x[i, 0] -= frot * (v0 - n * N[i, 0]); x[i, 1] -= frot * (v1 - n * N[i, 1]); x[i, 2] -= frot * (v2 - n * N[i, 2])


class Tissu:
    def __init__(s, V, faces, laisse, epais, pli=2e-1, biais=.02, frot=.35, amorti=1.6, pas=20, ample=1.0):
        s.l = [(E, L * np.float32(ample)) for E, L in liens(faces, V)]; s.x = None; s.la, s.ep = laisse.astype('f4'), epais.astype('f4'); s.w = np.where(laisse > 0, 1., 0.).astype('f4')
        s.pli, s.biais, s.frot, s.am, s.pas = pli, biais, frot, amorti, pas
        # ordre mélangé : la tension se répartit sans direction privilégiée
        g = np.random.default_rng(0); s.l = [(E[o], L[o]) for E, L in s.l for o in [g.permutation(len(E))]]

    def image(s, S0, S1, C0, C1, N0, N1, dt):
        """S : places naturelles du vêtement, C et N : corps et normales, au début et à la fin de l'image."""
        S0, S1, C0, C1, N0, N1 = (np.ascontiguousarray(a, 'f4') for a in (S0, S1, C0, C1, N0, N1))
        if s.x is None: s.x = S0.copy(); s.v = np.zeros_like(s.x)
        h = dt / s.pas; g = np.array([0, 0, -9.81 * h * h], 'f4'); x = s.x
        for p in range(s.pas):
            k = np.float32((p + 1) / s.pas); C = C0 + (C1 - C0) * k
            if p % 5 == 0: _, i = cKDTree(C).query(x, workers=-1)
            N = N0[i] + (N1[i] - N0[i]) * k; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
            y = x.copy(); x = x + s.v * np.float32(h * max(0, 1 - s.am * h)) + g * (s.w > 0)[:, None]
            (E, L), (Eb, Lb), (Ep, Lp) = s.l
            tendre(x, s.w, Ep, Lp, 1 / s.pli, 1.); tendre(x, s.w, Eb, Lb, 1 / s.biais / 50, .15); tendre(x, s.w, E, L, 0., .35); tendre(x, s.w, E, L, 0., .35)
            bornes(x, y, S0 + (S1 - S0) * k, s.la, C[i], N, s.ep, s.frot, ((C1 - C0) / s.pas)[i])
            v = (x - y) / h; n = np.linalg.norm(v, axis=1, keepdims=True); s.v = v * np.minimum(1, 8 / (n + 1e-6))
        s.x = x; return x
