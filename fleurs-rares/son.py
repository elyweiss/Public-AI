"""Compose une nappe sombre et lente, originale, qui boucle sans coupure.

Tout est calculé sur un cercle : la fin de chaque note et de l'écho déborde sur
le début du morceau, donc la dernière seconde s'enchaîne avec la première.
"""
import argparse
import wave

import numpy as np

FE = 48000
# Suites d'accords mineures, en demi-tons depuis la tonique.
SUITES = [
    [(0, 3, 7), (-4, 0, 3), (3, 7, 10), (-2, 2, 5), (5, 8, 12), (-5, -1, 2), (0, 3, 7), (-4, 0, 3)],
    [(0, 3, 7), (5, 8, 12), (-4, 0, 3), (-2, 2, 5), (-4, 0, 3), (-5, -1, 2), (0, 3, 7), (-5, -1, 2)],
    [(0, 3, 7), (-2, 2, 5), (-4, 0, 3), (-5, -2, 2), (-4, 0, 3), (-2, 2, 5), (0, 3, 7), (-2, 2, 5)],
]


def composer(duree, graine):
    r = np.random.default_rng(graine)
    n = int(duree * FE)
    t = np.arange(n) / FE
    f_axe = np.fft.rfftfreq(n, 1 / FE)
    tonique = 110 * 2 ** (int(r.integers(-3, 4)) / 12)
    suite = SUITES[graine % len(SUITES)]
    pas = 2.5
    nappe, basse, cloches = np.zeros((2, n)), np.zeros(n), np.zeros((2, n))

    def poser(piste, debut, son):
        i = (int(debut * FE) + np.arange(son.shape[-1])) % n
        np.add.at(piste, (slice(None), i) if piste.ndim == 2 else i, son)

    for k in range(round(duree / pas)):
        accord = suite[k % len(suite)]
        long = pas + 1.6
        x = np.arange(int(long * FE)) / FE
        env = np.minimum(x / 0.9, 1) * np.minimum((long - x) / 1.6, 1)
        for note in accord:
            f = tonique * 2 ** (note / 12)
            for c in range(2):
                for desaccord in (-0.0035, 0.0012, 0.0041):
                    ph = r.uniform(0, 6.28)
                    voix = sum(np.sin(2 * np.pi * f * (1 + desaccord) * h * x + ph * h) / h ** 1.5 for h in range(1, 9))
                    poser(nappe[c], k * pas, voix * env * 0.05)
        f = tonique * 2 ** (accord[0] / 12) / 2
        poser(basse, k * pas, np.tanh(1.6 * np.sin(2 * np.pi * f * x)) * env * 0.3)
        for j in range(5):
            note = accord[(j * 2 + k) % 3] + 12 * (1 + (j + k) % 2)
            f = tonique * 2 ** (note / 12)
            y = np.arange(int(2.2 * FE)) / FE
            c = (np.sin(2 * np.pi * f * y) + 0.35 * np.sin(4 * np.pi * f * y) * np.exp(-3 * y) + 0.12 * np.sin(2 * np.pi * f * 3.01 * y) * np.exp(-6 * y))
            c *= np.exp(-2.4 * y) * np.minimum(y / 0.006, 1) * r.uniform(0.08, 0.15)
            g = r.uniform(0.25, 0.75)
            poser(cloches, k * pas + j * pas / 5, np.stack([c * g, c * (1 - g)]) * 2)
    # Un battement grave et lent, comme un cœur ; la nappe respire autour de lui.
    coeur, creux = np.zeros(n), np.ones(n)
    y = np.arange(int(0.5 * FE)) / FE
    coup = np.sin(2 * np.pi * (44 * y + 7 * (1 - np.exp(-28 * y)))) * np.exp(-8 * y) * np.minimum(y / 0.003, 1)
    for k in range(round(duree / 1.25)):
        poser(coeur, k * 1.25, coup * (0.75 if k % 2 == 0 else 0.45))
        creux = np.minimum(creux, 1 - 0.45 * np.exp(-4 * ((t - k * 1.25) % duree)))

    def cercle(x, h):
        return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(h, n), n)

    def grave(x, coupure):
        return np.fft.irfft(np.fft.rfft(x) / (1 + (f_axe / coupure) ** 4), n)

    sortie = []
    for c in range(2):
        L = min(int(3.2 * FE), n)
        z = np.arange(L) / FE
        echo = grave(np.pad(r.normal(size=L) * np.exp(-1.9 * z) * np.minimum(z / 0.02, 1), (0, n - L)), 3800)
        echo /= np.sqrt((echo ** 2).sum())
        sec = grave(nappe[c], 1500) * creux + cloches[c]
        souffle = grave(r.normal(size=n), 700) * 0.035 * (1 + 0.5 * np.sin(2 * np.pi * t / duree * 3))
        sortie.append(0.75 * sec + 0.75 * cercle(sec, echo) + (basse * creux + 0.7 * coeur) + souffle)
    x = np.stack(sortie)
    x -= x.mean(1, keepdims=True)
    x = np.tanh(x / np.abs(x).max() * 1.7)
    return x / np.abs(x).max() * 0.85


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--duree", type=float, required=True)
    ap.add_argument("--graine", type=int, default=1)
    ap.add_argument("--sortie", required=True)
    a = ap.parse_args()
    x = composer(a.duree, a.graine)
    with wave.open(a.sortie, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(FE)
        w.writeframes((x.T * 32767).astype("<i2").tobytes())
