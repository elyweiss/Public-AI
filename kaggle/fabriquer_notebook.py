#!/usr/bin/env python3
"""Écrit le notebook Kaggle. Usage : fabriquer_notebook.py <sortie.ipynb> [envoi]

envoi : numéro écrit dans projet.json, pour refuser un paquet d'un lancement précédent."""
import json
import sys

T, C = "markdown", "code"
cellules = [
    (T, """# Vidéo avec voix off, sur Kaggle

Photos → **Wan 2.2** (animation) → **Qwen3-TTS** (ta voix) → vidéo finale avec sous-titres.

**Avant de lancer**
1. *Settings → Accelerator* : **GPU T4 x2**, et *Internet* : **On** (Kaggle demande un numéro de téléphone vérifié).
2. *Add Input → Upload* : un dataset **privé** avec `paquet-seance-gourde.zip` et ton extrait `ma-voix.wav` (sur MEGA, dossier `voix`).
3. *Run All*. Pour fermer la page pendant le calcul : *Save Version → Save & Run All*."""),
    (C, """import json, os, shutil, subprocess, sys, time
from pathlib import Path
import torch

cartes = torch.cuda.device_count()
assert cartes, "Aucune carte graphique : choisis GPU T4 x2 dans Settings > Accelerator"
print("Cartes :", [torch.cuda.get_device_name(i) for i in range(cartes)])

entrees = Path("/kaggle/input")
projets = sorted(entrees.rglob("projet.json"))
assert projets, "Paquet introuvable : ajoute le paquet avec Add Input"
# Kaggle range les fichiers à sa façon : le paquet est remis en ordre ici.
PAQUET = Path("/tmp/paquet")
for motif, dossier in (("*.json", "."), ("*.jpg", "images"), ("*.py", "scripts")):
    (PAQUET / dossier).mkdir(parents=True, exist_ok=True)
    for f in entrees.rglob(motif): shutil.copy(f, PAQUET / dossier / f.name)
voix = [p for p in sorted(entrees.rglob("*")) if p.suffix.lower() in {".wav", ".mp3", ".m4a", ".ogg", ".flac"}]
assert len(voix) == 1, f"Il faut un seul fichier audio, ma-voix.wav. Trouvés : {[p.name for p in voix]}"
TRAVAIL = Path("/kaggle/working/travail"); (TRAVAIL / "brut/voix").mkdir(parents=True, exist_ok=True)
ENVOI = "@ENVOI@"
PROJET = json.loads((PAQUET / "projet.json").read_text())
GRAND, CLIPS = PROJET.get("modele") == "14B", PROJET.get("clips", False)
assert not ENVOI or PROJET.get("envoi") == ENVOI, "Kaggle a donné un ancien paquet"
for f in entrees.rglob("*.mp4"): shutil.copy(f, TRAVAIL / "brut" / f.name)  # scènes déjà faites
os.environ["HF_HOME"] = "/tmp/hf"

def lancer(*commande, carte=None, attendre=True):
    env = dict(os.environ)
    if carte is not None: env["CUDA_VISIBLE_DEVICES"] = str(carte)
    p = subprocess.Popen([str(c) for c in commande], env=env)
    if attendre and p.wait(): raise SystemExit("Arrêt : lis l'erreur juste au-dessus")
    return p

DEBUT, temps = time.time(), {}
def noter(nom):
    temps[nom] = round(time.time() - DEBUT - sum(temps.values()))
    print(nom, ":", temps[nom], "s")

print(len(list((PAQUET / "images").iterdir())), "images | voix :", voix[0].name)"""),
    (C, """!apt-get update -qq && apt-get install -y -qq sox libsox-fmt-all ffmpeg > /dev/null
!pip install -q qwen-tts diffusers==0.35.2 gguf ftfy
!pip list 2>/dev/null | grep -iE "^(torch|transformers|diffusers|gguf|qwen)"
noter("installation")"""),
    (T, "## 1. La voix (Qwen3-TTS)\nLes textes viennent de `voix.json`, mot pour mot."),
    (C, """from IPython.display import Audio, Video, display
if not CLIPS:
    lancer("ffmpeg", "-v", "error", "-y", "-i", voix[0], "-ar", "24000", "-ac", "1", "/tmp/extrait.wav")
    lancer(sys.executable, PAQUET / "scripts/generate_audio_qwen.py", "--script", PAQUET / "voix.json", "--reference", "/tmp/extrait.wav",
           "--sortie", TRAVAIL / "brut/voix", "--duree-min", "0", carte=0)
    display(Audio(str(TRAVAIL / "brut/voix/complet.wav")))
noter("voix")"""),
    (T, "## 2. Les vidéos (Wan 2.2)\nLes scènes sont partagées entre les cartes, comme la matrix de GitHub. Une scène déjà faite n'est pas recalculée."),
    (C, """from huggingface_hub import hf_hub_download
if not GRAND: hf_hub_download("hum-ma/Wan2.2-TI2V-5B-Turbo-GGUF", "Wan2_2-TI2V-5B-Turbo-Q8_0.gguf")
if not GRAND: hf_hub_download("Wan-AI/Wan2.2-TI2V-5B-Diffusers", "vae/diffusion_pytorch_model.safetensors")
programme = PAQUET / "scripts/video_kaggle.py"
noter("modeles")
lancer(sys.executable, programme, "textes", PAQUET, TRAVAIL, carte=0)
noter("consignes")
if GRAND:  # une moitié du modèle par carte
    calculs = [lancer(sys.executable, PAQUET / "scripts/video14_kaggle.py", m, PAQUET, TRAVAIL, *(["ensemble"] if cartes > 1 else []), carte=i % cartes, attendre=cartes == 1) for i, m in enumerate(("haut", "bas"))]
else:
    calculs = [lancer(sys.executable, programme, "videos", PAQUET, TRAVAIL, i, cartes, carte=i, attendre=False) for i in range(cartes)]
while any(p.poll() is None for p in calculs):
    if any(p.poll() for p in calculs):  # inutile d'attendre l'autre carte
        for p in calculs: p.poll() is None and p.kill()
    time.sleep(2)
codes = [p.returncode for p in calculs]
assert not any(codes), "Une scène a échoué : relance cette cellule, les scènes finies sont gardées"
noter("videos")"""),
    (T, "## 3. Le montage"),
    (C, """FINAL = Path("/kaggle/working/final.mp4")
if not CLIPS:
    lancer(sys.executable, PAQUET / "scripts/preparer_montage.py", "--brief", PAQUET / "voix.json", "--brut", TRAVAIL / "brut", "--sortie", TRAVAIL / "pret")
    lancer(sys.executable, PAQUET / "scripts/montage_kaggle.py", TRAVAIL / "pret", FINAL)
noter("montage")
temps["scenes"] = {f.stem[6:]: json.loads(f.read_text()) for f in sorted(TRAVAIL.glob("temps-*.json"))}
temps["cartes"] = cartes
Path("/kaggle/working/temps.json").write_text(json.dumps(temps, indent=2))
if not CLIPS: display(Video(str(FINAL), embed=True, width=360))
print("À télécharger dans Output : final.mp4, et chaque scène dans travail/brut")"""),
]
envoi = sys.argv[2] if len(sys.argv) > 2 else ""
cellules = [(g, s.replace("@ENVOI@", envoi)) for g, s in cellules]
nb = {"nbformat": 4, "nbformat_minor": 4, "metadata": {
    "kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}, "language_info": {"name": "python"},
    "kaggle": {"accelerator": "nvidiaTeslaT4", "isInternetEnabled": True, "isGpuEnabled": True, "language": "python", "sourceType": "notebook", "dataSources": []}},
    "cells": [{"cell_type": g, "metadata": {}, "source": s.splitlines(keepends=True), **({"execution_count": None, "outputs": []} if g == C else {})} for g, s in cellules]}
json.dump(nb, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
