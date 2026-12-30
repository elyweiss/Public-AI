#!/usr/bin/env python3
"""Anime les photos d'un projet avec Wan 2.2 TI2V 5B Turbo, sur carte graphique (Kaggle).

Mêmes modèles, mêmes 4 étapes et même décodeur complet que « Avatar IA scènes » sur GitHub.
  video_kaggle.py textes <paquet> <travail>              lit les consignes une seule fois
  video_kaggle.py videos <paquet> <travail> <n> <total>  anime une scène sur <total>, à partir de la <n>
Une scène déjà faite est gardée : relancer reprend où le calcul s'est arrêté.
"""
import gc
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import torch

BASE = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
SIGMAS = [1.0, 0.9375, 0.8333, 0.625]  # les 4 étapes du modèle rapide
TUILE, PAS, E = 24, 20, 16  # tuiles de 384 pixels, avec 64 pixels de recouvrement
CARTE = torch.cuda.is_available()
APPAREIL = "cuda" if CARTE else "cpu"


def charger(paquet):
    projet = json.loads((paquet / "projet.json").read_text(encoding="utf-8"))
    essai = json.loads(os.environ.get("ESSAI", "{}"))  # réglages réduits, pour un contrôle rapide
    for s in projet["scenes"]:
        s.update(essai)
    return projet["scenes"]


def textes(paquet, travail):
    from accelerate import init_empty_weights
    from huggingface_hub import hf_hub_download
    from safetensors.torch import load_file
    from transformers import AutoConfig, AutoTokenizer, UMT5EncoderModel

    cible = travail / "consignes.pt"
    demandes = {s["id"]: s["texte"] for s in charger(paquet)}
    if cible.is_file() and torch.load(cible)["textes"] == demandes:
        print("Consignes déjà lues")
        return
    mots = AutoTokenizer.from_pretrained(BASE, subfolder="tokenizer")
    fichier = hf_hub_download("Comfy-Org/Wan_2.2_ComfyUI_Repackaged", "split_files/text_encoders/umt5_xxl_fp16.safetensors")
    with init_empty_weights():
        lecteur = UMT5EncoderModel(AutoConfig.from_pretrained(BASE, subfolder="text_encoder"))
    poids = {k: v.to(torch.bfloat16) for k, v in load_file(fichier).items() if k != "spiece_model"}
    poids.setdefault("encoder.embed_tokens.weight", poids["shared.weight"])
    manque, _ = lecteur.load_state_dict(poids, strict=False, assign=True)
    if manque:
        sys.exit(f"lecteur de texte incomplet : {manque[:5]}")
    del poids
    lecteur = lecteur.eval().to(APPAREIL)
    sorties = {}
    for nom, texte in demandes.items():
        t = mots(texte, padding="max_length", max_length=512, truncation=True, return_tensors="pt")
        with torch.no_grad():
            e = lecteur(t.input_ids.to(APPAREIL), t.attention_mask.to(APPAREIL)).last_hidden_state.float().cpu()
        n = int(t.attention_mask.sum())
        e[:, n:] = 0
        if not torch.isfinite(e).all():
            sys.exit(f"{nom} : consigne illisible")
        sorties[nom] = e
        print(f"{nom} : consigne lue", flush=True)
    torch.save({"textes": demandes, "consignes": sorties}, cible)


def decoder(vae, z):
    """Décodeur complet, par tuiles, comme avatar-ia/decoder_complet.py."""
    moyenne = torch.tensor(vae.config.latents_mean).view(1, -1, 1, 1, 1)
    ecart = torch.tensor(vae.config.latents_std).view(1, -1, 1, 1, 1)
    z = z.float().cpu() * ecart + moyenne
    T, H, L = z.shape[2:]

    def positions(n):
        if n <= TUILE:
            return [0]
        p = list(range(0, n - TUILE, PAS))
        return p + [n - TUILE]

    def rampe(n):
        return np.minimum(np.arange(n) + 1, np.arange(n)[::-1] + 1).clip(max=(TUILE - PAS) * E).astype(np.float32)

    somme = np.zeros(((T - 1) * 4 + 1, H * E, L * E, 3), np.float32)
    poids = np.zeros((H * E, L * E, 1), np.float32)
    for y in positions(H):
        for x in positions(L):
            with torch.no_grad():
                im = vae.decode(z[:, :, :, y:y + TUILE, x:x + TUILE].to(APPAREIL)).sample[0]
            im = im.permute(1, 2, 3, 0).float().cpu().numpy()
            h, l = im.shape[1:3]
            masque = (rampe(h)[:, None] * rampe(l)[None])[..., None]
            somme[:, y * E:y * E + h, x * E:x * E + l] += im * masque
            poids[y * E:y * E + h, x * E:x * E + l] += masque
    return ((somme / poids + 1) * 127.5).round().clip(0, 255).astype(np.uint8)


def videos(paquet, travail, n, total):
    from diffusers import AutoencoderKLWan, FlowMatchEulerDiscreteScheduler, GGUFQuantizationConfig
    from diffusers import WanImageToVideoPipeline, WanTransformer3DModel
    from huggingface_hub import hf_hub_download
    from PIL import Image, ImageOps

    clips = travail / "brut"
    clips.mkdir(parents=True, exist_ok=True)
    afaire = [s for s in charger(paquet)[n::total] if not (clips / f"{s['id']}.mp4").is_file()]
    if not afaire:
        print("Rien à faire")
        return
    consignes = torch.load(travail / "consignes.pt")["consignes"]

    class Etapes(FlowMatchEulerDiscreteScheduler):
        def set_timesteps(self, num_inference_steps=None, device=None, **_):
            super().set_timesteps(sigmas=SIGMAS, device=device)

    genre = torch.float16 if CARTE else torch.float32
    dit = WanTransformer3DModel.from_single_file(
        hf_hub_download("hum-ma/Wan2.2-TI2V-5B-Turbo-GGUF", "Wan2_2-TI2V-5B-Turbo-Q8_0.gguf"),
        config=BASE, subfolder="transformer", quantization_config=GGUFQuantizationConfig(compute_dtype=genre), torch_dtype=genre)
    vae = AutoencoderKLWan.from_pretrained(BASE, subfolder="vae", torch_dtype=torch.float32)
    chaine = WanImageToVideoPipeline(tokenizer=None, text_encoder=None, vae=vae, transformer=dit, expand_timesteps=True,
                                     scheduler=Etapes(num_train_timesteps=1000, shift=1.0)).to(APPAREIL)
    chaine.set_progress_bar_config(disable=True)
    for s in afaire:
        debut = time.time()
        taille = (s["largeur"], s["hauteur"])
        photo = ImageOps.fit(Image.open(paquet / "images" / s["photo"]).convert("RGB"), taille, Image.LANCZOS)
        with torch.no_grad():
            z = chaine(image=photo, prompt_embeds=consignes[s["id"]].to(APPAREIL, genre), width=taille[0], height=taille[1],
                       num_frames=s["images"], num_inference_steps=len(SIGMAS), guidance_scale=1.0,
                       generator=torch.Generator("cpu").manual_seed(s["graine"]), output_type="latent").frames
        if not torch.isfinite(z).all():
            sys.exit(f"{s['id']} : le calcul a donné une image vide")
        mouvement = time.time() - debut
        print(f"{s['id']} : mouvement en {mouvement:.0f} s", flush=True)
        gc.collect()
        torch.cuda.empty_cache()
        video = decoder(vae, z)
        if s.get("inverser"):
            video = video[::-1]
        fini, essai = clips / f"{s['id']}.mp4", clips / f"{s['id']}.partiel.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{taille[0]}x{taille[1]}",
                        "-r", str(s["images_par_seconde"]), "-i", "-", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", str(essai)],
                       input=np.ascontiguousarray(video).tobytes(), check=True)
        essai.rename(fini)
        (travail / f"temps-{s['id']}.json").write_text(json.dumps({"mouvement_s": round(mouvement), "total_s": round(time.time() - debut)}))
        print(f"{s['id']} : terminée, {len(video)} images en {time.time() - debut:.0f} s", flush=True)


if __name__ == "__main__":
    etape, paquet, travail = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    travail.mkdir(parents=True, exist_ok=True)
    if etape == "textes":
        textes(paquet, travail)
    else:
        videos(paquet, travail, int(sys.argv[4]), int(sys.argv[5]))
