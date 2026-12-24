"""Rend l'avatar dans Blender, vu par la caméra de la vraie vidéo, avec les gestes suivis (suivi.py)."""
import json, os, sys
import numpy as np, bpy
from corps import rodrigues
from perso import construire
import scene
from scene import vider, matieres, objet, aire, hexa, Mat
from meches import meches, objet_meches

V2B = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)     # caméra (y bas, z fond) vers Blender (y fond, z haut)


class Pose:
    def __init__(self, C, chemin, mains):
        self.C, d = C, json.load(open(chemin)); self.d = d
        self.h = C.tete * .1; self.mains = mains; i = C.i
        self.r, self.c, self.v, self.t = (np.array(d[k]) for k in "rcvt")
        self.axe = {}
        v = C.v[:13380]; ob = C.bout[i['oris01']] if 'oris01' in i else C.bout[i['jaw']]; m = (np.abs(v[:, 0]) < .1) & (np.abs(v[:, 1] - ob[1]) < .12); self.levres = v[np.where(m)[0][np.argmax(v[m][:, 2])]] * .1
        self.parle = 0
        for s in "LR":
            u = self.h[i["lowerarm01." + s]] - self.h[i["upperarm01." + s]]; l = self.h[i["wrist." + s]] - self.h[i["lowerarm01." + s]]
            a = np.cross(u, l); self.axe["lowerarm01." + s] = a / np.linalg.norm(a); self.axe["lowerleg01." + s] = np.array([1., 0, 0])
            for o in ("lowerarm02.", "upperarm02."):
                a = C.bout[i[o + s]] - C.tete[i[o + s]]; self.axe[o + s] = a / np.linalg.norm(a)
            tr = self.h[i["finger2-1." + s]] - self.h[i["finger5-1." + s]]; tr /= np.linalg.norm(tr)
            pm = self.h[i["finger3-1." + s]] - self.h[i["wrist." + s]]; pm /= np.linalg.norm(pm)
            paume = np.cross(tr, pm); paume /= np.linalg.norm(paume)            # normale sortant de la paume
            pc = self.h[i["finger1-2." + s]] - self.h[i["wrist." + s]]
            if np.dot(paume, pc) < 0: paume = -paume
            pli = lambda d: np.cross(d, paume) / np.linalg.norm(np.cross(d, paume))
            for n in range(2, 6):
                d = self.h[i[f"finger{n}-3.{s}"]] - self.h[i[f"finger{n}-1.{s}"]]; d /= np.linalg.norm(d)
                plat = d - np.dot(d, paume) * paume; plat /= np.linalg.norm(plat)
                self.axe[f"d{n}.{s}"] = pli(d)
                self.axe[f"serre{n}.{s}"] = paume * np.arctan2(np.dot(np.cross(plat, pm), paume), np.dot(plat, pm))
            p1 = self.h[i["finger1-3." + s]] - self.h[i["finger1-2." + s]]; p1 /= np.linalg.norm(p1)
            self.axe["oppose." + s] = np.cross(p1, paume) / np.linalg.norm(np.cross(p1, paume))
            v = -tr * .8 + pm * .3 - paume * .1; self.axe["pouce." + s] = np.cross(p1, v) / np.linalg.norm(np.cross(p1, v))

    def G(self, k):
        """k peut être fractionnaire (ralenti) : interpolation linéaire des angles."""
        a = int(np.floor(k)); b = min(a + 1, len(self.t) - 1); u = k - a
        L = lambda x: x[a] * (1 - u) + x[b] * u
        r, c, v, t = L(self.r), L(self.c), L(self.v), L(self.t)
        d = self.d; R = {o: rodrigues(r[i]) for i, o in enumerate(d["libres"])}
        R.update({o: rodrigues(c[i] * self.axe[o]) for i, o in enumerate(d["charnieres"])})
        R.update({o: rodrigues(v[i] * self.axe[o]) for i, o in enumerate(d["vrilles"])})
        for s in "LR":
            m = self.mains[s]
            for n in range(2, 6):
                for j in range(1, 4):
                    R[f"finger{n}-{j}.{s}"] = rodrigues(m["doigts"][j - 1] * m.get("par", {}).get(str(n), 1) * self.axe[f"d{n}.{s}"])
                R[f"finger{n}-1.{s}"] = rodrigues(m.get("serre", .8) * self.axe[f"serre{n}.{s}"]) @ R[f"finger{n}-1.{s}"]
            o_, f2, f3 = m["pouce"]
            R[f"finger1-1.{s}"] = rodrigues(o_ * self.axe["oppose." + s])
            R[f"finger1-2.{s}"] = rodrigues(f2 * self.axe["pouce." + s]); R[f"finger1-3.{s}"] = rodrigues(f3 * self.axe["pouce." + s])
        if self.parle: R['jaw'] = rodrigues(np.array([self.parle * max(0, np.sin(k * .9) * .6 + np.sin(k * .37 + 1) * .5), 0, 0]))
        B = np.diag([1., -1, -1]); Rm = np.zeros((len(self.C.os), 3, 3)); p = np.zeros((len(self.C.os), 3))
        for q, o in enumerate(self.C.os):
            par = self.C.parent[q]; L_ = R.get(o, np.eye(3))
            if par < 0: Rm[q] = B @ L_; p[q] = B @ self.h[q] + t
            else: Rm[q] = Rm[par] @ L_; p[q] = p[par] + Rm[par] @ (self.h[q] - self.h[par])
        return Rm, p

    def deformer(self, v, W, G):
        R, p = G
        T = np.tensordot(W, R, (1, 0)); q = np.tensordot(W, p - np.einsum("kij,kj->ki", R, self.h), (1, 0))
        return np.einsum("nij,nj->ni", T, v * .1) + q


def monter(plan):
    s = vider(); C, P = construire(plan.get("morphes")); mats = matieres(C)
    objs = {k: objet(k, h, mats[k], 2 if k == "peau" else 1) for k, h in P.items()}
    pts = meches(P["cheveux"], C); ho = objet_meches(pts, np.eye(3) * .1, mats["meches"].m)
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True
    bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (*plan["ambiance"][:3], 1); bg.inputs[1].default_value = plan["ambiance"][3]
    for l in plan["lampes"]:
        aire("l", V2B @ np.array(l["pos"]), V2B @ np.array(l["vers"]), l["taille"], l["force"], l.get("couleur", (1, 1, 1)))
    cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); s.collection.objects.link(co); s.camera = co
    co.rotation_euler = (np.pi / 2, 0, 0); cam.clip_start = .01
    r = s.render; r.film_transparent = True; r.resolution_percentage = 100
    return s, C, P, objs, ho, pts, mats


def cadrer(s, f, centre, x0, large, haut, L):
    """Fenêtre [x0, x0+large] x [0, haut] de la vidéo source, rendue sur L pixels de large."""
    c = s.camera.data; c.sensor_fit = "HORIZONTAL"; c.sensor_width = 36; c.lens = f / large * 36
    c.shift_x = (x0 + large / 2 - centre[0]) / large; c.shift_y = -(haut / 2 - centre[1]) / large
    s.render.resolution_x = L; s.render.resolution_y = round(L * haut / large / 2) * 2


def poser(P, objs, ho, pts, C, pose, k):
    G = pose.G(k)
    for n, o in objs.items():
        o.data.vertices.foreach_set("co", (pose.deformer(P[n]["v"], P[n]["W"], G) @ V2B.T).astype(np.float32).ravel()); o.data.update()
    q = C.i["head"]; R, p = G
    x = ((pts.reshape(-1, 3) * .1 - pose.h[q]) @ R[q].T + p[q]) @ V2B.T
    ho.data.position_data.foreach_set("vector", x.astype(np.float32).ravel()); ho.data.update_tag()
    return G


def masque_mains(P, pose, G, C, f, centre, x0, large, taille, cotes):
    """Silhouette des mains à l'image, pour les repasser devant la barre réelle qu'elles tiennent."""
    import cv2
    h = P["peau"]; L, H = taille; z = np.zeros((H, L), np.uint8); e = L / large
    v = pose.deformer(h["v"], h["W"], G); uv = (f * v[:, :2] / v[:, 2:] + np.array(centre) - [x0, 0]) * e
    for c in cotes:
        k = [i for i, o in enumerate(C.os) if o.endswith("." + c) and o.startswith(("finger", "metacarpal"))]
        ok = h["W"][:, k].sum(1) > .5
        for q in h["f"]:
            if ok[q].all(): cv2.fillPoly(z, [np.round(uv[q] * 8).astype(np.int32)], 255, cv2.LINE_AA, 3)
    return cv2.GaussianBlur(z, (0, 0), 1.0)


def tour(nom, profil, mat, n=48):
    """Solide de révolution : profil [(hauteur 0-1, rayon)] autour de l'axe y."""
    v, f = [], []
    for y, r in profil:
        for a in np.linspace(0, 2 * np.pi, n, endpoint=False): v.append((r * np.cos(a), y, r * np.sin(a)))
    for i in range(len(profil) - 1):
        for j in range(n): f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    f += [tuple(range(n)), tuple(range((len(profil) - 1) * n, len(profil) * n))]
    me = bpy.data.meshes.new(nom); me.from_pydata(v, [], f); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.materials.append(mat)
    o = bpy.data.objects.new(nom, me); bpy.context.scene.collection.objects.link(o)
    b = o.modifiers.new("b", "EDGE_SPLIT"); b.split_angle = .7
    return o


def boite(nom, dims, mat, rayon):
    x, y, z = np.array(dims) / 2
    me = bpy.data.meshes.new(nom)
    me.from_pydata([(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    me.materials.append(mat); o = bpy.data.objects.new(nom, me); bpy.context.scene.collection.objects.link(o)
    b = o.modifiers.new("b", "BEVEL"); b.width = rayon; b.segments = 5; b.limit_method = "NONE"
    me.polygons.foreach_set("use_smooth", [True] * 6)
    return o


class Objet:
    """Objet tenu en main (gourde ou téléphone), posé sur l'axe relevé dans la vidéo."""
    def __init__(self, d):
        self.d = d; self.parts = []
        E = bpy.data.objects.new("objet", None); bpy.context.scene.collection.objects.link(E); self.E = E
        if d["type"] == "gourde":
            m = Mat("alu", Roughness=.38, Metallic=.35); g = m.nd("ShaderNodeTexCoord"); s = m.nd("ShaderNodeSeparateXYZ"); m.lier(g.outputs["Object"], s.inputs[0])
            r = m.nd("ShaderNodeMapRange"); r.inputs["From Min"].default_value = .1; r.inputs["From Max"].default_value = .7; m.lier(s.outputs[1], r.inputs[0])
            m.lier(m.melange(r.outputs[0], hexa("#17171a"), hexa("#6d6c70")), "Base Color")
            corps = tour("gourde", [(0, .125), (.012, .138), (.1, .14), (.104, .137), (.108, .14), (.72, .14), (.75, .132), (.77, .118)], m.m)
            n = Mat("bouchon", Base_Color=hexa("#5a5a5f"), Roughness=.5); k = Mat("noir", Base_Color=hexa("#151517"), Roughness=.45)
            cap = tour("bouchon", [(.77, .13), (.785, .138), (.87, .138), (.885, .125)], n.m); bec = tour("bec", [(.885, .05), (.97, .048), (.985, .04), (1.0, .036)], k.m)
            bpy.ops.mesh.primitive_torus_add(major_radius=.135, minor_radius=.02, location=(0, .86, .05), rotation=(.9, 0, 0)); an = bpy.context.object; an.data.materials.append(k.m); an.scale = (1, 1, 1.6)
            self.paille = tour('paille', [(0, 1), (1, 1)], k.m, 16)
            self.parts = [corps, cap, bec, an]
        else:
            m = Mat("coque", Base_Color=hexa("#d6e35a"), Roughness=.45); v = Mat("verre", Base_Color=hexa("#101114"), Roughness=.12); q = Mat("bloc", Base_Color=hexa("#4b4a3c"), Roughness=.3)
            c = boite("coque", (.5, 1, .075), m.m, .035); b = boite("bloc", (.24, .24, .03), q.m, .012); b.location = (-.1, .35, -.045)
            self.parts = [c, b]
            for x, y in ((-.15, .4), (-.15, .3), (-.05, .35)):
                l = tour("obj", [(0, .042), (.02, .042), (.024, .034)], v.m, 24); l.rotation_euler = (-np.pi / 2, 0, 0); l.location = (x, y, -.055); self.parts.append(l)
        for o in self.parts: o.parent = E

    def poser(self, k, pose, G, f, centre):
        from mathutils import Matrix
        d = self.d; a = int(k); b = min(a + 1, len(d["haut"]) - 1); u = k - a
        L = lambda q: np.array(d[q][a]) * (1 - u) + np.array(d[q][b]) * u
        bas, haut = L("base" if d["type"] == "gourde" else "bas"), L("haut")
        z = G[1][pose.C.i["finger3-1.R"]][2] + d.get("recul", 0)
        P = lambda q: np.append((q - np.array(centre)) / f * z, z)
        pb, ph = P(bas), P(haut)
        if d["type"] == "gourde": ph = ph + np.array([0, 0, .03]); org = pb; ax = ph - pb
        else: org = (pb + ph) / 2; ax = ph - pb
        ech = np.linalg.norm(ax); y = ax / ech
        nz = np.array(d.get("face", [0, 0, 1.])); nz = nz - np.dot(nz, y) * y; nz /= np.linalg.norm(nz); x = np.cross(y, nz)
        M4 = np.eye(4); M4[:3, 0], M4[:3, 1], M4[:3, 2] = (V2B @ x) * ech, (V2B @ y) * ech, (V2B @ nz) * ech; M4[:3, 3] = V2B @ org
        self.E.matrix_world = Matrix(M4.tolist())
        if d["type"] == "gourde":                                  # la paille va du bouchon aux lèvres
            q = pose.C.i["head"]; R, p = G; lev = p[q] + R[q] @ (pose.levres - pose.h[q]); dep = org + ax * .9 + nz * -.02; t = lev - dep; lo = np.linalg.norm(t)
            w = min(1, max(0, (.115 - lo) / .03)); t = t / lo; lo = max(lo * w, .035)
            e1 = np.cross(t, [0, 0, 1.]); e1 /= np.linalg.norm(e1); e2 = np.cross(t, e1)
            N4 = np.eye(4); N4[:3, 0], N4[:3, 1], N4[:3, 2], N4[:3, 3] = (V2B @ e1) * .0065, (V2B @ t) * lo, (V2B @ e2) * .0065, V2B @ dep
            self.paille.matrix_world = Matrix(N4.tolist())
