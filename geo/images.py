#!/usr/bin/env python3
"""Crée les images du plan avec FLUX.1 schnell (Cloudflare Workers AI).

Le nom d'une image dépend de sa description : une image déjà présente sur MEGA
n'est jamais refaite. Une image qui échoue n'arrête rien : montage.py la
remplace par une vue satellite du lieu.

Secrets lus dans l'environnement : CF_ACCOUNT_ID, CF_API_TOKEN.
Journaux : noms de fichiers et codes d'erreur seulement, jamais les descriptions.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

MODELE = "@cf/black-forest-labs/flux-1-schnell"


class ErreurImage(Exception):
    pass


def appeler(compte: str, jeton: str, prompt: str, essais: int = 4) -> bytes:
    url = f"https://api.cloudflare.com/client/v4/accounts/{compte}/ai/run/{MODELE}"
    # Seuls « prompt » et « steps » (8 au plus) sont acceptés par ce modèle.
    corps = json.dumps({"prompt": prompt[:2000], "steps": 8}).encode()
    attente = 5.0
    for essai in range(1, essais + 1):
        req = urllib.request.Request(url, data=corps, method="POST",
                                     headers={"Authorization": f"Bearer {jeton}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                brut = r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500:
                try:
                    codes = [x.get("code") for x in json.loads(e.read()).get("errors", [])]
                except Exception:
                    codes = []
                raise ErreurImage(f"refus de Cloudflare (HTTP {e.code}, codes {codes})") from None
            print(f"  Cloudflare HTTP {e.code}, essai {essai}/{essais}")
        except OSError as e:
            print(f"  réseau : {type(e).__name__}, essai {essai}/{essais}")
        else:
            if brut[:3] != b"\xff\xd8\xff":
                try:
                    brut = base64.b64decode(json.loads(brut)["result"]["image"])
                except Exception:
                    raise ErreurImage("réponse sans image") from None
            if len(brut) < 1000 or brut[:3] != b"\xff\xd8\xff":
                raise ErreurImage("la réponse n'est pas une image JPEG")
            return brut
        time.sleep(attente)
        attente *= 2
    raise ErreurImage("pas de réponse après plusieurs essais")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--plan", required=True)
    ap.add_argument("--sortie", required=True, help="dossier où se trouvent déjà les images reprises de MEGA")
    args = ap.parse_args()
    voulues = {im["fichier"]: im["prompt"] for p in json.loads(Path(args.plan).read_text(encoding="utf-8"))["plans"] for im in p.get("images", [])}
    sortie = Path(args.sortie)
    sortie.mkdir(parents=True, exist_ok=True)
    manquantes = {f: p for f, p in voulues.items() if not (sortie / f).is_file()}
    print(f"{len(voulues)} image(s) prévues, {len(voulues) - len(manquantes)} déjà prêtes")
    if not manquantes:
        return 0
    compte, jeton = os.environ.get("CF_ACCOUNT_ID", "").strip(), os.environ.get("CF_API_TOKEN", "").strip()
    if not re.fullmatch(r"[0-9a-f]{32}", compte) or not jeton:
        print("::warning::CF_ACCOUNT_ID (32 caractères hexadécimaux) ou CF_API_TOKEN absent : vues satellite à la place des images")
        return 0
    faites = refus = 0
    for f, prompt in manquantes.items():
        try:
            (sortie / f).write_bytes(appeler(compte, jeton, prompt))
            faites += 1
        except ErreurImage as e:
            print(f"::warning::{f} : {e}")
            refus += 1
            if refus >= 3 and not faites:
                print("::warning::trois refus d'affilée : vues satellite à la place des images")
                break
    print(f"{faites} image(s) créées")
    return 0


if __name__ == "__main__":
    sys.exit(main())
