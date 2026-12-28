#!/usr/bin/env python3
"""Stage 1 : une image par scene, avec les photos de <projet>/inputs comme modeles.

- "image: nom.png" dans une scene du scenario : la photo de inputs est utilisee telle quelle.
- sinon, FLUX.2 klein (Cloudflare Workers AI) compose la scene a partir des
  photos "avatar" et "produit" du scenario. FLUX.1 schnell n'accepte pas de photo en entree.

Secrets : CF_ACCOUNT_ID, CF_API_TOKEN. Les journaux sont publics : ni prompt ni texte affiche.
"""
import argparse
import base64
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from PIL import Image, ImageChops, ImageOps

from generate_images import ErreurImage, detail_erreur

MODELE = "@cf/black-forest-labs/flux-2-klein-4b"
COTE_MAX = 511  # Cloudflare refuse les photos de 512 pixels et plus
ROLES = {
    "avatar": "Image {n} is the man, full body: keep exactly his build, clothes and shoes. ",
    "visage": "Image {n} is a close-up of the same man: keep exactly his face, haircut, skin tone, the thin shape of his "
              "glasses, and the exact lettering of the logo on his t-shirt. ",
    "produit": "Image {n} is the bag: keep exactly its shape, size, colour, material and logo. ",
    "detail": "Image {n} is a close-up of that same single bag: copy its logo patch, pockets, zips and fabric. ",
}
# Ligne "sacoche:" du scenario : ou est le sac, et ce qui le tient. Des phrases affirmatives,
# car FLUX.2 suit mal les interdictions (dire "no strap" fait souvent apparaitre une sangle).
POSES = {
    "portee": "The bag hangs from its own strap, worn across his body, and rests against his hip. ",
    "aimantee": "The bag sticks to the machine like a magnet on a fridge door: strong magnets in its back panel hold its "
                "whole flat back flush against the front face of a wide, flat, square steel post, at chest height, with "
                "a thin contact shadow along the edge. Above the bag, the steel post is completely bare and smooth. "
                "The shoulder strap falls downward from the two side rings of the bag and forms a loose, slack U-shaped "
                "loop hanging below the bag. The bag stands upright and compact, in its normal shape. ",
}


def ouvrir(chemin):
    im = ImageOps.exif_transpose(Image.open(chemin))
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        fond = Image.new("RGBA", im.size, "white")
        im = Image.alpha_composite(fond, im)
    return im.convert("RGB")


def cadrer_produit(im):
    """Retire les marges unies autour du produit : il occupe alors toute la photo reduite."""
    fond = Image.new("RGB", im.size, im.getpixel((0, 0)))
    ecart = ImageChops.difference(im, fond).convert("L").point(lambda v: 255 if v > 24 else 0)
    boite = ecart.getbbox()
    if not boite:
        return im
    marge = round(0.03 * max(im.size))
    return im.crop((max(0, boite[0] - marge), max(0, boite[1] - marge),
                    min(im.width, boite[2] + marge), min(im.height, boite[3] + marge)))


def centre(im, part=0.6):
    """Gros plan du milieu, ou se trouvent le logo et les poches."""
    dx, dy = (round(c * (1 - part) / 2) for c in im.size)
    return im.crop((dx, dy, im.width - dx, im.height - dy))


def trouver(dossier, nom):
    """Nom exact d'abord, puis meme nom avec une autre extension (jpg/jpeg/png)."""
    fichiers = [p for p in sorted(dossier.rglob("*")) if p.is_file()]
    for test in (lambda p: p.name.lower() == nom.lower(), lambda p: p.stem.lower() == Path(nom).stem.lower()):
        trouves = [p for p in fichiers if test(p)]
        if trouves:
            return trouves[0]
    presents = ", ".join(p.name for p in fichiers) or "aucun"
    raise ErreurImage(f"{nom} introuvable dans inputs sur MEGA. Fichiers presents : {presents}")


def multipart(champs, images):
    limite = uuid.uuid4().hex
    corps = b""
    for k, v in champs.items():
        corps += f'--{limite}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    for i, donnees in enumerate(images):
        corps += (f'--{limite}\r\nContent-Disposition: form-data; name="input_image_{i}"; filename="{i}.png"\r\n'
                  "Content-Type: image/png\r\n\r\n").encode() + donnees + b"\r\n"
    return corps + f"--{limite}--\r\n".encode(), f"multipart/form-data; boundary={limite}"


def generer(compte, jeton, prompt, images, largeur, hauteur, graine):
    corps, genre = multipart({"prompt": prompt, "width": largeur, "height": hauteur, "seed": graine}, images)
    url = f"https://api.cloudflare.com/client/v4/accounts/{compte}/ai/run/{MODELE}"
    for essai in range(5):
        req = urllib.request.Request(url, data=corps, method="POST",
                                     headers={"Authorization": f"Bearer {jeton}", "Content-Type": genre})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                brut = r.read()
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500:
                raise ErreurImage(f"Cloudflare HTTP {e.code} : {detail_erreur(e, prompt)}")
            print(f"  Cloudflare HTTP {e.code}, nouvel essai")
        except (urllib.error.URLError, TimeoutError) as e:
            print(f"  reseau : {type(e).__name__}, nouvel essai")
        time.sleep(5 * 2 ** essai)
    else:
        raise ErreurImage("Cloudflare n'a pas repondu apres plusieurs essais")
    if brut[:1] == b"{":
        reponse = json.loads(brut)
        image = (reponse.get("result") or {}).get("image")
        if not image:
            raise ErreurImage("reponse Cloudflare sans image")
        brut = base64.b64decode(image)
    return Image.open(io.BytesIO(brut)).convert("RGB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scenes", required=True, help="scenes/<projet>/ du depot prive")
    ap.add_argument("--inputs", required=True)
    ap.add_argument("--sortie", required=True)
    ap.add_argument("--scene-id", default="all", help="all, ou noms / numeros separes par des espaces")
    args = ap.parse_args()

    voulues = args.scene_id.split()
    fichiers = [f for f in sorted(Path(args.scenes).glob("*.json"))
                if voulues == ["all"] or {f.stem, f.stem[:3], f.stem[4:]} & set(voulues)]
    if not fichiers:
        print("::error::aucune scene : lancer d'abord le stage 0, ou verifier scene_id")
        return 1
    compte, jeton = (os.environ.get(k, "").strip() for k in ("CF_ACCOUNT_ID", "CF_API_TOKEN"))
    entrees, sortie = Path(args.inputs), Path(args.sortie)
    sortie.mkdir(parents=True, exist_ok=True)
    try:
        for f in fichiers:
            s = json.loads(f.read_text(encoding="utf-8"))
            taille = (s["largeur"], s["hauteur"])
            if s["image_fournie"]:
                im, origine = ouvrir(trouver(entrees, s["image_fournie"])), "photo fournie"
            else:
                if not compte or not jeton:
                    raise ErreurImage("secrets CF_ACCOUNT_ID et CF_API_TOKEN requis")
                sources = []
                for role, nom in s["references"].items():
                    p = ouvrir(trouver(entrees, nom))
                    if role == "produit":
                        # Comme pour le visage : un gros plan, sinon le logo se perd a 511 pixels.
                        p = cadrer_produit(p)
                        sources += [(role, p), ("detail", centre(p))]
                        continue
                    sources.append((role, p))
                    if role == "avatar" and p.height > 1.3 * p.width:
                        # Photo en pied : le visage serait trop petit une fois la photo reduite.
                        sources.append(("visage", p.crop((0, 0, p.width, round(p.height * 0.45)))))
                photos = []
                for _, p in sources:
                    p.thumbnail((COTE_MAX, COTE_MAX), Image.LANCZOS)
                    tampon = io.BytesIO()
                    p.save(tampon, "PNG")
                    photos.append(tampon.getvalue())
                roles = "".join(ROLES[role].format(n=n) for n, (role, _) in enumerate(sources, 1))
                pose = POSES[s["sacoche"]] if s.get("sacoche") else ""
                prompt = (f"{roles}Create one realistic photograph, the first moment of this scene: {s['visuel']} {pose}"
                          "The place comes from the scene, never from the plain background of the reference images. "
                          "There is exactly one bag in the whole picture. The man always wears his glasses. "
                          "Correct human anatomy, two arms, two hands. One single full-frame photo, no collage, no caption.")
                im, origine = generer(compte, jeton, prompt, photos, *taille, s["graine"]), "generee"
            ImageOps.fit(im, taille, Image.LANCZOS).save(sortie / Path(s["photo"]).name)
            print(f"{f.stem} : {origine}, {taille[0]}x{taille[1]}")
    except ErreurImage as e:
        print(f"::error::{f.stem} : {e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
