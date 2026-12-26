"""Contrôle les choix du lancement et les répartit entre les machines.

« collection » lit collection.json : plusieurs fleurs, chacune avec ses couleurs.
Sinon, une seule fleur dans les couleurs demandées.
"""
import json
import os
import re
import unicodedata
from pathlib import Path

ici = Path(__file__).parent
palettes = json.loads((ici / "couleurs.json").read_text(encoding="utf-8"))
MACHINES, IMAGES = 15, 150


def propre(x):
    x = unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", x.lower())


if os.environ["FLEUR"] == "collection":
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
if len(parties) > 256 or len(videos) > 256:
    raise SystemExit("::error::17 scènes au plus par lancement")

with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
    f.write(f"parties={json.dumps(parties)}\nvideos={json.dumps(videos)}\n")
    f.write(f"dossiers={' '.join(v['dossier'] + '/' + v['couleur'] for v in videos)}\n")
print(f"{len(videos)} vidéo(s) à partir de {len(lots)} scène(s)")
