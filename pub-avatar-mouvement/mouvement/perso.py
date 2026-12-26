"""Assemble l'avatar Yellosco en volume : corps musclé, visage, cheveux noirs, maillot bleu et vert, short noir."""
import os
from pathlib import Path
import numpy as np
from corps import Corps
MODELE = Path(__file__).resolve().parent.parent / "modele"
MPFB = str(MODELE / "mpfb2")
HAB = str(MODELE / "habits")

MORPHES = {
    "macrodetails/caucasian-male-young": 1,
    "macrodetails/universal-male-young-maxmuscle-averageweight": 1,
    "macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions": .7,
    "torso/torso-vshape-incr": .5, "stomach/stomach-tone-incr": .9, "torso/measure-waist-circ-decr": .35, "stomach/stomach-pregnant-decr": .6,
    "chin/chin-width-incr": .35, "chin/chin-bones-incr": .4, "chin/chin-height-incr": .1,
    "head/head-fat-decr": .25, "head/head-rectangular": .25,
    "nose/nose-width2-decr": .3, "nose/nose-point-up": .2, "nose/nose-hump-decr": .2,
    "eyes/l-eye-scale-incr": .45, "eyes/r-eye-scale-incr": .45,
    "mouth/mouth-scale-horiz-incr": .25, "mouth/mouth-angles-up": .3,
    "arms/l-upperarm-muscle-incr": .5, "arms/r-upperarm-muscle-incr": .5, "arms/l-upperarm-shoulder-muscle-incr": .4, "arms/r-upperarm-shoulder-muscle-incr": .4,
    "arms/l-lowerarm-muscle-incr": .4, "arms/r-lowerarm-muscle-incr": .4, "torso/torso-muscle-pectoral-incr": .35,
    "browInnerUp": .5, "eyebrows/eyebrows-trans-down": .3, "mouthSmileLeft": .35, "mouthSmileRight": .35,
}


def composantes(n, faces):
    p = list(range(n))
    def r(a):
        while p[a] != a:
            p[a] = p[p[a]]; a = p[a]
        return a
    for f in faces:
        for b in f[1:]:
            p[r(b)] = r(f[0])
    return np.array([r(a) for a in range(n)])


def garder(h, ok):
    """Ne garde que les faces dont tous les sommets sont acceptés."""
    k = [i for i, f in enumerate(h["f"]) if all(ok[a] for a in f)]
    return compacter({**h, "f": [h["f"][i] for i in k], "ft": [h["ft"][i] for i in k]})


def compacter(h):
    u = sorted({a for f in h["f"] for a in f}); m = {a: i for i, a in enumerate(u)}
    return {**h, "v": h["v"][u], "W": h["W"][u], "f": [[m[a] for a in f] for f in h["f"]]}


def normales(v, faces):
    n = np.zeros_like(v)
    for f in faces:
        q = v[f]; c = np.cross(q[1] - q[0], q[2] - q[0]) if len(f) == 3 else np.cross(q[2] - q[0], q[3] - q[1])
        for a in f:
            n[a] += c
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def construire(morphes=None):
    C = Corps(MPFB, {**MORPHES, **(morphes or {})})
    P = {}
    lire = lambda n: C.habit(f"{HAB}/proxies/{n}.pack")
    suit = lire("outfit_male_casualsuit04")
    comp = composantes(len(suit["v"]), suit["f"])
    haut = np.zeros(len(comp), bool)
    for c in np.unique(comp):
        s = comp == c
        haut[s] = suit["v"][s][:, 1].max() > 3.6
    P["maillot"] = garder(suit, haut)
    P["_bas"] = garder(suit, ~haut)
    peau = dict(v=C.v[:13380], W=C.W[:13380], f=C.f, ft=C.ft, uv=C.uv)
    genou = C.tete[C.i["lowerleg01.L"]][1]
    hanche = C.tete[C.i["upperleg01.L"]][1]
    bas = P.pop("_bas")
    ourlet = genou + .27 * (hanche - genou)
    dessus = bas["v"][:, 1] > ourlet
    touche = np.zeros(len(dessus), bool)
    for f in bas["f"]:
        if dessus[f].any():
            touche[f] = True
    sh = garder(bas, touche)
    sh["v"][:, 1] = np.maximum(sh["v"][:, 1], ourlet)
    n = normales(sh["v"], sh["f"])
    d = np.clip((hanche + .3 - sh["v"][:, 1]) / (hanche + .3 - ourlet), 0, 1)
    n[:, 1] = 0
    sh["v"] = sh["v"] + n * (.03 + .2 * d)[:, None]
    P["short"] = sh
    P["chaussures"] = lire("shoes_shoes01")
    cheville = C.tete[C.i["foot.L"]][1]
    ch = garder(peau, (peau["v"][:, 1] < cheville + 1.05) & (peau["v"][:, 1] > cheville - .5))
    ch["v"] = ch["v"] + .055 * normales(ch["v"], ch["f"])
    P["chaussettes"] = ch
    P["yeux"] = lire("eyes_high-poly")
    P["cils"] = lire("eyelashes_eyelashes02")
    P["sourcils"] = lire("eyebrows_eyebrow%s" % os.environ.get("SOU", "012") + "")
    P["cheveux"] = lire(os.environ.get("CHEV", "hair_culturalibre_hair_02"))
    P["dents"] = lire("teeth_teeth_base")
    cache = suit["cache"] | P["chaussures"]["cache"]
    v = peau["v"]
    ok = np.ones(len(v), bool)
    bras = np.array([C.i[o + c] for o in ("upperarm02.", "lowerarm01.", "lowerarm02.") for c in "LR"])
    manche = C.W[:13380][:, bras].sum(1) > .35
    for a in cache:
        if a < len(v) and manche[a]:
            continue
        if a < len(v) and (v[a, 1] > ourlet + .9 or v[a, 1] < cheville + .5):
            ok[a] = False
    P["peau"] = garder(peau, ok)
    return C, P
