"""Contrôle les choix du lancement et les répartit entre les machines.

« semaine » donne les vidéos du jour parmi les 100 de la semaine, avec leur heure de publication.
« essai » fait une vidéo de test par décor. « collection » lit collection.json : plusieurs fleurs, chacune avec ses couleurs.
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
# La semaine : 100 vidéos à parts égales sur sept jours, soit une toutes les 1 h 40 min 48 s.
# Chaque nuit à 0 h GMT, on fabrique celles des 24 heures qui commencent à 18 h GMT.
PREMIER_JOUR, JOURS, NOMBRE = datetime(2026, 12, 27, tzinfo=timezone.utc), 7, 100
ECART, DEPART = timedelta(days=JOURS) / NOMBRE, timedelta(hours=18)
FLEURS = [
    ("pavot-bleu", "champ"), ("reine-de-la-nuit", "champ"), ("lycoris", "champ"), ("orchidee-fantome", "champ"),
    ("fleur-chauve-souris", "champ"), ("camelia-middlemist", "solo"), ("lycoris", "solo"), ("reine-de-la-nuit", "solo"), ("liane-de-jade", "solo"),
]
# Les couleurs qui vont à chaque décor de nature.
NATURE = {
    "pluie": ["neon", "galaxie", "rose", "turquoise", "violet", "aurore", "bleu"],
    "neige": ["bleu", "glacier", "lune", "aurore", "blanc", "turquoise", "violet"],
    "tornade": ["crepuscule", "glacier", "braise", "galaxie", "lune", "opale", "bleu"],
    "desert": ["or", "braise", "crepuscule", "rose", "lune", "rubis", "opale"],
    "mer": ["bleu", "aurore", "turquoise", "glacier", "galaxie", "lune", "emeraude"],
    "aurore-boreale": ["aurore", "vert", "galaxie", "emeraude", "turquoise", "violet", "neon"],
    "volcan": ["braise", "rouge", "or", "rubis", "crepuscule", "neon", "rose"],
    "meduses": ["galaxie", "neon", "bleu", "rose", "aurore", "opale", "turquoise"],
    "foret": ["emeraude", "vert", "turquoise", "lune", "aurore", "bleu", "or"],
    "automne": ["braise", "or", "rouge", "rubis", "rose", "crepuscule", "violet"],
}


def semaine():
    """Les 100 vidéos, toujours les mêmes : chacune a son décor, sa couleur et sa disposition."""
    r = random.Random(2026)
    liste, tour, fleurs, teintes = [], 0, [], [c for c in palettes if c != "noir"]
    while len(liste) < NOMBRE:
        # Une dizaine de décors, et trois fleurs placées entre eux : jamais deux fois de suite le même style.
        decors = r.sample(list(NATURE), len(NATURE))
        while liste and liste[-1][0] == decors[0]:
            r.shuffle(decors)
        bloc = [(d, "nature", NATURE[d][tour % len(NATURE[d])]) for d in decors]
        for place in (8, 5, 2):
            fleurs = fleurs or r.sample(FLEURS, len(FLEURS))
            bloc.insert(place, (*fleurs.pop(), r.choice(teintes)))
        liste += bloc
        tour += 1
    return liste[:NOMBRE]


def propre(x):
    x = unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", x.lower())


choix, creneaux = os.environ["FLEUR"], []
if choix == "semaine":
    jour = (datetime.now(timezone.utc) - PREMIER_JOUR).days
    if not 0 <= jour < JOURS:
        lots = []
        print("La semaine de publication est finie ou pas commencée : rien à fabriquer.")
    else:
        rangs = [k for k in range(NOMBRE) if jour <= k * ECART / timedelta(days=1) < jour + 1]
        toutes = semaine()
        lots = [{"fleur": toutes[k][0], "ambiance": toutes[k][1], "variation": k + 1, "couleurs": [toutes[k][2]]} for k in rangs]
        creneaux = [PREMIER_JOUR + DEPART + k * ECART for k in rangs]
elif choix == "essai":
    lots = [{"fleur": d, "ambiance": "nature", "variation": 1, "couleurs": c[:1]} for d, c in NATURE.items()]
    MACHINES = 3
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
    if lot["fleur"] in NATURE:
        lot["ambiance"] = "nature"
    if lot["ambiance"] not in ("champ", "solo", "nature"):
        raise SystemExit("::error::ambiance : champ ou solo")
    scene = {"fleur": lot["fleur"], "ambiance": lot["ambiance"], "variation": str(lot["variation"]),
             "dossier": f"{lot['fleur']}-{lot['ambiance']}-{lot['variation']}"}
    parties += [{**scene, "couleurs": ",".join(couleurs), "images": f"{i}:{i + pas}:1"} for i in range(0, IMAGES, pas)]
    videos += [{**scene, "couleur": c} for c in couleurs]
# Un morceau neuf par vidéo et par lancement ; les styles se suivent, donc deux vidéos voisines diffèrent.
for i, v in enumerate(videos):
    v["musique"] = str(int(os.environ.get("GITHUB_RUN_ID", 1)) * 256 + i)
# Où ranger chaque vidéo sur MEGA. Celles de la semaine attendent avec leur heure de publication devant le nom.
for i, v in enumerate(videos):
    v["rangement"] = (f"videos/fleurs-rares/a-publier/{creneaux[i]:%Y%m%dT%H%M}_" if creneaux
                      else "videos/teste videos de la semaine/" if os.environ.get("QUALITE") == "essai" else "videos/fleurs-rares/")
if len(parties) > 256 or len(videos) > 256:
    raise SystemExit("::error::17 scènes au plus par lancement")

with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
    f.write(f"parties={json.dumps(parties)}\nvideos={json.dumps(videos)}\n")
    f.write(f"dossiers={' '.join(v['dossier'] + '/' + v['couleur'] for v in videos)}\n")
    f.write(f"vide={str(not videos).lower()}\n")
print(f"{len(videos)} vidéo(s) à partir de {len(lots)} scène(s)")
