"""Transpose une capture de mouvement (corps humain) sur le squelette de l'avatar.

L'avatar a une grosse tête, des bras épais et des jambes courtes : on garde les rotations de l'acteur,
on remet les pieds exactement où l'acteur les pose, et on écarte les bras du sweat et de la tête.
Repère : celui de Blender (z en haut), l'avatar au repos regarde vers -y.
"""
import os
import numpy as np

B = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)  # modèle (y en haut) -> Blender


def vers_mat(q):
    q = q / np.linalg.norm(q, axis=-1, keepdims=True)
    w, x, y, z = np.moveaxis(q, -1, 0)
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z),
                     2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1).reshape(q.shape[:-1] + (3, 3))


def nor(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def axe(v, a):
    """Rotation(s) d'angle a autour de v."""
    v, a = nor(np.asarray(v, float)), np.asarray(a, float)[..., None] / 2
    return vers_mat(np.concatenate([np.broadcast_to(np.cos(a), a.shape), np.sin(a) * v], -1))


def entre(a, b):
    """Plus petite rotation qui amène a sur b."""
    a, b = nor(np.asarray(a, float)), nor(np.asarray(b, float))
    a, b = np.broadcast_arrays(a, b)
    return vers_mat(np.concatenate([1 + np.sum(a * b, -1, keepdims=True), np.cross(a, b)], -1))


def app(R, v):
    return np.einsum('...ij,...j->...i', R, v)


def lisse(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def melange(R0, R1, k):
    """Interpolation de rotations par projection : suffisant pour un fondu court."""
    M = R0 * (1 - k) + R1 * k
    U, _, V = np.linalg.svd(M)
    D = np.ones(M.shape[:-1]); D[..., 2] = np.sign(np.linalg.det(U @ V))
    return (U * D[..., None, :]) @ V


def lacet(a):
    return axe(np.broadcast_to([0, 0, 1.0], np.shape(a) + (3,)), a)


# os de l'avatar : corps de la capture dont il suit la rotation
SUIT = {'bassin': 'root', 'ventre': 'upperback', 'buste': 'thorax', 'cou': 'lowerneck', 'tete': 'head'}
for c, k in (('G', 'l'), ('D', 'r')):
    SUIT.update({'epaule' + c: k + 'clavicle', 'bras' + c: k + 'humerus', 'avant' + c: k + 'radius', 'main' + c: k + 'hand',
                 'cuisse' + c: k + 'femur', 'mollet' + c: k + 'tibia', 'pied' + c: k + 'foot'})
FIN = {'bras': 'radius', 'avant': 'wrist', 'cuisse': 'tibia', 'mollet': 'foot', 'epaule': 'humerus', 'main': 'fingers'}


class Capture:
    """Une capture, ramenée au gabarit de l'avatar."""

    def __init__(self, fichier, sq):
        d = np.load(fichier)
        n = {str(x): i for i, x in enumerate(d['noms'])}
        P, R, R0, P0 = d['pos'].astype(float), vers_mat(d['quat'].astype(float)), d['R0'].astype(float), d['P0'].astype(float)
        self.n, L = len(P), sq['longueur']
        s = (L['cuisse'] + L['mollet']) / (np.linalg.norm(P[0, n['ltibia']] - P[0, n['lfemur']]) + np.linalg.norm(P[0, n['lfoot']] - P[0, n['ltibia']]))
        self.R = {}
        for o, src in SUIT.items():
            C = np.eye(3)
            base = o[:-1] if o[-1] in 'GD' else o
            if base in FIN:
                a = P0[n[src[0] + FIN[base]]] - P0[n[src]]
                C = entre(B.T @ sq['dir'][o], a)
            self.R[o] = R[:, n[src]] @ R0[n[src]].T @ C @ B.T
        # pieds : à plat quand l'acteur a le pied posé
        sol = []
        for c, k in (('G', 'l'), ('D', 'r')):
            a, t = P[:, n[k + 'foot']], P[:, n[k + 'toes']]
            v = np.linalg.norm(np.gradient(a, axis=0), axis=1) * 30 + np.linalg.norm(np.gradient(t, axis=0), axis=1) * 30
            i = np.argsort(v + 4 * (a[:, 2] - a[:, 2].min()))[:max(5, self.n // 12)]
            sol.append(np.median(a[i, 2]))
            h = t[i] - a[i]
            cap = np.arctan2(h[:, 0], -h[:, 1])
            Q = lacet(-cap) @ R[i, n[k + 'foot']]
            F = melange(Q.mean(0), Q.mean(0), 0)
            self.R['pied' + c] = R[:, n[k + 'foot']] @ F.T
        self.cheville = np.stack([P[:, n['lfoot']], P[:, n['rfoot']]], 1) * s
        self.cheville[..., 2] += sq['cheville'] - np.array(sol) * s
        self.hanche = (P[:, n['lfemur']] + P[:, n['rfemur']]) / 2 * s
        self.hanche[:, 2] += sq['cheville'] - np.mean(sol) * s

    def tranche(self, i):
        o = object.__new__(Capture)
        o.R = {k: v[i] for k, v in self.R.items()}
        o.cheville, o.hanche, o.n = self.cheville[i], self.hanche[i], len(i)
        return o

    def bouge(self, a, dep):
        Z = lacet(np.array(a))
        self.R = {k: Z @ v for k, v in self.R.items()}
        self.cheville, self.hanche = app(Z, self.cheville) + dep, app(Z, self.hanche) + dep

    def cap(self, i):
        v = app(self.R['bassin'][i], np.array([0, -1.0, 0]))
        v = v.mean(0) if v.ndim > 1 else v
        return np.arctan2(v[0], -v[1])

    def milieu(self, i):
        m = self.cheville[i].mean(0) if np.ndim(i) == 0 else self.cheville[i].mean((0, 1))
        return m * [1, 1, 0]


def enchainer(plans, dossier, sq, fps=30):
    """plans : [{capture, de, a, fondu, vitesse, cap}] -> une seule capture continue."""
    total, clips = None, {}
    for p in plans:
        c = clips.get(p['capture']) or clips.setdefault(p['capture'], Capture(os.path.join(dossier, p['capture'] + '.npz'), sq))
        a, z = int(p.get('de', 0) * fps), min(c.n - 1, int(p.get('a', 1e9) * fps))
        t = np.arange(a, z, p.get('vitesse', 1.0)).round().astype(int) if p.get('vitesse', 1) != 1 else np.arange(a, z)
        x = c.tranche(t)
        if total is None:
            # le premier plan finit au centre, face à la caméra
            i = np.arange(max(0, x.n - 6), x.n)
            x.bouge(np.radians(p.get('cap', 0)) - x.cap(i), 0); x.bouge(0.0, -x.milieu(i)); total = x
            continue
        f = max(1, int(p.get('fondu', 0.5) * fps))
        i, j = np.arange(total.n - f, total.n), np.arange(f)
        # cap : direction moyenne du plan (0 = face à la caméra) ; sans cap, on continue dans la même direction
        x.bouge(np.radians(p['cap']) - x.cap(np.arange(x.n)) if 'cap' in p else total.cap(i) - x.cap(j), 0)
        x.bouge(0.0, total.milieu(i) - x.milieu(j))
        k = lisse((np.arange(f) + 0.5) / f)
        colle = lambda u, v, g: np.concatenate([u[:-f], g(u[-f:], v[:f], k.reshape((f,) + (1,) * (u.ndim - 1))), v[f:]])
        lin = lambda u, v, q: u * (1 - q) + v * q
        total.R = {o: colle(total.R[o], x.R[o], melange) for o in total.R}
        total.cheville, total.hanche = colle(total.cheville, x.cheville, lin), colle(total.hanche, x.hanche, lin)
        total.n = len(total.hanche)
    return total


def repousse(p, a, b, r, dehors):
    """Écarte p du segment ab d'au moins r, en douceur ; dehors : côté préféré."""
    ab = b - a
    h = np.clip(np.sum((p - a) * ab, -1) / np.sum(ab * ab, -1), 0, 1)[:, None]
    q = p - (a + ab * h)
    d = np.linalg.norm(q, axis=-1, keepdims=True)
    e = r - d
    m = 0.06
    x = np.where(e < -m, 0, np.where(e > m, e, (e + m) ** 2 / (4 * m)))
    return p + nor(nor(q) + 0.8 * dehors) * x


def ancrer(p, sol, fps=30):
    """Pied posé : il ne glisse plus. Chaque appui est ramené à un point fixe, avec une entrée et une sortie douces."""
    v = np.linalg.norm(np.gradient(p, axis=0), axis=1) * fps
    pose = (v < 0.22) & (p[:, 2] < sol + 0.035)
    n, d, k, i = len(p), np.zeros_like(p), np.zeros(len(p)), 0
    while i < n:
        j = i
        while j < n and pose[j]: j += 1
        if j - i >= 5:
            # un appui long peut pivoter lentement : on le suit très lissé, sinon il est fixe
            seg = p[i:j]
            m = np.median(seg, 0)
            m = np.broadcast_to(m, seg.shape).copy() if np.ptp(seg[:, :2], axis=0).max() < 0.07 else np.stack([np.convolve(np.pad(seg[:, q], 20, 'edge'), np.hanning(43)[1:-1] / np.hanning(43).sum(), 'valid') for q in range(3)], 1)
            m[:, 2] = sol
            for q in range(max(0, i - 4), min(n, j + 4)):
                r = min(max(q, i), j - 1); w = lisse(1 - abs(q - r) / 5)
                if w > k[q]: k[q], d[q] = w, (m[r - i] - p[r]) * w
        i = max(j, i + 1)
    return p + d, k


def poser(c, sq):
    """Rotation et position de chaque os, image par image."""
    J, R = sq['tete_os'], dict(c.R)
    P = {}
    lat = app(R['bassin'], np.array([1.0, 0, 0]))
    mi = (J['cuisseG'] + J['cuisseD']) / 2
    P['bassin'] = c.hanche + app(R['bassin'], J['bassin'] - mi)
    suite = lambda pere, o: P[pere] + app(R[pere], J[o] - J[pere])
    # le cou et la tête suivent, en gardant un peu le regard vers l'avant
    for pere, o in (('bassin', 'ventre'), ('ventre', 'buste'), ('buste', 'cou'), ('cou', 'tete')):
        P[o] = suite(pere, o)
    for i, (s, sg) in enumerate((('G', 1), ('D', -1))):
        # jambe : cheville imposée, genou calculé
        h = P['cuisse' + s] = suite('bassin', 'cuisse' + s)
        t = c.cheville[:, i] + lat * [1, 1, 0] * sg * sq['ecart_pieds']
        t, appui = ancrer(t, sq['cheville'])
        plat = entre(app(R['pied' + s], np.array([0, 0, 1.0])), [0, 0, 1.0]) @ R['pied' + s]
        R['pied' + s] = melange(R['pied' + s], plat, appui[:, None, None])
        l1, l2 = sq['longueur']['cuisse'], sq['longueur']['mollet']
        v = t - h; d = np.linalg.norm(v, axis=1, keepdims=True); dm = (l1 + l2) * 0.998
        t = np.where(d > dm, h + v / d * dm, t); v = t - h; d = np.minimum(d, dm); u = v / d
        g0 = app(R['cuisse' + s], sq['dir']['cuisse' + s]) * l1 + h - h
        avant = app(R['bassin'], np.array([0, -1.0, 0]))
        pole = g0 - u * np.sum(g0 * u, 1, keepdims=True) + 0.06 * (avant - u * np.sum(avant * u, 1, keepdims=True))
        x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
        g = h + u * x + nor(pole) * np.sqrt(np.maximum(1e-6, l1 * l1 - x * x))
        for o, a, b in (('cuisse', h, g), ('mollet', g, t)):
            R[o + s] = entre(app(R[o + s], sq['dir'][o + s]), b - a) @ R[o + s]
        P['mollet' + s], P['pied' + s] = g, t
        # bras : épaule, coude et poignet, tenus hors du sweat et de la tête
        P['epaule' + s] = suite('buste', 'epaule' + s)
        R['epaule' + s] = melange(R['buste'], R['epaule' + s], sq.get('epaule', 0.65))
        if sq.get('tombant'):  # épaule tombante quand le bras pend, levée quand il monte
            haut_b = np.sum(app(R['bras' + s], sq['dir']['bras' + s]) * app(R['buste'], np.array([0, 0, 1.0])), 1)
            R['epaule' + s] = R['buste'] @ axe(np.broadcast_to([0, 1.0, 0], (c.n, 3)), -sg * np.radians(-sq['tombant'] + (sq['tombant'] + 10) * lisse((haut_b + .85) / 1.5))) @ np.swapaxes(R['buste'], 1, 2) @ R['epaule' + s]
        e = P['bras' + s] = suite('epaule' + s, 'bras' + s)
        dehors = app(R['buste'], np.array([sg * 1.0, 0, 0]))
        bas, haut = P['bassin'] - [0, 0, 0.18], P['buste']
        tete = P['tete'] + app(R['tete'], sq['centre_tete'] - J['tete'])
        co = e + app(R['bras' + s], sq['dir']['bras' + s]) * sq['longueur']['bras']
        co = e + nor(repousse(co, bas, haut, sq['r_torse'], dehors) - e) * sq['longueur']['bras']
        R['bras' + s] = entre(app(R['bras' + s], sq['dir']['bras' + s]), co - e) @ R['bras' + s]
        po = co + app(R['avant' + s], sq['dir']['avant' + s]) * sq['longueur']['avant']
        for _ in range(2):
            po = repousse(po, bas, haut, sq['r_torse'], dehors)
            po = repousse(po, tete - [0, 0, 0.02], tete + [0, 0, 0.06], sq['r_tete'], dehors)
        rot = entre(app(R['avant' + s], sq['dir']['avant' + s]), po - co)
        R['avant' + s] = rot @ R['avant' + s]; R['main' + s] = rot @ R['main' + s]
        P['avant' + s] = co; P['main' + s] = suite('avant' + s, 'main' + s)
    return P, R
