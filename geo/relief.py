"""Relief 3D et image satellite d'un sommet, à partir de données publiques.

  - altitudes : tuiles Terrain (AWS Open Data) ;
  - image : Sentinel-2, programme Copernicus (AWS Open Data).

Si aucune image satellite n'est exploitable, le relief est coloré d'après
l'altitude : le rendu n'échoue jamais pour cette raison.
"""
from __future__ import annotations

import io
import json
import math
import re
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, zoom

TUILES = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png"
S2 = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
MAILLE, TEXTURE = 1024, 3072


def lire(url: str, essais: int = 3) -> bytes:
    for k in range(essais):
        try:
            with urllib.request.urlopen(url, timeout=45) as r:
                return r.read()
        except urllib.error.HTTPError:
            raise
        except OSError:
            if k == essais - 1:
                raise
    raise OSError(url)


# ---------------------------------------------------------------- UTM (WGS84)
def utm(lon, lat, zone: int):
    """Projection UTM directe ; nord positif, sans décalage pour l'hémisphère sud."""
    a, f, k0 = 6378137.0, 1 / 298.257223563, 0.9996
    e2 = f * (2 - f)
    ep = e2 / (1 - e2)
    ph, la = np.radians(lat), np.radians(np.asarray(lon) - (zone * 6 - 183))
    n = a / np.sqrt(1 - e2 * np.sin(ph) ** 2)
    t, c, A = np.tan(ph) ** 2, ep * np.cos(ph) ** 2, np.cos(ph) * la
    m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * ph - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * np.sin(2 * ph)
             + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * np.sin(4 * ph) - (35 * e2 ** 3 / 3072) * np.sin(6 * ph))
    x = k0 * n * (A + (1 - t + c) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * ep) * A ** 5 / 120) + 500000
    y = k0 * (m + n * np.tan(ph) * (A * A / 2 + (5 - t + 9 * c + 4 * c * c) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * ep) * A ** 6 / 720))
    return x, y


def utm_inverse(x, y, zone: int):
    """Inverse par Newton : largement assez précis pour échantillonner une image."""
    lon = np.full(np.shape(x), zone * 6 - 183, float) + (np.asarray(x) - 500000) / 111320 / np.cos(np.radians(np.mean(y) / 110900))
    lat = np.asarray(y) / 110900.0
    for _ in range(6):
        X, Y = utm(lon, lat, zone)
        lat = lat + (y - Y) / 111200
        lon = lon + (x - X) / (111320 * np.cos(np.radians(lat)))
    return lon, lat


def carre_mgrs(x: float, y: float, zone: int, lat: float) -> str:
    bande = "CDEFGHJKLMNPQRSTUVWXX"[int((lat + 80) // 8)]
    col = ("ABCDEFGH", "JKLMNPQR", "STUVWXYZ")[(zone - 1) % 3][int(x // 100000) - 1]
    ligne = "ABCDEFGHJKLMNPQRSTUV"[(int(y // 100000) + (5 if zone % 2 == 0 else 0)) % 20]
    return f"{zone}/{bande}/{col}{ligne}"


# ---------------------------------------------------------------- altitudes
def altitudes(lon, lat, z: int) -> np.ndarray:
    n = 2 ** z
    px = (np.asarray(lon) + 180) / 360 * n * 256
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n * 256
    x0, x1, y0, y1 = int(px.min() // 256), int(px.max() // 256), int(py.min() // 256), int(py.max() // 256)
    grand = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)

    def tuile(c):
        p = np.array(Image.open(io.BytesIO(lire(TUILES.format(z=z, x=c[0] % n, y=c[1])))).convert("RGB")).astype(np.float32)
        return c, p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768

    with ThreadPoolExecutor(12) as ex:
        for (a, b), p in ex.map(tuile, [(a, b) for a in range(x0, x1 + 1) for b in range(y0, y1 + 1)]):
            grand[(b - y0) * 256:(b - y0 + 1) * 256, (a - x0) * 256:(a - x0 + 1) * 256] = p
    return map_coordinates(grand, [py - y0 * 256 - 0.5, px - x0 * 256 - 0.5], order=1, mode="nearest")


def fenetre(lon0: float, lat0: float, demi_m: float, n: int):
    zone = int((lon0 + 180) // 6) + 1
    cx, cy = (float(v) for v in utm(lon0, lat0, zone))
    X, Y = np.meshgrid(np.linspace(cx - demi_m, cx + demi_m, n), np.linspace(cy + demi_m, cy - demi_m, n))
    return zone, cx, cy, X, Y


# ---------------------------------------------------------------- image satellite
def _dossiers(prefixe: str) -> list[str]:
    x = lire(S2 + "?list-type=2&delimiter=/&prefix=" + prefixe).decode()
    return re.findall(r"<CommonPrefixes><Prefix>(.*?)</Prefix>", x)


def _fiche(dossier: str):
    nom = dossier.rstrip("/").split("/")[-1]
    try:
        q = json.loads(lire(S2 + dossier + nom + ".json"))["properties"]
        return {"d": dossier, "nom": nom, "jour": nom.split("_")[2], "sat": nom[:3], "nuages": q.get("eo:cloud_cover", 100),
                "vide": q.get("s2:nodata_pixel_percentage") or 0, "az": q.get("view:sun_azimuth")}
    except Exception:
        return None


def _bande(dossier: str, bande: str, bbox, w: int, h: int):
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds

    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MAX_RETRY="3"):
        with rasterio.open(S2 + dossier + bande + ".tif") as s:
            return s.read(1, window=from_bounds(*bbox, s.transform), out_shape=(h, w), boundless=True, fill_value=0,
                          resampling=Resampling.average).astype(np.float32)


def satellite(lon0: float, lat0: float, demi_x: float, demi_y: float, w: int, h: int, mois=None):
    """Meilleure image sans nuages de la zone. Renvoie (rvb 0..1, azimut du soleil, date, part de neige) ou None."""
    zone = int((lon0 + 180) // 6) + 1
    cx, cy = (float(v) for v in utm(lon0, lat0, zone))
    sud = 10_000_000 if lat0 < 0 else 0
    carres = []
    # Les tuiles font 110 km pour un pas de 100 km : les quatre coins suffisent.
    for dx, dy in ((0, 0), (-1, -1), (-1, 1), (1, -1), (1, 1)):
        _, la = utm_inverse(np.array(cx + dx * demi_x), np.array(cy + dy * demi_y), zone)
        c = carre_mgrs(cx + dx * demi_x, cy + dy * demi_y + sud, zone, float(la))
        if c not in carres:
            carres.append(c)
    mois = mois or ((5, 6, 7, 8, 9) if lat0 > 35 else (11, 12, 1, 2, 3) if lat0 < -35 else tuple(range(1, 13)))
    bbox = (cx - demi_x, cy + sud - demi_y, cx + demi_x, cy + sud + demi_y)
    with ThreadPoolExecutor(24) as ex:
        dossiers = sum(ex.map(_dossiers, [f"sentinel-s2-l2a-cogs/{c}/{a}/{m}/" for c in carres for a in (2021, 2022, 2023, 2024) for m in mois]), [])
        fiches = [f for f in ex.map(_fiche, dossiers) if f]
    jours: dict = {}
    for f in fiches:
        carre = f["nom"].split("_")[1]
        g = jours.setdefault((f["jour"], f["sat"]), {})
        if carre not in g or f["nuages"] < g[carre]["nuages"]:
            g[carre] = f
    noms = [c.replace("/", "") for c in carres]
    choix = [(sum(g[n]["nuages"] for n in noms) / len(noms) + 0.05 * sum(g[n]["vide"] for n in noms) / len(noms), k)
             for k, g in jours.items() if all(n in g for n in noms)]
    meilleure = None
    for _, k in sorted(choix)[:7]:
        g = jours[k]
        try:
            with ThreadPoolExecutor(8) as ex:
                r = list(ex.map(lambda a: _bande(g[a[1]]["d"], a[0], bbox, w, h), [(b, n) for b in ("B04", "B03", "B02") for n in noms]))
        except Exception:
            continue
        im = np.zeros((h, w, 3), np.float32)
        for i in range(3):
            for j in range(len(noms)):
                im[..., i] = np.where(im[..., i] > 0, im[..., i], r[i * len(noms) + j])
        vide = float((im.min(-1) <= 0).mean())
        if vide > 0.02:
            continue
        lum = im.mean(-1)
        # Nuages résiduels au centre : très clair partout alors que la même zone ne l'est pas d'habitude.
        if meilleure is None or np.median(lum) < 0.6 * np.median(meilleure[0].mean(-1)):
            premiere = meilleure is None
            meilleure = (im, g[noms[0]]["az"] or 160.0, k[0])
            if premiere and np.median(lum) < 4500:
                break
        else:
            break
    if meilleure is None:
        return None
    im, az, jour = meilleure
    # Réglage des tons : du sombre des forêts au blanc de la neige sans saturer.
    bas, haut = np.percentile(im, 1), max(np.percentile(im, 99.2), 2600)
    x = np.clip((im - bas * 0.85) / (haut - bas * 0.85), 0, None)
    # Épaule douce : la neige garde son modelé au lieu de brûler.
    l = x.max(-1, keepdims=True)
    x *= np.where(l > 0.6, 0.6 + 0.4 * (1 - np.exp(-(l - 0.6) / 0.75)), l) / np.maximum(l, 1e-6)
    med = float(np.median(x.mean(-1)))
    gamma = float(np.clip(math.log(0.40) / math.log(max(0.05, min(0.9, med))), 0.5, 1.15))
    l = x.mean(-1, keepdims=True)
    x = np.clip(l + (x - l) * 1.18, 0, 1) ** gamma
    # Part de neige : très forte réflectance dans les trois bandes à la fois.
    return x, float(az), jour, float((im.min(-1) > 3300).mean())


# ---------------------------------------------------------------- scène complète
def preparer(candidats: list[dict], hauteur_m: float | None, dossier: Path, nom: str) -> dict:
    """Écrit <nom>.jpg et <nom>.png (altitudes) et renvoie les réglages de la scène."""
    # Plusieurs lieux portent parfois le même nom : on garde le plus haut (ou le plus proche de la hauteur dite).
    note = []
    for c in candidats:
        lon0, lat0 = c["ll"]
        zone, _, _, X, Y = fenetre(lon0, lat0, 1500, 60)
        lo, la = utm_inverse(X, Y, zone)
        a = altitudes(lo, la, 12)
        i = np.unravel_index(a.argmax(), a.shape)
        note.append((abs(float(a.max()) - hauteur_m) if hauteur_m else -float(a.max()), float(lo[i]), float(la[i]), float(a.max())))
    _, lon0, lat0, haut = min(note)
    # Largeur de la fenêtre selon l'ampleur du relief.
    zone, _, _, X, Y = fenetre(lon0, lat0, 16000, 160)
    lo, la = utm_inverse(X, Y, zone)
    a = altitudes(lo, la, 10)
    ampleur = float(np.percentile(a, 99.9) - np.percentile(a, 5))
    demi = float(np.clip(ampleur * 5.2, 13000, 24000))
    zone, _, _, X, Y = fenetre(lon0, lat0, demi, MAILLE)
    lo, la = utm_inverse(X, Y, zone)
    h = gaussian_filter(altitudes(lo, la, 12), 0.7)
    h = np.maximum(h, 0)
    mini, maxi = float(h.min()), float(h.max())
    cote = 2 * demi / 1000
    # Un volcan très étalé serait plat à l'écran : on l'étire, et l'image le dit.
    exag = float(np.clip(0.125 * cote / max(0.2, (haut - np.percentile(h, 10)) / 1000), 1.0, 2.6))
    exag = 1.0 if exag < 1.15 else round(exag, 1)

    try:
        sat = satellite(lon0, lat0, demi, demi, TEXTURE, TEXTURE)
    except Exception as e:
        print(f"::warning::image satellite indisponible ({type(e).__name__}) : relief coloré par l'altitude")
        sat = None
    if sat is None:
        gy, gx = np.gradient(h, cote * 1000 / MAILLE)
        ombre = np.clip(0.62 + 0.9 * (gx * 0.7 + gy * 0.7), 0.15, 1.1)[..., None]
        t = ((h - mini) / max(1, maxi - mini))[..., None]
        bas_, mil, top = np.array([.33, .40, .26]), np.array([.52, .46, .38]), np.array([.95, .96, 1.0])
        rvb = np.where(t < .55, bas_ + (mil - bas_) * t / .55, mil + (top - mil) * (t - .55) / .45) * ombre
        rvb, az, credit, neige = zoom(np.clip(rvb, 0, 1), (3, 3, 1), order=1), 145.0, "", 0.0
    else:
        rvb, az, jour, neige = sat
        credit = f"Contains modified Copernicus Sentinel data {jour[:4]}"
    dossier.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(rvb, 0, 1) * 255).astype(np.uint8)).save(dossier / f"{nom}.jpg", quality=88)
    v = ((h - mini) / max(1.0, maxi - mini) * 65535).astype(np.uint16)
    Image.fromarray(np.stack([v >> 8, v & 255, np.zeros_like(v)], -1).astype(np.uint8)).save(dossier / f"{nom}.png")
    froid = float(np.clip((neige - 0.10) / 0.25, 0, 1))

    # Caméra : elle tourne du côté éclairé et reste au-dessus du terrain.
    k = np.unravel_index(h[MAILLE // 2 - 60:MAILLE // 2 + 60, MAILLE // 2 - 60:MAILLE // 2 + 60].argmax(), (120, 120))
    j, i = k[0] + MAILLE // 2 - 60, k[1] + MAILLE // 2 - 60
    sx, sz = (i / (MAILLE - 1) - .5) * cote, (j / (MAILLE - 1) - .5) * cote
    sy = float(h[j, i]) / 1000 * exag
    base = float(np.percentile(h, 10)) / 1000 * exag
    relief = max(0.6, sy - base)

    def sol(x, z):
        u, w = (x / cote + .5) * (MAILLE - 1), (z / cote + .5) * (MAILLE - 1)
        return float(h[int(np.clip(w, 0, MAILLE - 1)), int(np.clip(u, 0, MAILLE - 1))]) / 1000 * exag

    def note_vue(azd, d, y):
        """Part du trajet caméra-sommet dégagée : évite qu'une crête cache le sommet."""
        x, z = sx + math.sin(azd) * d, sz - math.cos(azd) * d
        marge = min((y + (sy - y) * t) - sol(x + (sx - x) * t, z + (sz - z) * t) for t in np.linspace(0, .93, 40))
        return marge

    # Distance pensée pour un cadre vertical : le massif occupe la moitié basse de l'écran.
    d1 = float(np.clip(relief * 4.7, cote * 0.27, cote * 0.42))
    d0 = min(d1 * 1.4, cote * 0.49)
    hy = sy + relief * 0.30
    meilleur = None
    for centre in np.arange(0, 360, 12):
        ecart = abs((centre - az + 180) % 360 - 180)
        vues = [note_vue(math.radians(centre + e), d1 + (d0 - d1) * q, hy) for e, q in ((-40, 1), (-15, .6), (10, .3), (35, 0))]
        n = min(min(vues), 0.5) * 3 - ecart / 60
        if meilleur is None or n > meilleur[0]:
            meilleur = (n, centre)
    return {"fichier": nom, "cote": cote, "mini": mini / 1000 * exag, "maxi": maxi / 1000 * exag, "exag": exag, "sommet": [sx, sy, sz],
            "base": base, "az": [float(meilleur[1]) - 40, float(meilleur[1]) + 35], "dist": [d0, d1], "haut": [hy + relief * .3, hy],
            "froid": froid, "credit": credit, "altitude_m": haut}


def photo_aerienne(ll: list[float], cible: Path) -> bool:
    """Vue satellite verticale d'un lieu : image de secours quand le modèle d'images n'a pas répondu."""
    try:
        r = satellite(ll[0], ll[1], 5400, 9600, 1080, 1920)
    except Exception:
        r = None
    if r is None:
        return False
    cible.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((r[0] * 255).astype(np.uint8)).save(cible, quality=90)
    return True
