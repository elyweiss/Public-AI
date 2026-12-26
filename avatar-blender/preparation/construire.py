"""Fabrique modele/avatar.blend : maillage de l'avatar Yellosco, matières Cycles, squelette et poids.

    python construire.py avatar.json modele/avatar.blend
avatar.json vient de preparation/exporter.ts (l'avatar three.js d'origine, bras écartés).
"""
import base64, io, json, os, sys, tempfile
import numpy as np
import bpy
from mathutils import Matrix, Vector

src, dest = sys.argv[-2:]
D = json.load(open(src))
bpy.ops.wm.read_factory_settings(use_empty=True)
TEE = D.get('tenue') == 'tshirt'  # sinon : sweat à capuche
B = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
arr = lambda s, t='f4': np.frombuffer(base64.b64decode(s), t)
v3 = lambda p: B @ np.array(p, float)
lin = lambda h: [(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))]
COUL = {k: lin(v) for k, v in D['couleurs'].items()}
tmp = tempfile.mkdtemp()


def image(nom, octets, couleur=True):
    p = os.path.join(tmp, nom + '.png'); open(p, 'wb').write(octets)
    im = bpy.data.images.load(p); im.name = nom; im.colorspace_settings.name = 'sRGB' if couleur else 'Non-Color'; im.pack(); im.use_fake_user = True
    return im


IM = {k: image(k, base64.b64decode(v.split(',')[1]), k.startswith(('visage', 'marque'))) for k, v in D['images'].items()}


class N:
    """Petites expressions en nœuds : N(...) + - * et fonctions."""
    def __init__(s, a, so): s.a, s.so = a, so

    def op(s, nom, *x, clamp=False):
        n = s.a.nodes.new('ShaderNodeMath'); n.operation = nom; n.use_clamp = clamp
        for i, y in enumerate((s,) + x):
            if isinstance(y, N): s.a.links.new(y.so, n.inputs[i])
            else: n.inputs[i].default_value = y
        return N(s.a, n.outputs[0])
    __add__ = lambda s, o: s.op('ADD', o)
    __radd__ = __add__
    __sub__ = lambda s, o: s.op('SUBTRACT', o)
    __mul__ = lambda s, o: s.op('MULTIPLY', o)
    __rmul__ = __mul__
    __rsub__ = lambda s, o: s * -1 + o
    maxi = lambda s, o: s.op('MAXIMUM', o)
    def cou(s, l=0.0008): return (s * (0.5 / l) + 0.5).op('ADD', 0, clamp=True)
    def gauss(s, l): return ((s * s) * (-1 / (l * l))).op('EXPONENT')


class Mat:
    def __init__(s, nom, rug=.6):
        s.m = bpy.data.materials.new(nom)
        if hasattr(s.m, 'use_nodes'): s.m.use_nodes = True
        s.a = s.m.node_tree; s.a.nodes.clear()
        s.p = s.a.nodes.new('ShaderNodeBsdfPrincipled'); o = s.a.nodes.new('ShaderNodeOutputMaterial'); s.a.links.new(s.p.outputs[0], o.inputs[0]); s.p.inputs['Roughness'].default_value = rug
    def att(s, nom, sortie='Fac'):
        n = s.a.nodes.new('ShaderNodeAttribute'); n.attribute_name = nom; return N(s.a, n.outputs[sortie])
    def sep(s, v):
        n = s.a.nodes.new('ShaderNodeSeparateXYZ'); s.a.links.new(v.so, n.inputs[0]); return [N(s.a, x) for x in n.outputs]
    def comb(s, *x):
        n = s.a.nodes.new('ShaderNodeCombineXYZ')
        for i, y in enumerate(x):
            if isinstance(y, N): s.a.links.new(y.so, n.inputs[i])
            else: n.inputs[i].default_value = y
        return N(s.a, n.outputs[0])
    def bruit(s, v, e, d=2, r=.5):
        k = s.a.nodes.new('ShaderNodeMapping'); s.a.links.new(v.so, k.inputs[0]); k.inputs['Scale'].default_value = e
        n = s.a.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1; n.inputs['Detail'].default_value = d; n.inputs['Roughness'].default_value = r; s.a.links.new(k.outputs[0], n.inputs['Vector']); return N(s.a, n.outputs[0])
    def tex(s, im, uv, ext='CLIP'):
        n = s.a.nodes.new('ShaderNodeTexImage'); n.image = im; n.extension = ext; s.a.links.new(uv.so, n.inputs[0]); return n
    def mix(s, a, b, k):
        n = s.a.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'
        for i, x in ((n.inputs[6], a), (n.inputs[7], b), (n.inputs[0], k)):
            if isinstance(x, N): s.a.links.new(x.so, i)
            else: i.default_value = (*x, 1) if isinstance(x, (list, tuple)) else x
        return N(s.a, n.outputs[2])
    def fois(s, c, f): return s.mix([0, 0, 0], c, f)
    def met(s, nom, x):
        if isinstance(x, N): s.a.links.new(x.so, s.p.inputs[nom])
        else: s.p.inputs[nom].default_value = (*x, 1) if isinstance(x, (list, tuple)) else x
    def relief(s, h, dist, force=1.0):
        n = s.a.nodes.new('ShaderNodeBump'); n.inputs['Distance'].default_value = dist; n.inputs['Strength'].default_value = force; s.a.links.new(h.so, n.inputs['Height']); s.a.links.new(n.outputs[0], s.p.inputs['Normal'])


def maille(d):
    P = arr(d['pos']).reshape(-1, 3).astype(float) @ B.T; I = arr(d['idx'], 'u4').reshape(-1, 3)
    me = bpy.data.meshes.new(d['nom']); me.from_pydata(P, [], I); me.polygons.foreach_set('use_smooth', np.ones(len(I), bool)); me.update()
    o = bpy.data.objects.new(d['nom'], me); bpy.context.scene.collection.objects.link(o); return o, P


def attribut(o, nom, x, vec=False):
    a = o.data.attributes.new(nom, 'FLOAT_VECTOR' if vec else 'FLOAT', 'POINT'); a.data.foreach_set('vector' if vec else 'value', np.ascontiguousarray(x, 'f4').ravel())


objets, lies = {}, []
peau = COUL['peau']


def peau_mat(m, c):
    m.met('Base Color', c); m.met('Subsurface Weight', .22); m.p.inputs['Subsurface Radius'].default_value = (1, .35, .2); m.met('Subsurface Scale', .02); m.met('Specular IOR Level', .42)


for d in D['mailles']:
    o, P = maille(d); objets[d['nom']] = o; lies.append((o, d['tete'])); c, mt = d['mat']['c'], d['mat']
    if d['nom'] == 'corps':
        Z, L, br = arr(d['a_zone']).reshape(-1, 4), arr(d['a_loc']).reshape(-1, 4), arr(d['a_bras'])
        for i, k in enumerate('xyzw'): attribut(o, 'z' + k, Z[:, i])
        attribut(o, 'zb', br); attribut(o, 'plis', L[:, 3]); attribut(o, 'loc', L[:, :3], True); attribut(o, 'bas', P[:, 2] - D.get('ourlet', D['pose']['hanche'][1] - .035)); attribut(o, 'axe', arr(d['a_axe'] if 'a_axe' in d else d['a_loc']).reshape(len(P), -1)[:, :3], True)
        # là où deux membres se rejoignent, le repère du tissu saute : on y efface le relief pour ne pas dessiner de fausse couture
        E = np.empty(len(o.data.edges) * 2, 'i4'); o.data.edges.foreach_get('vertices', E); E = E.reshape(-1, 2)
        saut = np.linalg.norm(L[E[:, 0], :3] - L[E[:, 1], :3], axis=1) > .03; rac = np.zeros(len(P)); rac[E[saut].ravel()] = 1
        for _ in range(3): rac2 = rac.copy(); np.maximum.at(rac2, E[:, 0], rac[E[:, 1]] * .999); np.maximum.at(rac2, E[:, 1], rac[E[:, 0]] * .999); rac = rac2
        nb = np.bincount(E.ravel(), minlength=len(P))
        for _ in range(6): rac = (np.bincount(E[:, 0], rac[E[:, 1]], len(P)) + np.bincount(E[:, 1], rac[E[:, 0]], len(P)) + rac) / (nb + 1)
        attribut(o, 'uni', np.clip(1 - rac * 1.4, 0, 1)); attribut(o, 'manche', np.abs(P[:, 0]) > .3); attribut(o, 'jambe', P[:, 2] < .4); attribut(o, 'col', np.clip((P[:, 2] - 1.24) / .03, 0, 1) * np.clip((.23 - np.abs(P[:, 0])) / .03, 0, 1))
        N0 = np.empty(len(P) * 3); o.data.vertices.foreach_get('normal', N0); N0 = N0.reshape(-1, 3)
        yf = 1e3 * np.ones(len(P))
        for i, (t, pr) in enumerate((((.5, .6), .4), ((.115, .086), .2), ((.125, .094), .13), ((.125, .094), .13))):
            mo = D['motifs'][i]; t, pr = mo.get('t', t), mo.get('pr', pr); M = {k: v3(mo[k]) for k in 'orhf'}; q = P - M['o']
            ok = np.clip((N0 @ M['f'] - .1) / .2, 0, 1) * (np.abs(q @ M['f']) < pr)
            attribut(o, f'uv{i}', np.stack([(q @ M['r']) / t[0] + .5, (q @ M['h']) / t[1] + .5, ok], 1), True)
            if i > 1: q2 = np.hypot(q[:, 0], q[:, 1]); yf = np.where(q2 < np.abs(yf), q2, yf)
        attribut(o, 'semelle', P[:, 2] - (v3(D['motifs'][2]['o'])[2] - .051))
        m = Mat('corps'); zx, zy, zz, zw, zb = (m.att('z' + k) for k in 'xyzwb'); loc = m.att('loc', 'Vector'); bas, sy = m.att('bas'), m.att('semelle'); lx, ly, lz = m.sep(m.att('axe', 'Vector'))
        hm, pm, ch, cv = zx.cou(), zy.cou(), zz.cou(), 1 - zb.cou()
        col = m.mix(peau, COUL['tshirt'], zw.cou() * (1 - hm) * (1 - pm))
        fil = m.bruit(loc, (420, 620, 420), 1); chine = m.bruit(loc, (300, 170, 300), 2); fin = m.bruit(loc, (900, 900, 900), 0); uni = m.att('uni'); fil = fil * uni + .5 * (1 - uni); chine = chine * uni + .5 * (1 - uni)
        col = m.mix(col, m.fois(COUL['sweat'], fil * .25 + .86), hm)
        col = m.mix(col, m.fois(COUL['jogging'], chine * 1.1 + .42), pm)
        cm = hm * (1 - pm) * (1 - cv) * (.075 - zx).cou(); ct = hm * (1 - pm) * cv * (.05 - bas).cou() * (1 - ch); cc = pm * (1 - ch) * (zz + .05).cou()
        ang = lz.op('ARCTAN2', lx); cote = (ang * 46).op('SINE') * (cm + cc) + (ang * 110).op('SINE') * ct; cote = cote * uni
        cout = hm * (1 - pm) * (1 - cv) * (zx - .076).gauss(.0022) * m.att('manche') + hm * cv * (1 - pm) * (bas - .051).gauss(.0022) + pm * (1 - ch) * (zz + .051).gauss(.0022) * m.att('jambe') + hm * (1 - pm) * zw.gauss(.004) * m.att('col')
        if TEE:  # simples ourlets piqués : manches, col et bas
            cm, ct = cm * 0, ct * 0; cote = (ang * 46).op('SINE') * cc * uni
            cout = hm * (1 - pm) * (zx - .02).gauss(.0016) + hm * cv * (1 - pm) * (bas - .022).gauss(.0016) + pm * (1 - ch) * (zz + .051).gauss(.0022) * m.att('jambe')
        om = 1 - cout * (.3 if TEE else .5)
        for i, (mask, coul) in enumerate(((hm * cv * (1 - pm), 'logoSweat'), (pm * cv * (1 - ch), 'logoJaune'), (ch * (1 - (0 - sy).cou()), 'logoJaune'), (ch * (1 - (0 - sy).cou()), 'logoJaune'))):
            if TEE and i < 2:  # logo en couleurs, posé avant la trame du tissu
                uv = m.att(f'uv{i}', 'Vector'); t = m.tex(IM['marque'], uv); k = N(m.a, t.outputs[1]) * (m.sep(uv)[2] - .3).cou(.05) * mask; imp = N(m.a, t.outputs[0])
                col = m.mix(col, m.fois(imp, fil * .25 + .86), k); poche = k * 0; continue
            if TEE: mask = mask * 0; logos = mask; continue
            uv = m.att(f'uv{i}', 'Vector'); ok = m.sep(uv)[2]; t = m.tex(IM['devant' if i == 0 else 'logo'], uv); s = m.a.nodes.new('ShaderNodeSeparateColor'); m.a.links.new(t.outputs[0], s.inputs[0]); r, g = N(m.a, s.outputs[0]), N(m.a, s.outputs[1])
            if i < 2: col = m.mix(col, COUL[coul], r * ok * mask)
            else: logos = r * ok * mask if i == 2 else logos.maxi(r * ok * mask)
            if i == 0: poche = g * ok * mask; om = om * (1 - poche * .45)
        sem = (0 - sy).cou(); col = m.mix(col, COUL['basket'], ch); col = m.mix(col, COUL['logoJaune'], logos); col = m.mix(col, COUL['semelle'], sem * ch); om = om * (1 - ch * (sy - .001).gauss(.003) * .5) * (1 - ch * (zz - .003).gauss(.003) * .4)
        m.met('Base Color', m.fois(col, om)); tis = hm.maxi(pm) * (1 - ch)
        m.met('Roughness', .5 + tis * .4 - ch * .08); m.met('Sheen Weight', tis * .35); m.met('Sheen Roughness', .45); m.met('Specular IOR Level', .4 - tis * .15); m.met('Subsurface Weight', (1 - hm.maxi(pm).maxi(ch)) * .22); m.p.inputs['Subsurface Radius'].default_value = (1, .35, .2); m.met('Subsurface Scale', .02)
        w = m.att('plis'); pli = m.bruit(loc, (9, 26, 9), 3, .45) * w * .009 * uni
        m.relief(tis * (pli * (1 - (cm + ct + cc) * .8) + fil * .0012 + fin * uni * .0005 + cote * .0011) - cout * .002 - (poche * .0015), 1.0)
    elif d['nom'] == 'tete':
        attribut(o, 'dir', arr(d['a_dir']).reshape(-1, 3), True); uv = arr(d['a_uv']).reshape(-1, 2); attribut(o, 'uvv', np.c_[uv, np.zeros(len(uv))], True)
        # peau peinte en longitude/latitude : joues, nez, dégradé des tempes
        W, H = 4096, 2048; la, lb = np.meshgrid((np.arange(W) + .5) / W * 2 * np.pi - np.pi, (np.arange(H) + .5) / H * np.pi - np.pi / 2); ca = np.abs(la); ga = lambda x, s: np.exp(-(x / s) ** 2); ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
        k = (.42 * ga(ca - .42, .24) * ga(lb + .2, .17) + .34 * ga(la, .12) * ga(lb + .19, .09) + .2 * ga(la, .5) * ga(lb + .85, .25))[..., None]; pc = np.array(peau) * (1 - k + k * np.array([1.08, .74, .66])); pc *= 1 - .1 * (ga(ca - .3, .2) * ga(lb + .02, .12))[..., None]
        te = ss(1.02, 1.08, ca + .1 * ss(.5, .25, lb)); bs = -.22 - .2 * ss(1.7, 2.5, ca); al = np.random.default_rng(3).random((H // 3 + 1, W // 3 + 1)).repeat(3, 0).repeat(3, 1)[:H, :W]
        fa = te * ss(0, 1, (lb - bs) / (.5 - bs)) * (.8 + .4 * al); fa = np.clip(np.maximum(fa, ss(.5, .66, lb)), 0, .96)[..., None]; pc = pc * (1 - fa) + np.array(COUL['cheveux']) * .8 * fa
        im = bpy.data.images.new('peau', W, H, float_buffer=False); im.colorspace_settings.name = 'sRGB'; sr = np.where(pc <= .0031308, pc * 12.92, 1.055 * np.maximum(pc, 1e-9) ** (1 / 2.4) - .055); im.pixels.foreach_set(np.concatenate([sr, np.ones((H, W, 1))], 2).astype('f4').ravel()); im.pack()
        m = Mat('tete', .5); x, y, z = m.sep(m.att('dir', 'Vector')); ln = (x * x + y * y + z * z).op('SQRT'); u = x.op('ARCTAN2', z) * (1 / (2 * np.pi)) + .5; v = (y.op('DIVIDE', ln)).op('ARCSINE') * (1 / np.pi) + .5
        t = m.tex(im, m.comb(u, v, 0), 'EXTEND'); vis = m.tex(IM['visage-neutre-0o'], m.att('uvv', 'Vector')); vis.name = 'visage'; peau_mat(m, m.mix(N(m.a, t.outputs[0]), N(m.a, vis.outputs[0]), N(m.a, vis.outputs[1]) * z.cou(.01)))
        pore = m.bruit(m.att('dir', 'Vector'), (240, 240, 240), 2); m.relief(pore, .0006, .5)
    else:
        if 'a_col' in d: attribut(o, 'teinte', arr(d['a_col']).reshape(-1, 3), True)
        cle = 'cheveux' if 'a_col' in d else 'm-' + '-'.join(f'{x:.3f}' for x in c + [mt['r'], mt['m'], mt['o']])
        if cle not in bpy.data.materials:
            m = Mat(cle, mt['r'])
            if cle == 'cheveux': m.met('Base Color', m.att('teinte', 'Vector')); m.met('Roughness', .42); m.met('Specular IOR Level', .5); m.met('Sheen Weight', .15)
            elif mt['o'] < 1: m.met('Transmission Weight', 1.0); m.met('Roughness', 0.0); m.met('IOR', 1.0); m.met('Alpha', .12)
            elif mt['r'] == .55: peau_mat(m, c)
            else: m.met('Base Color', c); m.met('Metallic', mt['m'])
        o.data.materials.append(bpy.data.materials[cle]); continue
    o.data.materials.append(m.m)

# ---- squelette
OS, po = {}, D['pose']; hy, by, ty = po['hanche'][1], po['buste'][1], po['tete'][1]
def osx(nom, a, b, pere): OS[nom] = (v3(a), v3(b), pere)
osx('bassin', [0, hy - .03, 0], [0, hy + .13, 0], None); osx('ventre', [0, hy + .13, 0], [0, hy + .33, 0], 'bassin'); osx('buste', [0, hy + .33, 0], [0, by + .03, 0], 'ventre'); osx('cou', [0, by + .03, 0], [0, by + .16, .005], 'buste'); osx('tete', [0, by + .16, .005], [0, ty + .2, .03], 'cou')
for i, (s, sg) in enumerate((('D', -1), ('G', 1))):
    b, j = D['os']['bras'][i], D['os']['jambes'][i * 3:i * 3 + 3]
    m, f = np.array(b['bas'][1]), np.array(b['bas'][1]) + (np.array(b['bas'][1]) - np.array(b['bas'][0])) / np.linalg.norm(np.array(b['bas'][1]) - np.array(b['bas'][0])) * .11
    osx('epaule' + s, [sg * .04, by - .02, 0], b['haut'][0], 'buste'); osx('bras' + s, *b['haut'], 'epaule' + s); osx('avant' + s, *b['bas'], 'bras' + s); osx('main' + s, m, f, 'avant' + s)
    for k in range(5):
        osx(f'doigt{k}a{s}', *b['doigts'][k * 2], 'main' + s); osx(f'doigt{k}b{s}', *b['doigts'][k * 2 + 1], f'doigt{k}a{s}')
    ch = np.array(j[1][1]); osx('cuisse' + s, *j[0], 'bassin'); osx('mollet' + s, j[1][0], ch, 'cuisse' + s); osx('pied' + s, ch, j[2][1], 'mollet' + s)
ar = bpy.data.armatures.new('squelette'); A = bpy.data.objects.new('squelette', ar); bpy.context.scene.collection.objects.link(A); bpy.context.view_layer.objects.active = A; bpy.ops.object.mode_set(mode='EDIT')
for n, (a, b, p) in OS.items():
    e = ar.edit_bones.new(n); e.head, e.tail = a, b; e.parent = ar.edit_bones[p] if p else None
bpy.ops.object.mode_set(mode='OBJECT')
C = objets['corps']; bpy.ops.object.select_all(action='DESELECT'); C.select_set(True); A.select_set(True); bpy.context.view_layer.objects.active = A; bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print('groupes', len(C.vertex_groups), 'sans poids', sum(1 for v in C.data.vertices if not v.groups))
noms = [g.name for g in C.vertex_groups]
# une basket ne se plie pas à la cheville : elle suit le pied d'un seul tenant
zz = np.empty(len(C.data.vertices), 'f4'); C.data.attributes['zz'].data.foreach_get('value', zz)
for v, z in zip(C.data.vertices, zz):
    k = min(1, max(0, (z + .03) / .03))
    if k > 0 and v.co.z < .3:
        pied = 'piedG' if v.co.x > 0 else 'piedD'; w = {noms[g.group]: g.weight * (1 - k) for g in v.groups}; w[pied] = w.get(pied, 0) + k
        for n, x in w.items(): C.vertex_groups[n].add([v.index], x, 'REPLACE')
cordons = []
for o, tete in lies:
    if o is C: continue
    if tete:
        g = o.vertex_groups.new(name='tete'); g.add(range(len(o.data.vertices)), 1, 'REPLACE'); o.parent = A; o.modifiers.new('squelette', 'ARMATURE').object = A
    else: cordons.append(o)
for m in C.modifiers: m.use_deform_preserve_volume = True
cs = C.modifiers.new('lissage', 'CORRECTIVE_SMOOTH'); cs.iterations = 8; cs.factor = .5; cs.smooth_type = 'LENGTH_WEIGHTED'
# cordons et lacets : poids du tissu voisin, puis toujours tenus au-dessus de lui
from mathutils.kdtree import KDTree
kd = KDTree(len(C.data.vertices)); [kd.insert(v.co, v.index) for v in C.data.vertices]; kd.balance()
for o in cordons:
    for v in o.data.vertices:
        for g in C.data.vertices[kd.find(v.co)[1]].groups:
            if g.weight > .001: (o.vertex_groups.get(noms[g.group]) or o.vertex_groups.new(name=noms[g.group])).add([v.index], g.weight, 'REPLACE')
    o.parent = A; m = o.modifiers.new('squelette', 'ARMATURE'); m.object = A; m.use_deform_preserve_volume = True
    m = o.modifiers.new('dessus', 'SHRINKWRAP'); m.target = C; m.wrap_method = 'NEAREST_SURFACEPOINT'; m.wrap_mode = 'OUTSIDE'; m.offset = .0035
G0 = D.get('gabarit', {}); A['r_torse'], A['r_tete'] = G0.get('torse', .285), G0.get('tete', .37)
A['centre_tete'] = list(v3(po['tete']))
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(dest), compress=True)
