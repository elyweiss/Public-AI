"""Compose une musique douce, originale, qui boucle sans coupure.

Six styles, dont trois avec un cœur qui bat. La graine choisit la tonalité, les
accords, le tempo et la mélodie : deux graines donnent deux morceaux différents.

Tout est calculé sur un cercle : la fin de chaque note et de l'écho déborde sur
le début du morceau, donc la dernière seconde s'enchaîne avec la première.
"""
import argparse
import wave

import numpy as np

FE = 48000
# Suites d'accords, en demi-tons depuis la tonique.
SUITES = [
    [(0, 3, 7), (-4, 0, 3), (3, 7, 10), (-2, 2, 5)],
    [(0, 3, 7), (5, 8, 12), (-4, 0, 3), (-5, -2, 2)],
    [(0, 3, 7), (-2, 2, 5), (-4, 0, 3), (-2, 2, 5)],
    [(0, 3, 10), (-4, 3, 7), (5, 8, 15), (3, 7, 14)],
    [(-4, 0, 7), (-2, 2, 5), (0, 3, 7), (0, 3, 10)],
    [(0, 4, 7), (-3, 0, 4), (5, 9, 12), (-5, -1, 2)],
    [(0, 4, 11), (4, 7, 11), (-3, 0, 7), (5, 9, 12)],
    [(5, 9, 12), (0, 4, 7), (-3, 0, 4), (-5, 0, 2)],
]
# instrument de la mélodie, notes par accord, force de la nappe et de la basse, cœur, coupure des aigus en Hz
STYLES = {
    "piano-coeur": ("piano", (6, 8), 0.45, 0.5, 1.0, 3000),
    "boite-a-musique": ("boite", (6, 8), 0.4, 0.35, 0.0, 5500),
    "nappe-coeur": ("cloche", (3, 5), 1.0, 0.9, 1.0, 2200),
    "harpe": ("harpe", (8, 12), 0.45, 0.5, 0.0, 4200),
    "choeur-coeur": ("piano", (2, 3), 1.0, 0.6, 0.85, 2600),
    "piano-lent": ("piano", (3, 4), 0.65, 0.45, 0.0, 3000),
}


def note_piano(f, y, r):
    s = sum(np.sin(2 * np.pi * f * h * np.sqrt(1 + 0.0004 * h * h) * y) * np.exp(-(0.9 + 0.8 * h) * y) / h ** 1.9 for h in range(1, 8))
    # Le feutre du marteau : un souffle très court et sourd.
    return s * np.minimum(y / 0.012, 1) + 0.05 * np.sin(2 * np.pi * 190 * y) * np.exp(-45 * y)


def note_boite(f, y, r):
    return (np.sin(4 * np.pi * f * y) * np.exp(-2.6 * y) + 0.3 * np.sin(2 * np.pi * f * 5.98 * y) * np.exp(-7 * y)) * np.minimum(y / 0.003, 1) * 0.6


def note_harpe(f, y, r):
    s = sum(np.sin(2 * np.pi * f * h * y) * np.exp(-(1.1 + 1.1 * h) * y) * abs(np.sin(np.pi * h * 0.28)) / h for h in range(1, 11))
    return s * np.minimum(y / 0.004, 1)


def note_cloche(f, y, r):
    return (np.sin(2 * np.pi * f * y) + 0.35 * np.sin(4 * np.pi * f * y) * np.exp(-3 * y)) * np.exp(-1.8 * y) * np.minimum(y / 0.01, 1)


INSTRUMENTS = {"piano": note_piano, "boite": note_boite, "harpe": note_harpe, "cloche": note_cloche}


def choisir_style(graine):
    return list(STYLES)[graine % len(STYLES)]


def composer(duree, graine, style=None):
    r = np.random.default_rng(graine)
    style = style or choisir_style(graine)
    instrument, cadence, force_nappe, force_basse, force_coeur, coupure = STYLES[style]
    n = int(duree * FE)
    t = np.arange(n) / FE
    f_axe = np.fft.rfftfreq(n, 1 / FE)
    tonique = 110 * 2 ** (int(r.integers(-4, 6)) / 12)
    suite = SUITES[int(r.integers(len(SUITES)))]
    # Un nombre entier d'accords : le morceau retombe toujours sur son début.
    accords = max(4, round(duree / r.uniform(2.4, 3.9)))
    pas = duree / accords
    par_accord = int(r.choice(cadence))
    dessin = r.integers(0, 6, par_accord)
    nappe, basse, melodie = np.zeros((2, n)), np.zeros(n), np.zeros((2, n))

    def poser(piste, debut, son):
        i = (int(debut * FE) + np.arange(son.shape[-1])) % n
        np.add.at(piste, (slice(None), i) if piste.ndim == 2 else i, son)

    for k in range(accords):
        accord = suite[k % len(suite)]
        long = pas + 1.6
        x = np.arange(int(long * FE)) / FE
        env = np.minimum(x / 1.1, 1) * np.minimum((long - x) / 1.6, 1)
        for note in accord:
            f = tonique * 2 ** (note / 12) * (2 if style == "choeur-coeur" else 1)
            for c in range(2):
                for desaccord in (-0.0035, 0.0012, 0.0041):
                    ph = r.uniform(0, 6.28)
                    voix = np.zeros_like(x)
                    for h in range(1, 9):
                        g = h ** -1.5
                        if style == "choeur-coeur":  # résonances d'une voyelle « ou »
                            g = 0.12 * g + 0.5 * np.exp(-((f * h - 380) / 130) ** 2) + 0.2 * np.exp(-((f * h - 800) / 160) ** 2)
                        voix += g * np.sin(2 * np.pi * f * (1 + desaccord) * h * x + ph * h + 0.25 * h * np.sin(2 * np.pi * 4.6 * x + ph) * (style == "choeur-coeur"))
                    poser(nappe[c], k * pas, voix * env * 0.05)
        f = tonique * 2 ** (accord[0] / 12) / 2
        poser(basse, k * pas, np.tanh(1.6 * np.sin(2 * np.pi * f * x)) * env * 0.3)
        gamme = [accord[j % 3] + 12 * (1 + j // 3) for j in range(6)]
        for j in range(par_accord):
            # Des silences et de petites variantes, pour que la mélodie respire.
            if j and r.random() < 0.16:
                continue
            note = gamme[int(dessin[j]) if r.random() < 0.8 else int(r.integers(6))]
            y = np.arange(int(3.2 * FE)) / FE
            c = INSTRUMENTS[instrument](tonique * 2 ** (note / 12), y, r) * np.minimum((3.2 - y) / 0.4, 1)
            c *= r.uniform(0.17, 0.26) * (1.15 if j == 0 else 1)
            g = r.uniform(0.3, 0.7)
            poser(melodie, k * pas + j * pas / par_accord + r.uniform(0, 0.018), np.stack([c * g, c * (1 - g)]) * 2)

    # Le cœur : deux coups rapprochés puis un silence, entre 50 et 62 battements par minute.
    coeur, creux = np.zeros(n), np.ones(n)
    if force_coeur:
        battements = accords * max(1, round(pas / r.uniform(0.97, 1.2)))
        periode = duree / battements
        y = np.arange(int(0.45 * FE)) / FE
        # Les harmoniques vers 100 et 150 Hz le gardent audible sur un haut-parleur de téléphone.
        phase = 2 * np.pi * (48 * y + 1.6 * (1 - np.exp(-28 * y)))
        coup = (np.sin(phase) + 0.45 * np.sin(2 * phase) + 0.22 * np.sin(3 * phase)) * np.exp(-11 * y) * np.minimum(y / 0.006, 1)
        for k in range(battements):
            poser(coeur, k * periode, coup * 0.75 * force_coeur)
            poser(coeur, k * periode + 0.29, coup * 0.48 * force_coeur)
            creux = np.minimum(creux, 1 - 0.35 * np.exp(-4 * ((t - k * periode) % duree)))

    def cercle(x, h):
        return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(h, n), n)

    def grave(x, limite):
        return np.fft.irfft(np.fft.rfft(x) / (1 + (f_axe / limite) ** 4), n)

    sortie = []
    for c in range(2):
        L = min(int(3.2 * FE), n)
        z = np.arange(L) / FE
        echo = grave(np.pad(r.normal(size=L) * np.exp(-1.9 * z) * np.minimum(z / 0.02, 1), (0, n - L)), 3800)
        echo /= np.sqrt((echo ** 2).sum())
        sec = grave(force_nappe * grave(nappe[c], 1500) * creux + melodie[c], coupure)
        souffle = grave(r.normal(size=n), 700) * 0.02 * (1 + 0.5 * np.sin(2 * np.pi * t / duree * 3))
        sortie.append(0.8 * sec + 0.6 * cercle(sec, echo) + 0.7 * force_basse * basse * creux + 0.7 * coeur + souffle)
    x = np.stack(sortie)
    x -= x.mean(1, keepdims=True)
    x = np.tanh(x / np.abs(x).max())
    return x / np.abs(x).max() * 0.85


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--duree", type=float, required=True)
    ap.add_argument("--graine", type=int, default=1)
    ap.add_argument("--style", choices=["auto", *STYLES], default="auto")
    ap.add_argument("--sortie", required=True)
    a = ap.parse_args()
    style = choisir_style(a.graine) if a.style == "auto" else a.style
    x = composer(a.duree, a.graine, style)
    with wave.open(a.sortie, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(FE)
        w.writeframes((x.T * 32767).astype("<i2").tobytes())
    print(f"Musique : {style}, morceau n° {a.graine}")
