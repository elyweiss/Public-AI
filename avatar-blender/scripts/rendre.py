"""Anime l'avatar dans Blender et calcule les images avec Cycles.

    python rendre.py <dossier privé> <scene.json> <sortie> [--partie i n] [--images 10,50] [--echelle 50] [--rayons 16] [--blend fichier] [--tissu dossier] [--tissu-seul]
"""
import argparse, json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Matrix, Vector
import mouvement as mv

a = argparse.ArgumentParser()
a.add_argument('prive'); a.add_argument('scene'); a.add_argument('sortie')
a.add_argument('--partie', nargs=2, type=int, default=(0, 1)); a.add_argument('--images'); a.add_argument('--echelle', type=int, default=100)
a.add_argument('--rayons', type=int); a.add_argument('--blend'); a.add_argument('--mesure', action='store_true')
a.add_argument('--tissu', help='dossier des plis simulés : lus s\'ils existent, calculés sinon'); a.add_argument('--tissu-seul', action='store_true')
a = a.parse_args()
S = json.load(open(a.scene)); FPS = 30
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(os.path.join(a.prive, 'modele', S.get('avatar', 'avatar') + '.blend')))
sc = bpy.context.scene; A = bpy.data.objects['squelette']; os_ = A.data.bones; REEL = bool(A.get('realiste'))  # homme réaliste : visage en clés de forme, vêtements simulés

# ---- mouvement
T = {b.name: np.array(b.head_local) for b in os_}
sq = {'tete_os': T, 'dir': {b.name: np.array((b.tail_local - b.head_local).normalized()) for b in os_}, 'longueur': {}, 'cheville': T['piedG'][2], 'ecart_pieds': A.get('ecart_pieds', .03), 'centre_tete': np.array(A['centre_tete']), 'r_torse': A.get('r_torse', .285), 'r_tete': A.get('r_tete', .37), 'epaule': A.get('epaule', .65), 'tombant': A.get('tombant', 0)}
for o, f in (('cuisse', 'mollet'), ('mollet', 'pied'), ('bras', 'avant'), ('avant', 'main')): sq['longueur'][o] = float(np.linalg.norm(T[f + 'G'] - T[o + 'G']))
cap = mv.enchainer(S['plans'], os.path.join(a.prive, 'mouvements'), sq, FPS)
P, R = mv.poser(cap, sq); NB = cap.n


def suivi(cles, n=NB):
    """cles : [[seconde, valeur], ...] -> valeur par image, en douceur."""
    t = np.arange(n) / FPS; x = [k[0] for k in cles]; v = np.array([k[1] for k in cles], float); out = np.empty((n,) + v.shape[1:])
    for i, s in enumerate(t):
        j = max(0, min(len(x) - 2, np.searchsorted(x, s, 'right') - 1)) if len(x) > 1 else 0
        k = mv.lisse((s - x[j]) / max(1e-6, x[j + 1] - x[j])) if len(x) > 1 else 0
        out[i] = v[j] + (v[min(j + 1, len(v) - 1)] - v[j]) * k
    return out


# ---- doigts : pliure de chaque doigt (index, majeur, annulaire, auriculaire, pouce), en plus du repos
MAINS = {'repos': [.22, .28, .34, .4, .15], 'ouverte': [-.12, -.1, -.1, -.12, -.25], 'poing': [1.35, 1.4, 1.4, 1.35, .7], 'pointe': [-.05, 1.35, 1.4, 1.4, .7], 'pouce': [1.35, 1.4, 1.4, 1.35, -.45]}
LOC = {b.name: (b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local.copy()) for b in os_}
M = {}
for b in os_:
    if b.name.startswith('doigt'): continue
    r0 = np.array(b.matrix_local.to_3x3()); m = np.tile(np.eye(4), (NB, 1, 1)); m[:, :3, :3] = R[b.name] @ r0; m[:, :3, 3] = P[b.name]; M[b.name] = m
act = bpy.data.actions.new('capture'); A.animation_data_create(); A.animation_data.action = act


def cles(chemin, i, v):
    A.pose.bones  # courbes posées en bloc : beaucoup plus rapide que keyframe_insert
    f = act.fcurve_ensure_for_datablock(A, chemin, index=i); f.keyframe_points.add(NB); co = np.empty(NB * 2); co[::2] = np.arange(NB); co[1::2] = v; f.keyframe_points.foreach_set('co', co); f.update()


def poser_quat(nom, q):
    for i in range(1, NB):
        if q[i] @ q[i - 1] < 0: q[i] = -q[i]
    A.pose.bones[nom].rotation_mode = 'QUATERNION'
    for k in range(4): cles(f'pose.bones["{nom}"].rotation_quaternion', k, q[:, k])


for b in os_:
    n = b.name
    if n in M:
        base = np.linalg.inv(np.array(LOC[n])) @ (np.linalg.inv(M[b.parent.name]) @ M[n] if b.parent else M[n])
        poser_quat(n, np.array([Matrix(x).to_quaternion() for x in base]))
        A.pose.bones[n].bone.use_connect if False else None
        for k in range(3): cles(f'pose.bones["{n}"].location', k, base[:, k, 3])
for s, sg in (('G', 1), ('D', -1)):
    v = suivi([[t, MAINS[m]] for t, m in S.get('mains', {}).get(s, [[0, 'repos']])])
    d = lambda n: np.array(os_[n].tail_local - os_[n].head_local)
    travers = np.array(os_['doigt0a' + s].head_local - os_['doigt3a' + s].head_local)
    for k in range(5):
        for q, f in (('a', .85), ('b', 1.0), ('c', .7)):
            n = f'doigt{k}{q}{s}'
            if n not in os_: continue
            ax = travers if k < 4 else np.cross(d('main' + s), travers) * sg
            if k < 4:
                paume = np.cross(travers, d('main' + s)) * sg; paume = paume if paume[2] < 0 else -paume; ax = np.cross(d(n), paume)
            else:
                ax = np.cross(d(n), -travers)
            loc = np.array(os_[n].matrix_local.to_3x3()).T @ mv.nor(ax); an = v[:, k] * f
            poser_quat(n, np.c_[np.cos(an / 2), np.sin(an / 2)[:, None] * loc])

# ---- visage : expression, bouche, clignements
rng = np.random.default_rng(S.get('graine', 4)); expr = S.get('visage', [[0, 'neutre']]); bouche = S.get('bouche', [])
cl = np.zeros(NB); t = 1.1
while t < NB / FPS:
    i = int(t * FPS)
    for j, x in enumerate((1, 2, 2, 1)):
        if i + j < NB: cl[i + j] = x
    t += rng.uniform(2.0, 4.2)


def visage(i):
    s = i / FPS; e = [x[1] for x in expr if x[0] <= s][-1]
    if e == 'ravi': return 'visage-ravi-0o'
    b = 0
    for d, f in bouche:
        if d <= s < f: b = [1, 3, 2, 0, 2, 3, 1, 2, 0][int((s - d) * 11) % 9]
    return f'visage-{e}-{b}{"omf"[int(cl[i])]}'


def lin(h): return [(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[k:k + 2], 16) / 255 for k in (1, 3, 5))]


# ---- décor : studio à fond courbe, trois grandes lumières
D = S.get('decor', {}); fond = lin(D.get('fond', '#f2a40c'))
prof = [(-9, 0)] + [(2.2 + 2.2 * math.sin(x), 2.2 - 2.2 * math.cos(x)) for x in np.linspace(0, math.pi / 2, 24)] + [(4.4, 12)]
me = bpy.data.meshes.new('studio'); me.from_pydata([(x, y, z) for x in (-14, 14) for y, z in prof], [], [(i, i + 1, i + 1 + len(prof), i + len(prof)) for i in range(len(prof) - 1)]); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); st = bpy.data.objects.new('studio', me); sc.collection.objects.link(st)
m = bpy.data.materials.new('studio'); pr = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); pr.inputs['Base Color'].default_value = (*fond, 1); pr.inputs['Roughness'].default_value = .55; pr.inputs['Specular IOR Level'].default_value = .25; me.materials.append(m)


def aire(nom, pos, vers, l, w, coul):
    d = bpy.data.lights.new(nom, 'AREA'); d.shape = 'RECTANGLE'; d.size, d.size_y = l; d.energy = w; d.color = coul; o = bpy.data.objects.new(nom, d); o.location = pos; o.rotation_euler = (Vector(vers) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o); return o


K = D.get('lumiere', 1.0); U = 1 - .65 * D.get('relief', 0)  # relief : moins de lumière douce, muscles et plis plus marqués
aire('cle', (-2.6, -3.2, 3.6), (0, 0, 1.1), (1.7, 1.7), 330 * K, (1, .93, .84)); aire('contre', (2.4, 2.0, 3.2), (0, 0, 1.3), (1.0, 2.0), 260 * K, (1, .95, .88)); aire('face', (3.4, -3.6, 1.8), (0, 0, 1.0), (2.6, 2.6), 90 * K * U, (.86, .92, 1)); aire('fond', (0, -.5, 6.5), (0, 3.4, 1.5), (6, 3), 420 * K, (1, .97, .92))
w = bpy.data.worlds.new('monde'); sc.world = w; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (1, .93, .85, 1); bg.inputs[1].default_value = .32 * K * U

# ---- caméra : [seconde, [x, y, z], [vise x, y, z], focale mm]
c = bpy.data.cameras.new('camera'); cam = bpy.data.objects.new('camera', c); sc.collection.objects.link(cam); sc.camera = cam; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36
ck = S['camera']; cp, cv, cf = suivi([[k[0], k[1]] for k in ck]), suivi([[k[0], k[2]] for k in ck]), suivi([[k[0], [k[3]]] for k in ck])[:, 0]
c.dof.use_dof = True; c.dof.aperture_fstop = D.get('ouverture', 2.8)
cam.rotation_mode = 'QUATERNION'
for i in range(NB):
    cam.location = cp[i]; cam.rotation_quaternion = (Vector(cv[i]) - Vector(cp[i])).to_track_quat('-Z', 'Y'); c.lens = cf[i]; c.dof.focus_distance = float(np.linalg.norm(P['tete'][i] + [0, 0, .06 if REEL else .25] - cp[i])) - (.11 if REEL else .2)
    cam.keyframe_insert('location', frame=i); cam.keyframe_insert('rotation_quaternion', frame=i); c.keyframe_insert('lens', frame=i); c.dof.keyframe_insert('focus_distance', frame=i)

# ---- rendu
W, H = S.get('format', [1080, 1920]); r = sc.render; r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = W, H, a.echelle, FPS; sc.frame_start, sc.frame_end = 0, NB - 1
r.engine = 'CYCLES'; y = sc.cycles; y.device = 'CPU'; y.samples = a.rayons or S.get('rayons', 24); y.use_adaptive_sampling = True; y.adaptive_threshold = .03; y.use_denoising = True; y.denoiser = 'OPENIMAGEDENOISE'
y.max_bounces, y.diffuse_bounces, y.glossy_bounces, y.transmission_bounces, y.transparent_max_bounces = 5, 3, 2, 2, 6; y.caustics_reflective = y.caustics_refractive = False; y.sample_clamp_indirect = 4
r.use_persistent_data = True; r.use_motion_blur = S.get('flou', True); r.motion_blur_shutter = .4
sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = D.get('exposition', -.75)
r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 96
if REEL:
    from homme import animer_visage, habiller
    animer_visage(NB, FPS, expr, bouche, cl)
else: vis = next(x for x in bpy.data.materials['tete'].node_tree.nodes if x.name == 'visage')

if a.mesure:
    # glissement des pieds posés et hauteur des chevilles
    for s in 'GD':
        p = P['pied' + s]; pose = p[:, 2] < sq['cheville'] + .012; v = np.r_[np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1), 0] * FPS * 100
        print(f'pied {s} : posé {pose.mean():.0%}, glisse {np.median(v[pose]):.1f} cm/s (médiane), plus bas {100 * (p[:, 2].min() - sq["cheville"]):.1f} cm')
    print(f'{NB} images, {NB / FPS:.1f} s'); sys.exit()
if REEL:
    habiller(sc, A, min(NB, max(int(x) for x in a.images.split(',')) + 3) if a.images else NB, a.tissu)
if a.tissu_seul: sys.exit()
if a.blend: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend), compress=True)
i, n = a.partie; L = [int(x) for x in a.images.split(',')] if a.images else list(range(NB * i // n, NB * (i + 1) // n))
os.makedirs(a.sortie, exist_ok=True)
for k in L:
    t = time.time(); None if REEL else setattr(vis, 'image', bpy.data.images[visage(k)]); sc.frame_set(k); r.filepath = os.path.abspath(os.path.join(a.sortie, f'{k:05d}.jpg')); bpy.ops.render.render(write_still=True); print(f'image {k} : {time.time() - t:.1f} s', flush=True)
