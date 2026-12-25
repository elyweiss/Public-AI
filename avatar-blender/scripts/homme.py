"""Avatar réaliste : expressions du visage et vêtements simulés (vrais plis de tissu)."""
import json, os, time
import numpy as np
import bpy

AVANT = 46  # images de préparation : de la pose de repos à la première image, puis le tissu se pose


def animer_visage(NB, FPS, expr, bouche, cl):
    v = {k: np.zeros(NB) for k in ('cligne', 'sourire', 'ravi', 'ouvre', 'sourcils')}
    for i in range(NB):
        s = i / FPS; e = [x[1] for x in expr if x[0] <= s][-1]
        v['sourire'][i] = {'content': .55, 'ravi': 0}.get(e, .08); v['ravi'][i] = .85 if e == 'ravi' else 0
        for d, f in bouche:
            if d <= s < f: v['ouvre'][i] = .12 + .38 * abs(np.sin(s * 9.3) * np.sin(s * 5.1 + 1))
    n = np.hanning(15)[1:-1]; n /= n.sum()
    for k in ('sourire', 'ravi'): v[k] = np.convolve(np.pad(v[k], 6, 'edge'), n, 'valid')
    v['sourcils'] = .15 * v['ravi']; v['cligne'] = np.asarray(cl) / 2 * (1 - .4 * v['ravi'])
    for o in bpy.data.objects:
        if o.type != 'MESH' or not o.data.shape_keys: continue
        for k, x in v.items():
            b = o.data.shape_keys.key_blocks.get(k)
            if not b: continue
            for i in range(NB):
                if 0 < i < NB - 1 and x[i] == x[i - 1] == x[i + 1]: continue
                b.value = float(x[i]); b.keyframe_insert('value', frame=i)


def simuler(sc, A, NB, habits):
    """Pose de repos -> première image -> toute la scène, avec les vêtements en tissu Blender."""
    lay = A.animation_data.action; n0 = -AVANT
    from bpy_extras import anim_utils
    cb = anim_utils.action_get_channelbag_for_slot(lay, A.animation_data.action_slot)
    for f in cb.fcurves:
        nom = f.data_path.split('"')[1]; v0 = f.evaluate(0)
        repos = (1.0 if f.array_index == 0 else 0.0) if 'quaternion' in f.data_path else (v0 if nom == 'bassin' else 0.0)
        for t, v in ((n0, repos), (n0 + 3, repos), (-14, v0)):
            k = f.keyframe_points.insert(t, v, options={'FAST'}); k.interpolation = 'LINEAR'
        f.update()
    from tissu import Tissu
    C = bpy.data.objects['collision']; t = time.time(); R = {o.name: [] for o in habits}
    masque = [(m, m.show_viewport) for o in bpy.data.objects if o not in habits and o is not C for m in o.modifiers]
    for m, _ in masque: m.show_viewport = False
    cache = [(o, o.hide_viewport) for o in bpy.data.objects if o.type in ('CURVES', 'CURVE') or o.name in ('corps', 'baskets', 'cils', 'dents', 'yeux', 'studio')]
    for o, _ in cache: o.hide_viewport = True

    def lire(o, dg, normales=False):
        e = o.evaluated_get(dg).data; X = np.empty(len(e.vertices) * 3, 'f4'); e.vertices.foreach_get('co', X)
        if not normales: return X.reshape(-1, 3)
        N = np.empty_like(X); e.vertices.foreach_get('normal', N); return X.reshape(-1, 3), N.reshape(-1, 3)

    T = {}
    for o in habits:
        me = o.data; V = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', V); F = np.array([list(p.vertices) + [-1] * (4 - len(p.vertices)) for p in me.polygons])
        q = {k: np.empty(len(me.vertices), 'f4') for k in ('laisse', 'epais')}
        for k in q: me.attributes[k].data.foreach_get('value', q[k])
        T[o.name] = Tissu(V.reshape(-1, 3), F, q['laisse'], q['epais'], **json.loads(o['tissu']))
    avant = None
    for i in range(n0, NB):
        sc.frame_set(i); dg = bpy.context.evaluated_depsgraph_get(); c, n = lire(C, dg, True); S = {o.name: lire(o, dg) for o in habits}
        if avant is None: avant = (c, n, S)
        for k in S:
            x = T[k].image(avant[2][k], S[k], avant[0], c, avant[1], n, 1 / 30)
            if i >= 0: R[k].append(x.copy())
        avant = (c, n, S)
        if i % 60 == 0: print(f'tissu {i}/{NB} : {time.time() - t:.0f} s', flush=True)
    for m, x in masque: m.show_viewport = x
    for o, x in cache: o.hide_viewport = x
    return {k: np.array(v) for k, v in R.items()}


def habiller(sc, A, NB, dossier):
    habits = [o for o in bpy.data.objects if 'tissu' in o]
    f = os.path.join(dossier, 'tissu.npz') if dossier else None
    if f and os.path.exists(f): R = dict(np.load(f))
    else:
        R = simuler(sc, A, NB, habits)
        if f: os.makedirs(dossier, exist_ok=True); np.savez_compressed(f, **{k: v for k, v in R.items()})
    # le tissu devient une suite de formes, relue image par image (et entre deux images pour le flou)
    for o in habits:
        X = R[o.name]; n = X.shape[1]
        for m in list(o.modifiers): o.modifiers.remove(m)
        k = np.array([.25, .5, .25]); X = np.concatenate([X[:1], X, X[-1:]]); X = X[:-2] * k[0] + X[1:-1] * k[1] + X[2:] * k[2]
        d = bpy.app.tempdir + o.name + '.pc2'
        with open(d, 'wb') as h:
            h.write(b'POINTCACHE2\0'); np.array([1, n], '<i4').tofile(h); np.array([0, 1], '<f4').tofile(h); np.array([len(X)], '<i4').tofile(h); X.astype('<f4').tofile(h)
        m = o.modifiers.new('plis', 'MESH_CACHE'); m.cache_format = 'PC2'; m.filepath = d; m.frame_start = 0; m.interpolation = 'LINEAR'
        l = o.modifiers.new('adoucir', 'SMOOTH'); l.factor = .5; l.iterations = 3
        s = o.modifiers.new('lisse', 'SUBSURF'); s.levels = s.render_levels = 1
        e = o.modifiers.new('epaisseur', 'SOLIDIFY'); e.thickness = .0016; e.offset = 1
