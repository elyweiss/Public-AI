"""Bruitages synthétisés, calés sur les mêmes repères que l'image. Aucun fichier tiers."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

SR = 48000


def effets(d: dict, sortie: Path) -> None:
    rng = np.random.default_rng(7)
    n_tot = int(d["fin"] * SR)
    fx = np.zeros((n_tot, 2))

    def filtre(x, f, k, o=2):
        return sosfilt(butter(o, f, k, fs=SR, output="sos"), x)

    def temps(s):
        return np.arange(max(1, int(s * SR))) / SR

    def poser(x, t, g=1.0, pan=0.0):
        n = int(t * SR)
        if n < 0:
            x, n = x[-n:], 0
        x = x[:max(0, n_tot - n)]
        fx[n:n + len(x), 0] += x * g * np.cos((pan + 1) * np.pi / 4) * 1.414
        fx[n:n + len(x), 1] += x * g * np.sin((pan + 1) * np.pi / 4) * 1.414

    def souffle(s, f0, f1, pic=0.55):
        t = temps(s)
        x = rng.standard_normal(len(t))
        y = np.zeros_like(x)
        for b in range(17):
            c = f0 * (f1 / f0) ** (b / 16)
            e = np.clip(1 - np.abs(t / s * 16 - b), 0, 1)
            y += filtre(x, [c * 0.7, min(c * 1.5, 20000)], "band", 1) * e
        u = t / s
        return y * np.where(u < pic, (u / pic) ** 2.2, ((1 - u) / (1 - pic)) ** 1.8)

    def coup(f=62.0, s=0.5, clic=0.25):
        t = temps(s)
        return np.sin(2 * np.pi * np.cumsum(f * (1 + 2.2 * np.exp(-t * 38))) / SR) * np.exp(-t * 9) + clic * filtre(rng.standard_normal(len(t)), 2600, "low") * np.exp(-t * 170)

    def tic(f=2400.0, s=0.05):
        t = temps(s)
        return (np.sin(2 * np.pi * f * t) * 0.5 + filtre(rng.standard_normal(len(t)), [1800, 7000], "band") * 0.8) * np.exp(-t * 160)

    def papier(s):
        t = temps(s)
        return filtre(rng.standard_normal(len(t)), [900, 7500], "band") * (0.55 + 0.45 * np.sign(np.sin(2 * np.pi * 46 * t))) * np.clip(t / 0.02, 0, 1) * np.clip((s - t) / 0.04, 0, 1)

    def dechire(s):
        t = temps(s)
        g = np.repeat(rng.random(int(s * 260) + 2) ** 2.5, SR // 260 + 1)[:len(t)]
        return filtre(rng.standard_normal(len(t)), [700, 9000], "band") * g * np.clip(t / 0.03, 0, 1) * (1 - t / s) ** 0.6

    def metal(s=0.5):
        t = temps(s)
        return sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * k) for f, a, k in [(3120, .5, 16), (4870, .35, 22), (7340, .2, 30)])

    def compteur(t, s, g=0.045):
        for u in np.linspace(0, 1, max(4, int(s * 16))):
            poser(tic(1600 + 700 * u, 0.025), t + s * (0.5 - np.cos(np.pi * u) / 2), g)
        poser(coup(64, 0.5, 0.5), t + s, 0.2)

    atlas = {"globe", "taille", "nombre", "points", "superpose", "routes", "villes", "population", "contour", "date", "bilan", "final"}
    prec = None
    for p in d["plans"]:
        a, g = p["a"], p["type"]
        if prec and prec["type"] == "ticket":
            poser(dechire(0.75), a, 0.28)
            poser(coup(44, 1.2, 0.1), a + 0.35, 0.3)
        elif prec and (g not in atlas or prec["type"] not in atlas):
            poser(souffle(0.9, 350, 2600, 0.6), a - 0.1, 0.085)
            poser(coup(48, 0.9, 0.1), a + 0.25, 0.24)
        elif prec:
            poser(souffle(0.8, 420, 1900, 0.5), a, 0.055, rng.random() - 0.5)
        n = p.get("nombre")
        if n:
            compteur(max(a + 0.3, n["a"] - 0.1), max(0.6, min(1.6, n["b"] - n["a"] + 0.2)))
        if g == "globe":
            poser(souffle(1.3, 260, 1800, 0.35), 0, 0.055)
            poser(souffle(1.0, 400, 2800, 0.6), 1.0, 0.07)
            poser(coup(56), 2.0, 0.2)
        elif g == "points":
            for t0 in (p["autre"]["t"], p.get("double") or p["autre"]["t"] + 0.6)[:max(1, min(2, p["fois"]))]:
                for i in range(40):
                    poser(tic(1500 + 900 * rng.random(), 0.03), t0 + 0.4 + i / 40 * 0.6, 0.05 * (0.5 + rng.random()), rng.random() - 0.5)
        elif g in ("villes", "routes"):
            for i, v in enumerate(p.get("villes") or []):
                poser(tic(1900, 0.06), v.get("t", p["voix"] + (p["dit"] - p["voix"]) * 0.5 + i * 0.11), 0.09, -0.4 + 0.15 * (i % 6))
        elif g == "population":
            for i in range(26):
                poser(tic(2600 + 900 * rng.random(), 0.02), a + 0.5 + i * 0.045, 0.025, rng.random() - 0.5)
        elif g == "date":
            for y in p["annees"]:
                compteur(max(a + 0.15, y["a"] - 0.35), 0.8, 0.06)
            if p.get("rang"):
                poser(coup(80, 0.4, 0.8), p["rang"]["b"], 0.2)
        elif g == "bilan":
            for i in range(len(p["faits"])):
                poser(coup(90 + 12 * i, 0.3, 0.9), a + 0.35 + i * 0.22, 0.13)
        elif g == "ticket":
            for t0 in [p["voix"]] + [l["t"] for l in p["lignes"]] + [p["total"]["a"]] + ([p["par"]["a"] - 0.8] if p["par"] else []):
                poser(papier(0.32), t0, 0.055)
                poser(coup(120, 0.12, 0.8), t0 + 0.32, 0.07)
            compteur(p["total"]["a"], 1.3, 0.05)
            poser(coup(70, 0.35, 1.2), p["total"]["a"] - 0.1, 0.26)
            if p["par"] and p["par"]["unite"] == "¢":
                for i in range(int(min(5, p["par"]["val"]))):
                    poser(metal(), p["par"]["a"] + 0.1 + 0.25 * i, 0.05, -0.2 + 0.3 * i)
        elif g == "relief":
            poser(souffle(3.0, 160, 700, 0.25), a, 0.06)
            if p["hauteur"]:
                poser(souffle(max(0.8, p["hauteur"]["b"] - p["hauteur"]["a"] + 0.2), 260, 2400, 0.93), p["hauteur"]["a"] - 0.15, 0.08)
                poser(coup(52, 0.9, 0.3), p["hauteur"]["b"] + 0.05, 0.3)
        elif g == "photos":
            for im in p["images"][1:]:
                poser(souffle(0.6, 700, 3200, 0.5), im["t"] - 0.1, 0.06)
                poser(tic(1500, 0.05), im["t"] + 0.3, 0.05)
        elif g == "texte":
            for m in p["mots"]:
                poser(coup(78, 0.22, 0.7), m["a"], 0.07)
        elif g == "final":
            if p["choix"]:
                for i in range(12):
                    poser(tic(1500 + 30 * i, 0.035), p["voix"] + 0.09 * i + 0.0085 * i * i, 0.11)
            for i in range(16):
                poser(tic(3000, 0.018), p["voix"] + (2.5 if p["choix"] else 0.4) + i * 0.045, 0.04)
        prec = p
    fin = np.clip((d["fin"] - np.arange(n_tot) / SR) / 0.7, 0, 1)
    sf.write(sortie, np.tanh(fx * fin[:, None] * 0.9) * 0.9, SR)
