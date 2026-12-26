"""Dix décors de nature la nuit, en boucle parfaite : pluie, neige, tornade, désert, mer,
aurore boréale, volcan, méduses, forêt aux lucioles, feuilles d'automne.

Mêmes conventions que scene.py : le rouge porte l'élément principal, le vert le décor sombre,
le bleu les lumières (lune, étoiles, étincelles). Chaque décor rend une fonction qui replace
tout à l'instant t (0 à 1). Chaque mouvement fait un nombre entier de tours dans la boucle.
"""
import math

import bpy
import numpy as np

TAU = 2 * np.pi
HAUT = np.array([0.0, 0.0, 1.0])


# ---------------------------------------------------------------- outils

def bruit(r, n, pente=2.0, m=None):
    """Relief aléatoire qui se raccorde à lui-même sur ses quatre bords, entre 0 et 1."""
    m = m or n
    f = np.hypot(np.fft.fftfreq(n)[:, None] * n, np.fft.rfftfreq(m)[None] * m)
    f[0, 0] = np.inf
    x = np.fft.irfft2(np.fft.rfft2(r.normal(size=(n, m))) * f ** (-pente), (n, m))
    bas, haut = np.percentile(x, [1, 99])
    return np.clip((x - bas) / (haut - bas), 0, 1)


def lire(img, u, v):
    """Lecture lissée d'une image qui se répète, u et v en tours."""
    n, m = img.shape
    a, b = (np.asarray(u) % 1) * n, (np.asarray(v) % 1) * m
    i, j = np.floor(a).astype(int), np.floor(b).astype(int)
    a, b = a - i, b - j
    i, j = i % n, j % m
    k, q = (i + 1) % n, (j + 1) % m
    return (img[i, j] * (1 - a) + img[k, j] * a) * (1 - b) + (img[i, q] * (1 - a) + img[k, q] * a) * b


def marche(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def matiere(nom, canal, diffus=0.6, lueur=0.0, reflet=0.0, rugosite=0.3, travers=0.0, voile=False, bord=0.0, nuit=0.0, relief=None, marbre=0.9, miroir=None):
    """canal : 0 principal, 1 décor, 2 lumière. L'attribut « lum » module la lueur, et l'opacité d'un voile."""
    mat = bpy.data.materials.new(nom)
    mat.use_nodes = True
    n, l = mat.node_tree.nodes, mat.node_tree.links
    n.clear()

    def calcul(op, a, b=0.0):
        x = n.new("ShaderNodeMath")
        x.operation = op
        for i, e in enumerate((a, b)):
            if hasattr(e, "links"):
                l.new(e, x.inputs[i])
            else:
                x.inputs[i].default_value = e
        return x.outputs[0]

    def teinte(force):
        x = n.new("ShaderNodeCombineColor")
        l.new(force, x.inputs[canal])
        return x.outputs[0]

    def ajouter(a, b):
        x = n.new("ShaderNodeAddShader")
        l.new(a, x.inputs[0])
        l.new(b, x.inputs[1])
        return x.outputs[0]

    lum = n.new("ShaderNodeAttribute")
    lum.attribute_name = "lum"
    lum = lum.outputs["Fac"]
    loin = calcul("EXPONENT", calcul("MULTIPLY", n.new("ShaderNodeCameraData").outputs["View Distance"], -nuit))
    normale = None
    grain = None
    if relief:
        echelle, force, etire = relief
        ou = n.new("ShaderNodeNewGeometry").outputs["Position"]
        carte = n.new("ShaderNodeMapping")
        carte.inputs["Scale"].default_value = etire
        l.new(ou, carte.inputs["Vector"])
        g = n.new("ShaderNodeTexNoise")
        g.inputs["Scale"].default_value = echelle
        g.inputs["Detail"].default_value = 6.0
        l.new(carte.outputs[0], g.inputs["Vector"])
        grain = next(x for x in g.outputs if x.type == "VALUE")
        b = n.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = force
        b.inputs["Distance"].default_value = 0.05
        l.new(grain, b.inputs["Height"])
        normale = b.outputs[0]

    sortie = None
    for genre, force in (("ShaderNodeBsdfDiffuse", diffus), ("ShaderNodeBsdfTranslucent", travers), ("ShaderNodeBsdfGlossy", reflet)):
        if not force:
            continue
        x = n.new(genre)
        f = calcul("MULTIPLY", loin, force)
        if grain is not None and genre != "ShaderNodeBsdfGlossy":
            f = calcul("MULTIPLY", f, calcul("ADD", 1 - marbre / 2, calcul("MULTIPLY", grain, marbre)))
        l.new(teinte(f), x.inputs["Color"])
        if genre == "ShaderNodeBsdfGlossy":
            x.inputs["Roughness"].default_value = rugosite
            if miroir:  # l'eau renvoie toutes les lumières, chacune dans sa teinte
                x.inputs["Color"].default_value = (*miroir, 1)
                for lien in list(x.inputs["Color"].links):
                    l.remove(lien)
        if normale:
            l.new(normale, x.inputs["Normal"])
        sortie = ajouter(sortie, x.outputs[0]) if sortie else x.outputs[0]
    if lueur or bord:
        e = n.new("ShaderNodeEmission")
        f = calcul("MULTIPLY", lum, lueur)
        if bord:  # contour lumineux des corps transparents
            face = n.new("ShaderNodeLayerWeight")
            face.inputs["Blend"].default_value = 0.35
            f = calcul("ADD", f, calcul("MULTIPLY", calcul("POWER", face.outputs["Facing"], 2.0), bord))
        l.new(teinte(calcul("MULTIPLY", f, loin)), e.inputs["Color"])
        sortie = ajouter(sortie, e.outputs[0]) if sortie else e.outputs[0]
    if voile:
        clair = n.new("ShaderNodeBsdfTransparent")
        m = n.new("ShaderNodeMixShader")
        l.new(calcul("MINIMUM", lum, 1.0), m.inputs[0])
        l.new(clair.outputs[0], m.inputs[1])
        l.new(sortie, m.inputs[2])
        sortie = m.outputs[0]
    l.new(sortie, n.new("ShaderNodeOutputMaterial").inputs[0])
    return mat


class Forme:
    """Un maillage dont on peut déplacer les points à chaque image."""

    def __init__(self, nom, points, faces, mats, lum=None, matieres=None, lisse=True):
        points, faces = np.asarray(points, np.float32), np.asarray(faces, np.int32)
        me = self.me = bpy.data.meshes.new(nom)
        cotes = faces.shape[1]
        me.vertices.add(len(points))
        me.loops.add(faces.size)
        me.polygons.add(len(faces))
        me.loops.foreach_set("vertex_index", faces.ravel())
        me.polygons.foreach_set("loop_start", np.arange(0, faces.size, cotes, dtype=np.int32))
        me.polygons.foreach_set("use_smooth", np.full(len(faces), lisse))
        for m in mats if isinstance(mats, list) else [mats]:
            me.materials.append(m)
        if matieres is not None:
            me.polygons.foreach_set("material_index", np.asarray(matieres, np.int32))
        me.attributes.new("lum", "FLOAT", "POINT")
        self.placer(points, np.ones(len(points)) if lum is None else lum)
        me.validate()
        self.objet = bpy.data.objects.new(nom, me)
        bpy.context.collection.objects.link(self.objet)

    def placer(self, points, lum=None):
        self.me.vertices.foreach_set("co", np.asarray(points, np.float32).ravel())
        if lum is not None:
            self.me.attributes["lum"].data.foreach_set("value", np.asarray(lum, np.float32).ravel())
        self.me.update()

    def copie(self, position, lacet=0.0, taille=1.0):
        o = bpy.data.objects.new(self.me.name, self.me)
        o.location, o.rotation_euler, o.scale = position, (0, 0, lacet), (taille,) * 3
        bpy.context.collection.objects.link(o)


def quadrillage(a, b, tour=False):
    """Faces d'une grille de a lignes et b colonnes ; tour : la dernière colonne rejoint la première."""
    i, j = np.mgrid[0:a - 1, 0:b if tour else b - 1]
    k = (j + 1) % b
    return np.stack([i * b + j, i * b + k, (i + 1) * b + k, (i + 1) * b + j], -1).reshape(-1, 4)


def terrain(relief, pres, loin, large, a, b):
    """Grille serrée devant la caméra, plus lâche au loin. relief(x, y) donne la hauteur."""
    y = pres * (loin / pres) ** np.linspace(0, 1, a)[:, None] * np.ones(b)
    x = np.linspace(-1, 1, b)[None] * (large * y + 1.0)
    return x, y, np.stack([x, y, relief(x, y)], -1).reshape(-1, 3)


class Points:
    """Points ou traits lumineux tournés vers la caméra."""

    def __init__(self, nom, nombre, mat, oeil, cotes=8):
        self.oeil, self.cotes, self.n = np.asarray(oeil, float), cotes, nombre
        a = np.arange(cotes) * TAU / cotes
        self.rond = np.stack([np.cos(a), np.sin(a)], -1)
        # Un point au milieu, plus vif que le bord.
        i = np.arange(nombre)[:, None] * cotes + np.arange(cotes)[None]
        self.forme = Forme(nom, np.zeros((nombre * cotes, 3)), i, mat)

    def placer(self, pos, taille, lum=1.0, trait=None):
        vue = pos - self.oeil
        vue /= np.linalg.norm(vue, axis=1, keepdims=True)
        axe = np.tile(HAUT, (self.n, 1)) if trait is None else trait + 1e-6 * HAUT
        demi = 0.5 * np.linalg.norm(trait, axis=1)[:, None] if trait is not None else 0
        axe = axe / np.linalg.norm(axe, axis=1, keepdims=True)
        cote = np.cross(axe, vue)
        cote /= np.linalg.norm(cote, axis=1, keepdims=True) + 1e-9
        taille = np.broadcast_to(taille, self.n)[:, None]
        c, s = self.rond[:, 0][None, :, None], self.rond[:, 1][None, :, None]
        p = pos[:, None] + cote[:, None] * (c * taille[:, None]) + axe[:, None] * (s * (taille + demi)[:, None])
        self.forme.placer(p.reshape(-1, 3), np.repeat(np.broadcast_to(lum, self.n), self.cotes))


def tube(ligne, rayon, cotes=8):
    """Points et faces d'un tube le long d'une ligne brisée."""
    ligne = np.asarray(ligne, float)
    d = np.gradient(ligne, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
    ref = np.array([0.3, 1.0, 0.1])
    u = np.cross(d, ref)
    u /= np.linalg.norm(u, axis=1, keepdims=True) + 1e-9
    v = np.cross(d, u)
    a = np.arange(cotes) * TAU / cotes
    r = np.broadcast_to(rayon, len(ligne))[:, None, None]
    p = ligne[:, None] + r * (np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * v[:, None])
    return p.reshape(-1, 3), quadrillage(len(ligne), cotes, True)


def souder(pieces):
    """Réunit des morceaux (points, faces, matière) en un seul maillage."""
    points, faces, mats, base = [], [], [], 0
    for p, f, m in pieces:
        points.append(p)
        faces.append(np.asarray(f) + base)
        mats.append(np.full(len(f), m))
        base += len(p)
    return np.concatenate(points), np.concatenate(faces), np.concatenate(mats)


def lampe(position, cible, taille, puissance):
    from mathutils import Vector
    d = bpy.data.lights.new("lampe", "AREA")
    d.shape, d.size, d.energy = "DISK", taille, puissance
    o = bpy.data.objects.new("lampe", d)
    o.location = position
    o.rotation_euler = Vector(np.subtract(cible, position)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o)


def soleil(direction, force, angle=0.02):
    from mathutils import Vector
    d = bpy.data.lights.new("astre", "SUN")
    d.energy, d.angle = force, angle
    o = bpy.data.objects.new("astre", d)
    o.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o)


class Ciel:
    """Étoiles qui scintillent, et une lune."""

    def __init__(self, r, oeil, nombre=900, lune=None, force=2.2, bas=0.02):
        self.r, self.oeil, D = r, np.asarray(oeil, float), 400.0
        x, z = r.uniform(-0.36, 0.36, nombre), bas + 0.75 * r.uniform(0, 1, nombre) ** 0.9
        self.pos = self.oeil + np.stack([x, np.ones(nombre), z], -1) * D
        self.taille = D * (0.00035 + 0.0010 * r.power(0.12, nombre))
        self.phase, self.tours = r.uniform(0, TAU, nombre), r.integers(1, 4, nombre)
        self.points = Points("etoiles", nombre, matiere("etoile", 2, 0, lueur=force), oeil)
        if lune:
            lx, lz, rayon = lune
            n, m = 48, 96
            a, b = np.meshgrid(np.linspace(0, np.pi, n), np.arange(m) * TAU / m, indexing="ij")
            s = np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1).reshape(-1, 3)
            taches = 0.35 + 0.75 * lire(bruit(r, 128, 1.7), a / np.pi * 0.5, b / TAU).ravel()
            Forme("lune", self.oeil + np.array([lx, 1.0, lz]) * D * 0.98 + s * rayon * D, quadrillage(n, m, True),
                  matiere("lune", 2, 0, lueur=1.0), taches)

    def __call__(self, t):
        self.points.placer(self.pos, self.taille, 0.55 + 0.45 * np.sin(TAU * self.tours * t + self.phase))


def eau(rugosite=0.06, diffus=0.05):
    return matiere("eau", 0, diffus=diffus, reflet=1.0, rugosite=rugosite, miroir=(0.85, 0.35, 0.8), lueur=0.35)


# ---------------------------------------------------------------- décors

def mer(r, oeil):
    """Grande houle sous la lune, écume sur les crêtes."""
    a, b = 900, 600
    x, y, base = terrain(lambda x, y: x * 0, 2.6, 260, 0.36, a, b)
    ondes = []
    vent = r.uniform(-2.2, -0.9)
    for n, nombre, haut in ((1, 3, 0.85), (2, 9, 0.30), (3, 12, 0.15), (4, 14, 0.09), (5, 14, 0.058), (7, 14, 0.032), (9, 14, 0.019), (12, 14, 0.011)):
        k = (TAU * n / 5) ** 2 / 9.81  # la vraie vitesse des vagues, pour un nombre entier de passages
        for _ in range(nombre):
            d = vent + r.normal(0, 0.55)
            ondes.append((n, k * math.cos(d), k * math.sin(d), haut * r.uniform(0.6, 1.3) / math.sqrt(nombre / 3), r.uniform(0, TAU), k))
    loin = y.ravel()
    ecume = lire(bruit(r, 512, 1.1), x.ravel() / 7, y.ravel() / 7)
    forme = Forme("mer", base, quadrillage(a, b), eau(0.24, 0.35))
    # Un grand halo bas sur l'horizon : chaque vague en renvoie un morceau.
    lampe((0, 230, 48), (0, 20, 0), 120, 26000)
    lampe((-60, 90, 30), (0, 15, 0), 30, 34000)
    lampe((8, -6, 14), (0, 16, 0), 8, 1500)
    ciel = Ciel(r, oeil, 700, (r.uniform(-0.12, 0.12), 0.25, 0.045))

    def image(t):
        p, serre = base.copy(), np.zeros(len(base))
        for n, kx, ky, h, ph, k in ondes:
            f = h * np.exp(-(loin * k / 260) ** 2)  # les petites vagues se fondent au loin
            angle = kx * base[:, 0] + ky * base[:, 1] - TAU * n * t + ph
            c, s = np.cos(angle), np.sin(angle)
            p[:, 2] += f * c
            p[:, 0] -= 0.85 * f * kx / k * s
            p[:, 1] -= 0.85 * f * ky / k * s
            serre += f * k * c
        forme.placer(p, 0.25 * marche(-0.8, 1.6, p[:, 2]) + 1.3 * marche(0.34, 0.95, serre) * marche(0.25, 0.8, ecume))
        ciel(t)
    return image


def desert(r, oeil):
    """Dunes aux crêtes nettes, sable emporté par le vent, ciel étoilé."""
    grand, fin = bruit(r, 256, 2.4), bruit(r, 256, 1.9)
    pas, incl = r.uniform(13, 17), r.uniform(0.75, 1.0) * r.choice([-1, 1])

    def relief(x, y):
        u = (y * 0.42 + incl * x + 11 * lire(grand, x / 90, y / 90)) / pas
        u = 1 - (u - np.floor(u))
        dune = np.where(u < 0.72, (u / 0.72) ** 1.5, 1 - np.maximum((u - 0.72) / 0.28, 0) ** 0.85)
        h = dune * (1.4 + 4.2 * lire(grand, x / 70 + 0.3, y / 70)) * marche(3, 16, y)
        rides = 0.006 * np.sin(TAU * (0.8 * x + 2.6 * y + 2.2 * lire(fin, x / 9, y / 9)) * 1.3) * np.exp(-y / 16)
        return h + rides * marche(0.02, 0.2, u)

    a, b = 900, 520
    x, y, p = terrain(relief, 2.4, 240, 0.45, a, b)
    Forme("dunes", p, quadrillage(a, b), matiere("sable", 0, 0.8, nuit=0.006, relief=(30.0, 0.15, (1, 1, 1)), marbre=0.2))
    # Le vent soulève le sable le long des crêtes.
    z = p[:, 2].reshape(a, b)
    crete = (z[2:-2, :] > z[4:, :] + 0.02) & (z[2:-2, :] >= z[:-4, :]) & (z[2:-2, :] > 0.9)
    i, j = np.nonzero(crete)
    n = 9000
    tir = r.choice(len(i), n, p=(w := 1 / y[i + 2, j]) / w.sum())
    depart = p.reshape(a, b, 3)[i[tir] + 2, j[tir]] + r.normal(0, 0.03, (n, 3))
    dx, dist = r.uniform(1.0, 5.0, n) * (-1 if incl > 0 else 1), depart[:, 1]
    haut, ph, vague = r.uniform(0.05, 0.9, n), r.uniform(0, 1, n), r.uniform(0, TAU, n)
    poudre = Points("poudre", n, matiere("poudre", 0, 0, lueur=0.9), oeil, 6)
    ciel = Ciel(r, oeil, 1500, (r.uniform(-0.13, 0.13), 0.21, 0.035))
    soleil((-0.95 if incl > 0 else 0.95, -0.12, -0.42), 2.6)
    soleil((0, 1, -0.6), 0.38, 1.0)

    def image(t):
        def ou(q):
            q = (q + ph) % 1
            return depart + np.stack([dx * q, 0.5 * q * np.sin(vague), haut * q ** 0.7 + 0.12 * np.sin(6 * q + vague) * q], -1), q
        p1, q = ou(t)
        trait = np.stack([dx, 0.5 * np.sin(vague), haut * 0.5], -1) * 0.12
        poudre.placer(p1, 0.00022 * dist, 0.22 * np.sin(np.pi * q) ** 1.5, trait)
        ciel(t)
    return image


def sapin(r, etages=34):
    pieces = [(*tube(np.stack([np.zeros(12), np.zeros(12), np.linspace(0, 1, 12)], -1), np.linspace(0.022, 0.002, 12), 7), 0)]
    for e in range(etages):
        f = e / (etages - 1)
        z, longueur = 0.10 + 0.87 * f, 0.30 * (1 - f) ** 0.85 + 0.012
        for _ in range(max(5, int(13 * (1 - 0.5 * f)))):
            a, lg = r.uniform(0, TAU), longueur * r.uniform(0.75, 1.1)
            s = np.linspace(0, 1, 9)
            tombe = r.uniform(0.25, 0.42)
            axe = np.stack([np.cos(a) * s * lg, np.sin(a) * s * lg, z - tombe * lg * s ** 1.4 + 0.10 * lg * s ** 4], -1)
            travers = np.array([-np.sin(a), np.cos(a), 0])
            # Rameaux : deux rangées d'aiguilles plates.
            m = 13
            q = np.linspace(0.12, 1, m)
            o = np.stack([np.interp(q, s, axe[:, c]) for c in range(3)], -1)
            for sens in (-1, 1):
                lr = 0.34 * lg * (1.05 - q)[:, None] * r.uniform(0.7, 1.2, (m, 1)) + 0.006
                bout = o + lr * (sens * travers * 0.8 + np.array([np.cos(a), np.sin(a), 0]) * 0.6 - HAUT * 0.25)
                ep = 0.0045 * np.array([np.cos(a), np.sin(a), 0.6])
                pts = np.stack([o - ep, o + ep, bout + ep * 0.4, bout - ep * 0.4], 1).reshape(-1, 3)
                pieces.append((pts, np.arange(4 * m).reshape(-1, 4), 0))
            # Coussin de neige posé sur la branche.
            u, v = np.meshgrid(np.linspace(0.18, 1.0, 7), np.linspace(-1, 1, 6), indexing="ij")
            c = np.stack([np.interp(u, s, axe[:, k]) for k in range(3)], -1)
            dessus = np.sqrt(np.clip(1 - v ** 2, 0, 1)) * np.sin(np.pi * np.clip(u * 0.95, 0, 1)) ** 0.6
            c = c + travers * (v * 0.20 * lg * (1.1 - u))[..., None] + HAUT * (dessus * 0.05 * lg * r.uniform(0.6, 1.2) + 0.002)[..., None]
            if r.random() < 0.85:
                pieces.append((c.reshape(-1, 3), quadrillage(7, 6), 1))
    return souder(pieces)


def neige(r, oeil):
    """Sapins enneigés, flocons, lune derrière la forêt."""
    creux = bruit(r, 256, 2.3)
    relief = lambda x, y: 1.5 * lire(creux, x / 45, y / 45) - 0.9 + 0.012 * y  # noqa: E731
    a, b = 400, 260
    x, y, p = terrain(relief, 2.4, 130, 0.5, a, b)
    blanc = matiere("neige", 0, 0.8, nuit=0.018, relief=(6.0, 0.3, (1, 1, 1)))
    Forme("sol", p, quadrillage(a, b), blanc)
    vert = matiere("sapin", 1, 0.55, nuit=0.018)
    modeles = [Forme(f"sapin{i}", *(q := sapin(r))[:2], [vert, blanc], matieres=q[2], lisse=False) for i in range(3)]
    for m in modeles:
        m.objet.location = (0, -500, 0)
    places = [(-2.6, 11, 6.2), (3.3, 13.5, 7.6), (0.9, 24, 7.5), (-5.4, 19, 8.6)]
    for i in range(110):
        d = 20 + 75 * ((i + 0.5) / 110) ** 1.2
        cote = ((i * 0.618034) % 1) * 2 - 1
        places.append((cote * (0.42 * d + 2), d, r.uniform(5.5, 10)))
    for i, (px, py, h) in enumerate(places):
        modeles[i % 3].copie((px, py, float(relief(np.array(px), np.array(py))) - 0.15), r.uniform(0, TAU), h)
    n = 5200
    d = 1.6 + 38 * r.uniform(0, 1, n) ** 1.7
    haut = 0.95 * d + 2.5
    tours = np.where(d < 7, 1, np.where(r.random(n) < 0.7, 1, 2)) * np.where(d < 3.5, 1, 1)
    x0, z0, ph = r.uniform(-1, 1, n) * (0.26 * d + 0.8), r.uniform(0, 1, n), r.uniform(0, TAU, n)
    amp = r.uniform(0.05, 0.35, n)
    flocons = Points("flocons", n, matiere("flocon", 0, 0, lueur=1.0), oeil)
    taille = r.uniform(0.006, 0.017, n) * (0.6 + 0.05 * d)
    ciel = Ciel(r, oeil, 700, (r.uniform(-0.1, 0.1), 0.27, 0.05))
    soleil((0.35, -0.9, -0.55), 1.7, 0.05)
    lampe((-7, -3, 9), (0, 13, 2), 5, 1500)

    def image(t):
        q = (z0 - tours * t) % 1
        pos = np.stack([x0 + amp * np.sin(TAU * t + ph) + 0.10 * np.sin(2 * TAU * t + 2 * ph), d, oeil[2] + haut * (q - 0.46)], -1)
        flocons.placer(pos, taille, 0.9)
        ciel(t)
    return image


def tornade(r, oeil):
    """Une colonne de vent dans la plaine, avec débris et nuage tournant."""
    D, H = 34.0, 27.0
    grain = [bruit(r, 256, 1.5, 512) for _ in range(5)]
    creux = bruit(r, 128, 2.2)
    a, b = 300, 240
    x, y, p = terrain(lambda x, y: 0.9 * lire(creux, x / 40, y / 40) - 0.5, 2.4, 200, 0.5, a, b)
    Forme("plaine", p, quadrillage(a, b), matiere("plaine", 1, 0.5, nuit=0.012, relief=(4.0, 0.8, (1, 0.35, 1))))
    # Herbes couchées par le vent au premier plan.
    n = 5200
    gy = 2.6 * (30 / 2.6) ** r.uniform(0, 1, n)
    gx = r.uniform(-1, 1, n) * (0.27 * gy + 0.4)
    gz = 0.9 * lire(creux, gx / 40, gy / 40) - 0.52
    gh, ga, gp = r.uniform(0.12, 0.42, n), r.uniform(-0.03, 0.03, n), gx * 0.8 + r.uniform(0, 0.9, n)
    s = np.linspace(0, 1, 5)
    herbe = Forme("herbe", np.zeros((n * 10, 3)), (np.arange(n)[:, None, None] * 10 + quadrillage(5, 2)[None]).reshape(-1, 4), matiere("herbe", 1, 0.7, nuit=0.03, travers=0.4))
    sens = r.choice([-1, 1])

    def centre(z, t):
        f = z / H
        return np.stack([2.6 * np.sin(2.3 * f + 0.4) * f + (0.55 * np.sin(TAU * t + 3.2 * f)) * (1.1 - f), D + 0.4 * np.cos(TAU * t + 2 * f), z], -1)

    def rayon(z, k):
        f = z / H
        return (0.55 + 0.35 * np.exp(-f * 18) + 1.5 * f + 6.8 * f ** 4) * (0.72 + 0.2 * k)

    na, nz = 256, 220
    ang = np.arange(na) * TAU / na
    zs = H * np.linspace(0, 1, nz) ** 1.15
    couches = [Forme(f"vent{k}", np.zeros((na * nz, 3)), quadrillage(nz, na, True), matiere(f"vent{k}", 0, 0.55, lueur=0.30, travers=0.45, voile=True)) for k in range(3)]
    # Le socle de poussière et le plafond de nuages tournent plus lentement.
    nr = 90
    rr = np.linspace(0, 1, nr)
    nuage = [Forme(f"nuage{k}", np.zeros((nr * na, 3)), quadrillage(nr, na, True), matiere(f"nuage{k}", 0, 0.7, travers=0.6, voile=True)) for k in range(1)]
    socle = Forme("socle", np.zeros((nr * na, 3)), quadrillage(nr, na, True), matiere("socle", 0, 0.8, travers=0.6, voile=True))
    m = 9000
    mz, mr, mp, mv = H * r.uniform(0, 1, m) ** 2.2, r.uniform(0.9, 2.3, m), r.uniform(0, TAU, m), r.integers(1, 4, m)
    monte = r.uniform(0, 1.6, m)
    debris = Points("debris", m, matiere("debris", 0, 0, lueur=0.45), oeil, 6)
    lampe((-26 * sens, 26, 20), (0, D, 11), 7, 5200)
    lampe((22 * sens, 60, 24), (0, D, 14), 8, 2000)
    lampe((0, -4, 7), (0, 10, 0), 6, 1300)

    def image(t):
        for k, c in enumerate(couches):
            tours = (3, 2, 2, 1)[k]
            z, th = np.meshgrid(zs, ang, indexing="ij")
            tex = lire(grain[k], th / TAU + 0.55 * z / H, 0.8 * z / H + 0.1 * k)
            gros = lire(grain[4], th / TAU + 0.8 * z / H, 0.5 * z / H + 0.3 * k)
            angle = sens * (th + TAU * tours * t)
            ra = rayon(z, k) * (0.86 + 0.3 * gros)
            o = centre(z, t)
            pts = o + np.stack([np.cos(angle) * ra, np.sin(angle) * ra, 0 * z], -1)
            al = marche(0.36, 0.72, tex * 0.75 + gros * 0.3) * (0.95, 0.7, 0.5)[k]
            c.placer(pts.reshape(-1, 3), (al * marche(1.0, 0.86, z / H)).ravel())
        q, th = np.meshgrid(rr, ang, indexing="ij")
        for k, c in enumerate(nuage):
            tex = lire(grain[k + 1], th / TAU + 1.0 * q + 0.2 * k, 0.8 * q)
            angle, ra = sens * (th + TAU * t), 3.5 + 30 * q
            haut = H - 1.2 + 1.5 * k + 2.5 * q - 4.5 * (tex - 0.5) * marche(0, 0.3, q)
            o = centre(np.array(H * 0.92), 0)
            c.placer(np.stack([o[0] + np.cos(angle) * ra, o[1] + np.sin(angle) * ra, haut], -1).reshape(-1, 3),
                     (marche(0.12, 0.6, tex) * (0.95 - 0.25 * k) * marche(1, 0.75, q)).ravel())
        tex = lire(grain[3], th / TAU + 0.5 * q, 0.7 * q)
        angle, ra = sens * (th + TAU * 2 * t), 0.7 + 5.2 * q
        o = centre(np.array(0.0), t)
        socle.placer(np.stack([o[0] + np.cos(angle) * ra, o[1] + np.sin(angle) * ra, 2.6 * np.sin(np.pi * q ** 0.6) * tex + 0.15], -1).reshape(-1, 3),
                     (marche(0.35, 0.85, tex) * np.sin(np.pi * q) * 0.5).ravel())
        z = np.clip(mz + monte * np.sin(TAU * t + mp), 0.05, H)
        ra, an = rayon(z, 1) * mr + 1.2 * np.exp(-z / 3) * mr, sens * (mp + TAU * mv * t)
        pos = centre(z, t) + np.stack([np.cos(an) * ra, np.sin(an) * ra, 0 * z], -1)
        file = np.stack([-np.sin(an) * ra, np.cos(an) * ra, 0 * z], -1) * (sens * mv * 0.055)[:, None]
        debris.placer(pos, 0.016, 0.7, file)
        plie = 0.55 + 0.25 * np.sin(TAU * 2 * t + gp) + 0.12 * np.sin(TAU * 5 * t + 2.3 * gp)
        cx = gx[:, None] + sens * gh[:, None] * plie[:, None] * s ** 1.6
        cz = gz[:, None] + gh[:, None] * s * (1 - 0.35 * plie[:, None] * s)
        ep = 0.005 * (1 - s) + 0.0006
        cy = gy[:, None] + ga[:, None] * s
        herbe.placer(np.stack([np.stack([cx - ep, cy, cz], -1), np.stack([cx + ep, cy, cz], -1)], 2).reshape(-1, 3))
    return image


def aurore(r, oeil):
    """Rideaux de lumière au-dessus des montagnes, reflétés dans un lac."""
    roche = bruit(r, 512, 1.85)

    def relief(x, y):
        arete = 1 - np.abs(2 * lire(roche, x / 150, y / 150) - 1)
        return -0.6 + marche(52, 100, y + 0.12 * np.abs(x)) * (3 + 27 * arete ** 2.0 * lire(roche, x / 260 + 0.4, y / 260 + 0.1)) * marche(210, 130, y)

    a, b = 480, 620
    y = np.linspace(48, 200, a)[:, None] * np.ones(b)
    x = np.linspace(-1, 1, b)[None] * (0.42 * y + 6)
    Forme("montagnes", np.stack([x, y, relief(x, y)], -1).reshape(-1, 3), quadrillage(a, b), matiere("roche", 0, 0.55, nuit=0.006, relief=(0.5, 0.9, (1, 1, 1))))
    a, b = 420, 260
    x, y, base = terrain(lambda x, y: x * 0, 2.2, 75, 0.5, a, b)
    lac = Forme("lac", base, quadrillage(a, b), matiere("lac", 0, 0.01, reflet=1.0, rugosite=0.05, miroir=(0.8, 0.5, 0.8)))
    rides = [(int(n), r.uniform(-1, 1) * n * 0.7, n * r.uniform(0.5, 1.4), 0.010 / n, r.uniform(0, TAU)) for n in r.integers(1, 6, 26)]
    # Rochers sombres au premier plan.
    caillou = matiere("caillou", 1, 0.45, relief=(3.0, 0.9, (1, 1, 1)))
    for i in range(9):
        n, m = 24, 40
        u, v = np.meshgrid(np.linspace(0, np.pi, n), np.arange(m) * TAU / m, indexing="ij")
        d = 3.4 + 5.5 * r.random()
        bosse = 0.7 + 0.6 * lire(roche, u / TAU + i * 0.13, v / TAU)
        q = np.stack([np.sin(u) * np.cos(v), np.sin(u) * np.sin(v), 0.55 * np.cos(u)], -1) * bosse[..., None] * r.uniform(0.18, 0.5)
        Forme(f"rocher{i}", (q + [r.choice([-1, 1]) * r.uniform(0.45, 1.0) * 0.24 * d, d, -0.02]).reshape(-1, 3), quadrillage(n, m, True), caillou)
    rideaux = []
    for k in range(4):
        nu, nv = 900, 26
        f = Forme(f"rideau{k}", np.zeros((nv * nu, 3)), quadrillage(nv, nu), matiere(f"rideau{k}", 0, 0, lueur=3.6, voile=True))
        rideaux.append((f, r.uniform(0, TAU, 4), 225 + 32 * k, r.uniform(0.35, 0.6) * r.choice([-1, 1]), r.uniform(-25, 25), 30 + 22 * k))
    rayures = bruit(r, 8, 0.75, 4096)[3]
    rayures = np.tile(rayures, (2, 1))
    ciel = Ciel(r, oeil, 1500, force=1.8, bas=0.05)
    soleil((0.5, 0.55, -0.55), 0.5, 0.2)
    lampe((0, 160, 95), (0, 95, 5), 60, 60000)
    lampe((-3, -2, 4), (0, 5, 0), 3, 55)

    def image(t):
        for f, ph, d, pente, x0, z0 in rideaux:
            u, v = np.linspace(-1, 1, 900), np.linspace(0, 1, 26)
            cx = x0 + 135 * u + 9 * np.sin(5 * u + ph[0] + TAU * t) + 5 * np.sin(11 * u + ph[1] - TAU * t)
            cy = d + pente * 90 * u + 26 * np.sin(3.6 * u + ph[2] + 0.5 * np.sin(TAU * t)) + 9 * np.sin(9 * u + ph[3] + TAU * t)
            hauteur = 62 + 22 * np.sin(4 * u + ph[1] + TAU * t)
            bas = z0 + 8 * np.sin(3 * u + ph[3] + TAU * t)
            q = np.abs(np.interp((u * 0.5 + 0.02 * np.sin(TAU * t + ph[2] + 3 * u)) % 1, np.arange(4096) / 4096, rayures[0]))
            r2 = np.interp((u * 0.5 + 0.31 + 0.03 * np.sin(TAU * t + ph[0])) % 1, np.arange(4096) / 4096, rayures[1])
            force = (0.25 + 0.75 * q) * (0.35 + 0.65 * r2) * (0.55 + 0.45 * np.sin(6 * u + ph[2] - TAU * t)) * marche(1, 0.7, np.abs(u))
            profil = marche(0, 0.09, v) * np.exp(-3.1 * v)
            pts = np.stack([np.tile(cx, (26, 1)), np.tile(cy, (26, 1)), bas + v[:, None] * hauteur], -1)
            f.placer(pts.reshape(-1, 3), np.clip(1.5 * force[None] * profil[:, None], 0, 1).ravel())
        z = sum(h * np.sin(kx * base[:, 0] + ky * base[:, 1] + TAU * n * t + ph) for n, kx, ky, h, ph in rides)
        p = base.copy()
        p[:, 2] = z * np.exp(-base[:, 1] / 30)
        lac.placer(p)
        ciel(t)
    return image


def volcan(r, oeil):
    """Éruption : gerbe d'étincelles, coulées de lave, fumée."""
    D, S = 60.0, 17.0
    roche, veine = bruit(r, 512, 1.8), bruit(r, 512, 1.9)

    def relief(x, y):
        dx, dy = x, y - D
        q, an = np.hypot(dx, dy), np.arctan2(dy, dx) / TAU
        cone = S * np.exp(-np.maximum(q - 2.6, 0) / 12.5) - 3.2 * marche(2.8, 0.6, q)
        ravine = (lire(roche, an * 3, q / 60) - 0.5) * 2.6 * marche(2, 14, q) * marche(60, 24, q)
        return cone + ravine + 1.6 * lire(roche, x / 40, y / 40) * marche(6, 30, q) - 1.4

    a, b = 760, 520
    y = np.concatenate([2.4 * (34 / 2.4) ** np.linspace(0, 1, 260), np.linspace(34, 84, 501)[1:]])[:, None] * np.ones(b)
    a = len(y)
    x = np.linspace(-1, 1, b)[None] * (0.4 * y + 1.5)
    z = relief(x, y)
    q, an = np.hypot(x, y - D), np.arctan2(y - D, x) / TAU
    lave = marche(0.055, 0.008, np.abs(lire(veine, an * 2 + 0.02 * np.sin(q / 2), q / 90) - 0.5) + 0.0011 * q) * marche(42, 6, q)
    lave = np.maximum(lave, marche(3.4, 2.4, q))
    coulant = bruit(r, 256, 1.4)
    pente = Forme("volcan", np.stack([x, y, z], -1).reshape(-1, 3), quadrillage(a, b),
                  [matiere("lave", 0, 0.16, lueur=1.9, relief=(1.6, 0.9, (1, 1, 1)))])
    n = 9000
    ph, vz, an2 = r.uniform(0, 1, n), r.uniform(5, 21, n) * r.uniform(0.7, 1, n), r.uniform(0, TAU, n)
    vh = r.gamma(2.2, 0.85, n)
    duree = r.choice([2.5, 5.0], n, p=[0.55, 0.45])
    etincelles = Points("etincelles", n, matiere("etincelle", 2, 0, lueur=2.4), oeil, 6)
    m, na = 130, 200
    tex = [bruit(r, 256, 1.6) for _ in range(3)]
    fumee = [Forme(f"fumee{k}", np.zeros((m * na, 3)), quadrillage(m, na, True), matiere(f"fumee{k}", 0, 0.7, travers=0.7, voile=True)) for k in range(3)]
    lampe((0, D, S + 1.5), (0, D, S + 20), 5, 2600)
    lampe((-30, 30, 40), (0, D, 8), 12, 9000)
    ciel = Ciel(r, oeil, 900, force=1.6, bas=0.12)
    derive = r.choice([-1, 1])

    def image(t):
        flux = lire(coulant, an * 9, q / 14 - t) * 0.75 + 0.45
        pente.placer(np.stack([x, y, z], -1).reshape(-1, 3), (lave * flux).ravel())
        age = ((t * 5 / duree + ph) % 1) * duree
        pos = np.stack([np.cos(an2) * vh * age, D + np.sin(an2) * vh * age, S - 2.6 + vz * age - 4.6 * age ** 2], -1)
        v = np.stack([np.cos(an2) * vh, np.sin(an2) * vh, vz - 9.2 * age], -1)
        sol = relief(pos[:, 0], pos[:, 1])
        lum = np.clip(1.25 - age / duree, 0, 1) * marche(0, 0.12, age)
        cache = pos[:, 2] < sol + 0.05
        pos[cache, 2] = sol[cache] - 3
        etincelles.placer(pos, 0.04, lum, v * 0.05)
        s, th = np.meshgrid(np.linspace(0, 1, m), np.arange(na) * TAU / na, indexing="ij")
        for k, f in enumerate(fumee):
            g = lire(tex[k], th / TAU, 1.0 * s - t)
            ra = (1.6 + 10 * s ** 0.9) * (0.65 + 0.75 * g) * (1 - 0.18 * k)
            cx = derive * (13 * s ** 1.6) + 0.6 * np.sin(TAU * (s * 2 - t))
            pts = np.stack([cx + np.cos(th) * ra, D + 2 + np.sin(th) * ra, S - 1 + 30 * s], -1)
            al = marche(0.25, 0.75, g) * (0.5 - 0.1 * k) * marche(0, 0.1, s) * marche(1, 0.6, s)
            f.placer(pts.reshape(-1, 3), al.ravel())
        ciel(t)
    return image


def meduses(r, oeil):
    """Méduses lumineuses qui pulsent dans l'eau noire."""
    cloche = matiere("cloche", 0, 0.12, bord=0.75, travers=0.25, lueur=0.35, voile=False)
    voile = matiere("ombrelle", 0, 0.3, bord=1.3, travers=0.4, voile=True, lueur=0.25)
    bras = matiere("bras", 0, 0.3, travers=0.4, lueur=0.30, voile=True, nuit=0.02)
    coeur = matiere("coeur", 2, 0.1, lueur=0.8)
    del cloche
    sens = r.choice([-1, 1])
    places = [(-0.10, 0.36, 7.2, 1.0), (0.52, -0.02, 10.0, 0.95), (-0.60, -0.28, 11.5, 0.95), (0.25, 0.80, 14.0, 1.0), (-0.75, 0.70, 17.0, 1.1), (0.75, -0.62, 15.0, 1.0)]
    betes = []
    for i, (xs, zs, d, ech) in enumerate(places):
        xs, zs, d = sens * xs + r.uniform(-0.08, 0.08), zs + r.uniform(-0.09, 0.09), d * r.uniform(0.94, 1.06)
        ns, na = 44, 128
        f = Forme(f"cloche{i}", np.zeros((ns * na, 3)), quadrillage(ns, na, True), voile)
        c = Forme(f"coeur{i}", np.zeros((4 * 60 * 6, 3)), np.concatenate([quadrillage(60, 6, True) + 360 * k for k in range(4)]), coeur)
        nt, seg = 46, 90
        fils = Forme(f"fils{i}", np.zeros((nt * seg * 2, 3)), np.concatenate([quadrillage(seg, 2) + k * seg * 2 for k in range(nt)]), bras)
        nb, ls = 5, 9
        rubans = Forme(f"rubans{i}", np.zeros((nb * seg * ls, 3)), np.concatenate([quadrillage(seg, ls) + k * seg * ls for k in range(nb)]), bras)
        betes.append((f, c, fils, rubans, np.array([xs * 0.235 * d, d, oeil[2] + zs * 0.40 * d]), ech * 0.72, r.uniform(0, 1), r.uniform(-0.3, 0.3),
                      r.uniform(0, TAU, nt), r.uniform(2.2, 4.8, nt), r.uniform(0, TAU, nb), 1 if i % 2 == 0 else 2))
    n = 1600
    d = 3 + 16 * r.uniform(0, 1, n)
    x0, z0, ph = r.uniform(-1, 1, n) * 0.26 * d, oeil[2] + r.uniform(-1, 1, n) * 0.45 * d, r.uniform(0, TAU, (n, 3))
    plancton = Points("plancton", n, matiere("plancton", 2, 0, lueur=1.1), oeil)
    taille = r.uniform(0.003, 0.010, n) * (0.4 + d / 14)
    lampe((-3, 9, 12), (0, 9, 2), 6, 520)

    def image(t):
        for f, c, fils, rubans, pos, e, ph0, penche, pf, lf, pb, bat in betes:
            p = (bat * t + ph0) % 1
            pouls = marche(0, 0.3, p) * marche(1, 0.35, p)  # contraction rapide, détente lente
            monte = 0.16 * np.sin(TAU * (bat * t + ph0) - 1.6) + 0.10 * np.sin(TAU * (t + ph0))
            o = pos + np.array([0.08 * np.sin(TAU * (t + ph0)), 0, monte])

            def tourner(q):
                k, s = math.cos(penche), math.sin(penche)
                return np.stack([q[..., 0] * k + q[..., 2] * s, q[..., 1], -q[..., 0] * s + q[..., 2] * k], -1) * e + o

            s, th = np.meshgrid(np.linspace(0.0, 1, 44), np.arange(128) * TAU / 128, indexing="ij")
            ouvre = 1 - 0.27 * pouls
            a = s * 1.78
            ra = np.sin(np.minimum(a, 1.78)) * (1 + 0.03 * np.cos(16 * th) * s ** 4) * (1 - (1 - ouvre) * s ** 1.5) + 1e-4
            z = 0.86 * np.cos(a) * (1 + 0.18 * pouls) - 0.05 * np.abs(np.cos(8 * th)) * marche(0.85, 1, s)
            stries = 0.5 + 0.5 * np.cos(32 * th)
            f.placer(tourner(np.stack([ra * np.cos(th), ra * np.sin(th), z], -1)).reshape(-1, 3),
                     (0.26 + 0.20 * stries * s + 0.55 * marche(0.88, 1, s)).ravel())
            # Quatre anneaux au cœur de l'ombrelle.
            morceaux = []
            for k in range(4):
                u = np.linspace(0, TAU, 60)
                ce = np.array([math.cos(k * TAU / 4 + 0.4), math.sin(k * TAU / 4 + 0.4)]) * 0.34 * ouvre
                morceaux.append(tube(np.stack([ce[0] + 0.19 * np.cos(u), ce[1] + 0.19 * np.sin(u), 0.52 + 0.03 * np.sin(3 * u)], -1), 0.028, 6)[0])
            c.placer(tourner(np.concatenate(morceaux)))
            u = np.linspace(0, 1, 90)[None]
            an = (np.arange(46) * TAU / 46)[:, None]
            bord = ra[-1, 0] * 0.98
            retard = TAU * (bat * t + ph0) - 5.0 * u
            large = bord * (1 - 0.35 * u) + 0.13 * u * np.sin(retard + pf[:, None])
            fx = large * np.cos(an) + 0.20 * u * np.sin(TAU * t - 6 * u + pf[:, None])
            fy = large * np.sin(an) + 0.20 * u * np.cos(TAU * t - 5 * u + 2 * pf[:, None])
            fz = z[-1, 0] - lf[:, None] * u * (1 + 0.05 * np.sin(retard))
            ep = 0.007 * (1 - 0.7 * u)
            q = np.stack([np.stack([fx - ep, fy, fz], -1), np.stack([fx + ep, fy, fz], -1)], 2)
            fils.placer(tourner(q).reshape(-1, 3), np.repeat((0.75 * (1 - u) ** 1.2 * np.ones((46, 1)))[..., None], 2, -1).ravel())
            # Longs voiles froncés sous le corps.
            v = np.linspace(-1, 1, 9)[None, None]
            uu = np.linspace(0, 1, 90)[None, :, None]
            ab = (np.arange(5) * TAU / 5 + 0.3)[:, None, None]
            lar = 0.20 * (1 - uu) ** 0.7 * np.minimum(uu * 8 + 0.3, 1)
            fronce = 0.075 * v ** 2 * np.sign(v) * np.sin(46 * uu + pb[:, None, None] + 3 * v) * (1 - uu)
            ond = 0.24 * uu * np.sin(TAU * t - 5.5 * uu + pb[:, None, None])
            rx = np.cos(ab) * (0.16 + ond) - np.sin(ab) * (lar * v) + np.cos(ab) * fronce * 2
            ry = np.sin(ab) * (0.16 + ond) + np.cos(ab) * (lar * v) + np.sin(ab) * fronce * 2
            rz = 0.35 - 3.0 * uu + 0.05 * np.sin(38 * uu + pb[:, None, None]) * np.abs(v) + 0 * rx
            rubans.placer(tourner(np.stack([rx, ry, rz], -1)).reshape(-1, 3), (0.62 * (1 - uu) ** 0.8 * (0.5 + 0.5 * np.abs(v)) * np.ones((5, 1, 1))).ravel())
        o = np.stack([x0 + 0.12 * np.sin(TAU * t + ph[:, 0]), d + 0.1 * np.sin(TAU * t + ph[:, 1]), z0 + 0.12 * np.cos(TAU * t + ph[:, 2])], -1)
        plancton.placer(o, taille, 0.55 + 0.45 * np.sin(TAU * t + ph[:, 1] * 2))
    return image


def foret(r, oeil):
    """Sous-bois, fougères, brume et lucioles."""
    creux, ecorce = bruit(r, 256, 2.2), bruit(r, 256, 1.6)
    relief = lambda x, y: 0.8 * lire(creux, x / 22, y / 22) - 0.5  # noqa: E731
    a, b = 300, 220
    x, y, p = terrain(relief, 2.2, 70, 0.5, a, b)
    Forme("sol", p, quadrillage(a, b), matiere("mousse", 1, 0.35, nuit=0.03, relief=(7.0, 1.0, (1, 1, 1))))
    tronc = matiere("tronc", 1, 0.5, nuit=0.02, relief=(5.0, 1.0, (1, 1, 0.18)))
    pieces = []
    for i in range(52):
        d = 6.5 + 42 * ((i + 0.5) / 52) ** 1.3
        px = (((i * 0.618034 + 0.13) % 1) * 2 - 1) * (0.27 * d + 1)
        if d < 14 and abs(px) < 0.09 * d:
            px = math.copysign(0.17 * d, px)
        z = np.linspace(-0.6, 24, 60)
        ligne = np.stack([px + 0.18 * np.sin(z * 0.3 + i) + r.uniform(-0.03, 0.03) * z, np.full(60, d), z], -1)
        ra = r.uniform(0.16, 0.36) * (1 - 0.018 * z) * (1 + 1.4 * np.exp(-(z + 0.6) * 1.7))
        q, f = tube(ligne, ra, 28)
        q = q.reshape(60, 28, 3)
        q = ligne[:, None] + (q - ligne[:, None]) * (0.86 + 0.32 * lire(ecorce, np.arange(28)[None] / 28 + i * 0.1, z[:, None] / 14))[..., None]
        pieces.append((q.reshape(-1, 3), f, 0))
    pts, fc, _ = souder(pieces)
    Forme("troncs", pts, fc, tronc)
    # Fougères : frondes arquées, folioles de chaque côté.
    def fougere():
        morceaux = []
        for k in range(11):
            an, lg, m = k * TAU / 11 + r.uniform(-0.2, 0.2), r.uniform(0.75, 1.1), 30
            s = np.linspace(0.05, 1, m)
            c = np.stack([np.cos(an) * s * lg * 0.85, np.sin(an) * s * lg * 0.85, lg * (1.05 * s - 0.85 * s ** 2.2)], -1)
            tr, av = np.array([-math.sin(an), math.cos(an), 0]), np.array([math.cos(an), math.sin(an), 0])
            for cote in (-1, 1):
                lf = 0.30 * lg * np.sin(np.pi * s ** 0.75)[:, None] ** 0.9 + 0.01
                bout = c + cote * tr * lf + av * lf * 0.35 - HAUT * lf * 0.25
                e = av * 0.016 * lg
                mil = 0.5 * (c + bout)
                morceaux.append((np.stack([c, mil - e, bout, mil + e], 1).reshape(-1, 3), np.arange(4 * m).reshape(-1, 4), 0))
        return souder(morceaux)[:2]
    feuille = matiere("fougere", 0, 0.5, travers=0.55, nuit=0.05)
    modeles = [Forme(f"fougere{i}", *fougere(), feuille, lisse=False) for i in range(3)]
    for m in modeles:
        m.objet.location = (0, -500, 0)
    for i in range(120):
        d = 3.0 * (26 / 3.0) ** ((i + 0.5) / 120)
        px = (((i * 0.7548 + 0.3) % 1) * 2 - 1) * (0.28 * d + 0.5)
        modeles[i % 3].copie((px, d, float(relief(np.array(px), np.array(d))) - 0.04), r.uniform(0, TAU), r.uniform(0.55, 1.05))
    # Nappes de brume qui glissent.
    nappes = []
    for k, d in enumerate((10, 15, 21, 29, 40)):
        u, v = np.meshgrid(np.linspace(-1, 1, 90), np.linspace(0, 1, 60), indexing="ij")
        q = np.stack([u * 0.34 * d, np.full_like(u, d), v * 0.6 * d - 0.6], -1).reshape(-1, 3)
        nappes.append((Forme(f"brume{k}", q, quadrillage(90, 60), matiere(f"brume{k}", 0, 0, lueur=0.30 + 0.08 * k, voile=True)), q, u, v, bruit(r, 128, 1.9)))
    n = 420
    d = 2.8 + 22 * r.uniform(0, 1, n) ** 1.3
    x0, z0, ph = r.uniform(-1, 1, n) * 0.25 * d, r.uniform(0.0, 0.42, n) * d ** 0.85 - 0.1, r.uniform(0, TAU, (n, 4))
    tours = r.integers(1, 4, n)
    lucioles = Points("lucioles", n, matiere("luciole", 2, 0, lueur=9.0), oeil)
    lampe((-7, 34, 17), (0, 9, 0), 7, 42000)
    lampe((5, -1, 6), (0, 6, 0), 4, 700)

    def image(t):
        for f, q, u, v, tex in nappes:
            g = 0.5 * lire(tex, u * 0.5 + 0.06 * np.sin(TAU * t), v * 0.4 + 0.04 * np.cos(TAU * t)) + 0.5 * lire(tex, u * 0.5 + 0.4 - 0.05 * np.cos(TAU * t), v * 0.5)
            f.placer(q, (0.55 * marche(0.2, 0.9, g) * marche(1, 0.2, v) * marche(0, 0.08, v)).ravel())
        o = np.stack([x0 + 0.30 * np.sin(TAU * t + ph[:, 0]) + 0.10 * np.sin(2 * TAU * t + ph[:, 1]), d + 0.25 * np.cos(TAU * t + ph[:, 2]),
                      z0 + 0.22 * np.sin(TAU * t + ph[:, 3]) + 0.07 * np.sin(2 * TAU * t + ph[:, 0])], -1)
        lucioles.placer(o, 0.0075 + 0.0006 * d, 0.12 + 0.88 * (0.5 + 0.5 * np.sin(TAU * tours * t + ph[:, 1])) ** 2)
    return image


def erable(r):
    """Une feuille d'érable, bosselée, de taille 1."""
    th = np.linspace(-np.pi / 2, 1.5 * np.pi, 97)[:-1]
    ra = np.full(len(th), 0.30)
    for angle, lg, large in ((90, 1.0, 0.36), (42, 0.86, 0.33), (138, 0.86, 0.33), (-4, 0.56, 0.30), (184, 0.56, 0.30)):
        ecart = np.abs((th - math.radians(angle) + np.pi) % TAU - np.pi)
        ra = np.maximum(ra, 0.30 + (lg - 0.30) * np.maximum(1 - ecart / large, 0) ** 1.15)
    ra += 0.05 * np.abs(np.sin(9 * th)) * marche(0.32, 0.5, ra) - 0.12 * np.exp(-((th + np.pi / 2) / 0.25) ** 2)
    c = np.stack([ra * np.cos(th) * 0.72, 0.45 + ra * np.sin(th) * 0.72], -1)
    centre, couches = np.array([0, 0.45]), 6
    p = np.stack([centre + (c - centre) * f for f in np.linspace(0.02, 1, couches)])
    z = 0.10 * np.sin(3.2 * p[..., 0] + r.uniform(0, 6)) + 0.16 * p[..., 0] ** 2 + 0.05 * np.sin(9 * np.abs(p[..., 0]) + 7 * p[..., 1])
    return np.concatenate([p - [0, 0.45], z[..., None]], -1).reshape(-1, 3) * 0.8, quadrillage(couches, len(c), True)


def automne(r, oeil):
    """Branches d'érable et feuilles qui tombent."""
    feuille = matiere("feuille", 0, 0.45, travers=0.75, reflet=0.12, rugosite=0.4, nuit=0.03, relief=(9.0, 0.6, (1, 1, 1)))
    bois = matiere("bois", 1, 0.5, relief=(6.0, 0.8, (1, 1, 1)))
    from mathutils import Euler
    modeles = [erable(r) for _ in range(5)]

    def tourne(p, e):
        return p @ np.array(Euler(e).to_matrix()).T

    # Branches qui entrent par les côtés, en haut.
    attaches, pieces = [], []
    sens = r.choice([-1, 1])
    for cote, z0, d, lg in ((-1, 3.55, 6.4, 3.3), (1, 4.35, 8.0, 3.4), (-1, 5.1, 10.5, 4.4), (1, 2.6, 9.6, 1.9)):
        cote, z0, lg = cote * sens, z0 + r.uniform(-0.25, 0.25), lg * r.uniform(0.85, 1.1)
        s = np.linspace(0, 1, 26)
        x0 = cote * (0.235 * d + 0.5)
        ligne = np.stack([x0 - cote * lg * s, d + 0.25 * np.sin(4 * s), z0 + 0.45 * s - 0.95 * s ** 2 + 0.07 * np.sin(9 * s)], -1)
        pieces.append((*tube(ligne, 0.055 * (1 - 0.85 * s), 8), 0))
        for q in r.uniform(0.12, 1, 17):
            o = np.array([np.interp(q, s, ligne[:, c]) for c in range(3)])
            dd = np.array([r.uniform(-0.6, 0.6), r.uniform(-0.6, 0.6), r.uniform(-0.75, 0.4)]) * r.uniform(0.4, 1.0)
            u = np.linspace(0, 1, 7)[:, None]
            rameau = o + dd * u - HAUT * 0.18 * u ** 2
            pieces.append((*tube(rameau, 0.012 * (1 - 0.8 * u[:, 0]), 5), 0))
            attaches += [rameau[k] for k in r.integers(2, 7, 7)]
    q, f, _ = souder(pieces)
    Forme("branches", q, f, bois)
    fixes = []
    for i, o in enumerate(attaches):
        fixes.append((i % 5, o, np.array([r.uniform(1.2, 2.3), r.uniform(-0.5, 0.5), r.uniform(-0.9, 0.9) + math.pi]), r.uniform(0.16, 0.30), r.uniform(0, TAU)))
    tombe = []
    for i in range(70):
        d = (3.4, 4.8, 6.0, 7.5, 9.0, 11.0, 13.0)[i % 7] * r.uniform(0.93, 1.07)
        tombe.append((i % 5, d, r.uniform(-1, 1) * 0.24 * d, r.uniform(0.18, 0.28), r.uniform(), r.uniform(0, TAU, 6), 1 if i % 3 else 2, r.integers(-2, 3, 3), r.uniform(0.2, 0.55)))
    # Une feuille qui met deux boucles à tomber existe en deux exemplaires décalés.
    chutes = [(*k, c) for k in tombe for c in range(k[6])]
    nombre = len(fixes) + len(chutes)
    m = len(modeles[0][0])
    tout = Forme("feuilles", np.zeros((nombre * m, 3)), (np.arange(nombre)[:, None, None] * m + modeles[0][1][None]).reshape(-1, 4), feuille)
    n = 260
    pd = 3 + 11 * r.uniform(0, 1, n)
    px, pz, ph = r.uniform(-1, 1, n) * 0.24 * pd, oeil[2] + r.uniform(-1, 1, n) * 0.4 * pd, r.uniform(0, TAU, (n, 3))
    poussiere = Points("poussiere", n, matiere("poussiere", 2, 0, lueur=2.4), oeil)
    lampe((-4.5, 13, 9), (0, 7, 2.5), 3.5, 620)
    lampe((5.5, 12, 3), (0, 7, 2), 3, 260)
    lampe((-3.5, -2, 5), (0, 7, 3), 4, 130)

    def image(t):
        p = np.empty((nombre, m, 3))
        for i, (k, o, e, h, a) in enumerate(fixes):
            vent = np.array([0.22 * math.sin(TAU * t + a), 0.16 * math.sin(2 * TAU * t + a), 0.18 * math.sin(TAU * t + a + 1)])
            q = modeles[k][0] - [0, -0.36, 0]
            p[i] = tourne(q * h * 1.5, e + vent) + o
        for i, (k, d, x0, h, dep, a, vie, tr, amp, c) in enumerate(chutes, len(fixes)):
            age = ((t + c) / vie + dep) % 1
            haut = 0.40 * d + 0.7
            o = np.array([x0 + amp * math.sin(TAU * 2 * age + a[0]) - 0.5 * (age - 0.5), d + 0.2 * math.sin(TAU * age + a[1]), oeil[2] + haut * (1 - 2 * age) + 0.12 * math.sin(TAU * 4 * age + a[2])])
            e = a[3:6] + TAU * tr * age + 0.5 * np.sin(TAU * 2 * age + a[:3])
            p[i] = tourne(modeles[k][0] * h, e) + o
        tout.placer(p.reshape(-1, 3))
        poussiere.placer(np.stack([px + 0.15 * np.sin(TAU * t + ph[:, 0]), pd, pz + 0.12 * np.sin(TAU * t + ph[:, 1])], -1), 0.004 + 0.0004 * pd, 0.5 + 0.5 * np.sin(TAU * t + ph[:, 2]))
    return image


def pluie(r, oeil):
    """La pluie sur un étang : nénuphars, ronds dans l'eau, gouttes."""
    a, b = 1000, 560
    x, y, base = terrain(lambda x, y: x * 0, 2.6, 60, 0.32, a, b)
    X, Y = base[:, 0], base[:, 1]
    etang = Forme("etang", base, quadrillage(a, b), eau(0.08))
    lampe((0, 120, 45), (0, 10, 0), 60, 1500)
    n = 520
    gy = 2.8 * (34 / 2.8) ** r.uniform(0, 1, n)
    gx, gp = r.uniform(-1, 1, n) * (0.26 * gy + 0.4), r.uniform(0, 1, n)
    rides = [(int(k), r.uniform(-1.5, 1.5) * k, r.uniform(-1, 1) * 1.5 * k, 0.006 / k, r.uniform(0, TAU)) for k in r.integers(1, 5, 14)]
    # Fleurs et feuilles flottantes.
    petale = matiere("petale", 0, 0.5, travers=0.6, lueur=0.03, reflet=0.05)
    coeur = matiere("coeur", 2, 0.3, lueur=0.9)
    feuille = matiere("nenuphar", 1, 0.55, reflet=0.25, rugosite=0.25, nuit=0.03)
    flottants = []

    def lotus(e):
        pieces = []
        for rang, (nb, ouvre, lg) in enumerate(((10, 1.28, 1.0), (9, 0.98, 0.96), (8, 0.66, 0.88), (6, 0.34, 0.76))):
            for k in range(nb):
                s, v = np.meshgrid(np.linspace(0, 1, 16), np.linspace(-1, 1, 9), indexing="ij")
                an = k * TAU / nb + rang * 0.35 + r.uniform(-0.06, 0.06)
                large = 0.21 * np.sin(np.pi * s ** 0.62) ** 0.8 * (1 - 0.25 * s) + 0.012
                pli = ouvre * (0.35 + 0.65 * np.sin(s * 1.35)) - 0.35 * ouvre * s ** 2
                rad, z = lg * s * np.sin(pli), lg * s * np.cos(pli) + 0.9 * (v * large) ** 2 / 0.21
                tr = v * large
                q = np.stack([rad * np.cos(an) - tr * np.sin(an), rad * np.sin(an) + tr * np.cos(an), z + 0.05], -1)
                pieces.append((q.reshape(-1, 3), quadrillage(16, 9), 0))
        for k in range(60):
            an, i = r.uniform(0, TAU), r.uniform(0.05, 0.5)
            u = np.linspace(0, 1, 5)
            q, f = tube(np.stack([np.cos(an) * u * 0.28 * i * 1.8, np.sin(an) * u * 0.28 * i * 1.8, 0.08 + 0.34 * u], -1), np.array([0.006, 0.006, 0.007, 0.016, 0.012]), 5)
            pieces.append((q, f, 1))
        p, f, m = souder(pieces)
        return p * e, f, m

    places = [(-0.02, 5.6, 0.62)] + [(0.62, 8.8, 0.55), (-0.68, 10.5, 0.6), (0.18, 15.0, 0.6), (-0.4, 20.0, 0.65)]
    for i, (xs, d, e) in enumerate(places):
        p, f, m = lotus(e)
        fo = Forme(f"lotus{i}", p, f, [petale, coeur], matieres=m)
        flottants.append((fo.objet, xs * 0.23 * d, d, r.uniform(0, TAU), 0.0, 0.05))
    for i in range(46):
        d = 3.6 * (30 / 3.6) ** ((i + 0.5) / 46)
        px = (((i * 0.618034) % 1) * 2 - 1) * (0.25 * d + 0.3)
        if any(math.hypot(px - xs * 0.23 * dd, d - dd) < 0.5 * e for xs, dd, e in places):
            continue
        u, th = np.meshgrid(np.linspace(0.02, 1, 14), np.linspace(0.13, TAU - 0.13, 64), indexing="ij")
        e = r.uniform(0.28, 0.55)
        q = np.stack([u * np.cos(th), u * np.sin(th), 0.035 * u ** 6 + 0.012 * np.cos(11 * th) * u ** 2 + 0.012], -1) * e
        fo = Forme(f"feuille{i}", q.reshape(-1, 3), quadrillage(14, 64), feuille)
        flottants.append((fo.objet, px, d, r.uniform(0, TAU), r.uniform(0, TAU), 0.03))
    m = 1500
    pd = 2.2 + 24 * r.uniform(0, 1, m) ** 1.4
    px, pp, pv = r.uniform(-1, 1, m) * (0.25 * pd + 0.3), r.uniform(0, 1, m), r.integers(3, 6, m)
    haut = 0.46 * pd + 2.0
    gouttes = Points("gouttes", m, matiere("goutte", 0, 0, lueur=0.32), oeil, 6)
    eclats = Points("eclats", n * 5, matiere("eclat", 2, 0, lueur=0.8), oeil, 6)
    ea, ev, eh = r.uniform(0, TAU, (n, 5)), r.uniform(0.15, 0.55, (n, 5)), r.uniform(0.9, 1.9, (n, 5))
    lampe((-5, 20, 11), (0, 8, 0), 5, 700)
    lampe((6, 13, 7), (0, 7, 0.3), 3, 260)
    lampe((-3, -1, 5), (0, 5.5, 0.2), 3, 160)
    # Le ciel se reflète dans l'eau : une lueur douce et des étoiles.
    ciel = Ciel(r, oeil, 500, (r.uniform(-0.12, 0.12), 0.27, 0.04))

    def image(t):
        z = sum(h * np.sin(kx * X + ky * Y + TAU * k * t + p) for k, kx, ky, h, p in rides) * np.exp(-Y / 25)
        age = (t + gp) % 1
        for i in range(n):
            q = age[i] * 2.0  # chaque rond s'élargit pendant une demi-boucle
            if q >= 1:
                continue
            rmax = 0.08 + 1.35 * q
            j0, j1 = np.searchsorted(y[:, 0], [gy[i] - rmax - 0.3, gy[i] + rmax + 0.3])
            sl = slice(j0 * b, j1 * b)
            dd = np.hypot(X[sl] - gx[i], Y[sl] - gy[i])
            z[sl] += 0.020 * (1 - q) ** 1.5 * marche(0, 0.05, q) * np.exp(-((dd - rmax) / 0.13) ** 2) * np.cos((dd - rmax) * 34)
        p = base.copy()
        p[:, 2] = z
        etang.placer(p, np.full(len(p), 0.06))
        for o, fx, fy, lac, ph, am in flottants:
            o.location = (fx, fy, 0.012 * math.sin(TAU * t + ph + fx))
            o.rotation_euler = (am * math.sin(TAU * t + ph), am * math.cos(TAU * t + ph + 1), lac)
        q = (pp - pv * t) % 1
        vent = 0.05
        pos = np.stack([px + vent * haut * q, pd, haut * q], -1)
        gouttes.placer(pos, 0.0016 + 0.0002 * pd, 0.8, np.tile([vent, 0, 1.0], (m, 1)) * (0.022 * pv * haut)[:, None])
        s = age[:, None] * 5
        vol = np.stack([gx[:, None] + np.cos(ea) * ev * s, gy[:, None] + np.sin(ea) * ev * s, eh * s - 4.9 * s ** 2], -1).reshape(-1, 3)
        eclats.placer(np.where(vol[:, 2:] < 0, vol - [0, 0, 5], vol), 0.002 + 0.0002 * np.repeat(gy, 5), 0.8)
        ciel(t)
    return image


# œil (position), inclinaison vers le haut en degrés, distance de netteté, ouverture
DECORS = {
    "pluie": (pluie, (0, 0, 2.1), -9.0, 5.8, 1.6),
    "neige": (neige, (0, 0, 1.7), 4.0, 12.0, 1.0),
    "tornade": (tornade, (0, 0, 1.3), 14.0, 32.0, 2.0),
    "desert": (desert, (0, 0, 7.5), -5.0, 26.0, 2.0),
    "mer": (mer, (0, 0, 4.2), -3.0, 16.0, 2.0),
    "aurore-boreale": (aurore, (0, 0, 1.5), 10.0, 60.0, 4.0),
    "volcan": (volcan, (0, 0, 3.4), 11.0, 55.0, 2.0),
    "meduses": (meduses, (0, 0, 4.0), 0.0, 7.4, 0.8),
    "foret": (foret, (0, 0, 1.4), 5.0, 7.5, 0.8),
    "automne": (automne, (0, 0, 2.8), 0.0, 6.8, 0.6),
}


def construire(decor, graine):
    fabrique, oeil, *_ = DECORS[decor]
    return fabrique(np.random.default_rng(graine), np.array(oeil, float))
