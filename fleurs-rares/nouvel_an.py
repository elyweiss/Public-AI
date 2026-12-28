"""Décors du Nouvel An, en boucle parfaite : feux d'artifice qui dessinent l'année au-dessus
d'une ville, grands chiffres dorés sous les confettis, lanternes célestes.

Mêmes conventions que nature.py. L'année est un objet du décor, pas un texte posé sur la vidéo.
"""
import math

import bpy
import numpy as np

import nature
from nature import TAU, Ciel, Forme, Points, bruit, lampe, lire, marche, matiere, quadrillage, terrain

ANNEE = "2027"


def chiffres(texte, epaisseur=0.0, biseau=0.0, gras=0.03, interligne=0.82):
    """Points et triangles d'un texte centré, debout face à la caméra, haut d'environ 0,7 par ligne."""
    c = bpy.data.curves.new("chiffres", "FONT")
    c.body, c.align_x, c.align_y, c.space_line = texte, "CENTER", "CENTER", interligne
    c.extrude, c.bevel_depth, c.bevel_resolution, c.offset, c.resolution_u = epaisseur, biseau, 4, gras, 16
    o = bpy.data.objects.new("chiffres", c)
    bpy.context.collection.objects.link(o)
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles()
    p, f = np.zeros(len(me.vertices) * 3, np.float32), np.zeros(len(me.loop_triangles) * 3, np.int32)
    me.vertices.foreach_get("co", p)
    me.loop_triangles.foreach_get("vertices", f)
    bpy.data.objects.remove(o)
    p = p.reshape(-1, 3).astype(float)
    p[:, :2] -= (p[:, :2].min(0) + p[:, :2].max(0)) / 2
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], -1), f.reshape(-1, 3)


def contour(texte, n, **options):
    """n points régulièrement espacés le long du bord des chiffres."""
    p, f = chiffres(texte, **options)
    a = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    a, combien = np.unique(a, axis=0, return_counts=True)
    a = a[combien == 1]  # une arête de bord n'appartient qu'à un seul triangle
    voisins = {}
    for i, j in a:
        voisins.setdefault(i, []).append(j)
        voisins.setdefault(j, []).append(i)
    lignes, vus = [], set()
    for depart in voisins:
        if depart in vus:
            continue
        ligne, ici = [depart], depart
        vus.add(depart)
        while (suite := next((v for v in voisins[ici] if v not in vus), None)) is not None:
            vus.add(suite)
            ligne.append(suite)
            ici = suite
        lignes.append(p[ligne + [depart]])
    longueurs = [np.linalg.norm(np.diff(x, axis=0), axis=1) for x in lignes]
    total = sum(x.sum() for x in longueurs)
    points = []
    for x, d in zip(lignes, longueurs):
        s, m = np.concatenate([[0], np.cumsum(d)]), max(1, round(n * d.sum() / total))
        q = np.arange(m) / m * s[-1]
        points.append(np.stack([np.interp(q, s, x[:, k]) for k in range(3)], -1))
    return np.concatenate(points)


class Fusees:
    """Bouquets d'étincelles. Chacun monte, éclate, retombe et s'éteint une fois par boucle."""

    TRAINE = 5

    def __init__(self, r, oeil, places, canal, force=3.0, n=230, taille=0.0011):
        self.places, self.n, self.taille = places, n, taille
        k = len(places)
        z = r.uniform(-1, 1, (k, n))
        a = r.uniform(0, TAU, (k, n))
        self.dir = np.stack([np.sqrt(1 - z ** 2) * np.cos(a), np.sqrt(1 - z ** 2) * np.sin(a), z], -1)
        self.vite = np.where(r.random((k, 1)) < 0.4, r.uniform(0.94, 1.0, (k, n)), r.uniform(0.35, 1.0, (k, n)) ** 0.5)
        self.vie = r.uniform(0.75, 1.0, (k, n))
        self.scintille = r.uniform(0, TAU, (k, n))
        self.points = Points(f"fusees{canal}", k * (n * self.TRAINE + 30), matiere(f"fusee{canal}", canal, 0, lueur=force), oeil, 5)

    def __call__(self, t):
        pos, taille, lum, trait = [], [], [], []
        for i, (x, y, z, rayon, phase) in enumerate(self.places):
            age, centre = (t + phase) % 1, np.array([x, y, z])
            # La montée : une traînée qui ralentit jusqu'à l'éclatement.
            q = np.clip(age / 0.2 - np.linspace(0, 0.22, 30), 0, 1)
            pos.append(centre - np.array([0, 0, 1]) * (z * 0.95 * (1 - q) ** 1.7)[:, None])
            taille.append(np.full(30, y * self.taille * 0.8))
            lum.append(np.linspace(0.6, 0, 30) * (0.02 < age < 0.2))
            trait.append(np.zeros((30, 3)) + [0, 0, 0.2])
            for c in range(self.TRAINE):
                s = (age - 0.2) / 0.8 - 0.016 * c
                e = max(s, 0.0)
                ouvre = 1 - math.exp(-5.5 * e)
                p = centre + self.dir[i] * (rayon * ouvre * self.vite[i])[:, None] - np.array([0, 0, 1]) * rayon * 0.85 * e ** 1.8
                v = self.dir[i] * (rayon * 5.5 * (1 - ouvre) * self.vite[i])[:, None] - np.array([0, 0, 1]) * rayon * 1.5 * e ** 0.8
                reste = np.clip(1 - e / (0.8 * self.vie[i]), 0, 1)
                brille = np.where(e > 0.3, 0.55 + 0.45 * np.sin(TAU * 9 * e + self.scintille[i]), 1.0)
                pos.append(p)
                taille.append(y * self.taille * (0.45 + 0.75 * reste) * (1 - 0.13 * c))
                lum.append(reste ** 1.3 * brille * (1 - 0.18 * c) * (s > 0) * (1 + 2.5 * math.exp(-18 * e)))
                trait.append(v * 0.014)
        self.points.placer(np.concatenate(pos), np.concatenate(taille), np.concatenate(lum), np.concatenate(trait))


def lac(r, large=0.45, loin=150):
    a, b = 420, 240
    _, _, base = terrain(lambda x, y: x * 0, 2.2, loin, large, a, b)
    eau = Forme("lac", base, quadrillage(a, b), matiere("lac", 0, 0.01, reflet=1.0, rugosite=0.07, miroir=(0.8, 0.5, 0.8)))
    rides = [(int(n), r.uniform(-1, 1) * n * 0.7, n * r.uniform(0.5, 1.4), 0.011 / n, r.uniform(0, TAU)) for n in r.integers(1, 6, 26)]

    def image(t):
        p = base.copy()
        p[:, 2] = sum(h * np.sin(kx * base[:, 0] + ky * base[:, 1] + TAU * n * t + ph) for n, kx, ky, h, ph in rides) * np.exp(-base[:, 1] / 40)
        eau.placer(p)
    return image


def ville(r, oeil, y0=150):
    """Immeubles au bord de l'eau, fenêtres allumées dont quelques-unes clignotent."""
    points, faces, fenetres = [], [], []
    x = -48.0
    while x < 48:
        l, p = r.uniform(2.6, 6.0), r.uniform(0, 14)
        h = 3.5 + 13 * r.random() ** 2.2 * (0.55 + 0.45 * math.cos(x / 19 + 1))
        c = np.array([[x, 0, 0], [x + l, 0, 0], [x + l, 5, 0], [x, 5, 0]]) + [0, y0 + p, -0.2]
        base = 8 * len(faces)
        points += [c, c + [0, 0, h]]
        faces.append(np.array([[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) + base)
        gx, gz = np.meshgrid(np.arange(x + 0.4, x + l - 0.2, 0.55), np.arange(0.7, h - 0.4, 0.8))
        ok = r.random(gx.shape) < 0.42
        fenetres.append(np.stack([gx[ok], np.full(ok.sum(), y0 + p - 0.15), gz[ok]], -1))
        x += l * r.uniform(0.75, 1.15)
    Forme("ville", np.concatenate(points), np.concatenate(faces), matiere("immeuble", 1, 0.35), lisse=False)
    f = np.concatenate(fenetres)
    lumieres, ph = Points("fenetres", len(f), matiere("fenetre", 2, 0, lueur=1.0), oeil, 4), r.uniform(0, TAU, len(f))
    force, vivant = r.uniform(0.25, 0.9, len(f)), r.random(len(f)) < 0.12
    return lambda t: lumieres.placer(f, 0.15, force * np.where(vivant, 0.6 + 0.4 * np.sin(TAU * t + ph), 1))


def feux(r, oeil):
    """Des feux d'artifice écrivent l'année au-dessus d'une ville et de son lac."""
    D = 170.0
    # Les bouquets se relaient : à tout moment, plusieurs sont ouverts.
    places = []
    for i in range(14):
        cote = -1 if i % 2 else 1
        places.append((cote * r.uniform(5, 32), D + r.uniform(-8, 25), (r.uniform(66, 92) if i % 3 else r.uniform(24, 34)), r.uniform(15, 25), (i * 0.381966 + r.uniform(0, 0.05)) % 1))
    principal = Fusees(r, oeil, places[:9], 0)
    second = Fusees(r, oeil, places[9:], 2, force=2.2)
    # L'année : chaque étincelle part du centre et rejoint sa place sur le contour.
    but = contour(ANNEE, 620) * 25 + [0, D - 12, 50]
    m, ph = len(but), r.uniform(0, TAU, len(but))
    depart, retard = np.array([0, D - 12, 48.0]), r.uniform(0, 0.03, m)
    annee = Points("annee", m * 3, matiere("annee", 0, 0, lueur=5.0), oeil, 6)
    chute = r.uniform(0.6, 1.4, m)
    derive = r.normal(0, 1.0, m)
    eau, cite, ciel = lac(r), ville(r, oeil), Ciel(r, oeil, 700, force=1.3, bas=0.06)
    # Une lueur de fête sur les façades.
    lampe((0, 90, 70), (0, 155, 5), 50, 60000)

    def image(t):
        pos, taille, lum = [], [], []
        for c in range(3):
            q = np.clip(t - 0.04 - retard - 0.008 * c, 0, 1)
            ouvre = 1 - np.exp(-22 * q)
            tombe = np.maximum(q - 0.66, 0)
            p = depart + (but - depart) * ouvre[:, None]
            p = p + np.stack([derive * tombe * 9, 0 * q, -60 * chute * tombe ** 1.6], -1)
            pos.append(p)
            taille.append(np.full(m, 0.20 * (1 - 0.2 * c)))
            lum.append(marche(0, 0.02, q) * marche(0.92, 0.68, q) * (0.75 + 0.25 * np.sin(TAU * 7 * t + ph)) * (1 - 0.3 * c))
        annee.placer(np.concatenate(pos), np.concatenate(taille), np.concatenate(lum))
        principal(t)
        second(t)
        eau(t)
        cite(t)
        ciel(t)
    return image


def annee(r, oeil):
    """L'année en grands chiffres de métal bordés d'ampoules, sous une pluie de confettis."""
    D = 9.0
    haut = 3.55
    p, f = chiffres("20\n27", epaisseur=0.10, biseau=0.025)
    e = 2.75
    objet = Forme("annee", p * e, f, matiere("metal", 0, 0.30, reflet=0.75, rugosite=0.24), lisse=False).objet
    bord = contour("20\n27", 190, gras=-0.012) * e + [0, -0.125 * e - 0.02, 0]
    ampoules = Points("ampoules", len(bord), matiere("ampoule", 2, 0, lueur=5.0), oeil, 12)
    rang = np.arange(len(bord))
    # Un sol laqué renvoie les chiffres.
    x, y, base = terrain(lambda x, y: x * 0, 2.0, 60, 0.6, 60, 40)
    Forme("sol", base, quadrillage(60, 40), matiere("laque", 0, 0.03, reflet=0.9, rugosite=0.12, miroir=(0.6, 0.4, 0.6)))
    # Rideau de lumières floues au fond.
    n = 320
    fd = r.uniform(17, 34, n)
    fond = np.stack([r.uniform(-1, 1, n) * 0.27 * fd, fd, r.uniform(0.1, 1, n) * 0.56 * fd], -1)
    halo, fp, fk = Points("halo", n, matiere("halo", 0, 0, lueur=1.5), oeil, 16), r.uniform(0, TAU, n), r.integers(1, 3, n)
    # Confettis : petits rectangles qui tournent en tombant.
    papiers = []
    for canal, m in ((0, 420), (2, 260)):
        d = 3.2 + 11 * r.uniform(0, 1, m) ** 1.1
        papiers.append((Forme(f"confettis{canal}", np.zeros((m * 4, 3)), np.arange(m * 4).reshape(-1, 4), matiere(f"confetti{canal}", canal, 0.7, reflet=0.35, travers=0.25, lueur=0.10), lisse=False),
                        r.uniform(-1, 1, m) * (0.24 * d + 0.3), d, 0.46 * d + 3.2, r.uniform(0, 1, m), np.where(d < 8, 1, r.integers(1, 3, m)),
                        r.uniform(0, TAU, (m, 3)), r.integers(1, 4, (m, 2)) * r.choice([-1, 1], (m, 2)), r.uniform(0.022, 0.05, m), r.uniform(0.05, 0.3, m)))
    lampe((-5, 3, 8), (0, D, haut), 2.5, 420)
    lampe((5.5, 5, 2.5), (0, D, haut), 2, 150)
    lampe((0, 14, 9), (0, D, haut), 4, 700)
    lampe((0, 1, 3), (0, D, haut), 3, 30)

    def image(t):
        lacet, z = 0.16 * math.sin(TAU * t), haut + 0.05 * math.sin(TAU * t + 1)
        objet.location, objet.rotation_euler = (0, D, z), (0, 0, lacet)
        c, s = math.cos(lacet), math.sin(lacet)
        ampoules.placer(np.stack([c * bord[:, 0] - s * bord[:, 1], D + s * bord[:, 0] + c * bord[:, 1], z + bord[:, 2]], -1),
                        0.026, 0.45 + 0.55 * marche(0.2, 0.9, np.sin(TAU * (rang / 5 - 4 * t))))
        halo.placer(fond, 0.05, 0.45 + 0.55 * np.sin(TAU * fk * t + fp))
        for forme, x0, d, h, ph, tours, a, tourne, cote, amp in papiers:
            q = (ph - tours * t) % 1
            o = np.stack([x0 + amp * np.sin(TAU * t + a[:, 0]), d + 0.1 * np.cos(TAU * t + a[:, 1]), h * q - 0.05], -1)
            b1, b2 = a[:, 1] + TAU * tourne[:, 0] * t, a[:, 2] + TAU * tourne[:, 1] * t
            u = np.stack([np.cos(b1), np.sin(b1) * np.cos(b2), np.sin(b1) * np.sin(b2)], -1) * cote[:, None]
            v = np.stack([-np.sin(b1) * np.cos(b2), np.cos(b1) * np.cos(b2) ** 2 - np.sin(b2) ** 2 * 0.3, np.cos(b1) * np.sin(b2) + 0.3], -1) * 0.55 * cote[:, None]
            forme.placer(np.stack([o - u - v, o + u - v, o + u + v, o - u + v], 1).reshape(-1, 3))
    return image


def lanternes(r, oeil):
    """Des centaines de lanternes montent au-dessus d'un lac, l'année brille au loin."""
    n, m = 14, 20
    v, a = np.meshgrid(np.linspace(0, 1, n), np.arange(m) * TAU / m, indexing="ij")
    ra = 0.30 + 0.13 * np.sin(np.pi * v * 0.62) - 0.22 * marche(0.82, 1.0, v)
    papier = np.stack([ra * np.cos(a), ra * np.sin(a), v * 0.95 - 0.45], -1).reshape(-1, 3)
    clair = (1.35 * np.exp(-2.4 * v) + 0.12) * (0.88 + 0.12 * np.cos(5 * a))
    modele = Forme("lanterne", papier, quadrillage(n, m, True), matiere("papier", 0, 0.2, lueur=0.62, travers=0.2), clair.ravel())
    modele.objet.location = (0, -500, 0)
    u, w = np.meshgrid(np.linspace(0, np.pi, 8), np.arange(12) * TAU / 12, indexing="ij")
    flamme = Forme("flamme", np.stack([0.07 * np.sin(u) * np.cos(w), 0.07 * np.sin(u) * np.sin(w), 0.13 * np.cos(u) - 0.38], -1).reshape(-1, 3),
                   quadrillage(8, 12, True), matiere("flamme", 2, 0, lueur=4.0))
    flamme.objet.location = (0, -500, 0)
    # Chaque lanterne prend en une boucle la place de la suivante dans sa file : la montée reste lente.
    files = []
    for i in range(46):
        d = 6.0 + 95 * ((i + 0.5) / 46) ** 1.5
        k = int(r.integers(4, 7))
        x0 = (((i * 0.618034 + 0.31) % 1) * 2 - 1) * (0.23 * d + 0.6)
        if d < 45:  # le milieu reste libre pour l'année
            x0 = math.copysign(max(abs(x0), 0.15 * d + 0.2 * ((i * 0.7548) % 1) * 0.35 * d), x0)
        ph, amp, tour = r.uniform(0, TAU, 3), r.uniform(0.02, 0.07) * d, r.integers(1, 3)
        for j in range(k):
            copies = []
            for source in (modele, flamme):
                o = bpy.data.objects.new("lanterne", source.me)
                bpy.context.collection.objects.link(o)
                copies.append(o)
            files.append((copies, x0, d, k, (j + ph[0] / TAU) / k, ph, amp, tour))
    creux = bruit(r, 512, 1.9)
    a, b = 260, 420
    y = np.linspace(100, 210, a)[:, None] * np.ones(b)
    x = np.linspace(-1, 1, b)[None] * (0.42 * y + 6)
    arete = 1 - np.abs(2 * lire(creux, x / 150, y / 150) - 1)
    z = -0.6 + marche(100, 150, y) * (3 + 22 * arete ** 2 * lire(creux, x / 260 + 0.4, y / 260))
    Forme("montagnes", np.stack([x, y, z], -1).reshape(-1, 3), quadrillage(a, b), matiere("roche", 1, 0.5, nuit=0.004, relief=(0.5, 0.9, (1, 1, 1))))
    but = contour(ANNEE, 420) * 17 + [0, 135, 46]
    points, ph = Points("annee", len(but), matiere("annee", 2, 0, lueur=3.2), oeil, 8), r.uniform(0, TAU, len(but))
    eau, ciel = lac(r, loin=110), Ciel(r, oeil, 1100, force=1.6, bas=0.05)
    lampe((0, 60, 50), (0, 150, 10), 40, 30000)

    def image(t):
        for (papier, feu), x0, d, k, rang, p, amp, tour in files:
            q = (rang + t / k) % 1
            bas, course = 0.6 + 0.02 * d, 0.56 * d + 4.0
            o = (x0 + amp * math.sin(2.6 * q + p[1]) + 0.03 * math.sin(TAU * tour * t + p[2]), d + 0.03 * d * math.sin(3 * q + p[0]), bas + course * q)
            penche = (0.07 * math.sin(TAU * t + p[0]), 0.07 * math.cos(TAU * t + p[1]), p[2])
            # Elle naît au ras de l'eau et disparaît au-dessus du cadre.
            taille = 0.5 * (d / 8) ** 0.55 * float(marche(0, 0.07, q)) + 1e-4
            for objet in (papier, feu):
                objet.location, objet.rotation_euler, objet.scale = o, penche, (taille,) * 3
        points.placer(but, 0.13, 0.7 + 0.3 * np.sin(TAU * 2 * t + ph))
        eau(t)
        ciel(t)
    return image


# œil (position), inclinaison vers le haut en degrés, distance de netteté, ouverture
nature.DECORS |= {
    "feux-artifice": (feux, (0, 0, 2.5), 15.0, 160.0, 4.0),
    "nouvel-an": (annee, (0, 0, 2.6), 5.0, 9.0, 0.5),
    "lanternes": (lanternes, (0, 0, 1.8), 13.0, 12.0, 1.4),
}
