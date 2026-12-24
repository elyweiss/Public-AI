"""Contrôle les choix du lancement et les répartit entre les machines."""
import json
import os
import re
import unicodedata
from pathlib import Path

ici = Path(__file__).parent
palettes = json.loads((ici / "couleurs.json").read_text(encoding="utf-8"))
MACHINES, IMAGES = 15, 150


def propre(x):
    x = unicodedata.normalize("NFKD", x).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", x.lower())


demande = [propre(c) for c in os.environ["COULEURS"].split(",") if c.strip()]
couleurs = list(palettes) if demande == ["toutes"] else list(dict.fromkeys(demande))
inconnues = [c for c in couleurs if c not in palettes]
if inconnues or not couleurs:
    raise SystemExit(f"::error::couleurs possibles : {', '.join(palettes)} ou « toutes »")
graine = os.environ["VARIATION"].strip()
if not re.fullmatch(r"[1-9]\d{0,4}", graine):
    raise SystemExit("::error::variation : un nombre entre 1 et 99999")

pas = IMAGES // MACHINES
with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
    f.write(f"couleurs={json.dumps(couleurs)}\nliste={','.join(couleurs)}\n")
    f.write(f"parties={json.dumps([f'{i}:{i + pas}:1' for i in range(0, IMAGES, pas)])}\n")
print(f"{len(couleurs)} vidéo(s) : {', '.join(couleurs)}")
