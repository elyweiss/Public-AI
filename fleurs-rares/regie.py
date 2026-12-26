"""Contrôle les choix du lancement et les répartit entre les machines.

« quotidien » choisit cinq scènes et quinze couleurs, différentes chaque jour, et donne à
chaque vidéo son heure de publication. « collection » lit collection.json : plusieurs fleurs, chacune avec ses couleurs.
Sinon, une seule fleur dans les couleurs demandées.
"""
import json
import os
import random
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

ici = Path(__file__).parent
palettes = json.loads((ici / "couleurs.json").read_text(encoding="utf-8"))
MACHINES, IMAGES = 15, 150
# Première publication à 8 h GMT, le temps de tout calculer ; puis une toutes les 1 h 36, soit 15 en 24 heures.
PREMIERE, ECART = 8, timedelta(minutes=96)
SCENES = [
    ("pavot-bleu", "champ"), ("reine-de-la-nuit", "champ"), ("lycoris", "champ"), ("orchidee-fantome", "champ"),
    ("fleur-chauve-souris", "champ"), ("camelia-middlemist", "solo"), ("lycoris", "solo"), ("reine-de-la-nuit", "solo"), ("liane-de-jade", "solo"),
]


def programme(jour):
    r = random.Random(jour)
    scenes, teintes = r.sample(SCENES, 5), r.sample([c for c in palettes if c != "noir"], 15)
    return [{"fleur": f, "ambiance": a, "variation": jour % 99999 + 1, "couleurs": teintes[3 * i:3 * i + 3]} for i, (f, a) in enumerate(scenes)]


def propre(x):
    x = unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", x.lower())


debut = None
if os.environ["FLEUR"] == "quotidien":
    debut = datetime.now(timezone.utc).replace(hour=PREMIERE, minute=0, second=0, microsecond=0)
    lots = programme(debut.toordinal())
elif os.environ["FLEUR"] == "collection":
    lots = json.loads((ici / "collection.json").read_text(encoding="utf-8"))
else:
    lots = [{"fleur": os.environ["FLEUR"], "ambiance": os.environ["AMBIANCE"], "variation": os.environ["VARIATION"].strip(), "couleurs": os.environ["COULEURS"].split(",")}]

pas = IMAGES // MACHINES
parties, videos = [], []
for lot in lots:
    demande = [propre(c) for c in lot["couleurs"] if str(c).strip()]
    couleurs = list(palettes) if demande == ["toutes"] else list(dict.fromkeys(demande))
    if not couleurs or any(c not in palettes for c in couleurs):
        raise SystemExit(f"::error::couleurs possibles : {', '.join(palettes)} ou « toutes »")
    if not re.fullmatch(r"[a-z-]+", lot["fleur"]) or not re.fullmatch(r"[1-9]\d{0,4}", str(lot["variation"])):
        raise SystemExit("::error::fleur inconnue, ou variation qui n'est pas un nombre entre 1 et 99999")
    if lot["ambiance"] not in ("champ", "solo"):
        raise SystemExit("::error::ambiance : champ ou solo")
    scene = {"fleur": lot["fleur"], "ambiance": lot["ambiance"], "variation": str(lot["variation"]),
             "dossier": f"{lot['fleur']}-{lot['ambiance']}-{lot['variation']}"}
    parties += [{**scene, "couleurs": ",".join(couleurs), "images": f"{i}:{i + pas}:1"} for i in range(0, IMAGES, pas)]
    videos += [{**scene, "couleur": c} for c in couleurs]
# Un morceau neuf par vidéo et par lancement ; les styles se suivent, donc deux vidéos voisines diffèrent.
for i, v in enumerate(videos):
    v["musique"] = str(int(os.environ.get("GITHUB_RUN_ID", 1)) * 256 + i)
if debut:
    # Les couleurs d'une même scène sont réparties dans la journée.
    for rang, v in enumerate(videos[i] for c in range(3) for i in range(c, len(videos), 3)):
        v["creneau"] = f"{debut + rang * ECART:%Y%m%dT%H%M}"
if len(parties) > 256 or len(videos) > 256:
    raise SystemExit("::error::17 scènes au plus par lancement")

with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
    f.write(f"parties={json.dumps(parties)}\nvideos={json.dumps(videos)}\n")
    f.write(f"dossiers={' '.join(v['dossier'] + '/' + v['couleur'] for v in videos)}\n")
print(f"{len(videos)} vidéo(s) à partir de {len(lots)} scène(s)")
