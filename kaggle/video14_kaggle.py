#!/usr/bin/env python3
"""Anime les photos avec Wan 2.2 I2V A14B, 4 étapes : plus lent que le 5B, mais gestes et détails plus justes.

Le modèle est en deux moitiés, une par carte : la première pose le mouvement (2 étapes), la seconde les détails (2 étapes) puis décode.
  video14_kaggle.py haut <paquet> <travail> [ensemble]    ensemble : les deux moitiés tournent en même temps
  video14_kaggle.py bas  <paquet> <travail>    peut tourner en même temps : attend les fichiers de « haut »
Les consignes viennent de « video_kaggle.py textes » : le lecteur de texte est le même.
"""
import fnmatch
import gc
import os
import subprocess
import sys
import time
from pathlib import Path

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import numpy as np
import torch
from diffusers import AutoencoderKLWan, GGUFQuantizationConfig, WanImageToVideoPipeline, WanTransformer3DModel
from diffusers.quantizers.gguf.utils import dequantize_gguf_tensor
from huggingface_hub import HfApi, hf_hub_download
from PIL import Image, ImageOps

from video_kaggle import APPAREIL, CARTE, SIGMAS, charger

BASE = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"
DEPOT = "jayn7/WAN2.2-I2V_A14B-DISTILL-LIGHTX2V-4STEP-GGUF"
QUANTS = os.environ.get("QUANT", "Q5_K_M Q4_K_M Q3_K_M").split()  # du plus précis au plus léger, si la mémoire manque
GENRE = torch.float16 if CARTE else torch.float32
NOTES = [*SIGMAS, 0.0]
DORMANTS = 16  # blocs sur 40 gardés hors de la carte : sinon la version précise ne tient pas dans 15 Go


def fichier(moitie, quant):
    noms = [f for f in HfApi().list_repo_files(DEPOT) if fnmatch.fnmatch(f.lower(), f"*{moitie}*{quant.lower()}*.gguf")]
    if not noms:
        sys.exit(f"modèle {moitie} {quant} introuvable")
    return sorted(noms, key=lambda f: ("720p" in f, "1030" in f, f))[-1]  # la version la plus récente, faite pour le 720p


def liberer():
    gc.collect()
    torch.cuda.empty_cache()


class ParMorceaux(torch.nn.Module):
    """Même calcul, en 6 morceaux : moins de mémoire au même moment."""

    def __init__(self, calcul):
        super().__init__()
        self.calcul = calcul

    def forward(self, x):
        return torch.cat([self.calcul(m) for m in x.chunk(6, 1)], 1)


def deposer(bloc):
    """Le bloc dort en mémoire normale et ne passe sur la carte que le temps de son calcul (moins d'une seconde)."""
    garde = [(p, p.data) for p in bloc.parameters()]

    def avant(*_):
        for p, d in garde:
            p.data = d.to(APPAREIL)

    def apres(*_):
        for p, d in garde:
            p.data = d

    bloc.register_forward_pre_hook(avant)
    bloc.register_forward_hook(apres)


def charger_modele(moitie, quant):
    nom = fichier(moitie, quant)
    print("Modèle :", nom, flush=True)
    dit = WanTransformer3DModel.from_single_file(hf_hub_download(DEPOT, nom), config=BASE, subfolder="transformer",
                                                 quantization_config=GGUFQuantizationConfig(compute_dtype=GENRE), torch_dtype=GENRE)
    # L'horloge est compressée dans ce fichier, et diffusers lit alors mal son format : elle est remise en clair.
    for n in ("linear_1", "linear_2"):
        q = getattr(dit.condition_embedder.time_embedder, n)
        clair = torch.nn.Linear(q.in_features, q.out_features)
        clair.weight.data = dequantize_gguf_tensor(q.weight).float().clone()
        clair.bias.data = dequantize_gguf_tensor(q.bias).float().clone()
        setattr(dit.condition_embedder.time_embedder, n, clair)
    for bloc in dit.blocks:
        bloc.ffn = ParMorceaux(bloc.ffn)
    blocs, sur_carte = dit.blocks, len(dit.blocks) - DORMANTS
    dit.blocks = torch.nn.ModuleList()
    dit.to(APPAREIL)
    for i, bloc in enumerate(blocs):
        bloc.to(APPAREIL) if i < sur_carte else deposer(bloc)
    dit.blocks = blocs
    return dit


def decodeur(cote=512):
    vae = AutoencoderKLWan.from_pretrained(BASE, subfolder="vae", torch_dtype=torch.float32).to(APPAREIL)
    # Par tuiles : l'image entière ne tient pas dans 15 Go.
    vae.enable_tiling(tile_sample_min_height=cote, tile_sample_min_width=cote, tile_sample_stride_height=cote - 128, tile_sample_stride_width=cote - 128)
    return vae


class Moitie:
    def __init__(self, nom):
        self.nom, self.quants = nom, list(QUANTS)
        self.dit = charger_modele(nom, self.quants[0])

    def calculer(self, z, photo, consigne, i):
        entree = torch.cat([z, photo], 1).to(APPAREIL, GENRE)
        temps = torch.tensor([NOTES[i] * 1000], device=APPAREIL)
        return self.dit(hidden_states=entree, timestep=temps, encoder_hidden_states=consigne.to(APPAREIL, GENRE), return_dict=False)[0].float().cpu()

    def etapes(self, z, photo, consigne, numeros):
        for i in numeros:
            debut, v = time.time(), None
            while v is None:
                try:
                    v = self.calculer(z, photo, consigne, i)
                except torch.OutOfMemoryError:
                    if len(self.quants) == 1:
                        raise
                if v is None:  # hors du except, pour que la mémoire soit vraiment rendue
                    self.quants.pop(0)
                    print(f"Mémoire pleine, version plus légère : {self.quants[0]}", flush=True)
                    self.dit = None
                    liberer()
                    self.dit = charger_modele(self.nom, self.quants[0])
            z = z + (NOTES[i + 1] - NOTES[i]) * v
            liberer()
            if not torch.isfinite(z).all():
                sys.exit("le calcul a donné une image vide")
            haut_go = torch.cuda.max_memory_allocated() / 2**30 if CARTE else 0
            print(f"  étape {i + 1} : {time.time() - debut:.0f} s, {haut_go:.1f} Go au plus haut", flush=True)
        return z


def poser(chose, chemin):
    essai = chemin.with_suffix(".partiel")
    torch.save(chose, essai)
    essai.rename(chemin)


def haut(scenes, paquet, travail, consignes):
    vae = decodeur()
    chaine = WanImageToVideoPipeline(tokenizer=None, text_encoder=None, vae=vae, transformer=None, scheduler=None, boundary_ratio=0.9)
    departs = {}
    for s in scenes:
        taille = (s["largeur"], s["hauteur"])
        photo = ImageOps.fit(Image.open(paquet / "images" / s["photo"]).convert("RGB"), taille, Image.LANCZOS)
        im = chaine.video_processor.preprocess(photo, height=taille[1], width=taille[0]).to(APPAREIL, torch.float32)
        z, c = chaine.prepare_latents(im, 1, 16, taille[1], taille[0], s["images"], torch.float32, APPAREIL,
                                      torch.Generator("cpu").manual_seed(s["graine"]))
        departs[s["id"]] = z.cpu(), c.cpu()
    del vae, chaine, im, z, c
    liberer()
    moitie = Moitie("high")
    for s in scenes:
        z, c = departs[s["id"]]
        z = moitie.etapes(z, c, consignes[s["id"]], (0, 1))
        poser((z, c), travail / f"moitie-{s['id']}.pt")
        print(f"{s['id']} : mouvement posé", flush=True)
    if "ensemble" in sys.argv:  # sinon « bas » n'a pas encore commencé
        del moitie
        liberer()
        decoder(scenes, travail)


def attendre(f):
    debut = time.time()
    while not f.is_file():
        if time.time() - debut > 7200:
            sys.exit(f"{f.name} n'est pas arrivé")
        time.sleep(3)


def bas(scenes, travail, consignes):
    moitie = Moitie("low")
    for s in scenes:
        f = travail / f"moitie-{s['id']}.pt"
        attendre(f)
        z, c = torch.load(f)
        poser(moitie.etapes(z, c, consignes[s["id"]], (2, 3)), travail / f"fini-{s['id']}.pt")
        print(f"{s['id']} : détails faits", flush=True)
    del moitie
    liberer()
    decoder(scenes, travail)


def decoder(scenes, travail):
    """Les deux cartes décodent : chacune prend la prochaine scène que l'autre n'a pas prise."""
    vae = decodeur()
    moyenne = torch.tensor(vae.config.latents_mean).view(1, -1, 1, 1, 1)
    ecart = torch.tensor(vae.config.latents_std).view(1, -1, 1, 1, 1)
    clips = travail / "brut"
    clips.mkdir(exist_ok=True)
    for s in scenes:
        try:
            (travail / f"prise-{s['id']}").mkdir()
        except FileExistsError:
            continue
        attendre(travail / f"fini-{s['id']}.pt")
        z, debut = torch.load(travail / f"fini-{s['id']}.pt"), time.time()
        im = vae.decode((z * ecart + moyenne).to(APPAREIL)).sample[0].permute(1, 2, 3, 0).float().cpu().numpy()
        video = ((im + 1) * 127.5).round().clip(0, 255).astype(np.uint8)
        if s.get("inverser"):
            video = video[::-1]
        fini, essai = clips / f"{s['id']}.mp4", travail / f"partiel-{s['id']}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{s['largeur']}x{s['hauteur']}",
                        "-r", str(s["images_par_seconde"]), "-i", "-", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", str(essai)],
                       input=np.ascontiguousarray(video).tobytes(), check=True)
        essai.rename(fini)
        print(f"{s['id']} : terminée, décodée en {time.time() - debut:.0f} s", flush=True)


if __name__ == "__main__":
    etape, paquet, travail = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    travail.mkdir(parents=True, exist_ok=True)
    scenes = [s for s in charger(paquet) if not (travail / "brut" / f"{s['id']}.mp4").is_file()]
    if etape == "haut":
        for d in travail.glob("prise-*"):  # restes d'un calcul interrompu
            d.rmdir()
    consignes = torch.load(travail / "consignes.pt")["consignes"]
    with torch.no_grad():
        if not scenes:
            print("Rien à faire")
        elif etape == "haut":
            haut(scenes, paquet, travail, consignes)
        else:
            bas(scenes, travail, consignes)
