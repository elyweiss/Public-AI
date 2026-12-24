"""Vérifie que la dernière image s'enchaîne avec la première comme deux images voisines."""
import subprocess
import sys

import numpy as np

brut = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-vf", "scale=320:320,format=gray", "-f", "rawvideo", "-"],
                      check=True, capture_output=True).stdout
x = np.frombuffer(brut, np.uint8).reshape(-1, 320, 320).astype(np.int16)
ecarts = np.abs(np.diff(x, axis=0)).mean((1, 2))
raccord = np.abs(x[0] - x[-1]).mean()
print(f"écart entre deux images : {np.median(ecarts):.2f} (maximum {ecarts.max():.2f}) ; raccord de la boucle : {raccord:.2f} ; lumière moyenne : {x.mean():.0f}/255")
if raccord > 1.5 * np.median(ecarts) + 0.3 or ecarts.max() > 3 * np.median(ecarts) + 0.3:
    raise SystemExit("::error::saut visible dans la boucle")
if not 6 < x.mean() < 150 or np.median(ecarts) < 0.05:
    raise SystemExit("::error::image trop sombre, trop claire ou immobile")
