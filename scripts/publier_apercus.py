#!/usr/bin/env python3
"""Stage 1 : range une petite copie de chaque image dans la fiche privee du projet.

La page de lancement ne lit pas MEGA. Elle montre ces copies, jointes au brouillon de
release du depot prive sous le nom image-<scene>.jpg.
Les journaux sont publics : un nombre et un code d'erreur, rien d'autre.

Usage : publier_apercus.py <dossier des images>
Variables : DEPOT, DEPOT_PRIVE, PROJECT_NAME, JETON_PRIVE.
"""
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

from importer_projet import lire

ENVOI = os.environ.get("GITHUB_UPLOAD_URL", "https://uploads.github.com")
LARGEUR = 540


def apercu(chemin):
    im = Image.open(chemin).convert("RGB")
    im.thumbnail((LARGEUR, LARGEUR * 2), Image.LANCZOS)
    tampon = io.BytesIO()
    im.save(tampon, "JPEG", quality=82)
    return tampon.getvalue()


def envoyer(prive, depot, nom, donnees, jeton):
    chemin = f"/repos/{prive}/releases/{depot}"
    for essai in range(4):
        try:
            # Relue a chaque essai : un envoi coupe laisse une piece du meme nom, que GitHub refuserait.
            for p in lire("GET", chemin, jeton)["assets"]:
                if p["name"] == nom:
                    lire("DELETE", f"/repos/{prive}/releases/assets/{p['id']}", jeton)
            req = urllib.request.Request(f"{ENVOI}{chemin}/assets?name={nom}", data=donnees, method="POST", headers={
                "Authorization": f"Bearer {jeton}", "Content-Type": "image/jpeg", "User-Agent": "publier-apercus",
                "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"})
            with urllib.request.urlopen(req, timeout=120):
                return True
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            time.sleep(2 * 2 ** essai)
    return False


def main():
    env = os.environ
    prive, depot, jeton = env["DEPOT_PRIVE"], env["DEPOT"], env["JETON_PRIVE"]
    try:
        release = lire("GET", f"/repos/{prive}/releases/{depot}", jeton) if depot.isdigit() else {}
        fiche = json.loads(release["body"]) if release.get("draft") else {}
    except (urllib.error.URLError, ValueError, KeyError):
        fiche = {}
    if fiche.get("projet") != env["PROJECT_NAME"]:
        print("::warning::ERR_DEPOT_INTROUVABLE")
        return 1
    images = sorted(Path(sys.argv[1]).glob("*.png"))
    faits = sum(envoyer(prive, depot, f"image-{p.stem}.jpg", apercu(p), jeton) for p in images)
    print(f"Apercus : {faits} sur {len(images)}")
    return 0 if faits == len(images) else 1


if __name__ == "__main__":
    sys.exit(main())
