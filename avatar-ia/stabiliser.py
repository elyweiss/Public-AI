#!/usr/bin/env python3
"""Supprime les variations de lumière d'une image à l'autre. Usage : stabiliser.py <entrée> <sortie.mp4>

Trois repères sont mesurés sur chaque image : la peau, le vêtement rouge et le fond. Une courbe de luminosité, la même
pour les trois couleurs du pixel, les ramène au niveau des premières images, qui viennent de la photo. Les teintes ne bougent pas.
Le mur, qui doit rester fixe, est ensuite ramené à sa couleur habituelle, zone par zone. Le sol garde ses ombres.
"""
import json
import subprocess
import sys

import cv2
import numpy as np

entree, sortie = sys.argv[1:]
infos = json.loads(subprocess.check_output(
    ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", entree]))["streams"][0]
l, h, ips = infos["width"], infos["height"], infos["r_frame_rate"]
brut = subprocess.check_output(["ffmpeg", "-v", "error", "-i", entree, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
images = np.frombuffer(brut, np.uint8).reshape(-1, h, l, 3)


def reperes(image):
    """Luminosité médiane de la peau, du vêtement rouge et du fond, et couleur du fond."""
    p = image[::4, ::4].reshape(-1, 3).astype(np.float32)
    haut, bas = p.max(1), p.min(1)
    saturation = (haut - bas) / np.maximum(haut, 1)
    teinte = (p[:, 1] - p[:, 2]) / np.maximum(haut - bas, 1)  # 0 : rouge, 1 : jaune
    rouge = (p[:, 0] == haut) & (haut > 60)
    peau = rouge & (saturation > .35) & (saturation < .7) & (teinte > .25) & (teinte < .7)
    habit = rouge & (saturation > .75) & (teinte < .25)
    fond = (haut > 150) & (saturation < .3)
    if min(peau.sum(), habit.sum(), fond.sum()) < 200:
        return None
    return [np.median(haut[peau]), np.median(haut[habit]), np.median(haut[fond])], np.median(p[fond], axis=0)


mesures = [reperes(i) for i in images]
premieres = [m for m in mesures[:5] if m]
if premieres:
    cible = np.mean([m[0] for m in premieres], axis=0)
    fond_cible = np.mean([m[1] for m in premieres], axis=0)

corrigees = []
for image, mesure in zip(images, mesures):
    if premieres and mesure:
        niveaux, fond = mesure
        ordre = np.argsort(niveaux)
        x = np.concatenate([[0, 25], np.array(niveaux)[ordre], [255]])
        ecarts = np.clip(cible - niveaux, -45, 45)[ordre]
        ecart = np.interp(np.arange(256), x, np.concatenate([[0, 0], ecarts, [ecarts[-1]]]))
        ecart = np.convolve(np.pad(ecart, 15, mode="edge"), np.ones(31) / 31, mode="valid")
        courbe = np.maximum.accumulate(np.clip(np.arange(256) + ecart, 0, 255))
        rapport = (courbe / np.maximum(np.arange(256), 1)).astype(np.float32)[image.max(2)]
        # Ce qui reste d'écart de teinte sur le fond, au plus 6 %.
        teinte = np.clip((fond_cible / fond_cible.max()) / (fond / fond.max()), .94, 1.06).astype(np.float32)
        image = np.clip(image * rapport[..., None] * teinte + .5, 0, 255).astype(np.uint8)
    corrigees.append(image)

R = 8  # le mur est mesuré en petit


def mur(image):
    """Couleur du mur, floue, et part de mur visible autour de chaque point."""
    petit = cv2.resize(image, (l // R, h // R), interpolation=cv2.INTER_AREA).astype(np.float32)
    haut, bas = petit.max(2), petit.min(2)
    visible = ((haut > 130) & (haut - bas < .4 * haut)).astype(np.uint8)
    visible = cv2.erode(visible, np.ones((5, 5), np.uint8)).astype(np.float32)
    part = cv2.GaussianBlur(visible, (0, 0), 4)
    return cv2.GaussianBlur(petit * visible[..., None], (0, 0), 4) / np.maximum(part, 1e-3)[..., None], part, visible


murs = [mur(i) for i in corrigees]
couleurs = np.stack([np.where(p[..., None] > .3, m, np.nan) for m, p, _ in murs])
with np.errstate(all="ignore"):
    reference = np.nanmedian(couleurs, axis=0)
hauteur = np.clip((.74 - np.arange(h // R) / (h // R)) / .1, 0, 1)[:, None].astype(np.float32)

sortie_ffmpeg = subprocess.Popen(
    ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{l}x{h}", "-r", ips, "-i", "-",
     "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", sortie],
    stdin=subprocess.PIPE)
for image, (m, part, visible) in zip(corrigees, murs):
    gain = np.where((part[..., None] > .3) & np.isfinite(reference), reference / np.maximum(m, 1), 1)
    poids = cv2.GaussianBlur(visible, (0, 0), 1.2) * visible * hauteur
    gain = 1 + (np.clip(gain, .75, 1.3).astype(np.float32) - 1) * poids[..., None]
    gain = cv2.resize(gain, (l, h), interpolation=cv2.INTER_LINEAR)
    sortie_ffmpeg.stdin.write(np.clip(image * gain + .5, 0, 255).astype(np.uint8).tobytes())
sortie_ffmpeg.stdin.close()
sys.exit(sortie_ffmpeg.wait())
