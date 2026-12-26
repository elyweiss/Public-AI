"""Vraies mèches de cheveux : des milliers de brins couchés sur le volume de la coiffure, peignés vers l'arrière et le côté."""
import numpy as np
from scipy.spatial import cKDTree
from perso import normales


def meches(h, C, n=26000, pas=9, graine=3):
    rng = np.random.default_rng(graine)
    v, N = h["v"], normales(h["v"], h["f"])
    tri = np.array([t for f in h["f"] for t in ((f[0], f[1], f[2]), (f[0], f[2], f[-1]))])
    a = np.linalg.norm(np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]), axis=1)
    def tirer(k):
        t = tri[rng.choice(len(tri), k, p=a / a.sum())]
        r = rng.random((k, 2)); s = np.sqrt(r[:, :1]); b = np.hstack([1 - s, s * (1 - r[:, 1:]), s * r[:, 1:]])
        return (v[t] * b[..., None]).sum(1), (N[t] * b[..., None]).sum(1)
    # ne garde que la couche extérieure
    c = C.tete[C.i["head"]] + np.array([0, .75, .2])
    dp, dn = tirer(60000)
    ext = ((dp - c) * dn).sum(1) > 0
    dp, dn = dp[ext], dn[ext]; dn /= np.linalg.norm(dn, axis=1, keepdims=True)
    T = cKDTree(dp)
    p = dp[rng.choice(len(dp), n)]
    haut, avant = p[:, 1].max(), p[:, 2].max()
    oreille = c[1] - .1
    touffe = np.sin(p @ np.array([9., 4, 7])) * .5 + np.sin(p @ np.array([-5., 13, 6])) * .5
    lon = rng.uniform(.22, .5, n)
    sommet = np.clip((p[:, 1] - (haut - .85)) / .6, 0, 1)
    lon *= .45 + .75 * sommet
    pts = [p]
    q = p
    for k in range(1, pas):
        _, i = T.query(q, k=6)
        nn = dn[i].mean(1); nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        s = np.clip((q[:, 1] - (haut - .85)) / .6, 0, 1)[:, None]
        d = s * np.array([-.55, .15, -1.]) + (1 - s) * np.array([0, -1., -.55])
        fr = (np.clip((q[:, 2] - (avant - .75)) / .5, 0, 1) * np.clip((q[:, 1] - (haut - 1.3)) / .4, 0, 1))[:, None]
        d = (1 - fr) * d + fr * np.array([-.9, .75, -.25])
        d = d + (touffe[:, None] * np.array([.35, .1, 0]) + rng.normal(0, .06, (n, 3)))
        d -= (d * nn).sum(1, keepdims=True) * nn
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        t = k / (pas - 1)
        q2 = q + d * (lon / (pas - 1))[:, None]
        _, i = T.query(q2, k=4)
        sur = dp[i].mean(1); nn = dn[i].mean(1)
        lift = .015 + (.05 + .05 * np.abs(touffe) * sommet) * t ** 1.5 * (.4 + .6 * sommet)
        q = q2
        pts.append(q2 - ((q2 - sur) * nn).sum(1, keepdims=True) * nn + nn * lift[:, None])
    return np.stack(pts, 1)


def objet_meches(pts, M, mat, rayon=.00028):
    import bpy
    n, k, _ = pts.shape
    cu = bpy.data.hair_curves.new("meches"); cu.add_curves([k] * n)
    cu.position_data.foreach_set("vector", (pts.reshape(-1, 3) @ M.T).astype(np.float32).ravel())
    r = cu.attributes.get("radius") or cu.attributes.new("radius", "FLOAT", "POINT")
    r.data.foreach_set("value", np.tile(rayon * np.linspace(1, .25, k), n).astype(np.float32))
    cu.materials.append(mat)
    o = bpy.data.objects.new("meches", cu); bpy.context.scene.collection.objects.link(o)
    return o
