#!/usr/bin/env python3
"""Anime les photos avec Wan 2.2 I2V A14B, 4 étapes : plus lent que le 5B, mais gestes et détails plus justes.

Le modèle est en deux moitiés, une par carte : la première pose le mouvement (2 étapes), la seconde les détails (2 étapes) puis décode.
  video14_kaggle.py haut <paquet> <travail>
  video14_kaggle.py bas  <paquet> <travail>    peut tourner en même temps : attend les fichiers de « haut »
Les consignes viennent de « video_kaggle.py textes » : le lecteur de texte est le même.
"""
import fnmatch
import gc
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import torch
from diffusers import AutoencoderKLWan, GGUFQuantizationConfig, WanImageToVideoPipeline, WanTransformer3DModel
from diffusers.quantizers.gguf.utils import dequantize_gguf_tensor
from huggingface_hub import HfApi, hf_hub_download
from PIL import Image, ImageOps

from video_kaggle import APPAREIL, CARTE, SIGMAS, charger

BASE = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"
DEPOT = "jayn7/WAN2.2-I2V_A14B-DISTILL-LIGHTX2V-4STEP-GGUF"
QUANT = os.environ.get("QUANT", "Q5_K_M")
GENRE = torch.float16 if CARTE else torch.float32
NOTES = [*SIGMAS, 0.0]


def fichier(moitie):
    noms = [f for f in HfApi().list_repo_files(DEPOT) if fnmatch.fnmatch(f.lower(), f"*{moitie}*{QUANT.lower()}*.gguf")]
    if not noms:
        sys.exit(f"modèle {moitie} {QUANT} introuvable")
    return sorted(noms, key=lambda f: ("720p" in f, "1030" in f, f))[-1]  # la version la plus récente, faite pour le 720p


def modele(moitie):
    nom = fichier(moitie)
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
    return dit.to(APPAREIL)


def decodeur():
    return AutoencoderKLWan.from_pretrained(BASE, subfolder="vae", torch_dtype=torch.float32).to(APPAREIL)


def etapes(dit, z, photo, consigne, numeros):
    for i in numeros:
        debut = time.time()
        entree = torch.cat([z, photo], 1).to(APPAREIL, GENRE)
        temps = torch.tensor([NOTES[i] * 1000], device=APPAREIL)
        v = dit(hidden_states=entree, timestep=temps, encoder_hidden_states=consigne.to(APPAREIL, GENRE), return_dict=False)[0]
        z = z + (NOTES[i + 1] - NOTES[i]) * v.float().cpu()
        if not torch.isfinite(z).all():
            sys.exit("le calcul a donné une image vide")
        print(f"  étape {i + 1} : {time.time() - debut:.0f} s", flush=True)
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
    gc.collect()
    torch.cuda.empty_cache()
    dit = modele("high")
    for s in scenes:
        z, c = departs[s["id"]]
        z = etapes(dit, z, c, consignes[s["id"]], (0, 1))
        poser((z, c), travail / f"moitie-{s['id']}.pt")
        print(f"{s['id']} : mouvement posé", flush=True)


def bas(scenes, travail, consignes):
    dit = modele("low")
    finis = {}
    for s in scenes:
        f, debut = travail / f"moitie-{s['id']}.pt", time.time()
        while not f.is_file():
            if time.time() - debut > 7200:
                sys.exit("la première moitié n'est pas arrivée")
            time.sleep(3)
        z, c = torch.load(f)
        finis[s["id"]] = etapes(dit, z, c, consignes[s["id"]], (2, 3))
        print(f"{s['id']} : détails faits", flush=True)
    del dit
    gc.collect()
    torch.cuda.empty_cache()
    vae = decodeur()
    if s["hauteur"] > 640:
        vae.enable_tiling(tile_sample_min_height=640, tile_sample_min_width=704, tile_sample_stride_height=512, tile_sample_stride_width=640)
    moyenne = torch.tensor(vae.config.latents_mean).view(1, -1, 1, 1, 1)
    ecart = torch.tensor(vae.config.latents_std).view(1, -1, 1, 1, 1)
    clips = travail / "brut"
    clips.mkdir(exist_ok=True)
    for s in scenes:
        debut = time.time()
        im = vae.decode((finis[s["id"]] * ecart + moyenne).to(APPAREIL)).sample[0].permute(1, 2, 3, 0).float().cpu().numpy()
        video = ((im + 1) * 127.5).round().clip(0, 255).astype(np.uint8)
        if s.get("inverser"):
            video = video[::-1]
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{s['largeur']}x{s['hauteur']}",
                        "-r", str(s["images_par_seconde"]), "-i", "-", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p",
                        str(clips / f"{s['id']}.mp4")], input=np.ascontiguousarray(video).tobytes(), check=True)
        print(f"{s['id']} : terminée, décodée en {time.time() - debut:.0f} s", flush=True)


if __name__ == "__main__":
    etape, paquet, travail = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    travail.mkdir(parents=True, exist_ok=True)
    scenes = [s for s in charger(paquet) if not (travail / "brut" / f"{s['id']}.mp4").is_file()]
    consignes = torch.load(travail / "consignes.pt")["consignes"]
    with torch.no_grad():
        if not scenes:
            print("Rien à faire")
        elif etape == "haut":
            haut(scenes, paquet, travail, consignes)
        else:
            bas(scenes, travail, consignes)
