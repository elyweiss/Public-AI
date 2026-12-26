"""Modèles 3D des fleurs rares : chaque fleur est construite pétale par pétale.

Un pétale est un ruban courbe : il part du cœur de la fleur avec un angle, puis
s'enroule. Longueur, largeur, enroulement et ondulation suffisent à décrire
toutes les espèces de ce fichier.
"""
import math

import numpy as np

PETALE, TIGE, ACCENT = 0, 1, 2
HAUTEUR = 4.5  # de la base de la tige au cœur de la fleur


def rotation(axe, angle):
    axe = np.asarray(axe, float)
    x, y, z = axe / np.linalg.norm(axe)
    c, s = math.cos(angle), math.sin(angle)
    k = 1 - c
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s],
                     [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
                     [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])


def vers(direction):
    """Rotation qui amène l'axe Z sur la direction donnée."""
    d = np.asarray(direction, float)
    d = d / np.linalg.norm(d)
    axe = np.cross([0, 0, 1], d)
    if np.linalg.norm(axe) < 1e-6:
        return np.eye(3) if d[2] > 0 else rotation([1, 0, 0], math.pi)
    return rotation(axe, math.acos(np.clip(d[2], -1, 1)))


class Maillage:
    def __init__(self, graine, finesse=1.0):
        self.finesse = finesse
        self.alea = np.random.default_rng(graine)
        self.points, self.faces, self.matieres = [], [], []
        self.long, self.travers, self.souple = [], [], []
        self.total = 0

    def grille(self, p, s, v, matiere, souple, ferme=False):
        n, m = p.shape[:2]
        i = np.arange(n * m).reshape(n, m) + self.total
        a, b = i[:-1], i[1:]
        if ferme:
            f = np.stack([a, np.roll(a, -1, 1), np.roll(b, -1, 1), b], -1)
        else:
            f = np.stack([a[:, :-1], a[:, 1:], b[:, 1:], b[:, :-1]], -1)
        self.faces.append(f.reshape(-1, 4))
        self.matieres.append(np.full(f.size // 4, matiere))
        self.points.append(p.reshape(-1, 3))
        self.long.append(np.broadcast_to(s, (n, m)).ravel())
        self.travers.append(np.broadcast_to(v, (n, m)).ravel())
        self.souple.append(np.broadcast_to(souple, (n, m)).ravel())
        self.total += n * m

    def petale(self, rot, centre, azimut, longueur, largeur, angle, enroule, puissance=1.4, forme=1.1, pointe=0.75,
               creux=0.25, onde=0.1, plis=3.0, torsion=0.0, base=0.12, matiere=PETALE, fin=36, large=13):
        """angle et enroule : en degrés, mesurés depuis l'axe de la fleur."""
        r = self.alea
        fin, large = round(fin * self.finesse), round(large * self.finesse)
        s = np.linspace(0, 1, fin)
        theta = np.radians(angle + enroule * s ** puissance)
        ds = longueur / (fin - 1)
        rayon = np.concatenate([[0], np.cumsum(np.sin((theta[1:] + theta[:-1]) / 2)) * ds])
        haut = np.concatenate([[0], np.cumsum(np.cos((theta[1:] + theta[:-1]) / 2)) * ds])
        w = np.sin(np.pi * np.clip(s, 0, 1) ** forme) ** pointe
        w = np.maximum(w, base * (1 - s) ** 0.5) * largeur / 2
        w[-1] = largeur * 0.004
        v = np.linspace(-1, 1, large)
        S, V = s[:, None], v[None, :]
        W = w[:, None]
        ph = r.uniform(0, 6.28, 4)
        ride = onde * (np.sin(plis * 2 * np.pi * S + ph[0] + V * 0.9) * 0.65
                       + np.sin(plis * 3.7 * np.pi * S + ph[1] - V * 1.7) * 0.35) * np.abs(V) ** 1.6
        nervure = -0.05 * np.exp(-(V / 0.13) ** 2) + 0.004 * np.cos(V * 22)
        normale = (creux * V ** 2 + ride + nervure) * W * 1.6
        tour = torsion * S + 0.12 * np.sin(2 * np.pi * S + ph[2])
        lateral = V * W * np.cos(tour) - normale * np.sin(tour)
        normale = V * W * np.sin(tour) + normale * np.cos(tour)
        ct, st = np.cos(theta)[:, None], np.sin(theta)[:, None]
        p = np.stack([rayon[:, None] - normale * ct, lateral, haut[:, None] + normale * st], -1)
        a = azimut
        rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
        self.grille(p @ rz.T @ np.asarray(rot).T + centre, S, V, matiere, S ** 1.5 * longueur)

    def tube(self, points, rayons, matiere=TIGE, souple=0.0, cotes=6):
        p = np.asarray(points, float)
        n = len(p)
        r = np.broadcast_to(rayons, n)
        t = np.gradient(p, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
        ref = np.array([0.31, 0.95, 0.05]) if abs(t[0][1]) < 0.9 else np.array([1.0, 0.1, 0])
        u = np.cross(t, ref)
        u /= np.linalg.norm(u, axis=1, keepdims=True)
        w = np.cross(t, u)
        a = np.linspace(0, 2 * np.pi, cotes, endpoint=False)
        q = p[:, None] + r[:, None, None] * (u[:, None] * np.cos(a)[None, :, None] + w[:, None] * np.sin(a)[None, :, None])
        s = np.linspace(0, 1, n)[:, None]
        self.grille(q, s, 0.0, matiere, s ** 1.5 * souple, ferme=True)

    def arc(self, depart, d0, d1, longueur, rayon, matiere, bout=0.0, puissance=1.3, fin=18):
        """Fil qui part dans la direction d0 et finit dans la direction d1."""
        d0, d1 = np.asarray(d0, float), np.asarray(d1, float)
        s = np.linspace(0, 1, fin)[:, None]
        d = d0 * (1 - s ** puissance) + d1 * s ** puissance
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        p = np.asarray(depart) + np.concatenate([[[0, 0, 0]], np.cumsum(d[1:], 0)]) * longueur / (fin - 1)
        self.tube(p, rayon * (1 - 0.55 * s[:, 0]), matiere, longueur, 5)
        if bout:
            self.boule(p[-1], bout, longueur)
        return p[-1]

    def boule(self, centre, rayon, souple=0.0, allonge=1.7, matiere=ACCENT):
        k = round(7 * self.finesse)
        a = np.linspace(0.05, np.pi - 0.05, k)
        p = np.stack([np.zeros(k), np.zeros(k), -np.cos(a) * rayon * allonge], -1)
        n = self.total
        self.tube(p + centre, np.sin(a) * rayon, matiere, 0, k)
        self.souple[-1] = np.full(self.total - n, souple)

    def tige(self, bas, haut, rayon=0.045, courbe=0.18):
        r = self.alea
        s = np.linspace(0, 1, 26)[:, None]
        p = np.asarray(bas) * (1 - s) + np.asarray(haut) * s
        d = r.normal(size=3) * courbe
        d[2] = 0
        self.tube(p + d * np.sin(np.pi * s), rayon * (1.25 - 0.35 * s[:, 0]), TIGE, 0, 10)

    def feuille(self, depart, azimut, longueur, largeur, angle=35, enroule=75):
        self.petale(np.eye(3), np.asarray(depart, float), azimut, longueur, largeur, angle, enroule, forme=0.85, pointe=0.8,
                    creux=0.3, onde=0.05, plis=2, matiere=TIGE)

    def fini(self):
        c = np.concatenate
        return {"points": c(self.points), "faces": c(self.faces), "matieres": c(self.matieres),
                "long": c(self.long), "travers": c(self.travers), "souple": c(self.souple)}


COEUR = np.array([0, 0, HAUTEUR], float)
DOR = math.pi * (3 - math.sqrt(5))


def penche(angle, r, ecart=8):
    """Fleur tournée vers la caméra (côté -Y), inclinée depuis la verticale."""
    a = math.radians(angle + r.uniform(-ecart, ecart))
    b = r.uniform(-0.25, 0.25)
    return vers([math.sin(a) * math.sin(b), -math.sin(a) * math.cos(b), math.cos(a)])


def lycoris(m):
    r = m.alea
    m.tige([0, 0, 0], COEUR, 0.05)
    n = 7
    for i in range(n):
        az = i * 2 * np.pi / n + r.uniform(-0.15, 0.15)
        el = math.radians(r.uniform(12, 38))
        d = np.array([math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)])
        p = m.arc(COEUR, d + [0, 0, 0.6], d, 0.3, 0.022, TIGE)
        rot = vers(d)
        tour = r.uniform(0, 6.28)
        for k in range(6):
            m.petale(rot, p, tour + k * np.pi / 3, r.uniform(1.0, 1.25), 0.135, 22, r.uniform(120, 235), puissance=1.5,
                     forme=0.8, pointe=0.55, onde=0.36, plis=3.2, creux=0.3, base=0.3)
        for k in range(6):
            e = r.normal(size=3) * 0.2
            m.arc(p, d + e, d * r.uniform(0.3, 0.9) + e + [0, 0, 1.0], r.uniform(1.2, 1.9), 0.0095, PETALE, 0.014, 1.7, 24)


def pavot_bleu(m):
    r = m.alea
    m.tige([0, 0, 0], COEUR, 0.04, 0.25)
    rot = penche(56, r)
    for k in range(6):
        dessous = k % 2
        m.petale(rot, COEUR, k * np.pi / 3 + r.uniform(-0.1, 0.1), r.uniform(0.95, 1.1), 1.0, 50 + 14 * dessous,
                 r.uniform(18, 34), forme=1.45, pointe=0.52, creux=-0.16, onde=0.2, plis=2.6, large=25, fin=44)
    for k in range(95):
        a, o = k * DOR, math.radians(8 + 50 * math.sqrt(k / 95))
        d = rot @ np.array([math.sin(o) * math.cos(a), math.sin(o) * math.sin(a), math.cos(o)])
        m.arc(COEUR, d, d + r.normal(size=3) * 0.2, r.uniform(0.24, 0.34), 0.005, PETALE, 0.02, fin=7)
    m.boule(COEUR + rot @ [0, 0, 0.13], 0.075, matiere=TIGE, allonge=2)
    for k in range(3):
        z = HAUTEUR - 0.8 - 0.75 * k
        a = r.uniform(0, 6.28)
        d = np.array([math.cos(a), math.sin(a) * 0.4, 1.1])
        if k < 2:
            p = m.arc([0, 0, z], d, [d[0] * 0.8, 0, -0.35], 0.62, 0.02, TIGE)
            m.boule(p, 0.12, 0.4, 1.5, TIGE)
        m.feuille([0, 0, z - 0.25], a + 2, 1.1, 0.24)


def orchidee_fantome(m):
    r = m.alea
    m.tige([0, 0, 0], COEUR + [0, 0.12, 0], 0.028, 0.35)
    rot = penche(82, r, 5)
    haut = rot.T @ np.array([0, 0, 1.0])
    a0 = math.atan2(haut[1], haut[0])
    for k, (a, L, W) in enumerate([(0, 0.95, 0.2), (68, 1.0, 0.19), (-68, 1.0, 0.19), (128, 0.92, 0.2), (-128, 0.92, 0.2)]):
        m.petale(rot, COEUR, a0 + math.radians(a), L * r.uniform(0.95, 1.05), W, 72, r.uniform(28, 55), forme=0.9, pointe=0.7,
                 creux=0.35, onde=0.14, plis=1.5, torsion=r.uniform(-0.5, 0.5))
    # Le labelle : une langue large qui se prolonge en deux longues queues torsadées.
    m.petale(rot, COEUR, a0 + np.pi, 0.62, 0.52, 40, 62, forme=1.35, pointe=0.5, creux=-0.3, onde=0.1, plis=2, large=21)
    p = COEUR + np.array([0, -0.42, -0.36])
    for c in (-1, 1):
        s = np.linspace(0, 1, 60)
        vrille = 0.16 * s
        t = np.stack([c * (0.08 + 0.72 * s ** 0.8) + vrille * np.sin(9 * s), -0.18 * s + vrille * np.cos(9 * s),
                      -1.55 * s + 0.75 * s ** 3], -1)
        m.tube(p + t, 0.055 * (1 - s) ** 0.6 + 0.007, PETALE, 0.9, 8)
    for c in (-1, 1):
        m.boule(COEUR + rot @ [0, 0, 0.09] + [c * 0.045, 0, 0], 0.034)
    m.arc(COEUR, [0, 0.8, -0.3], [0, 0.4, -1], 1.1, 0.02, PETALE)
    for k in range(2):
        a = r.uniform(-1, 1)
        q = m.arc([0, 0.1, HAUTEUR - 0.7 - 0.6 * k], [a, 0, 0.8], [a, 0, 0.3], 0.42, 0.016, TIGE)
        m.boule(q, 0.075, 0.3, 2.2, PETALE)


def fleur_chauve_souris(m):
    r = m.alea
    m.tige([0, 0, 0], COEUR, 0.06, 0.12)
    rot = penche(35, r, 5)
    for c in (-1, 1):
        m.petale(vers([c * 0.62, 0.1, 1]), COEUR, r.uniform(-0.2, 0.2) + (np.pi if c < 0 else 0), 1.35, 1.05, 4, 32, forme=1.05,
                 pointe=0.62, creux=-0.2, onde=0.09, plis=2, large=25, fin=44)
        m.petale(rot, COEUR, -np.pi / 2 + c * 0.5, 0.85, 0.42, 72, 38, forme=1.0, pointe=0.7, onde=0.1)
    for k in range(13):
        a = k * DOR
        d = np.array([math.cos(a) * 0.8, -0.55 + 0.3 * math.sin(a), 0.35 + 0.25 * math.sin(a)])
        p = m.arc(COEUR, d + [0, 0, 0.5], d * 0.8 + [0, -0.2, -0.75], r.uniform(0.45, 0.75), 0.018, PETALE)
        rf = vers(d * 0.6 + [0, -0.5, -0.5])
        for j in range(6):
            m.petale(rf, p, j * np.pi / 3, 0.17, 0.12, 25, 95, pointe=0.6, fin=10, large=5)
        m.boule(p + rf @ [0, 0, 0.05], 0.026)
    for k in range(26):
        a = np.pi * (k + 0.5) / 26 + r.uniform(-0.08, 0.08)
        x = math.cos(a)
        m.arc(COEUR, [x * 1.3, -0.65, 0.5], [x * 0.35, -0.12, -1], r.uniform(2.1, 3.3), 0.012, PETALE, puissance=0.75, fin=34)


def reine_de_la_nuit(m):
    r = m.alea
    m.tige([0, 0, 0], COEUR + [0, 0.35, -0.35], 0.05, 0.3)
    rot = penche(62, r)
    m.tube([COEUR + [0, 0.35, -0.35], COEUR + [0, 0.15, -0.15], COEUR], [0.06, 0.08, 0.13], PETALE)
    for nombre, L, W, angle, enr in [(16, 1.32, 0.1, 74, 48), (12, 1.25, 0.36, 56, 24), (10, 1.15, 0.5, 40, 14), (8, 1.0, 0.54, 24, 14)]:
        for k in range(nombre):
            m.petale(rot, COEUR, k * 2 * np.pi / nombre + r.uniform(-0.1, 0.1) + L, L * r.uniform(0.94, 1.05), W, angle + r.uniform(-4, 4),
                     enr + r.uniform(-6, 8), forme=1.15, pointe=0.72, creux=-0.3, onde=0.05, plis=1.6)
    for k in range(60):
        a, o = k * DOR, math.radians(5 + 17 * math.sqrt(k / 60))
        d = rot @ np.array([math.sin(o) * math.cos(a), math.sin(o) * math.sin(a), math.cos(o)])
        m.arc(COEUR, d, d + [0, 0, 0.25], r.uniform(0.5, 0.72), 0.0045, PETALE, 0.011, fin=9)
    axe = rot @ np.array([0, 0, 1.0])
    p = m.arc(COEUR, axe, axe + [0, 0, 0.2], 0.92, 0.014, PETALE)
    for k in range(9):
        d = rot @ np.array([math.cos(k * 0.7), math.sin(k * 0.7), 0.5])
        m.arc(p, d, d + axe * 0.6, 0.13, 0.01, ACCENT, fin=7)
    m.feuille([0, 0, HAUTEUR - 1.4], r.uniform(0, 6), 1.7, 0.4, 30, 60)


def camelia_middlemist(m):
    r = m.alea
    m.tige([0, 0, 0], COEUR, 0.055)
    rot = penche(60, r)
    n = 46
    for k in range(n):
        t = (k / (n - 1)) ** 0.85
        L = 0.22 + 0.78 * t
        m.petale(rot, COEUR + rot @ [0, 0, 0.3 * (1 - t)], k * DOR, L * r.uniform(0.94, 1.06), L * 0.95, 2 + 60 * t, -14 + 62 * t,
                 puissance=2.2, forme=1.7, pointe=0.42, creux=-0.3 + 0.22 * t, onde=0.06, plis=1.6, fin=28, large=15)
    for k in range(4):
        m.feuille(COEUR - [0, 0, 0.75 + 0.5 * k], k * 2.2 + r.uniform(-0.4, 0.4), 1.05, 0.5, 60, 40)


def liane_de_jade(m):
    """Grappe suspendue : elle pend depuis le haut de l'image."""
    r = m.alea
    m.tube(np.stack([np.zeros(30), np.zeros(30), np.linspace(HAUTEUR + 4, 0.4, 30)], -1), 0.04, TIGE, 0, 8)
    n = 78
    for k in range(n):
        t = k / (n - 1)
        z = 3.9 - 3.5 * t
        a = k * DOR
        taille = (0.72 - 0.42 * t ** 2) * r.uniform(0.9, 1.08)
        d = np.array([math.cos(a), math.sin(a), 0])
        p = m.arc([0, 0, z], d + [0, 0, 0.3], d + [0, 0, -0.4], 0.32 * taille + 0.06, 0.015, PETALE, fin=6)
        rot = vers(d + [0, 0, -0.75])
        az = math.atan2(*(rot.T @ np.array([0, 0, 1.0]))[1::-1])
        # La « griffe » de jade : une coque repliée qui remonte en pointe.
        m.petale(rot, p, az, taille * 0.95, taille * 0.36, -28, 118, puissance=1.1, forme=0.72, pointe=0.8, creux=0.95, onde=0.0, fin=22, large=11)
        for c in (-0.5, 0.5):
            m.petale(rot, p, az + np.pi + c, taille * 0.42, taille * 0.32, 12, 70, forme=0.9, pointe=0.6, creux=0.3, onde=0.04, fin=12, large=7)


# face : la fleur regarde la caméra ; pend : elle descend du haut de l'image.
# chute : longueur, largeur, enroulement et ondulation des pétales qui tombent.
ESPECES = {
    "lycoris": dict(faire=lycoris, face=False, chute=(0.6, 0.26, 60, 0.15)),
    "pavot-bleu": dict(faire=pavot_bleu, face=True, chute=(0.55, 0.5, 40, 0.2)),
    "orchidee-fantome": dict(faire=orchidee_fantome, face=True, chute=(0.55, 0.16, 70, 0.12)),
    "fleur-chauve-souris": dict(faire=fleur_chauve_souris, face=True, chute=(0.6, 0.36, 45, 0.1)),
    "reine-de-la-nuit": dict(faire=reine_de_la_nuit, face=True, chute=(0.65, 0.2, 50, 0.08)),
    "camelia-middlemist": dict(faire=camelia_middlemist, face=True, chute=(0.45, 0.42, 45, 0.06)),
    "liane-de-jade": dict(faire=liane_de_jade, face=False, pend=True, chute=(0.45, 0.2, 100, 0.0)),
}


def construire(espece, graine, finesse=1.0):
    m = Maillage(graine, finesse)
    ESPECES[espece]["faire"](m)
    return m.fini()


def petale_seul(espece, graine):
    L, W, enr, onde = ESPECES[espece]["chute"]
    m = Maillage(graine)
    r = m.alea
    m.petale(np.eye(3), np.zeros(3), 0, L, W * r.uniform(0.85, 1.15), 60, enr * r.uniform(0.6, 1.4), forme=0.95, pointe=0.7,
             creux=0.3, onde=onde, plis=1.4, torsion=r.uniform(-0.6, 0.6), base=0.05, large=17)
    d = m.fini()
    d["points"] = d["points"] - d["points"].mean(0)
    return d
