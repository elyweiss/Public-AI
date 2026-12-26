#!/usr/bin/env python3
"""Transforme le résultat brut en vidéo avec le décodeur complet de Wan 2.2, plus fidèle sur les mains, le visage et le logo.

Usage : decoder_complet.py <latent.npy> <images par seconde> <sortie.mkv> [<vidéo du petit décodeur, pour comparer>]
"""
import subprocess
import sys
import time

import numpy as np
import torch
from diffusers import AutoencoderKLWan

brut, ips, sortie, *temoin = sys.argv[1:]
torch.set_num_threads(4)
vae = AutoencoderKLWan.from_pretrained("Wan-AI/Wan2.2-TI2V-5B-Diffusers", subfolder="vae", torch_dtype=torch.float32).eval()
z = torch.from_numpy(np.load(brut)).float()
moyenne = torch.tensor(vae.config.latents_mean).view(1, -1, 1, 1, 1)
ecart = torch.tensor(vae.config.latents_std).view(1, -1, 1, 1, 1)
z = z * ecart + moyenne

T, H, L = z.shape[2:]
TUILE, PAS, E = 24, 20, 16  # tuiles de 384 pixels, avec 64 pixels de recouvrement


def positions(n):
    if n <= TUILE:
        return [0]
    p = list(range(0, n - TUILE, PAS))
    return p + [n - TUILE]


somme = np.zeros(((T - 1) * 4 + 1, H * E, L * E, 3), np.float32)
poids = np.zeros((H * E, L * E, 1), np.float32)
tuiles = [(y, x) for y in positions(H) for x in positions(L)]
debut = time.time()
for n, (y, x) in enumerate(tuiles, 1):
    with torch.inference_mode():
        image = vae.decode(z[:, :, :, y:y + TUILE, x:x + TUILE]).sample[0]
    image = image.permute(1, 2, 3, 0).numpy()
    h, l = image.shape[1:3]
    rampe = lambda n: np.minimum(np.arange(n) + 1, np.arange(n)[::-1] + 1).clip(max=(TUILE - PAS) * E).astype(np.float32)
    masque = (rampe(h)[:, None] * rampe(l)[None])[..., None]
    zone = np.s_[y * E:y * E + h, x * E:x * E + l]
    somme[(slice(None),) + zone] += image * masque
    poids[zone] += masque
    print(f"tuile {n}/{len(tuiles)} : {time.time() - debut:.0f} s", flush=True)
video = ((somme / poids + 1) * 127.5).round().clip(0, 255).astype(np.uint8)

if temoin:
    n, h, l = video.shape[:3]
    autre = np.frombuffer(subprocess.check_output(["ffmpeg", "-v", "error", "-i", temoin[0], "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]), np.uint8)
    ecart_moyen = np.abs(autre.reshape(n, h, l, 3)[::8].astype(np.int16) - video[::8]).mean()
    print(f"écart moyen avec le petit décodeur : {ecart_moyen:.1f} sur 255")
    if ecart_moyen > 25:
        sys.exit("les deux décodeurs ne donnent pas la même vidéo")

n, h, l = video.shape[:3]
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{l}x{h}", "-r", ips, "-i", "-",
                "-c:v", "ffv1", sortie], input=video.tobytes(), check=True)
