"""Écoute la musique : temps (battements), énergie. Aucune bibliothèque de musique : numpy et ffmpeg suffisent."""
import subprocess

import numpy as np

SR, SAUT, FEN = 22050, 256, 1024
PAS = SAUT / SR


def lire(fichier, debut=0.0, duree=None):
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{debut:.3f}", "-i", str(fichier)] + (["-t", f"{duree:.3f}"] if duree else [])
    r = subprocess.run(cmd + ["-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    if r.returncode or len(r.stdout) < 4 * SR:
        raise ValueError("audio illisible ou trop court")
    return np.frombuffer(r.stdout, "<f4").astype(np.float64)


def attaques(x):
    """Force des attaques (coups, frappes de mains) au cours du temps, toutes bandes de fréquence confondues."""
    x = np.pad(x, (FEN // 2, FEN)); v = np.lib.stride_tricks.sliding_window_view(x, FEN)[::SAUT]
    f = np.fft.rfftfreq(FEN, 1 / SR); bords = np.geomspace(60, 9000, 25)
    filtre = np.array([(f >= a) & (f < max(b, a + 45)) for a, b in zip(bords[:-1], bords[1:])], float)
    e = np.concatenate([np.abs(np.fft.rfft(v[i:i + 2000] * np.hanning(FEN), axis=1)) ** 2 @ filtre.T for i in range(0, len(v), 2000)])
    d = np.log1p(e / (np.mean(e) + 1e-12) * 100); o = np.maximum(0, d[2:] - d[:-2]).mean(1); o = np.concatenate([[0], o, [0]])
    n = int(0.5 / PAS) * 2 + 1; o = np.maximum(0, o - np.convolve(o, np.ones(n) / n, "same"))
    return o / (o.std() + 1e-9)


def periode(o):
    """Durée la plus probable d'un temps, et netteté du rythme (0 : aucun, 1 : métronome)."""
    n = len(o); c = o - o.mean(); s = np.fft.irfft(np.abs(np.fft.rfft(c, 2 * n)) ** 2)[:n] / np.arange(n, 0, -1); s /= s[0] + 1e-9
    r = np.arange(int(0.27 / PAS), min(int(1.05 / PAS), n // 3)); ac = np.array([max(s[max(0, k - 1):k + 2].max(), 0) for k in range(min(n, 5 * len(s)))])
    note = [(ac[k] + 0.6 * (ac[2 * k] if 2 * k < n else 0) + 0.4 * (ac[3 * k] if 3 * k < n else 0)) * np.exp(-0.5 * (np.log2(k * PAS / 0.48) / 0.65) ** 2) for k in r]
    k = int(r[int(np.argmax(note))]); m = max(1, min(4, int(n * 0.4) // k)); w = range(max(1, m * k - 2 * m), min(n - 1, m * k + 2 * m + 1)); best = max(w, key=lambda q: s[q])
    return best / m * PAS, float(ac[k])


def allure(o, p):
    """Durée d'un temps au fil de la musique, en pas d'analyse : elle suit les accélérations et les ralentissements."""
    n = len(o); large = min(n, int(max(6.0, 10 * p) / PAS)); sauts = max(1, int(1.0 / PAS)); k0 = p / PAS; f = np.exp(np.linspace(-0.3, 0.3, 61)); c0 = o - o.mean(); note = []
    centres = range(large // 2, max(large // 2 + 1, n - large // 2 + 1), sauts)
    for c in centres:
        x = c0[c - large // 2:c + large // 2] * np.hanning(large // 2 * 2); m = len(x); s = np.fft.irfft(np.abs(np.fft.rfft(x, 2 * m)) ** 2)[:m]; s = s / (s[0] + 1e-9)
        note.append(sum(w * np.interp(j * k0 * f, np.arange(m), s) for j, w in ((1, 1.0), (2, 0.8), (3, 0.5), (4, 0.5))))
    # chemin le plus net, sans saut brutal d'une seconde à l'autre
    note = np.array(note); i = np.arange(61); gene = 0.004 * np.abs(i[:, None] - i[None, :]); score = note[0] - 0.0006 * np.abs(i - 30); prec = []
    for q in note[1:]: t = score[:, None] - gene; prec.append(t.argmax(0)); score = t.max(0) + q - 0.0006 * np.abs(i - 30)
    ch = [int(score.argmax())]
    for q in prec[::-1]: ch.append(int(q[ch[-1]]))
    return np.interp(np.arange(n), list(centres), k0 * f[ch[::-1]])


def temps(o, p):
    """Suit les temps par programmation dynamique : régulier, mais souple si la musique accélère ou ralentit."""
    l = allure(o, p); g = np.exp(-0.5 * (np.arange(-3, 4) / 1.2) ** 2); o = np.convolve(o, g / g.sum(), "same"); n = len(o); ec = np.arange(int(l.min() * 0.55), int(l.max() * 1.9) + 1); lec = np.log(ec); score = o.copy(); prec = np.full(n, -1)
    for i in range(ec[0], n):
        j = i - ec; v = np.where(j >= 0, score[np.maximum(j, 0)] - 90 * (lec - np.log(l[i])) ** 2, -1e9); q = int(np.argmax(v))
        if v[q] > 0: score[i] += v[q]; prec[i] = i - ec[q]
    k = int(l[-1]); i = n - k + int(np.argmax(score[n - k:])); r = []
    while i >= 0: r.append(i); i = prec[i]
    return np.array(r[::-1]) * PAS


def analyser(fichier, debut=0.0, duree=None):
    x = lire(fichier, debut, duree); d = len(x) / SR; o = attaques(x); p, net = periode(o); regulier = net < 0.08
    b = np.arange(0.25, d, 0.5) if regulier else temps(o, p); p = float(np.median(np.diff(b))) if len(b) > 1 else 0.5
    b = list(b)
    while b[0] > p * 0.6: b.insert(0, b[0] - p)
    while b[-1] < d + 1.2: b.append(b[-1] + p)
    rms = np.array([np.sqrt(np.mean(x[int(t * SR):int((t + 0.5) * SR)] ** 2) + 1e-12) for t in np.arange(0, max(0.5, d - 0.5), 0.5)]); att = np.array([o[int(t / PAS):int((t + 0.5) / PAS)].mean() for t in np.arange(0, max(0.5, d - 0.5), 0.5)])
    db = 20 * np.log10(rms + 1e-6)
    return {"duree": d, "battements": [round(float(t), 3) for t in b], "periode": p, "net": net, "sans_rythme": bool(regulier), "volume": db, "attaques": att}
