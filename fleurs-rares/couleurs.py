"""Peint les images calculées par scene.py : une version par couleur, avec halo et grain.

Une seule scène calculée donne ainsi autant de vidéos que de couleurs demandées.
"""
import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

PALETTES = json.loads((Path(__file__).parent / "couleurs.json").read_text(encoding="utf-8"))
IPS = 30


def lineaire(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)


def hexa(c):
    return lineaire(np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255)


def flou(img, sigma):
    """Grand flou calculé en petit : même aspect, beaucoup plus rapide."""
    k = max(1, int(sigma // 4))
    h, l = img.shape[:2]
    p = cv2.resize(img, (max(1, l // k), max(1, h // k)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(p, (0, 0), sigma / k), (l, h), interpolation=cv2.INTER_LINEAR)


TABLE = lineaire(np.arange(65536) / 65535)
SRGB = np.clip(np.where((x := np.linspace(0, 1, 4096)) <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055), 0, 1).astype(np.float32)


def lire(fichier):
    img = cv2.imread(str(fichier), cv2.IMREAD_UNCHANGED)
    if img is None or img.dtype != np.uint16:
        raise SystemExit(f"::error::image illisible : {Path(fichier).name}")
    return TABLE[img[:, :, ::-1]]


def peindre(brut, palette, numero):
    p = {k: hexa(v) for k, v in palette.items()}
    h, l = brut.shape[:2]
    e = h * l / (1920 * 1080)
    e = e ** 0.5
    x = 1 - np.exp(-2.0 * brut[:, :, 0])
    niveaux = np.linspace(0, 1, 1024)
    index = np.minimum((x * 1023).astype(np.int32), 1023)

    def teinter(petale, lumiere):
        rampe = np.stack([np.interp(niveaux, [0, 0.12, 0.55, 1], [0, p["ombre"][c], petale[c], lumiere[c]]) for c in range(3)], -1)
        return rampe.astype(np.float32)[index]

    img = teinter(p["petale"], p["lumiere"])
    y, u = np.mgrid[0:h, 0:l].astype(np.float32)
    if "petale_bas" in p:  # deux teintes : l'une en haut du champ, l'autre en bas
        bas = np.clip((y / h - 0.3) / 0.5, 0, 1)
        bas = (bas * bas * (3 - 2 * bas))[:, :, None]
        img = img * (1 - bas) + teinter(p["petale_bas"], p["lumiere_bas"]) * bas
    img += (1.5 * brut[:, :, 1:2]) * p["tige"] + (1.6 * brut[:, :, 2:3]) * p["lueur"]
    clair = img * np.clip((img.max(-1, keepdims=True) - 0.1) / 0.5, 0, 1)
    img += 0.26 * flou(clair, 7 * e) + 0.20 * flou(clair, 28 * e) + 0.14 * flou(clair, 95 * e)
    d = ((u / l - 0.5) ** 2 + (y / h - 0.5) ** 2) * 2
    img = img * (1 - 0.45 * d[:, :, None]) + p["fond"] * (0.35 + 0.65 * (y / h)[:, :, None])
    img = np.where(img > 0.8, 0.8 + 0.2 * np.tanh((img - 0.8) / 0.2), img)
    s = SRGB[np.minimum((np.maximum(img, 0) * 4095).astype(np.int32), 4095)]
    # Grain léger : il évite les bandes dans les noirs après la compression de TikTok.
    g = np.random.default_rng(numero).normal(0, 1.3 / 255, (h, l, 1)).astype(np.float32)
    return np.clip((s + g) * 255 + 0.5, 0, 255).astype(np.uint8)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--brut", required=True)
    ap.add_argument("--couleurs", required=True)
    ap.add_argument("--sortie", required=True, help="reçoit <couleur>/<première image>.mp4")
    a = ap.parse_args()
    images = sorted(Path(a.brut).glob("brut-*.png"))
    if not images:
        raise SystemExit("::error::aucune image à peindre")
    h, l = cv2.imread(str(images[0]), cv2.IMREAD_UNCHANGED).shape[:2]
    films = {}
    for c in a.couleurs.split(","):
        dossier = Path(a.sortie) / c
        dossier.mkdir(parents=True, exist_ok=True)
        films[c] = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{l}x{h}", "-r", str(IPS), "-i", "-",
             "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "medium", "-crf", "8", "-pix_fmt", "yuv420p",
             "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", str(dossier / f"{images[0].stem}.mp4")],
            stdin=subprocess.PIPE)
    for f in images:
        brut = lire(f)
        for c, film in films.items():
            film.stdin.write(peindre(brut, PALETTES[c], int(f.stem[5:])).tobytes())
    for c, film in films.items():
        film.stdin.close()
        if film.wait():
            raise SystemExit(f"::error::encodage {c} en échec")


if __name__ == "__main__":
    main()
