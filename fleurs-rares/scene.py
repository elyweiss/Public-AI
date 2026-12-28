"""Scène Blender (Cycles) d'un champ de fleurs rares, la nuit, en boucle parfaite.

L'image n'est pas encore en couleur : le rouge contient la lumière des pétales,
le vert celle des tiges, le bleu celle des étamines et des lueurs. couleurs.py
peint ensuite autant de versions que voulu à partir du même calcul.

La dernière image s'enchaîne avec la première : tous les mouvements font un
nombre entier de tours en BOUCLE images, et les pétales entrent et sortent hors champ.
"""
import argparse
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fleurs  # noqa: E402
import nature  # noqa: E402
import nouvel_an  # noqa: E402,F401 (ajoute ses décors à ceux de nature.py)

IPS = 30
BOUCLE = 150  # 5 secondes
FORMATS = {"horizontal": (1920, 1080), "vertical": (1080, 1920)}
# Agrandissement, rayons par pixel (quatre fois plus de pixels en 4K, donc moins de rayons chacun).
QUALITES = {"full-hd": (1, 48), "4k": (2, 16), "essai": (1, 16)}
CAMERA = np.array([0, -9.0, 2.6])

# Fleurs principales : position dans l'image (-1 à 1), distance à la caméra, taille.
PLACES = {
    "horizontal": [(-0.33, 0.26, 9.0, 1.0), (0.84, 0.36, 8.2, 1.0), (0.56, 0.02, 10.4, 0.95), (0.1, -0.24, 10.2, 0.88),
                   (-0.93, -0.12, 9.2, 0.9), (-0.38, -0.55, 9.6, 0.82), (0.42, -0.62, 9.0, 0.82)],
    "vertical": [(-0.12, 0.3, 9.0, 1.0), (0.78, 0.06, 9.8, 0.95), (-0.85, -0.08, 10.2, 0.9), (0.15, -0.26, 10.0, 0.88),
                 (-0.5, -0.5, 9.2, 0.85), (0.72, -0.52, 9.0, 0.85)],
}
PLACES_PEND = {
    "horizontal": [(-0.38, -0.42, 9.0, 1.0), (0.8, -0.3, 8.2, 1.0), (0.3, -0.02, 10.6, 0.9), (-0.88, 0.05, 9.6, 0.9), (0.02, 0.35, 11.5, 0.9),
                   (0.55, 0.3, 11.0, 0.9)],
    "vertical": [(-0.2, -0.4, 9.0, 1.05), (0.72, -0.12, 9.6, 1.0), (-0.85, 0.05, 10.2, 0.95), (0.25, 0.25, 11.0, 0.95)],
}

# Ambiance « solo » : une seule fleur presque avalée par la nuit, éclairée d'un côté.
PLACES_SOLO = {"horizontal": [(0.0, 0.1, 9.0, 1.1)], "vertical": [(0.0, 0.08, 9.0, 1.1)]}
PLACES_SOLO_PEND = {"horizontal": [(0.0, -0.45, 9.0, 1.0)], "vertical": [(0.0, -0.25, 9.0, 1.05)]}


def materiau(nom, canal, brillance, lueur, transparence):
    mat = bpy.data.materials.new(nom)
    mat.use_nodes = True
    n, l = mat.node_tree.nodes, mat.node_tree.links
    n.clear()

    def noeud(genre, **valeurs):
        x = n.new(genre)
        for k, v in valeurs.items():
            setattr(x, k, v)
        return x

    def calcul(op, a, b):
        x = noeud("ShaderNodeMath", operation=op)
        for i, e in enumerate((a, b)):
            if hasattr(e, "links"):
                l.new(e, x.inputs[i])
            else:
                x.inputs[i].default_value = e
        return x.outputs[0]

    s = noeud("ShaderNodeAttribute", attribute_name="long").outputs["Fac"]
    v = noeud("ShaderNodeAttribute", attribute_name="travers").outputs["Fac"]
    # Fines nervures dans la longueur, base plus sombre, bords plus clairs.
    fibres = calcul("MULTIPLY", calcul("SINE", calcul("MULTIPLY", v, 34.0), 0), 0.03)
    bord = calcul("MULTIPLY", calcul("POWER", calcul("ABSOLUTE", v, 0), 5.0), 0.3)
    teinte = calcul("ADD", calcul("ADD", calcul("MULTIPLY", s, 0.5), 0.26), calcul("ADD", fibres, bord))
    # Veines fines et irrégulières, étirées du cœur vers le bord : le détail que montre la 4K.
    plan = noeud("ShaderNodeCombineXYZ")
    l.new(calcul("MULTIPLY", v, 26.0), plan.inputs[0])
    l.new(calcul("MULTIPLY", s, 2.6), plan.inputs[1])
    l.new(noeud("ShaderNodeObjectInfo").outputs["Random"], plan.inputs[2])
    grain = noeud("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 1.0
    grain.inputs["Detail"].default_value = 5.0
    l.new(plan.outputs[0], grain.inputs["Vector"])
    veines = next(x for x in grain.outputs if x.type == "VALUE")
    teinte = calcul("MULTIPLY", teinte, calcul("ADD", 0.45, calcul("MULTIPLY", veines, 1.1)))
    relief = noeud("ShaderNodeBump")
    relief.inputs["Strength"].default_value = 0.35
    relief.inputs["Distance"].default_value = 0.012
    l.new(veines, relief.inputs["Height"])
    if canal != 0:
        teinte = calcul("ADD", 0.6 if canal == 1 else 0.55, 0.0)
    # Le champ s'enfonce dans la nuit : la lumière baisse avec la distance.
    recul = calcul("SUBTRACT", noeud("ShaderNodeCameraData").outputs["View Distance"], 8.6)
    teinte = calcul("MULTIPLY", teinte, calcul("POWER", 0.84, calcul("MAXIMUM", recul, 0.0)))

    def couleur(force):
        x = noeud("ShaderNodeCombineColor")
        l.new(calcul("MULTIPLY", teinte, force), x.inputs[canal])
        return x.outputs[0]

    diffus = noeud("ShaderNodeBsdfDiffuse")
    travers = noeud("ShaderNodeBsdfTranslucent")
    reflet = noeud("ShaderNodeBsdfGlossy")
    reflet.inputs["Roughness"].default_value = 0.38
    lumiere = noeud("ShaderNodeEmission")
    for x, f in ((diffus, 1.0), (travers, 1.0), (reflet, 1.2), (lumiere, 1.0)):
        l.new(couleur(f), x.inputs["Color"])
    for x in (diffus, travers, reflet):
        l.new(relief.outputs[0], x.inputs["Normal"])
    lumiere.inputs["Strength"].default_value = lueur
    m1 = noeud("ShaderNodeMixShader")
    m1.inputs[0].default_value = transparence
    l.new(diffus.outputs[0], m1.inputs[1])
    l.new(travers.outputs[0], m1.inputs[2])
    m2 = noeud("ShaderNodeMixShader")
    m2.inputs[0].default_value = brillance
    l.new(m1.outputs[0], m2.inputs[1])
    l.new(reflet.outputs[0], m2.inputs[2])
    somme = noeud("ShaderNodeAddShader")
    l.new(m2.outputs[0], somme.inputs[0])
    l.new(lumiere.outputs[0], somme.inputs[1])
    l.new(somme.outputs[0], noeud("ShaderNodeOutputMaterial").inputs[0])
    return mat


def maillage(nom, d, materiaux):
    me = bpy.data.meshes.new(nom)
    me.from_pydata(d["points"].tolist(), [], d["faces"].tolist())
    for k in ("long", "travers"):
        me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", d[k].astype(np.float32))
    for mat in materiaux:
        me.materials.append(mat)
    me.polygons.foreach_set("material_index", d["matieres"].astype(np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(d["faces"]), bool))
    me.update()
    return me


def animer(cible, chemin, valeurs, debut=0):
    """Une clé par image, reliées en ligne droite."""
    valeurs = np.asarray(valeurs, float)
    if valeurs.ndim == 1:
        valeurs = valeurs[:, None]
    for i, v in enumerate(valeurs):
        attribut = v.tolist() if len(v) > 1 else float(v[0])
        setattr(cible, chemin, attribut)
        cible.keyframe_insert(chemin, frame=debut + i)


def lampe(nom, position, cible, taille, puissance):
    d = bpy.data.lights.new(nom, "AREA")
    d.shape, d.size, d.energy = "DISK", taille, puissance
    o = bpy.data.objects.new(nom, d)
    o.location = position
    v = np.asarray(cible, float) - position
    o.rotation_euler = bpy_euler(v)
    bpy.context.collection.objects.link(o)


def bpy_euler(direction):
    from mathutils import Vector
    return Vector(direction).to_track_quat("-Z", "Y").to_euler()


def camera(sc, fmt, qualite, position, inclinaison, nettete, ouverture):
    """Pose la caméra et rend la moitié de la hauteur et de la largeur vues à un mètre."""
    largeur, hauteur = FORMATS[fmt]
    cd = bpy.data.cameras.new("camera")
    cam = bpy.data.objects.new("camera", cd)
    cam.location, cam.rotation_euler = position, (math.pi / 2 + math.radians(inclinaison), 0, 0)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    demi_h = 0.253 if fmt == "horizontal" else 0.40
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 24
    cd.lens = 12 / demi_h
    cd.clip_end = 2000
    cd.dof.use_dof = True
    cd.dof.focus_distance = nettete
    cd.dof.aperture_fstop = ouverture
    return demi_h, demi_h * largeur / hauteur


def regler(sc, fmt, qualite, echantillons, echelle):
    """Nuit noire et réglages du calcul."""
    monde = bpy.data.worlds.new("nuit")
    sc.world = monde
    monde.use_nodes = True
    fond = next(x for x in monde.node_tree.nodes if x.type == "BACKGROUND")
    fond.inputs["Color"].default_value = (0, 0, 0, 1)

    agrandir, rayons = QUALITES[qualite]
    largeur, hauteur = (agrandir * x for x in FORMATS[fmt])
    sc.frame_start, sc.frame_end = 0, BOUCLE - 1
    rd = sc.render
    rd.engine = "CYCLES"
    rd.fps = IPS
    rd.resolution_x, rd.resolution_y = largeur, hauteur
    rd.resolution_percentage = round(100 * echelle)
    rd.use_motion_blur = True
    rd.motion_blur_shutter = 0.4
    rd.use_persistent_data = True
    cy = sc.cycles
    cy.device = "CPU"
    cy.samples = echantillons or rayons
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02
    cy.use_denoising = True
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces = 4, 3, 1, 3
    cy.sample_clamp_indirect = 4
    cy.caustics_reflective = cy.caustics_refractive = False
    sc.view_settings.view_transform = "Standard"
    rd.image_settings.file_format = "PNG"
    rd.image_settings.color_mode = "RGB"
    rd.image_settings.color_depth = "16"
    rd.image_settings.compression = 15


def creer_decor(decor, fmt, graine, qualite, echantillons, echelle):
    """Un décor de nature.py : tout est replacé à chaque image, sans clé d'animation."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    _, oeil, inclinaison, nettete, ouverture = nature.DECORS[decor]
    camera(sc, fmt, qualite, oeil, inclinaison, nettete, ouverture)
    image = nature.construire(decor, graine)
    regler(sc, fmt, qualite, echantillons, echelle)
    sc.render.use_motion_blur = False
    sc.cycles.transparent_max_bounces = 24
    return lambda i: image(i / BOUCLE)


def creer(espece, fmt, graine, qualite, echantillons, echelle, ambiance="champ"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
    r = np.random.default_rng(graine)
    info = fleurs.ESPECES[espece]
    pend = info.get("pend", False)
    solo = ambiance == "solo"
    places = (PLACES_SOLO_PEND if pend else PLACES_SOLO) if solo else (PLACES_PEND if pend else PLACES)
    agrandir = QUALITES[qualite][0]

    # Caméra basse, comme allongé dans le champ.
    demi_h, demi_l = camera(sc, fmt, qualite, CAMERA, 0.0, 9.0, 0.4)

    petale = materiau("petale", 0, 0.1, 0.05, 0.55)
    tige = materiau("tige", 1, 0.12, 0.0, 0.15)
    accent = materiau("accent", 2, 0.05, 0.32, 0.2)
    lueur = materiau("lueur", 2, 0.0, 16.0, 0.0)
    mats = [petale, tige, accent]

    t = np.arange(-1, BOUCLE + 2) / BOUCLE  # une image de marge pour le flou de mouvement
    tour = 2 * np.pi * t

    def poser(me, xs, ys, dist, taille, vedette):
        z = CAMERA[2] + ys * demi_h * dist
        o = bpy.data.objects.new("fleur", me)
        bpy.context.collection.objects.link(o)
        ancre = fleurs.HAUTEUR * taille
        if pend:  # ys désigne le bas de la grappe, le pivot est en haut
            o.location = (xs * demi_l * dist, CAMERA[1] + dist, z - 0.4 * taille)
            etire = 1.0
        else:
            o.location = (xs * demi_l * dist, CAMERA[1] + dist, z - ancre)
            etire = 1.0
        o.scale = (taille, taille, taille * etire)
        lacet = r.uniform(-0.45, 0.45) if info["face"] else r.uniform(0, 6.28)
        ph = xs * 1.4 + r.uniform(-0.4, 0.4)  # le vent traverse le champ
        a = r.uniform(0.012, 0.02) * (1.25 if vedette else 1.0)
        rot = np.stack([a * 0.5 * np.sin(tour + ph + 1.1), a * np.sin(tour + ph) + a * 0.3 * np.sin(2 * tour + ph),
                        lacet + a * 1.5 * np.sin(tour + ph + 0.6)], -1)
        animer(o, "rotation_euler", rot, -1)
        return o, ph

    def souplesse(o, d, ph):
        """Les pétales et les étamines ploient un peu après la tige."""
        o.shape_key_add(name="repos")
        for nom, axe, dec, force in (("vent", 0, 0.9, 0.055), ("souffle", 2, 2.0, 0.045)):
            cle = o.shape_key_add(name=nom)
            q = d["points"].copy()
            q[:, axe] += d["souple"] * 1.0
            cle.data.foreach_set("co", q.astype(np.float32).ravel())
            cle.slider_min, cle.slider_max = -1, 1
            animer(cle, "value", force * (np.sin(tour + ph - dec) + 0.35 * np.sin(2 * tour + ph)), -1)

    for i, (xs, ys, dist, taille) in enumerate(places[fmt]):
        d = fleurs.construire(espece, graine * 100 + i, 1.8 if agrandir > 1 else 1.0)
        o, ph = poser(maillage(f"vedette{i}", d, mats), xs + r.uniform(-0.04, 0.04), ys + r.uniform(-0.03, 0.03), dist, taille, True)
        souplesse(o, d, ph)

    # Le champ derrière : quelques modèles répétés, placés selon l'image.
    modeles = [maillage(f"modele{i}", fleurs.construire(espece, graine * 100 + 50 + i), mats) for i in range(4)]
    nombre = 0 if solo else 26 if pend else 64
    for i in range(nombre):
        f = (i + 0.5) / nombre
        dist = 9.6 + 10 * f + r.uniform(-0.4, 0.4)
        xs = ((i * 0.618034) % 1) * 2.4 - 1.2
        ys = r.uniform(0.25, 0.95) if pend else -0.45 - 0.75 * ((i * 0.7548) % 1) + 0.2 * f
        poser(modeles[i % 4], xs, ys, dist, r.uniform(0.75, 1.0), False)

    # Pétales qui tombent : chacun parcourt toute la hauteur en une ou deux boucles.
    chutes = [maillage(f"chute{i}", fleurs.petale_seul(espece, graine * 10 + i), [petale]) for i in range(5)]
    for i in range(8 if solo else 26):
        dist = [4.6, 6.2, 7.5, 8.6, 10.0, 12.0][i % 6] * r.uniform(0.93, 1.07)
        haut = demi_h * dist + 0.7
        x0 = r.uniform(-1.0, 1.0) * demi_l * dist
        vie = 1 if i % 3 else 2
        phase, ph = r.uniform(), r.uniform(0, 6.28, 5)
        deriv, amp = r.uniform(-0.9, 0.3), r.uniform(0.12, 0.35)
        vit = r.uniform(-1, 1, 3) * 5.5
        taille = r.uniform(0.38, 0.72)
        for c in range(vie):
            age = ((t + c) / vie + phase) % 1
            o = bpy.data.objects.new("chute", chutes[i % 5])
            bpy.context.collection.objects.link(o)
            o.scale = (taille,) * 3
            pos = np.stack([x0 + deriv * (age - 0.5) * 2 + amp * np.sin(age * 9 + ph[0]),
                            CAMERA[1] + dist + 0.2 * np.sin(age * 7 + ph[1]),
                            CAMERA[2] + haut * (1 - 2 * age) + 0.1 * np.sin(age * 12 + ph[2])], -1)
            rot = ph[2:5] + age[:, None] * vit + 0.35 * np.sin(age[:, None] * 11 + ph[2:5])
            animer(o, "location", pos, -1)
            animer(o, "rotation_euler", rot, -1)

    # Lueurs : de minuscules points de lumière qui montent, comme des lucioles.
    m = fleurs.Maillage(0)
    m.boule(np.zeros(3), 1.0, allonge=1.0)
    point = maillage("point", m.fini(), [lueur, lueur, lueur])
    for i in range(10 if solo else 46):
        dist = r.uniform(6.5, 12)
        x0, z0 = r.uniform(-1, 1) * demi_l * dist, CAMERA[2] + r.uniform(-0.95, 0.75) * demi_h * dist
        ph = r.uniform(0, 6.28, 3)
        age = (t + r.uniform()) % 1
        o = bpy.data.objects.new("lueur", point)
        bpy.context.collection.objects.link(o)
        animer(o, "location", np.stack([x0 + 0.18 * np.sin(age * 6 + ph[0]), np.full_like(age, CAMERA[1] + dist),
                                        z0 + 0.6 * age + 0.05 * np.sin(age * 9 + ph[1])], -1), -1)
        # La lueur naît et s'éteint : son retour au départ est invisible.
        animer(o, "scale", (np.sin(np.pi * age) ** 1.5 * r.uniform(0.008, 0.02) + 1e-5)[:, None] * np.ones(3), -1)

    # Lumière : un contre-jour de lune qui traverse les pétales, peu de lumière devant.
    if solo:
        lampe("cote", (-5.5, 1.2, 4.6), (0, 0, 3.0), 1.6, 1150)
        lampe("bord", (2.5, 6, 6.0), (0, 0, 3.0), 2.0, 60)
    else:
        lampe("lune", (-3.5, 7, 9.5), (0, 0, 2.6), 3.5, 1500)
        lampe("contre", (6, 5, 5.5), (0.5, 0, 2.4), 2.5, 520)
        lampe("devant", (-4.5, -9.5, 6.0), (0, 0, 2.4), 4.0, 190)
    regler(sc, fmt, qualite, echantillons, echelle)
    return sc.frame_set


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--fleur", required=True, choices=sorted([*fleurs.ESPECES, *nature.DECORS]))
    ap.add_argument("--format", default="vertical", choices=sorted(FORMATS))
    ap.add_argument("--ambiance", default="champ", choices=["champ", "solo", "nature"])
    ap.add_argument("--graine", type=int, default=1)
    ap.add_argument("--images", required=True, help="numéros séparés par des virgules, ou debut:fin:pas")
    ap.add_argument("--sortie", required=True)
    ap.add_argument("--qualite", default="full-hd", choices=sorted(QUALITES))
    ap.add_argument("--echantillons", type=int, default=0, help="0 : selon la qualité")
    ap.add_argument("--echelle", type=float, default=1.0)
    a = ap.parse_args()
    if ":" in a.images:
        debut, fin, pas = map(int, a.images.split(":"))
        numeros = range(debut, fin, pas)
    else:
        numeros = [int(x) for x in a.images.split(",")]
    if a.fleur in nature.DECORS:
        placer = creer_decor(a.fleur, a.format, a.graine, a.qualite, a.echantillons, a.echelle)
    else:
        placer = creer(a.fleur, a.format, a.graine, a.qualite, a.echantillons, a.echelle, a.ambiance)
    sc = bpy.context.scene
    for i in numeros:
        fichier = Path(a.sortie).resolve() / f"brut-{i:04d}.png"
        if fichier.is_file():
            continue
        placer(i)
        sc.render.filepath = str(fichier)
        bpy.ops.render.render(write_still=True)
        print(f"image {i} prête", flush=True)


if __name__ == "__main__":
    main()
