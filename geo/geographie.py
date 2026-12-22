"""Données géographiques publiques : formes, villes, routes, sommets.

Sources, téléchargées au lancement et gardées en cache :
  - Natural Earth (domaine public) : pays, États américains, villes, routes ;
  - USGS GNIS (domaine public) : noms de lieux des États-Unis.
"""
from __future__ import annotations

import io
import math
import re
import unicodedata
import urllib.request
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapefile

NE = "https://naturalearth.s3.amazonaws.com/"
GNIS = "https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/DomesticNames/DomesticNames_{}_Text.zip"
FICHIERS = {
    "etats": "10m_cultural/ne_10m_admin_1_states_provinces",
    "pays": "50m_cultural/ne_50m_admin_0_countries",
    "terres": "110m_physical/ne_110m_land",
    "villes": "10m_cultural/ne_10m_populated_places",
    "routes": "10m_cultural/ne_10m_roads",
    "sommets": "10m_physical/ne_10m_geography_regions_elevation_points",
}
RAYON_KM = 6371.0
RAYON_MI = 3958.8
CACHE = Path("cache-geo")

ALIAS_PAYS = {
    "america": "United States of America", "united states": "United States of America", "usa": "United States of America",
    "us": "United States of America", "uk": "United Kingdom", "britain": "United Kingdom", "great britain": "United Kingdom",
    "england": "United Kingdom", "ivory coast": "Ivory Coast", "czech republic": "Czechia", "holland": "Netherlands",
    "south korea": "South Korea", "north korea": "North Korea", "drc": "Democratic Republic of the Congo",
}


def sans_accent(s: str) -> str:
    s = re.sub(r"[ʻʼ‘’'`]", "", s)
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower().strip()


def telecharger(url: str, nom: str) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / nom
    if not p.is_file() or p.stat().st_size == 0:
        tmp = p.with_suffix(".partiel")
        for essai in range(4):
            try:
                with urllib.request.urlopen(url, timeout=120) as r:
                    tmp.write_bytes(r.read())
                break
            except OSError:
                if essai == 3:
                    raise
        tmp.replace(p)
    return p


def lecteur(cle: str) -> shapefile.Reader:
    f = FICHIERS[cle]
    return shapefile.Reader(str(telecharger(NE + f + ".zip", f.split("/")[1] + ".zip")))


# ---------------------------------------------------------------- lieux
@lru_cache(None)
def catalogue() -> dict[str, dict]:
    """Nom normalisé -> lieu (État américain ou pays). Les États passent avant
    les pays du même nom seulement si le script parle des États-Unis (voir regie)."""
    out: dict[str, dict] = {}
    r = lecteur("pays")
    champs = [c[0] for c in r.fields[1:]]
    for i, rec in enumerate(r.iterRecords()):
        d = dict(zip(champs, rec))
        lieu = {"genre": "pays", "nom": d["NAME_LONG"], "admin": d["ADMIN"], "a3": d["ADM0_A3"], "i": i}
        for n in {d["NAME"], d["NAME_LONG"], d["ADMIN"]}:
            out["pays:" + sans_accent(n)] = lieu
    for a, n in ALIAS_PAYS.items():
        if "pays:" + sans_accent(n) in out:
            out["pays:" + a] = out["pays:" + sans_accent(n)]
    r = lecteur("etats")
    champs = [c[0] for c in r.fields[1:]]
    for i, rec in enumerate(r.iterRecords()):
        d = dict(zip(champs, rec))
        if d["iso_a2"] != "US" or d["name"] == "District of Columbia":
            continue
        out["etat:" + sans_accent(d["name"])] = {"genre": "etat", "nom": d["name"], "code": d["postal"], "a3": "USA", "i": i}
    return out


def aire_plan(p: np.ndarray) -> float:
    x, y = p[:, 0], p[:, 1]
    return abs(float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))) / 2


def equivalente(ll: np.ndarray, lon0: float, lat0: float) -> np.ndarray:
    """Projection azimutale équivalente de Lambert, en radians : les surfaces
    restent comparables d'un lieu à l'autre."""
    lon, lat = np.radians(ll[:, 0] - lon0), np.radians(ll[:, 1])
    l0 = math.radians(lat0)
    k = np.sqrt(2 / np.maximum(1e-9, 1 + math.sin(l0) * np.sin(lat) + math.cos(l0) * np.cos(lat) * np.cos(lon)))
    x = k * np.cos(lat) * np.sin(lon)
    y = k * (math.cos(l0) * np.sin(lat) - math.sin(l0) * np.cos(lat) * np.cos(lon))
    return np.column_stack([x, -y])


def albers_usa(ll: np.ndarray) -> np.ndarray:
    """Albers équivalente des 48 États, en radians, centrée sur 96°O 37,8°N."""
    p1, p2 = math.radians(29.5), math.radians(45.5)
    n = (math.sin(p1) + math.sin(p2)) / 2
    c = math.cos(p1) ** 2 + 2 * n * math.sin(p1)
    r = lambda lat: np.sqrt(np.maximum(0, c - 2 * n * np.sin(lat))) / n
    th = n * np.radians(ll[:, 0] + 96)
    rho, rho0 = r(np.radians(ll[:, 1])), float(r(math.radians(37.8)))
    return np.column_stack([rho * np.sin(th), -(rho0 - rho * np.cos(th))])


def simplifier(p: np.ndarray, eps: float) -> np.ndarray:
    """Douglas-Peucker ; renvoie les indices gardés d'un anneau fermé."""
    n = len(p)
    if n < 5:
        return np.arange(n)
    garde = np.zeros(n, bool)
    garde[[0, n // 2, n - 1]] = True
    pile = [(0, n // 2), (n // 2, n - 1)]
    while pile:
        a, b = pile.pop()
        if b <= a + 1:
            continue
        s, e = p[a], p[b]
        v = e - s
        long = float(np.hypot(*v))
        q = p[a + 1:b] - s
        d = np.hypot(q[:, 0], q[:, 1]) if long < 1e-9 else np.abs(v[0] * q[:, 1] - v[1] * q[:, 0]) / long
        m = int(d.argmax())
        if d[m] > eps:
            m += a + 1
            garde[m] = True
            pile += [(a, m), (m, b)]
    return np.flatnonzero(garde)


@lru_cache(None)
def _formes(genre: str):
    return lecteur("etats" if genre == "etat" else "pays")


@lru_cache(None)
def anneaux_bruts(genre: str, i: int) -> list[np.ndarray]:
    sh = _formes(genre).shape(i)
    pts = np.array(sh.points, float)[:, :2]
    parts = list(sh.parts) + [len(pts)]
    out = []
    for a, b in zip(parts, parts[1:]):
        q = pts[a:b]
        # Sens horaire = contour extérieur (convention des shapefiles) ; on ignore les trous.
        if np.dot(q[:-1, 0], q[1:, 1]) - np.dot(q[1:, 0], q[:-1, 1]) < 0:
            out.append(q)
    return out


def _forme_etendue(lieu: dict):
    anneaux = anneaux_bruts(lieu["genre"], lieu["i"])
    # Centre : milieu du plus grand morceau, sur sa propre projection.
    def aire(r):
        m = r.mean(axis=0)
        d = r.copy()
        d[:, 0] = (d[:, 0] - m[0] + 180) % 360 - 180 + m[0]
        return aire_plan(equivalente(d, m[0], m[1]))
    aires = [aire(r) for r in anneaux]
    g = int(np.argmax(aires))
    c = (anneaux[g].min(axis=0) + anneaux[g].max(axis=0)) / 2
    xy = [equivalente(r, *c) for r in anneaux]
    # Les territoires lointains (Guyane, îles isolées...) ne comptent pas dans la forme.
    demi = np.hypot(*(xy[g].max(axis=0) - xy[g].min(axis=0))) / 2
    loin = demi * 2.6 + 0.10
    gardes = [k for k in range(len(anneaux)) if np.hypot(*xy[k].mean(axis=0)) < loin and aires[k] > aires[g] * 2e-5]
    tout = np.vstack([xy[k] for k in gardes])
    m = (tout.min(axis=0) + tout.max(axis=0)) / 2
    return c, m, [(anneaux[k], xy[k] - m, aires[k]) for k in gardes]


@lru_cache(None)
def _forme(genre: str, i: int):
    return _forme_etendue({"genre": genre, "i": i})


def projeter(lieu: dict, ll) -> np.ndarray:
    """Coordonnées d'un point dans le repère propre du lieu."""
    c, m, _ = _forme(lieu["genre"], lieu["i"])
    return equivalente(np.atleast_2d(np.array(ll, float)), *c) - m


def aire_mi2(lieu: dict) -> float:
    return sum(a for _, _, a in _forme(lieu["genre"], lieu["i"])[2]) * RAYON_MI ** 2


def centre(lieu: dict) -> list[float]:
    c = _forme(lieu["genre"], lieu["i"])[0]
    return [float((c[0] + 180) % 360 - 180), float(c[1])]


def forme_json(lieu: dict, ctx=None, eps_part: float = 0.0011) -> dict:
    """Forme simplifiée : ll (globe), xy (repère propre), ctx (carte de contexte)."""
    _, _, formes = _forme(lieu["genre"], lieu["i"])
    tout = np.vstack([xy for _, xy, _ in formes])
    taille = tout.max(axis=0) - tout.min(axis=0)
    eps = float(max(taille)) * eps_part
    rings = []
    for ll, xy, _ in formes:
        k = simplifier(xy, eps)
        if len(k) < 4 or aire_plan(xy[k]) < eps * eps * 6:
            continue
        a = {"ll": np.round(ll[k], 3).tolist(), "xy": np.round(xy[k], 6).tolist()}
        if ctx is not None:
            a["ctx"] = np.round(ctx(ll[k]), 5).tolist()
        rings.append(a)
    return {"nom": lieu["nom"], "w": float(taille[0]), "h": float(taille[1]), "rings": rings}


def dans(anneaux: list[np.ndarray], pts: np.ndarray) -> np.ndarray:
    """Points à l'intérieur d'au moins un anneau (pair-impair, vectorisé)."""
    res = np.zeros(len(pts), bool)
    for r in anneaux:
        lo, hi = r.min(axis=0), r.max(axis=0)
        idx = np.flatnonzero(((pts >= lo) & (pts <= hi)).all(axis=1) & ~res)
        if not len(idx):
            continue
        x, y = pts[idx, 0], pts[idx, 1]
        c = np.zeros(len(idx), bool)
        a, b = r, np.roll(r, -1, axis=0)
        for (x1, y1), (x2, y2) in zip(a, b):
            if y1 == y2:
                continue
            m = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1) + x1)
            c ^= m
        res[idx] |= c
    return res


def _polys(lieu: dict) -> list[np.ndarray]:
    return [np.array(r["xy"]) for r in forme_json(lieu)["rings"]]


def grille_points(lieu: dict, unite_mi2: float) -> list[list[float]]:
    """Un point par `unite_mi2`, sur une trame hexagonale, à l'intérieur du lieu."""
    n = max(1, round(aire_mi2(lieu) / unite_mi2))
    polys = _polys(lieu)
    tout = np.vstack(polys)
    lo, hi = tout.min(axis=0), tout.max(axis=0)
    best = None
    for s in np.arange(1.06, 0.80, -0.01):
        d = math.sqrt(unite_mi2 / RAYON_MI ** 2 * s * 2 / math.sqrt(3))
        h = d * math.sqrt(3) / 2
        for o in (0.0, 0.33, 0.66):
            ys = np.arange(lo[1] + o * h, hi[1], h)
            pts = np.vstack([np.column_stack([np.arange(lo[0] + (d / 2 if j % 2 else 0) + o * d, hi[0], d),
                                              np.full(len(np.arange(lo[0] + (d / 2 if j % 2 else 0) + o * d, hi[0], d)), y)])
                             for j, y in enumerate(ys)] or [np.zeros((0, 2))])
            q = pts[dans(polys, pts)] if len(pts) else pts
            if best is None or abs(len(q) - n) < abs(len(best) - n):
                best = q
            if len(best) == n:
                return np.round(best, 5).tolist()
    return np.round(best, 5).tolist()


# ---------------------------------------------------------------- contenu d'un lieu
@lru_cache(None)
def _toutes_villes() -> list[dict]:
    r = lecteur("villes")
    champs = [c[0] for c in r.fields[1:]]
    return [dict(zip(champs, rec)) for rec in r.iterRecords()]


def villes(lieu: dict) -> list[dict]:
    out = []
    for d in _toutes_villes():
        if d["ADM0_A3"] != lieu["a3"] or (lieu["genre"] == "etat" and d["ADM1NAME"] != lieu["nom"]):
            continue
        out.append({"nom": d["NAME"], "ll": [d["LONGITUDE"], d["LATITUDE"]], "pop": max(0, int(d["POP_MAX"])),
                    "capitale": "capital" in d["FEATURECLA"]})
    return sorted(out, key=lambda v: -v["pop"])


def routes(lieu: dict) -> list[list[list[float]]]:
    """Grandes routes à l'intérieur du lieu, dans son repère propre."""
    r = lecteur("routes")
    champs = [c[0] for c in r.fields[1:]]
    bruts = np.vstack([ll for ll, _, _ in _forme(lieu["genre"], lieu["i"])[2]])
    lo, hi = bruts.min(axis=0), bruts.max(axis=0)
    polys = _polys(lieu)
    out = []
    it, ir, is_ = champs.index("type"), champs.index("scalerank"), champs.index("sov_a3")
    for sr in r.iterShapeRecords(bbox=[lo[0], lo[1], hi[0], hi[1]]):
        if "Ferry" in str(sr.record[it]) or not sr.shape.points or (sr.record[is_] or lieu["a3"]) != lieu["a3"]:
            continue
        pts = np.array(sr.shape.points)[:, :2]
        parts = list(sr.shape.parts) + [len(pts)]
        for a, b in zip(parts, parts[1:]):
            xy = projeter(lieu, pts[a:b])
            ok = dans(polys, xy)
            deb = None
            for k in range(len(xy) + 1):
                v = k < len(xy) and ok[k]
                if v and deb is None:
                    deb = k
                if not v and deb is not None:
                    if k - deb > 1:
                        s = xy[deb:k]
                        out.append((sr.record[ir] or 9, float(np.hypot(*(s[1:] - s[:-1]).T).sum()), s[simplifier(s, 4e-4)] if len(s) > 4 else s))
                    deb = None
    out.sort(key=lambda x: (x[0], -x[1]))
    return [np.round(s, 5).tolist() for _, _, s in out[:260]]


@lru_cache(None)
def reliefs(genre: str, i: int, a3: str, code: str, admin: str) -> dict[str, list[dict]]:
    """Sommets, volcans et cratères nommés : nom normalisé -> positions possibles."""
    out: dict[str, list[dict]] = {}

    def ajouter(nom, lon, lat, alt=None):
        base = sans_accent(nom)
        cles = {base, re.sub(r"^(mount|mt\.?|mont) ", "", base), re.sub(r" (crater|caldera|volcano|peak|mountain)$", "", base)}
        for c in cles:
            if len(c) >= 4:
                out.setdefault(c, []).append({"nom": nom, "ll": [lon, lat], "alt": alt})

    r = lecteur("sommets")
    champs = [c[0] for c in r.fields[1:]]
    for rec in r.iterRecords():
        d = dict(zip(champs, rec))
        if d["name"]:
            for n in {d["name"], d["name_en"] or d["name"], *(d["name_alt"] or "").split("|")}:
                if n:
                    ajouter(n, d["long_x"], d["lat_y"], d["elevation"])
    if genre == "etat":
        z = zipfile.ZipFile(telecharger(GNIS.format(code), f"gnis_{code}.zip"))
        with z.open(next(n for n in z.namelist() if n.endswith(".txt"))) as f:
            for ligne in io.TextIOWrapper(f, encoding="utf-8-sig"):
                c = ligne.rstrip("\n").split("|")
                if len(c) > 16 and c[2] in ("Summit", "Crater", "Range") and c[15] not in ("", "0.0", "prim_lat_dec"):
                    ajouter(c[1], float(c[16]), float(c[15]))
    return out


def chercher_relief(lieu: dict, nom: str) -> list[dict]:
    d = reliefs(lieu["genre"], lieu["i"], lieu["a3"], lieu.get("code", ""), lieu.get("admin", ""))
    n = sans_accent(nom)
    trouves = d.get(n) or d.get(re.sub(r"^(mount|mt\.?) ", "", n)) or []
    polys = _polys(lieu)
    # Tolérance d'une vingtaine de kilomètres : beaucoup de sommets sont sur une frontière.
    autour = np.array([[0, 0]] + [[0.003 * math.cos(a), 0.003 * math.sin(a)] for a in np.arange(0, 6.2, 0.785)])
    return [t for t in trouves if dans(polys, projeter(lieu, t["ll"]) + autour).any()]


def terres_monde() -> list:
    r = lecteur("terres")
    out = []
    for sh in r.iterShapes():
        parts = list(sh.parts) + [len(sh.points)]
        out.append([[[round(x, 2), round(y, 2)] for x, y in sh.points[a:b]] for a, b in zip(parts, parts[1:])])
    return out
