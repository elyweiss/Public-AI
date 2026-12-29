#!/usr/bin/env python3
"""Stage 1 : une image par scene, avec les photos de <projet>/inputs comme modeles.

- "image: nom.png" dans une scene du scenario : la photo de inputs est utilisee telle quelle.
- sinon, FLUX.2 klein (Cloudflare Workers AI) cree l'image a partir du texte "visuel", avec
  0 a 4 photos modeles : "avatar", "produit" et "references", ou les photos numerotees de images.md
  avec la description de ce qu'elles montrent.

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

from PIL import Image, ImageOps

from generate_images import ErreurImage, detail_erreur

MODELE = "@cf/black-forest-labs/flux-2-klein-4b"
COTE_MAX = 511  # Cloudflare refuse les photos de 512 pixels et plus
PHOTOS_MAX = 4  # limite du modele
ROLES = {
    "avatar": "Image {n} is the main person: keep exactly the same face, build, clothes and shoes. ",
    "visage": "Image {n} is a close-up of the same person: keep exactly the face, haircut, skin tone, the thin shape of "
              "the glasses if there are any, and the exact lettering of any logo on the clothes. ",
    "produit": "Image {n} is the product: keep exactly its shape, size, colour, material and logo. ",
    "modele": "Image {n} is a reference photo: when its subject appears in the scene, keep exactly its look, shape, "
              "colours and markings. ",
}


def rediger(visuel, roles, descriptions=None):
    """Consigne de FLUX.2, selon les photos vraiment fournies et ce qu'elles montrent."""
    descriptions = descriptions or {}
    p = ""
    for n, r in enumerate(roles, 1):
        p += ROLES[r if r in ROLES else "modele"].format(n=n)
        if r in descriptions:
            p += f"Image {n} shows: {descriptions[r].rstrip('. ')}. "
    if sum(r.startswith("photo") for r in roles) > 1:
        p += "Several reference images can show the same object from different angles: it is one single object, shown once. "
    p += f"Create one realistic photograph, the first moment of this scene: {visuel} "
    if roles:
        p += "The place comes from the scene, never from the plain background of the reference images. "
    if "produit" in roles:
        p += "There is exactly one copy of the product in the whole picture. "
    if "avatar" in roles:
        p += "The main person appears only once and keeps the same look, glasses included if there are any. "
    return p + ("Any person has a correct human anatomy, two arms, two hands. "
                "One single full-frame photo, no collage, no caption.")


def ouvrir(chemin):
    im = ImageOps.exif_transpose(Image.open(chemin))
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        fond = Image.new("RGBA", im.size, "white")
        im = Image.alpha_composite(fond, im)
    return im.convert("RGB")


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
                detail = detail_erreur(e, prompt)
                if "flagged" in detail:
                    raise ErreurImage("image refusee par le filtre de Cloudflare, parfois a tort : reformuler visuel ou changer de photo")
                raise ErreurImage(f"Cloudflare HTTP {e.code} : {detail}")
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
    ap.add_argument("--scene-id", default="all", help="all, fournies (seulement les scenes avec image:), ou noms / numeros separes par des espaces")
    args = ap.parse_args()

    voulues = args.scene_id.split()
    fichiers = [f for f in sorted(Path(args.scenes).glob("*.json"))
                if voulues == ["all"] or {f.stem, f.stem[:3], f.stem[4:]} & set(voulues)]
    if voulues == ["fournies"]:
        # Les autres scenes gardent leur image deja sur MEGA : rien n'est demande a Cloudflare.
        fichiers = [f for f in sorted(Path(args.scenes).glob("*.json")) if json.loads(f.read_text(encoding="utf-8"))["image_fournie"]]
    if not fichiers:
        print("::error::aucune scene : lancer d'abord le stage 0, ou verifier scene_id")
        return 1
    compte, jeton = (os.environ.get(k, "").strip() for k in ("CF_ACCOUNT_ID", "CF_API_TOKEN"))
    entrees, sortie = Path(args.inputs), Path(args.sortie)
    sortie.mkdir(parents=True, exist_ok=True)
    ratees = 0
    for f in fichiers:
        # Une scene ratee n'empeche pas d'essayer les autres : toutes les erreurs sont connues en une fois.
        try:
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
                    sources.append((role, p))
                    if role == "avatar" and len(s["references"]) < PHOTOS_MAX and p.height > 1.3 * p.width:
                        # Photo en pied : le visage serait trop petit une fois la photo reduite.
                        sources.append(("visage", p.crop((0, 0, p.width, round(p.height * 0.45)))))
                photos = []
                for _, p in sources:
                    p.thumbnail((COTE_MAX, COTE_MAX), Image.LANCZOS)
                    tampon = io.BytesIO()
                    p.save(tampon, "PNG")
                    photos.append(tampon.getvalue())
                prompt = rediger(s["visuel"], [role for role, _ in sources], s.get("descriptions"))
                im, origine = generer(compte, jeton, prompt, photos, *taille, s["graine"]), f"generee, {len(photos)} photo(s) modele(s)"
            ImageOps.fit(im, taille, Image.LANCZOS).save(sortie / Path(s["photo"]).name)
            print(f"{f.stem} : {origine}, {taille[0]}x{taille[1]}")
        except ErreurImage as e:
            ratees += 1
            print(f"::error::{f.stem} : {e}")
    return 1 if ratees else 0


if __name__ == "__main__":
    sys.exit(main())
