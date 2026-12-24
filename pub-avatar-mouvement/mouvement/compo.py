"""Assemble une image : décor réel nettoyé, avatar, puis ce qui passe devant lui (barres, sacoche)."""
import cv2, numpy as np


def fenetre(im, x0, large, taille):
    """Découpe à précision fractionnaire puis agrandit."""
    L, H = taille; e = L / large
    M = np.array([[e, 0, -x0 * e + (e - 1) / 2], [0, e, (e - 1) / 2]], np.float32)
    return cv2.warpAffine(im, M, (L, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def assembler(decor, devant, avatar, mains, x0, large, flou=.9, grain=2.2, graine=0, teinte=(1, 1, 1), ombre=None):
    H, L = avatar.shape[:2]
    d = fenetre(decor, x0, large, (L, H)).astype(np.float32)
    o = fenetre(devant, x0, large, (L, H)).astype(np.float32) / 255 if devant is not None else np.zeros((H, L), np.float32)
    a = avatar.astype(np.float32); al = a[..., 3:] / 255; c = a[..., :3] * al
    if flou: c, al = cv2.GaussianBlur(c, (0, 0), flou), cv2.GaussianBlur(al, (0, 0), flou)[..., None]
    if ombre:
        s = cv2.GaussianBlur(al[..., 0], (0, 0), ombre[0]); s = np.roll(s, ombre[1:3], (0, 1)); d *= 1 - ombre[3] * s[..., None]
    c *= np.array(teinte, np.float32)
    if mains is not None: o = o * (1 - np.minimum(mains.astype(np.float32) / 255, 1))
    o = o[..., None]
    n = np.random.default_rng(graine).normal(0, grain, (H // 2 + 1, L // 2 + 1)).astype(np.float32); n = cv2.resize(n, (L, H))[..., None]
    v = al * (1 - o)
    return np.clip(d * (1 - v) + (c + n * al) * (1 - o), 0, 255).astype(np.uint8)
