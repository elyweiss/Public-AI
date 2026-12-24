"""Rend une partie de la pub : à chaque image, le décor réel, l'avatar qui suit le geste relevé, puis le texte.
usage : python film.py <dossier privé> <voix.json> <numéro de partie, à partir de 0> <nombre de parties> <sortie.mp4>
        python film.py <dossier privé> <voix.json> images <secondes,secondes...> <dossier>     (images fixes de contrôle)"""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont

ICI = Path(__file__).resolve().parent
PRIVE, VOIX = Path(sys.argv[1]), json.load(open(sys.argv[2]))
FILM = json.load(open(PRIVE / "film.json"))
L, H, IPS = 1080, 1920, 30
POLICE = str(ICI.parent / "polices/Montserrat-ExtraBold.ttf")
ECH = int(os.environ.get("ECHANTILLONS", FILM["echantillons"]))


def coupes():
    """Un plan par phrase ; la coupe tombe juste avant le premier mot."""
    d = [0] + [round((p["a"] - .12) * IPS) for p in VOIX["phrases"][1:]] + [round(VOIX["fin"] * IPS)]
    return list(zip(d[:-1], d[1:]))


def temps_source(p, n, duree):
    """Image (fractionnaire) du plan filmé à montrer à la n-ième image du plan monté."""
    a, b = p["images"]; v = p.get("vitesse", 1); m = p.get("mode", "aller")
    if m == "etirer": return a + (b - a) * n / max(1, duree - 1)
    if m == "boucle": return a + (n * v) % (b - a)
    if m == "tenir":                                                   # joue, puis va et vient sur la fin
        if n * v <= b - a: return a + n * v
        t = p["tenue"]; q = (n * v - (b - a)) % (2 * t); return b - (q if q < t else 2 * t - q)
    q = (n * v) % (2 * (b - a)); return a + (q if q <= b - a else 2 * (b - a) - q)       # aller-retour


class Lecteur:
    """Images d'un petit fichier vidéo, gardées en mémoire."""
    def __init__(self, f, gris=False):
        v = cv2.VideoCapture(str(f)); self.i = []
        while True:
            ok, a = v.read()
            if not ok: break
            self.i.append(a[..., 0].copy() if gris else a)
        if not self.i: sys.exit(f"::error::{f} illisible")
    def __call__(self, k):
        a = int(k); u = k - a; b = min(a + 1, len(self.i) - 1); a = min(a, len(self.i) - 1)
        return self.i[a] if u < .02 else cv2.addWeighted(self.i[a], 1 - u, self.i[b], u, 0)


def groupes(mots, d, f, larg):
    """Quelques mots à la fois, toujours sur une seule ligne, coupés après la ponctuation."""
    r, l = [], []
    for m in mots:
        if l and d.textlength(" ".join(x["t"] for x in l + [m]), f) > larg: r.append(l); l = []
        l.append(m)
        if m["t"][-1] in ".?!,": r.append(l); l = []
    return r + ([l] if l else [])


def texte(im, p, phrase, t, dans):
    q = Image.fromarray(cv2.cvtColor(im, cv2.COLOR_BGR2RGB)); d = ImageDraw.Draw(q, "RGBA")
    e = 1 - (1 - min(1, dans / 9)) ** 3
    f = ImageFont.truetype(POLICE, 82); y = 232 - 26 * (1 - e)
    for i, l in enumerate(p["titre"]):
        w = d.textlength(l, f); x = (L - w) / 2; a = int(255 * e)
        if i == p.get("accent", 1):
            d.rounded_rectangle((x - 30, y - 4, x + w + 30, y + 102), 22, (87, 214, 20, a)); d.text((x, y), l, (10, 20, 12, a), f)
        else: d.text((x, y), l, (255, 255, 255, a), f, stroke_width=5, stroke_fill=(0, 0, 0, a // 2))
        y += 116
    f = ImageFont.truetype(POLICE, 72); y = 1548; s = d.textlength(" ", f)
    g = [x for x in groupes(phrase["mots"], d, f, 860) if x[0]["a"] - .08 <= t]
    if g and t < g[-1][-1]["b"] + .5:
        l = g[-1]; x = (L - sum(d.textlength(m["t"], f) for m in l) - s * (len(l) - 1)) / 2
        for m in l:
            actif = m["a"] - .04 <= t < m["b"] + .03
            d.text((x, y), m["t"], (150, 245, 60, 255) if actif else (255, 255, 255, 255), f, stroke_width=8, stroke_fill=(8, 12, 16, 235)); x += d.textlength(m["t"], f) + s
    return cv2.cvtColor(np.asarray(q), cv2.COLOR_RGB2BGR)


VOILE = None
def habiller(v):
    """Place la vue au centre et prolonge le décor, flou et assombri, au-dessus et au-dessous."""
    global VOILE
    h = v.shape[0]; haut = (H - h) // 2 + 20
    p = cv2.resize(v, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA); e = H / 4 / p.shape[0]
    p = cv2.resize(p, None, fx=e, fy=e); x = (p.shape[1] - L // 4) // 2; p = cv2.GaussianBlur(p[:, x:x + L // 4], (0, 0), 13)
    f = cv2.resize(p, (L, H), interpolation=cv2.INTER_CUBIC).astype(np.float32) * .62
    if VOILE is None or VOILE.shape[0] != h:
        r = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / 90, 0, 1); VOILE = (r * r * (3 - 2 * r)).astype(np.float32)[:, None, None]
    f[haut:haut + h] = f[haut:haut + h] * (1 - VOILE) + v * VOILE
    return np.clip(f, 0, 255).astype(np.uint8)


class Plan:
    def __init__(self, p):
        self.p = p; D = PRIVE / "decors"; self.decor = Lecteur(D / f"{p['nom']}.mp4"); self.devant = None
        if (D / f"{p['nom']}-devant.mp4").exists(): self.devant = Lecteur(D / f"{p['nom']}-devant.mp4", True)
        self.tmp = os.path.join(tempfile.mkdtemp(), "a.png")
        if p.get("avatar", True):
            import cinema as c
            self.c = c; (self.s, self.C, self.P, self.o, self.ho, self.pts, _) = c.monter(p)
            self.pose = c.Pose(self.C, PRIVE / "gestes" / f"{p['nom']}.json", p["mains"]); self.pose.parle = p.get("parle", 0)
            self.obj = c.Objet({**self.pose.d["objet"], **p.get("objet", {})}) if "objet" in self.pose.d else None
            self.s.render.image_settings.file_format = "PNG"; self.s.render.image_settings.color_mode = "RGBA"; self.s.render.image_settings.compression = 0

    def rendre(self, k, x0):
        d = self.pose.d; self.c.cadrer(self.s, d["f"], d["centre"], x0, self.p["large"], 606, L)
        G = self.c.poser(self.P, self.o, self.ho, self.pts, self.C, self.pose, k)
        if self.obj: self.obj.poser(k, self.pose, G, d["f"], d["centre"])
        self.s.render.filepath = self.tmp; self.c.bpy.ops.render.render(write_still=True)
        return cv2.imread(self.tmp, cv2.IMREAD_UNCHANGED), G

    def image(self, n, duree, graine):
        from compo import assembler, fenetre
        p = self.p; k = temps_source(p, n, duree); cad = np.array(p["cadre"]); x0 = float(np.interp(k, cad[:, 0], cad[:, 1])); la = p["large"]
        z = p.get("zoom")
        if not p.get("avatar", True):
            h = round(L * 606 / la / 2) * 2; return habiller(fenetre(self.decor(k), x0, la, (L, h)))
        sous = p.get("flou_bouge", 1)
        if sous > 1:                                                    # flou de mouvement, obturateur ouvert une demi-image
            self.s.cycles.samples = max(8, ECH // sous); s = 0; al = 0; N = len(self.pose.t) - 1; G = None
            for j in range(sous):
                a, g = self.rendre(min(max(k + ((j + .5) / sous - .5) * .5, 0), N), x0); a = a.astype(np.float32)
                s = s + a[..., :3] * a[..., 3:]; al = al + a[..., 3:]; G = g if j == sous // 2 else G
            a = np.concatenate([s / np.maximum(al, 1e-3), al / sous], 2).clip(0, 255).astype(np.uint8)
        else: self.s.cycles.samples = ECH; a, G = self.rendre(k, x0)
        m = None
        if p.get("mains_devant"):
            m = self.c.masque_mains(self.P, self.pose, G, self.C, self.pose.d["f"], self.pose.d["centre"], x0, la, (a.shape[1], a.shape[0]), p["mains_devant"])
        return habiller(assembler(self.decor(k), self.devant(k) if self.devant else None, a, m, x0, la, p.get("flou", .9), graine=graine))


def main():
    cp = coupes(); assert len(cp) == len(FILM["plans"]), "un plan par phrase"
    total = cp[-1][1]
    if sys.argv[3] == "images":
        voulu = [round(float(x) * IPS) for x in sys.argv[4].split(",")]; ff = None; Path(sys.argv[5]).mkdir(parents=True, exist_ok=True)
    else:
        i, n = int(sys.argv[3]), int(sys.argv[4]); voulu = range(i * total // n, (i + 1) * total // n); print(f"Images {voulu[0]} à {voulu[-1]} sur {total}", flush=True)
        ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{L}x{H}", "-r", str(IPS), "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
                               "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-g", "30", "-colorspace", "bt709", "-color_range", "tv", sys.argv[5]], stdin=subprocess.PIPE)
    cours, plan, t0 = None, None, time.time()
    for q, f in enumerate(voulu):
        j = next(j for j, (a, b) in enumerate(cp) if a <= f < b); a, b = cp[j]
        if j != cours: plan, cours = Plan(FILM["plans"][j]), j
        im = texte(plan.image(f - a, b - a, f), FILM["plans"][j], VOIX["phrases"][j], f / IPS, f - a)
        if ff: ff.stdin.write(im[..., ::-1].tobytes())
        else: cv2.imwrite(f"{sys.argv[5]}/{f:04d}.jpg", im, [1, 92])
        if q % 10 == 0: print(f"image {f}, {time.time() - t0:.0f} s", flush=True)
    if ff:
        ff.stdin.close()
        if ff.wait(): sys.exit("::error::encodage interrompu")


main()
