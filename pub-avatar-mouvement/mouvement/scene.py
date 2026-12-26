"""Construction Blender (Cycles) de l'avatar : matières, lumières, caméra."""
import bpy, math, os
import numpy as np
from perso import HAB
T = HAB + "/textures/"
M = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float) * .1   # MakeHuman (dm, y haut) vers Blender (m, z haut)


def vider():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.view_settings.view_transform = "Standard"
    return s


def image(nom, couleur=True):
    i = bpy.data.images.load(T + nom, check_existing=True)
    if not couleur:
        i.colorspace_settings.name = "Non-Color"
    return i


class Mat:
    def __init__(self, nom, **e):
        self.m = bpy.data.materials.new(nom); self.m.use_nodes = True
        self.n, self.l = self.m.node_tree.nodes, self.m.node_tree.links
        self.b = self.n["Principled BSDF"]
        for k, v in e.items():
            self.b.inputs[k.replace("_", " ")].default_value = v
    def nd(self, t, **p):
        x = self.n.new(t)
        for k, v in p.items():
            setattr(x, k, v)
        return x
    def tex(self, nom, couleur=True):
        x = self.nd("ShaderNodeTexImage"); x.image = image(nom, couleur); return x
    def lier(self, a, b):
        self.l.new(a, self.b.inputs[b] if isinstance(b, str) else b)
    def calc(self, op, a, b=0.0, c=None):
        x = self.nd("ShaderNodeMath", operation=op)
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if hasattr(v, "links"): self.l.new(v, x.inputs[i])
            else: x.inputs[i].default_value = v
        return x.outputs[0]
    def attr(self, nom):
        a = self.nd("ShaderNodeAttribute", attribute_name=nom); s = self.nd("ShaderNodeSeparateXYZ")
        self.l.new(a.outputs["Vector"], s.inputs[0]); return s.outputs
    def melange(self, f, a, b):
        x = self.nd("ShaderNodeMix", data_type="RGBA")
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, "links"): self.l.new(v, x.inputs[i])
            else: x.inputs[i].default_value = v
        return x.outputs[2]


def hexa(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x < .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)


def matieres(C):
    r = {}
    m = Mat("peau", Roughness=.5, Subsurface_Weight=.12, Subsurface_Scale=.012)
    m.b.inputs["Subsurface Radius"].default_value = (1, .35, .2)
    t = m.tex("skin_young_caucasian_male_bare.jpg")
    h = m.nd("ShaderNodeHueSaturation"); h.inputs["Saturation"].default_value = 1.12; h.inputs["Value"].default_value = .86
    m.lier(t.outputs[0], h.inputs["Color"]); m.lier(h.outputs[0], "Base Color")
    bp = m.nd("ShaderNodeBump"); bp.inputs["Strength"].default_value = .12; bp.inputs["Distance"].default_value = .002
    m.lier(t.outputs[0], bp.inputs["Height"]); m.lier(bp.outputs[0], "Normal")
    r["peau"] = m

    m = Mat("maillot", Roughness=.72, Sheen_Weight=.15)
    p, n = m.attr("repos"), m.attr("nrepos")
    ax, anx = m.calc("ABSOLUTE", p[0]), m.calc("ABSOLUTE", n[0])
    ep = C.tete[C.i["upperarm01.L"]]
    # panneau vert : flanc, sous l'aisselle, qui s'élargit vers l'ourlet
    flanc = m.calc("SUBTRACT", anx, m.calc("MULTIPLY_ADD", p[1], .06, .66))
    flanc = m.calc("MULTIPLY", m.calc("GREATER_THAN", flanc, 0), m.calc("LESS_THAN", ax, ep[0] + .12))
    flanc = m.calc("MULTIPLY", flanc, m.calc("LESS_THAN", p[1], ep[1] - .75))
    cou = C.tete[C.i["neck01"]]
    d = m.calc("SQRT", m.calc("ADD", m.calc("POWER", p[0], 2), m.calc("POWER", m.calc("SUBTRACT", p[2], cou[2] + .25), 2)))
    col = m.calc("GREATER_THAN", m.attr("bord")[0], .5)
    vert = m.calc("MAXIMUM", flanc, col)
    m.lier(m.melange(vert, hexa("#0a55c4"), hexa("#4fc40c")), "Base Color")
    w = m.nd("ShaderNodeTexWave"); w.inputs["Scale"].default_value = 60
    a = m.nd("ShaderNodeAttribute", attribute_name="repos"); suite = None
    for ech, dist, force in (((.55, 1.5, .8), .05, .55), ((1.6, 4.2, 2.0), .022, .5), ((40, 40, 40), .0012, .5)):
        mp = m.nd("ShaderNodeMapping"); mp.inputs["Scale"].default_value = ech; mp.inputs["Rotation"].default_value = (.3, .2, .35)
        m.lier(a.outputs["Vector"], mp.inputs["Vector"])
        ns = m.nd("ShaderNodeTexNoise"); ns.inputs["Scale"].default_value = 1; ns.inputs["Detail"].default_value = 1.5; ns.inputs["Distortion"].default_value = .8
        m.lier(mp.outputs[0], ns.inputs["Vector"])
        bp = m.nd("ShaderNodeBump"); bp.inputs["Strength"].default_value = force; bp.inputs["Distance"].default_value = dist
        m.lier(ns.outputs[0], bp.inputs["Height"])
        if suite: m.lier(suite.outputs[0], bp.inputs["Normal"])
        else: premier = bp
        suite = bp
    nm = m.nd("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = .9
    m.lier(m.tex("outfit_male_casualsuit04_normal.jpg", False).outputs[0], nm.inputs["Color"]); m.lier(nm.outputs[0], premier.inputs["Normal"])
    m.lier(bp.outputs[0], "Normal")
    r["maillot"] = m

    m = Mat("short", Base_Color=hexa("#1b1c20"), Roughness=.8, Sheen_Weight=.2)
    ns = m.nd("ShaderNodeTexNoise"); ns.inputs["Scale"].default_value = 1.1; ns.inputs["Detail"].default_value = 1.5; ns.inputs["Distortion"].default_value = .8
    a = m.nd("ShaderNodeAttribute", attribute_name="repos"); m.lier(a.outputs["Vector"], ns.inputs["Vector"])
    bp = m.nd("ShaderNodeBump"); bp.inputs["Strength"].default_value = .45; bp.inputs["Distance"].default_value = .018
    m.lier(ns.outputs[0], bp.inputs["Height"]); m.lier(bp.outputs[0], "Normal")
    r["short"] = m

    m = Mat("chaussures", Roughness=.55)
    p = m.attr("repos"); sol = C.v[:13380, 1].min()
    m.lier(m.melange(m.calc("MAXIMUM", m.calc("GREATER_THAN", p[1], C.tete[C.i["foot.L"]][1] + .12), m.calc("LESS_THAN", p[1], sol + .28)), hexa("#0b5fd0"), hexa("#f2f2f2")), "Base Color")
    nm = m.nd("ShaderNodeNormalMap"); m.lier(m.tex("outfit_shoes01_normal.jpg", False).outputs[0], nm.inputs["Color"]); m.lier(nm.outputs[0], "Normal")
    r["chaussures"] = m
    r["chaussettes"] = Mat("chaussettes", Base_Color=hexa("#eeeeee"), Roughness=.9)
    m = Mat("yeux", Roughness=.06); t = m.tex("eyes_brown.png"); m.lier(t.outputs[0], "Base Color"); m.lier(t.outputs[1], "Alpha"); r["yeux"] = m
    for k, f, teinte in (("cils", "eyelashes_eyelashes02.png", "#120c0a"), ("sourcils", "eyebrows_eyebrow%s.png" % os.environ.get("SOU", "012"), "#17100d")):
        m = Mat(k, Base_Color=hexa(teinte), Roughness=.7); m.lier(m.tex(f).outputs[1], "Alpha"); r[k] = m
    m = Mat("cheveux", Roughness=.75, Specular_IOR_Level=.15)
    t = m.tex(CHEVEUX); g = m.nd("ShaderNodeRGBToBW"); m.lier(t.outputs[0], g.inputs[0])
    m.lier(m.melange(m.calc("MULTIPLY", g.outputs[0], 3.0), hexa("#060608"), hexa("#101014")), "Base Color")
    m.lier(t.outputs[1], "Alpha")
    bp = m.nd("ShaderNodeBump"); bp.inputs["Strength"].default_value = .5; bp.inputs["Distance"].default_value = .004
    m.lier(g.outputs[0], bp.inputs["Height"]); m.lier(bp.outputs[0], "Normal")
    r["cheveux"] = m
    r["meches"] = Mat("meches", Base_Color=hexa("#0d0d11"), Roughness=.42, Specular_IOR_Level=.55)
    m = Mat("dents", Roughness=.3); m.lier(m.tex("teeth_teeth_base.png").outputs[0], "Base Color"); r["dents"] = m
    return r


import os
CHEVEUX = os.environ.get("CHEV", "hair_culturalibre_hair_02") + ".png"


def objet(nom, h, mat, sub=1):
    from perso import normales
    me = bpy.data.meshes.new(nom)
    me.from_pydata((h["v"] @ M.T).tolist(), [], h["f"])
    uv = me.uv_layers.new(name="UVMap")
    uv.data.foreach_set("uv", np.array([h["uv"][a] for f in h["ft"] for a in f], np.float32).ravel())
    n = normales(h["v"], h["f"])
    aretes = {}
    for f in h["f"]:
        for i in range(len(f)):
            e = tuple(sorted((f[i], f[i - 1]))); aretes[e] = aretes.get(e, 0) + 1
    bord = np.zeros((len(n), 3))
    if nom == "maillot":
        lim = {a for e, c in aretes.items() if c == 1 for a in e if abs(h["v"][a, 0]) < 1.1 and h["v"][a, 1] > 4}
        bord[list(lim), 0] = 1
    for k, d in (("repos", h["v"]), ("nrepos", n), ("bord", bord)):
        at = me.attributes.new(k, "FLOAT_VECTOR", "POINT"); at.data.foreach_set("vector", d.astype(np.float32).ravel())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.materials.append(mat.m)
    o = bpy.data.objects.new(nom, me); bpy.context.scene.collection.objects.link(o)
    if nom in ("maillot", "short"):
        s = o.modifiers.new("ep", "SOLIDIFY"); s.thickness = .004; s.offset = -1
    if sub:
        s = o.modifiers.new("sub", "SUBSURF"); s.levels = s.render_levels = sub
    return o


def poser(objs, P, C, G, extra=None):
    for k, o in objs.items():
        v = P[k]["v"] if not extra or k not in extra else extra[k]
        o.data.vertices.foreach_set("co", (C.deformer(v, P[k]["W"], G) @ M.T).astype(np.float32).ravel())
        o.data.update()


def aire(nom, pos, vers, taille, force, coul=(1, 1, 1)):
    from mathutils import Vector
    l = bpy.data.lights.new(nom, "AREA"); l.energy = force; l.size = taille; l.color = coul
    o = bpy.data.objects.new(nom, l); o.location = pos
    o.rotation_euler = (Vector(vers) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o); return o
