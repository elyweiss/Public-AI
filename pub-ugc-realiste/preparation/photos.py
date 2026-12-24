"""Prépare les photos de la pub : décor sans tache, sac détouré aux bords adoucis, photo en salle, contenu, grain.
usage : python photos.py <dossier pub-avatar-realiste du dépôt privé> <sortie>"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC, OUT = sys.argv[1:3]
flou = lambda im, r: im.filter(ImageFilter.GaussianBlur(r))
# décor : la tache laissée par l'effacement de la personne disparaît dans le flou
m = Image.open(f'{SRC}/actifs/montant.jpg').convert('RGB')
z = Image.new('L', m.size); ImageDraw.Draw(z).ellipse((800, 720, 1200, 1360), fill=255)
m.paste(flou(m, 75), mask=flou(z, 45)); m.save(f'{OUT}/montant.jpg', quality=93)
# sac : bord rentré de quelques pixels puis adouci, couleurs intactes
s = Image.open(f'{SRC}/actifs/sac.png').convert('RGBA')
s.putalpha(flou(s.getchannel('A').filter(ImageFilter.MinFilter(7)), 1.1)); s.save(f'{OUT}/sac.png')
# photo en salle : la personne derrière est un peu plus floue, le sac et le montant restent nets
p = Image.open(f'{SRC}/originaux/photo-salle.png').convert('RGB')
g = Image.new('L', p.size); ImageDraw.Draw(g).polygon([(330, 0), (1080, 0), (1080, 1350), (650, 1350), (650, 800), (580, 660), (470, 560), (430, 380)], fill=255)
q = p.copy(); q.paste(flou(p, 5), mask=flou(g, 9)); q.save(f'{OUT}/salle.jpg', quality=94)
# calque de la personne seule, pour ses répétitions
g = Image.new('L', p.size); ImageDraw.Draw(g).polygon([(640, 60), (1080, 0), (1080, 1350), (720, 1350), (700, 760), (560, 560), (520, 420), (560, 160)], fill=255)
c = q.convert('RGBA'); c.putalpha(flou(g, 26)); c.save(f'{OUT}/personne.png')
Image.open(f'{SRC}/originaux/photo-contenu.png').convert('RGB').save(f'{OUT}/contenu.jpg', quality=94)
n = np.random.default_rng(1).normal(128, 34, (512, 512)).clip(0, 255).astype('uint8'); flou(Image.fromarray(n), .6).save(f'{OUT}/grain.png')
