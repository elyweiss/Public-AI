#!/usr/bin/env python3
"""Rassemble ce que Kaggle doit recevoir, à plat dans un dossier.

Usage : preparer_paquet.py <depot prive> <projet> "<scenes>" <sortie> [5B|14B] [clips]
clips : seulement les scènes demandées, sans voix ni montage.
Les scènes sont celles de « Avatar IA scènes » (avatar-ia/scenes/*.json, avec le champ "chaine") ; les textes viennent de briefs/<projet>.json.
"""
import json
import shutil
import sys
from pathlib import Path

prive, projet, noms, sortie = Path(sys.argv[1]), sys.argv[2], sys.argv[3].split(), Path(sys.argv[4])
modele = sys.argv[5] if len(sys.argv) > 5 else "5B"
clips = "clips" in sys.argv[6:]
ici = Path(__file__).resolve().parent
sortie.mkdir(parents=True, exist_ok=True)
brief = json.loads((prive / "briefs" / f"{projet}.json").read_text(encoding="utf-8"))
scenes = []
for nom in noms:
    s = json.loads((prive / "avatar-ia/scenes" / f"{nom}.json").read_text(encoding="utf-8"))
    photo = f"{s['chaine']}.jpg"
    shutil.copy(prive / "avatar-ia" / s["photo"], sortie / photo)
    scenes.append({"id": s["chaine"], "source": nom, "photo": photo, "texte": s["texte"], "inverser": s.get("inverser", False),
                   **{k: s[k] for k in ("graine", "largeur", "hauteur", "images", "images_par_seconde")}})
scenes.sort(key=lambda s: s["id"])
if not clips and [s["id"] for s in scenes] != [s["scene"] for s in brief["scenes"]]:
    sys.exit("::error::les scènes demandées ne correspondent pas aux textes du projet")
(sortie / "projet.json").write_text(json.dumps({"nom": projet, "modele": modele, "clips": clips, "scenes": scenes}, ensure_ascii=False, indent=2), encoding="utf-8")
(sortie / "voix.json").write_text(json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8")
for f in (ici / "video_kaggle.py", ici / "video14_kaggle.py", ici / "montage_kaggle.py", ici.parent / "scripts/generate_audio_qwen.py", ici.parent / "scripts/preparer_montage.py"):
    shutil.copy(f, sortie / f.name)
print(f"Paquet prêt : {len(scenes)} scènes")
