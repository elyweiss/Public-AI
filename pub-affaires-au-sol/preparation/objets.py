"""Fabrique les images des affaires qui traînent par terre : gourde, téléphone, boîtier d'écouteurs, clé de voiture.
Tout est modélisé ici, sans fichier tiers ni marque. Seul le fond flou est un décor filmé.
usage : python objets.py <fond.jpg> <sortie> [vue ...]   (demande bpy ; ECHANTILLONS règle la finesse)"""
import math, os, random, sys
import bpy, numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter
FOND, SORTIE = sys.argv[1:3]; N = int(os.environ.get('ECHANTILLONS', 96)); os.makedirs(SORTIE, exist_ok=True)
cm = 0.01
D = bpy.data


def matiere(nom, couleur, rug=.4, metal=0., verre=0., vernis=0., bosse=None):
    m = D.materials.new(nom); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*couleur, 1); b.inputs['Roughness'].default_value = rug; b.inputs['Metallic'].default_value = metal
    b.inputs['Transmission Weight'].default_value = verre; b.inputs['Coat Weight'].default_value = vernis
    if bosse:
        n = m.node_tree.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = bosse[0]; u = m.node_tree.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bosse[1]; u.inputs['Distance'].default_value = .0004
        m.node_tree.links.new(n.outputs['Fac'], u.inputs['Height']); m.node_tree.links.new(u.outputs['Normal'], b.inputs['Normal'])
    return m


def sol():
    m = matiere('sol', (.02, .02, .022), .62); t = m.node_tree; L = t.links; n = t.nodes; b = n['Principled BSDF']
    co = n.new('ShaderNodeTexCoord'); v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 330; L.new(co.outputs['Object'], v.inputs['Vector'])
    s = n.new('ShaderNodeSeparateColor'); L.new(v.outputs['Color'], s.inputs['Color'])
    r = n.new('ShaderNodeValToRGB'); e = r.color_ramp; e.interpolation = 'CONSTANT'; e.elements[0].color = (.018, .018, .02, 1); e.elements[1].position = .84; e.elements[1].color = (.16, .17, .19, 1); x = e.elements.new(.94); x.color = (.03, .13, .38, 1); L.new(s.outputs['Red'], r.inputs['Fac'])
    # poussière et traces de magnésie
    q = n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = 7; q.inputs['Detail'].default_value = 9; q.inputs['Roughness'].default_value = .72; L.new(co.outputs['Object'], q.inputs['Vector'])
    p = n.new('ShaderNodeValToRGB'); p.color_ramp.elements[0].position = .5; p.color_ramp.elements[1].position = .8; p.color_ramp.elements[1].color = (.42, .42, .42, 1); L.new(q.outputs['Fac'], p.inputs['Fac'])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L.new(p.outputs['Color'], mx.inputs['Factor']); L.new(r.outputs['Color'], mx.inputs['A']); mx.inputs['B'].default_value = (.42, .4, .37, 1); L.new(mx.outputs['Result'], b.inputs['Base Color'])
    f = n.new('ShaderNodeTexNoise'); f.inputs['Scale'].default_value = 420; L.new(co.outputs['Object'], f.inputs['Vector']); u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = .55; u.inputs['Distance'].default_value = .0008; L.new(f.outputs['Fac'], u.inputs['Height']); L.new(u.outputs['Normal'], b.inputs['Normal'])
    bpy.ops.mesh.primitive_plane_add(size=9); o = bpy.context.object; o.name = 'sol'; o.data.materials.append(m)
    # joints entre les dalles de caoutchouc
    for a in (0, 1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=((.23, 0, 0) if a else (0, .31, 0))); j = bpy.context.object; j.scale = (.0022, 9, .0006) if a else (9, .0022, .0006); j.data.materials.append(matiere('joint', (.003, .003, .003), .9)); j.name = f'sol-joint{a}'
    return o


def boite(l, L_, h, r, seg=10, mat=None, exposant=None):
    """Boîte aux coins arrondis, posée au centre."""
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (l, L_, h); bpy.ops.object.transform_apply(scale=True)
    if exposant:  # coins verticaux très ronds, puis arêtes
        import bmesh
        b = bmesh.new(); b.from_mesh(o.data); b.edges.ensure_lookup_table(); e = [k for k in b.edges if abs(k.verts[0].co.z - k.verts[1].co.z) > h * .5]; bmesh.ops.bevel(b, geom=e, offset=exposant, segments=14, affect='EDGES', profile=.5); b.to_mesh(o.data); b.free()
    m = o.modifiers.new('b', 'BEVEL'); m.width = r; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(40)
    bpy.ops.object.shade_smooth(); o.modifiers.new('n', 'WEIGHTED_NORMAL')
    if mat: o.data.materials.append(mat)
    return o


def tour(profil, mat, seg=96):
    """Solide de révolution autour de z ; profil : liste (rayon, hauteur)."""
    v = []; f = []; n = len(profil)
    for i in range(seg):
        a = 2 * math.pi * i / seg; v += [(r * math.cos(a), r * math.sin(a), z) for r, z in profil]
    for i in range(seg):
        for k in range(n - 1): a, b = i * n + k, ((i + 1) % seg) * n + k; f.append((a, b, b + 1, a + 1))
    me = D.meshes.new('t'); me.from_pydata(v, [], f); me.validate(); o = D.objects.new('t', me); bpy.context.collection.objects.link(o); me.materials.append(mat); bpy.context.view_layer.objects.active = o
    for p in me.polygons: p.use_smooth = True
    m = o.modifiers.new('b', 'BEVEL'); m.width = .0008; m.segments = 3; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(35); o.modifiers.new('n', 'WEIGHTED_NORMAL')
    return o


def tube(points, r, mat, ferme=False):
    c = D.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 8; c.resolution_u = 16; s = c.splines.new('BEZIER'); s.bezier_points.add(len(points) - 1); s.use_cyclic_u = ferme
    for b, p in zip(s.bezier_points, points): b.co = p; b.handle_left_type = b.handle_right_type = 'AUTO'
    c.use_fill_caps = True; o = D.objects.new('c', c); bpy.context.collection.objects.link(o); c.materials.append(mat); return o


def groupe(nom, objets):
    e = D.objects.new(nom, None); bpy.context.collection.objects.link(e)
    for o in objets: o.parent = o.parent or e
    return e


def ecran(casse):
    """Écran verrouillé du téléphone, avec ou sans fissures."""
    W, H = 720, 1560; y, x = np.mgrid[0:H, 0:W].astype('float32'); a = np.zeros((H, W, 3), 'float32')
    for cx, cy, s, c in ((150, 300, 520, (20, 70, 190)), (640, 900, 560, (10, 120, 170)), (200, 1450, 520, (70, 190, 60))): a += np.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / s ** 2))[..., None] * np.array(c)
    im = Image.fromarray(a.clip(0, 255).astype('uint8')); d = ImageDraw.Draw(im); d.rounded_rectangle((270, 34, 450, 84), 26, fill=(0, 0, 0)); d.rounded_rectangle((230, 1520, 490, 1532), 6, fill=(235, 235, 235))
    if casse:
        r = random.Random(5); g = Image.new('L', (W, H)); q = ImageDraw.Draw(g); c = (430, 610)
        def fissure(p, an, l, e):
            while l > 0:
                an += r.uniform(-.28, .28); s = r.uniform(30, 90); n = (p[0] + s * math.cos(an), p[1] + s * math.sin(an)); q.line([p, n], fill=255, width=max(1, round(e))); l -= s; p = n; e *= .93
                if r.random() < .3 and e > 1.2: fissure(p, an + r.choice((-1, 1)) * r.uniform(.4, .9), l * .5, e * .6)
        for k in range(17): fissure(c, k * 2 * math.pi / 17 + r.uniform(-.12, .12), r.uniform(350, 1300), 5)
        for R in (34, 70, 120, 190, 290):
            p = [(c[0] + R * r.uniform(.82, 1.15) * math.cos(t * math.pi / 9), c[1] + R * r.uniform(.82, 1.15) * math.sin(t * math.pi / 9)) for t in range(18)]
            for i in range(18):
                if r.random() < .75: q.line([p[i], p[(i + 1) % 18]], fill=230, width=3)
        q.ellipse((c[0] - 16, c[1] - 16, c[0] + 16, c[1] + 16), fill=255)
        im = Image.blend(im, Image.new('RGB', (W, H)), .35); h = g.filter(ImageFilter.GaussianBlur(5)); im.paste((120, 130, 140), mask=h.point(lambda v: v // 2)); im.paste((240, 245, 250), mask=g)
    f = os.path.join(os.path.abspath(SORTIE), f'.ecran{int(casse)}.png'); im.save(f); return f


def telephone(casse=False):
    lime = matiere('coque', (.42, .66, .02), .42); noir = matiere('verre', (.004, .004, .005), .05, vernis=1)
    a = boite(7.7 * cm, 15.4 * cm, 1.05 * cm, .28 * cm, mat=lime, exposant=1.25 * cm); a.location.z = .525 * cm
    b = boite(7.1 * cm, 14.8 * cm, .3 * cm, .06 * cm, mat=noir, exposant=1.0 * cm); b.location.z = .95 * cm
    m = D.materials.new('ecran'); m.use_nodes = True; n = m.node_tree.nodes; p = n['Principled BSDF']; t = n.new('ShaderNodeTexImage'); t.image = D.images.load(ecran(casse)); L = m.node_tree.links
    L.new(t.outputs['Color'], p.inputs['Base Color']); L.new(t.outputs['Color'], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = .55 if not casse else .4; p.inputs['Roughness'].default_value = .06; p.inputs['Coat Weight'].default_value = 1
    l, h, r = 3.4 * cm, 7.2 * cm, .8 * cm; v = [(sx * (l - r) + r * math.cos(a0 + k * math.pi / 16), sy * (h - r) + r * math.sin(a0 + k * math.pi / 16), 0) for sx, sy, a0 in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for k in range(9)]
    me = D.meshes.new('e'); me.from_pydata(v, [], [list(range(len(v)))]); u = me.uv_layers.new()
    for i, k in enumerate(me.loops): c = v[k.vertex_index]; u.data[i].uv = (c[0] / (2 * l) + .5, c[1] / (2 * h) + .5)
    me.materials.append(m); e = D.objects.new('e', me); bpy.context.collection.objects.link(e); e.location.z = 1.106 * cm
    q = boite(.12 * cm, 1.6 * cm, .25 * cm, .05 * cm, mat=lime); q.location = (3.9 * cm, 2.5 * cm, .55 * cm)
    return groupe('telephone', [a, b, e, q])


def ecouteurs(ouvert=True):
    blanc = matiere('blanc', (.86, .86, .87), .16, vernis=.6); noir = matiere('grille', (.02, .02, .02), .5); chrome = matiere('chrome', (.75, .75, .78), .2, 1)
    l, e, h = 6.1 * cm, 2.2 * cm, 4.6 * cm; hb = 3.1 * cm; os_ = []
    def coque(z0, z1, bas):
        # contour arrondi vu de face, extrudé en épaisseur : demi-boîtier du bas ou couvercle
        v = []; f = []; nu, nv = 72, 28
        for i in range(nv + 1):
            z = z0 + (z1 - z0) * i / nv; s = (z - h / 2) / (h / 2); k = max(0., 1 - abs(s) ** 3.2) ** (1 / 3.2)
            for j in range(nu):
                a = 2 * math.pi * j / nu; c, d = math.cos(a), math.sin(a); r = (abs(c) ** 2.6 + abs(d) ** 2.6) ** (-1 / 2.6)
                v.append((c * r * (l / 2 - 1.6 * cm + 1.6 * cm * k), d * r * e / 2 * (.12 + .88 * k), z))
        for i in range(nv):
            for j in range(nu): a, b = i * nu + j, i * nu + (j + 1) % nu; f.append((a, b, b + nu, a + nu))
        f += [list(range(nu))[::-1], list(range(nv * nu, (nv + 1) * nu))]; me = D.meshes.new('b'); me.from_pydata(v, [], f)
        for p in me.polygons: p.use_smooth = len(p.vertices) == 4
        me.materials.append(blanc); o = D.objects.new('b', me); bpy.context.collection.objects.link(o); return o
    bas = coque(0, hb, True); os_.append(bas); haut = coque(hb + .02 * cm, h, False)
    if ouvert:
        p = D.objects.new('charniere', None); bpy.context.collection.objects.link(p); p.location = (0, e / 2 - .1 * cm, hb); haut.parent = p; haut.location = (0, -(e / 2 - .1 * cm), -hb); p.rotation_euler = (math.radians(-105), 0, 0); os_.append(p)
    else: os_.append(haut)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.11 * cm, location=(0, -e / 2 + .02 * cm, 2.1 * cm)); d = bpy.context.object; mt = matiere('led', (.1, .9, .2), .3); mt.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (.1, 1, .2, 1); mt.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 2; d.data.materials.append(mt); os_.append(d)
    def oreillette():
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=.82 * cm); t = bpy.context.object; t.scale = (1, .82, .95); bpy.ops.object.shade_smooth(); t.data.materials.append(blanc)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=.5 * cm, location=(.62 * cm, -.25 * cm, .1 * cm)); u = bpy.context.object; u.scale = (.9, 1, .8); bpy.ops.object.shade_smooth(); u.data.materials.append(matiere('embout', (.8, .8, .8), .5))
        bpy.ops.mesh.primitive_cylinder_add(radius=.3 * cm, depth=2.3 * cm, location=(-.35 * cm, 0, -1.35 * cm), vertices=48); s = bpy.context.object; b = s.modifiers.new('b', 'BEVEL'); b.width = .08 * cm; b.segments = 4; b.limit_method = 'ANGLE'; bpy.ops.object.shade_smooth(); s.data.materials.append(blanc)
        bpy.ops.mesh.primitive_cylinder_add(radius=.305 * cm, depth=.14 * cm, location=(-.35 * cm, 0, -2.45 * cm), vertices=48); c = bpy.context.object; c.data.materials.append(chrome)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.2 * cm, location=(-.1 * cm, -.63 * cm, .2 * cm)); g = bpy.context.object; g.scale = (1.5, .4, .7); g.data.materials.append(noir)
        return groupe('oreillette', [t, u, s, c, g])
    if ouvert:
        for x, r in ((-1.35, 0), (1.35, math.pi)): o = oreillette(); o.location = (x * cm, 0, hb + .25 * cm); o.rotation_euler = (0, 0, r); os_.append(o)
    g = groupe('ecouteurs', os_); return g, oreillette


def cle():
    noir = matiere('plastique', (.012, .012, .014), .32, vernis=.4); gris = matiere('bouton', (.05, .05, .055), .55); acier = matiere('acier', (.72, .72, .74), .24, 1); blanc = matiere('picto', (.8, .8, .8), .5); rouge = matiere('rouge', (.55, .02, .02), .5); o = []
    c = boite(3.7 * cm, 6.6 * cm, 1.4 * cm, .42 * cm, mat=noir, exposant=1.1 * cm); c.location.z = .75 * cm; o.append(c)
    j = boite(3.76 * cm, 6.66 * cm, .12 * cm, .04 * cm, mat=acier, exposant=1.12 * cm); j.location.z = .75 * cm; o.append(j)
    for i, y in enumerate((1.75, .1, -1.55)):
        b = boite(2.3 * cm, 1.3 * cm, .3 * cm, .1 * cm, mat=gris, exposant=.45 * cm); b.location = (0, y * cm, 1.42 * cm); o.append(b); z = 1.585 * cm; m = rouge if i == 2 else blanc
        # cadenas fermé, cadenas ouvert, coffre
        if i < 2:
            k = boite(.42 * cm, .3 * cm, .02 * cm, .004 * cm, mat=m); k.location = (0, (y - .12) * cm, z); o.append(k); dx = .16 * i
            o.append(tube([((-.13 + dx) * cm, (y + .03) * cm, z), ((-.13 + dx) * cm, (y + .18) * cm, z), (dx * cm, (y + .3) * cm, z), ((.13 + dx) * cm, (y + .18) * cm, z), ((.13 + dx) * cm, (y + (.03 if not i else .14)) * cm, z)], .028 * cm, m))
        else: o.append(tube([(-.4 * cm, (y - .15) * cm, z), (-.32 * cm, (y + .1) * cm, z), (.1 * cm, (y + .16) * cm, z), (.4 * cm, (y - .02) * cm, z), (.4 * cm, (y - .15) * cm, z)], .03 * cm, m, True))
    # lame crantée
    import bmesh
    p = [(-.42, 3.2), (-.42, 7.6), (-.2, 8.1), (.2, 8.1), (.42, 7.7)]; y = 7.7; r = random.Random(4)
    while y > 4.6: y -= .34; p.append((.42 - r.choice((.02, .12, .2)), y)); y -= .14; p.append((p[-1][0], y))
    p += [(.42, 4.3), (.42, 3.2)]; bm = bmesh.new(); f = bm.faces.new([bm.verts.new((a * cm, b * cm, .62 * cm)) for a, b in p]); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, .24 * cm)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = D.meshes.new('lame'); bm.to_mesh(me); me.materials.append(acier); l = D.objects.new('lame', me); bpy.context.collection.objects.link(l); m = l.modifiers.new('b', 'BEVEL'); m.width = .0004; m.segments = 2; o.append(l)
    s = boite(.18 * cm, 3.4 * cm, .03 * cm, .01 * cm, mat=matiere('gorge', (.3, .3, .32), .4, 1)); s.location = (-.1 * cm, 5.4 * cm, .855 * cm); o.append(s)
    # anneau
    bpy.ops.mesh.primitive_torus_add(major_radius=.55 * cm, minor_radius=.14 * cm, location=(0, -3.5 * cm, .75 * cm), major_segments=64); t = bpy.context.object; t.data.materials.append(acier); bpy.ops.object.shade_smooth(); o.append(t)
    for dz, a in ((.2, .1), (.38, .16)):
        bpy.ops.mesh.primitive_torus_add(major_radius=1.5 * cm, minor_radius=.09 * cm, location=(.25 * cm, -5.3 * cm, dz * cm), rotation=(a, .05, 0), major_segments=96); t = bpy.context.object; t.data.materials.append(acier); bpy.ops.object.shade_smooth(); o.append(t)
    return groupe('cle', o)


def gourde():
    creme = matiere('creme', (.74, .70, .61), .5, bosse=(900, .12)); acier = matiere('inox', (.7, .7, .71), .2, 1); blanc = matiere('couvercle', (.82, .82, .8), .35); paille = matiere('paille', (.85, .87, .88), .25, verre=.25)
    k = lambda l: [(r * cm, z * cm) for r, z in l]
    o = [tour(k([(0, 0), (3.6, 0), (3.75, .2), (3.85, 9.6), (4.1, 10.4), (4.9, 11.6), (5.0, 12.2), (5.05, 23.2)]), creme), tour(k([(5.05, 23.2), (5.0, 23.25), (5.0, 25.0), (4.9, 25.1)]), acier), tour(k([(5.02, 25.0), (5.05, 25.1), (5.05, 26.1), (4.8, 26.4), (1.6, 26.6), (0, 26.6)]), blanc)]
    b = boite(5.2 * cm, 1.8 * cm, .5 * cm, .15 * cm, mat=blanc, exposant=.7 * cm); b.location = (0, 0, 26.7 * cm); o.append(b)
    o.append(tube([(1.2 * cm, 0, 26 * cm), (1.35 * cm, 0, 29 * cm), (1.6 * cm, 0, 33.5 * cm)], .42 * cm, paille))
    a = tube([(4.6 * cm, 0, 22 * cm), (7.6 * cm, 0, 22.1 * cm), (8.7 * cm, 0, 20.6 * cm), (8.6 * cm, 0, 15 * cm), (7.6 * cm, 0, 13.4 * cm), (4.6 * cm, 0, 13.2 * cm)], .85 * cm, creme); o.append(a)
    return groupe('gourde', o)


def lampe(p, vers, taille, W, c=(1, 1, 1)):
    l = D.lights.new('l', 'AREA'); l.energy = W; l.size = taille; l.color = c; o = D.objects.new('l', l); bpy.context.collection.objects.link(o); o.location = p; o.rotation_euler = (Vector(vers) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()


def camera(p, vers, focale, net=None, f=2.8):
    c = D.cameras.new('c'); o = D.objects.new('c', c); bpy.context.collection.objects.link(o); o.location = p; o.rotation_euler = (Vector(vers) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); c.lens = focale; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; c.clip_start = .005
    if net is not None: c.dof.use_dof = True; c.dof.focus_distance = (Vector(net) - Vector(p)).length; c.dof.aperture_fstop = f
    bpy.context.scene.camera = o; return o


def fond():
    """Le décor filmé, au loin, éclairé par lui-même."""
    m = D.materials.new('fond'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); i = t.nodes.new('ShaderNodeTexImage'); i.image = D.images.load(os.path.abspath(FOND)); e = t.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = .8; s = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(i.outputs['Color'], e.inputs['Color']); t.links.new(e.outputs['Emission'], s.inputs['Surface'])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 2.6, 1.05), rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; o.scale = (4.2, 4.2 * 9 / 16, 1); o.data.materials.append(m)


def place(o, x, y, z=0, rz=0, rx=0, ry=0): o.location = (x * cm, y * cm, z * cm); o.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz)); return o


def etaler(casse=False):
    """Les quatre affaires, éparpillées."""
    place(gourde(), -11, 19, 5.05, 78, 90, 0); place(telephone(casse), 2, -1, 0, -24)
    e, bud = ecouteurs(); place(e, -8.5, -6, 0, 22); b = bud(); place(b, -3.6, -13.5, .75, 40, 82, 10); place(cle(), 9.2, -14, 0, 24)


def rendre(vue):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = N; s.cycles.use_denoising = True; s.cycles.device = 'CPU'; s.render.resolution_x, s.render.resolution_y = 1080, 1920; s.render.resolution_percentage = int(os.environ.get('TAILLE', 100)); s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = .3
    w = D.worlds.new('m'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .10
    decoupe = vue.startswith('coupe-')
    if decoupe:
        s.render.film_transparent = True; w.node_tree.nodes['Background'].inputs[1].default_value = .5; s.view_settings.exposure = -.1
        lampe((-.5, -.5, .8), (0, 0, .05), .5, 8); lampe((.6, -.2, .5), (0, 0, .05), .3, 3); n = vue[6:]
        if n == 'gourde': gourde().rotation_euler = (0, 0, math.radians(-15)); s.render.resolution_y = 1700; camera((0, -1.15, .22), (.012, 0, .165), 100)
        if n == 'telephone': telephone().rotation_euler = (math.radians(78), 0, math.radians(-8)); s.render.resolution_y = 1700; camera((0, -.7, .04), (0, 0, 0), 125)
        if n == 'ecouteurs': g, _ = ecouteurs(); g.rotation_euler = (0, 0, math.radians(14)); s.render.resolution_y = 1080; camera((0, -.45, .13), (0, 0, .034), 125)
        if n == 'cle': cle().rotation_euler = (math.radians(62), 0, math.radians(-22)); s.render.resolution_y = 1500; camera((0, -.6, .05), (.004, .0, .006), 120)
    else:
        sol(); fond()
        # lumière de cinéma : une douche froide en contre-jour, un reflet chaud de côté
        lampe((1.2, .45, 1.0) if vue.startswith('tel') else (.35, 1.1, 1.2), (0, 0, 0), .5, 26, (.75, .87, 1)); lampe((-.9, -.3, .55), (0, 0, 0), .35, 6, (1, .78, .55)); lampe((0, -.6, 1.4), (0, 0, 0), .9, 5)
        if vue == 'large': etaler(); camera((.02, -.62, .21), (.005, .06, .06), 41, (.0, -.03, .01), 3.5)
        if vue == 'dessus': etaler(); camera((0, -.22, .86), (0, .015, 0), 48, (0, 0, 0), 8)
        if vue == 'gourde': etaler(); camera((.12, -.27, .15), (.015, .17, .07), 37, (.03, .14, .05), 3.2)
        if vue in ('telephone', 'telephone-casse'): etaler(vue.endswith('casse')); camera((-.02, -.30, .25), (.022, .0, .008), 50, (.03, -.01, .01), 4)
        if vue == 'ecouteurs': etaler(); camera((-.03, -.33, .12), (-.078, -.055, .032), 50, (-.08, -.075, .03), 4)
        if vue == 'cle': etaler(); camera((.05, -.38, .17), (.092, -.125, .012), 50, (.09, -.13, .01), 4)
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA' if decoupe else 'RGB'; s.render.filepath = os.path.join(os.path.abspath(SORTIE), vue + '.png'); bpy.ops.render.render(write_still=True)


VUES = ['large', 'dessus', 'gourde', 'telephone', 'telephone-casse', 'ecouteurs', 'cle', 'coupe-gourde', 'coupe-telephone', 'coupe-ecouteurs', 'coupe-cle']
for v in sys.argv[3:] or VUES: rendre(v)
