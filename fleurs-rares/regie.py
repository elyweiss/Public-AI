"""Contrôle les choix du lancement et les répartit entre les machines.

« semaine » donne les 100 vidéos de la semaine, avec leur heure de publication, sauf celles déjà faites.
« fetes » donne les dix vidéos du Nouvel An.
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
IMAGES = 150
# Une scène se partage entre MACHINES machines, et SCENES scènes se calculent en même temps.
# 18 machines sur les 20 du compte : les autres workflows gardent de la place.
MACHINES, SCENES = 6, 3
# La semaine : 100 vidéos à parts égales sur sept jours, soit une toutes les 1 h 40 min 48 s.
DEPART, NOMBRE = datetime(2026, 12, 29, 18, tzinfo=timezone.utc), 100
ECART = timedelta(days=7) / NOMBRE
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

# Le Nouvel An : dix vidéos qui passent avant les autres dans la file de publication.
FETES = [
    ("feux-artifice", "or"), ("nouvel-an", "or"), ("lanternes", "braise"), ("feux-artifice", "galaxie"), ("nouvel-an", "rubis"),
    ("lanternes", "or"), ("feux-artifice", "neon"), ("nouvel-an", "bleu"), ("lanternes", "crepuscule"), ("feux-artifice", "rubis"),
]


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


choix = os.environ["FLEUR"]
if choix == "semaine":
    # Relancer ne refait pas une vidéo déjà rangée sur MEGA : son heure de publication est devant le nom.
    faites = {n[:13] for n in Path(os.environ["FAITES"]).read_text(encoding="utf-8").split()}
    lots = []
    for k, (fleur, ambiance, couleur) in enumerate(semaine()):
        creneau = f"{DEPART + k * ECART:%Y%m%dT%H%M}"
        if creneau not in faites:
            lots.append({"fleur": fleur, "ambiance": ambiance, "variation": k + 1, "couleurs": [couleur],
                         "rangement": f"videos/fleurs-rares/a-publier/{creneau}_"})
elif choix == "fetes":
    faites = {n[:7] for n in Path(os.environ["FAITES"]).read_text(encoding="utf-8").split()}
    lots = [{"fleur": d, "ambiance": "nature", "variation": k, "couleurs": [c], "rangement": f"videos/fleurs-rares/a-publier/priorite/2027-{k:02d}_"}
            for k, (d, c) in enumerate(FETES, 1) if f"2027-{k:02d}" not in faites]
elif choix == "essai":
    lots = [{"fleur": d, "ambiance": "nature", "variation": 1, "couleurs": c[:1]} for d, c in NATURE.items()]
    MACHINES, SCENES = 3, 6
elif os.environ["FLEUR"] == "collection":
    lots = json.loads((ici / "collection.json").read_text(encoding="utf-8"))
else:
    lots = [{"fleur": os.environ["FLEUR"], "ambiance": os.environ["AMBIANCE"], "variation": os.environ["VARIATION"].strip(), "couleurs": os.environ["COULEURS"].split(",")}]

pas = IMAGES // MACHINES
rangement = "videos/teste videos de la semaine/" if os.environ.get("QUALITE") == "essai" else "videos/fleurs-rares/"
# Un morceau neuf par vidéo et par lancement ; les styles se suivent, donc deux vidéos voisines diffèrent.
musique = int(os.environ.get("GITHUB_RUN_ID", 1)) * 256
scenes, dossiers = [], []
for lot in lots:
    demande = [propre(c) for c in lot["couleurs"] if str(c).strip()]
    couleurs = list(palettes) if demande == ["toutes"] else list(dict.fromkeys(demande))
    if not couleurs or any(c not in palettes for c in couleurs):
        raise SystemExit(f"::error::couleurs possibles : {', '.join(palettes)} ou « toutes »")
    if not re.fullmatch(r"[a-z-]+", lot["fleur"]) or not re.fullmatch(r"[1-9]\d{0,4}", str(lot["variation"])):
        raise SystemExit("::error::fleur inconnue, ou variation qui n'est pas un nombre entre 1 et 99999")
    if lot["fleur"] in {*NATURE, *(d for d, _ in FETES)}:
        lot["ambiance"] = "nature"
    if lot["ambiance"] not in ("champ", "solo", "nature"):
        raise SystemExit("::error::ambiance : champ ou solo")
    dossier = f"{lot['fleur']}-{lot['ambiance']}-{lot['variation']}"
    videos = [{"couleur": c, "musique": str(musique + i)} for i, c in enumerate(couleurs)]
    musique += len(couleurs)
    dossiers += [f"{dossier}/{c}" for c in couleurs]
    scenes.append({"fleur": lot["fleur"], "ambiance": lot["ambiance"], "variation": str(lot["variation"]), "dossier": dossier,
                   "rangement": lot.get("rangement", rangement), "couleurs": ",".join(couleurs), "videos": videos,
                   "parties": [f"{i}:{i + pas}:1" for i in range(0, IMAGES, pas)]})
if len(scenes) > 256:
    raise SystemExit("::error::256 scènes au plus par lancement")

with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
    f.write(f"scenes={json.dumps(scenes)}\nensemble={SCENES}\n")
    f.write(f"dossiers={' '.join(dossiers)}\n")
    f.write(f"vide={str(not scenes).lower()}\n")
print(f"{len(dossiers)} vidéo(s) à partir de {len(scenes)} scène(s)")
