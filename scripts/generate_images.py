#!/usr/bin/env python3
"""Génère les images de fond avec FLUX.1 schnell sur Cloudflare Workers AI.

Lit prompts/<serie>.json (dépôt privé). Pour chaque vidéo demandée et chaque
image décrite, appelle le modèle, vérifie que la réponse est une vraie image
et l'écrit dans --sortie/<id>/<NN>.jpg, prêt à être déposé sur MEGA sous
medias/images/<id>/.

Règles :
  - une image déjà présente sur MEGA (liste --existants) n'est pas refaite ;
  - les plans de produits identifiables ne sont jamais générés : ce sont des
    photos réelles dans medias/images/ressources/, absentes des prompts ;
  - un prompt qui décrit un objet porteur de texte (calendrier, écran,
    étiquette, coupon, post-it...) est refusé : le modèle y écrit du charabia.

Secrets lus dans l'environnement : CF_ACCOUNT_ID, CF_API_TOKEN.
Journaux : identifiants et noms de fichiers seulement, jamais les prompts.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

MODELE_DEFAUT = "@cf/black-forest-labs/flux-1-schnell"
RE_NOM = re.compile(r"^\d{2}\.(jpg|jpeg)$")
RE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")

# Objets qui portent du texte : interdits dans les descriptions (FR et EN).
OBJETS_TEXTE = [
    "calendrier", "calendar", "écran", "ecran", "screen", "monitor", "display", "smartphone", "phone",
    "téléphone", "telephone", "laptop", "ordinateur", "tablette", "tablet", "étiquette", "etiquette",
    "label", "coupon", "voucher", "post-it", "post it", "sticky note", "pense-bête", "affiche", "poster",
    "panneau", "signboard", "sign", "enseigne", "billboard", "journal", "newspaper", "magazine", "livre",
    "book", "menu", "ticket", "receipt", "reçu", "facture", "invoice", "price tag", "prix", "emballage",
    "packaging", "carton", "box", "logo", "brand", "marque", "texte", "text", "lettres", "letters",
    "words", "mots", "chiffres", "numbers", "typography", "caption", "watermark", "clock", "horloge",
]
# « no text », « without labels », « sans texte » : négations autorisées.
RE_NEGATION = re.compile(r"\b(no|without|sans|pas de|aucun|aucune)\s+[\w-]+(\s+[\w-]+)?", re.IGNORECASE)


class ErreurImage(Exception):
    pass


def objets_interdits(prompt: str) -> list[str]:
    nettoye = RE_NEGATION.sub(" ", prompt.lower())
    trouves = []
    for mot in OBJETS_TEXTE:
        if re.search(rf"(?<![\w-]){re.escape(mot)}(?:s|es)?(?![\w-])", nettoye):
            trouves.append(mot)
    return trouves


def est_jpeg(donnees: bytes) -> bool:
    return len(donnees) > 1000 and donnees[:3] == b"\xff\xd8\xff"


def detail_erreur(e: "urllib.error.HTTPError", prompt: str) -> str:
    """Codes et messages d'erreur renvoyés par Cloudflare, sans jamais le texte du prompt."""
    try:
        corps = json.loads(e.read().decode("utf-8", "replace"))
        erreurs = corps.get("errors") or []
        morceaux = [f"code {x.get('code')} : {x.get('message', '')}" for x in erreurs if isinstance(x, dict)]
        texte = " | ".join(morceaux) or "réponse sans détail"
    except Exception:
        texte = "réponse illisible"
    if prompt:
        texte = texte.replace(prompt, "[prompt masqué]")
    return texte[:300]


def appeler_flux(compte: str, jeton: str, modele: str, prompt: str, etapes: int, graine: int,
                 essais: int = 5) -> bytes:
    url = f"https://api.cloudflare.com/client/v4/accounts/{compte}/ai/run/{modele}"
    corps = json.dumps({"prompt": prompt, "steps": etapes, "seed": graine}).encode("utf-8")
    attente = 5.0
    for essai in range(1, essais + 1):
        req = urllib.request.Request(url, data=corps, method="POST", headers={
            "Authorization": f"Bearer {jeton}",
            "Content-Type": "application/json",
        })
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                brut = r.read()
        except urllib.error.HTTPError as e:
            # 429 (quota) et 5xx : on réessaie ; le reste est une erreur de requête.
            if e.code == 429 or e.code >= 500:
                print(f"  Cloudflare HTTP {e.code}, nouvel essai {essai}/{essais} dans {attente:.0f} s")
                time.sleep(attente)
                attente *= 2
                continue
            raise ErreurImage(f"Cloudflare a refusé la requête (HTTP {e.code}) : {detail_erreur(e, prompt)}")
        except (urllib.error.URLError, TimeoutError) as e:
            print(f"  réseau : {type(e).__name__}, nouvel essai {essai}/{essais}")
            time.sleep(attente)
            attente *= 2
            continue
        if brut[:3] == b"\xff\xd8\xff":
            return brut
        try:
            reponse = json.loads(brut)
        except json.JSONDecodeError:
            raise ErreurImage("réponse Cloudflare illisible")
        if isinstance(reponse, dict) and reponse.get("success") is False:
            codes = [err.get("code") for err in reponse.get("errors", []) if isinstance(err, dict)]
            raise ErreurImage(f"Cloudflare a renvoyé une erreur (codes {codes})")
        resultat = reponse.get("result", reponse) if isinstance(reponse, dict) else {}
        image_b64 = resultat.get("image") if isinstance(resultat, dict) else None
        if not image_b64:
            raise ErreurImage("réponse Cloudflare sans image")
        donnees = base64.b64decode(image_b64)
        if not est_jpeg(donnees):
            raise ErreurImage("Cloudflare a renvoyé autre chose qu'une image JPEG")
        return donnees
    raise ErreurImage("Cloudflare n'a pas répondu après plusieurs essais")


def charger_existants(chemin: Path | None) -> set[str]:
    """Liste `rclone lsf -R --files-only` de medias/images/ : chemins <id>/<nom>."""
    if chemin is None or not chemin.is_file():
        return set()
    return {ligne.strip() for ligne in chemin.read_text(encoding="utf-8").splitlines() if ligne.strip()}


def main() -> int:
    ap = argparse.ArgumentParser(description="Images FLUX.1 schnell via Cloudflare Workers AI")
    ap.add_argument("--prompts", required=True, help="prompts/<serie>.json du dépôt privé")
    ap.add_argument("--ids", default="", help="ids séparés par des virgules ; vide = toutes")
    ap.add_argument("--existants", help="liste des fichiers déjà présents sur MEGA (rclone lsf -R)")
    ap.add_argument("--ecraser", action="store_true", help="régénérer même si l'image existe")
    ap.add_argument("--sortie", required=True)
    ap.add_argument("--verifier-seulement", action="store_true",
                    help="valide les prompts sans appeler Cloudflare")
    args = ap.parse_args()

    try:
        donnees = json.loads(Path(args.prompts).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        print("::error::prompts illisibles (fichier absent ou JSON invalide)", file=sys.stderr)
        return 2
    images = donnees.get("images")
    if not isinstance(images, dict) or not images:
        print("::error::prompts : champ 'images' absent ou vide", file=sys.stderr)
        return 2
    modele = donnees.get("modele", MODELE_DEFAUT)
    etapes = int(donnees.get("etapes", 4))
    if not 1 <= etapes <= 8:
        print("::error::prompts : 'etapes' doit être compris entre 1 et 8 (limite de FLUX.1 schnell)", file=sys.stderr)
        return 2
    suffixe = donnees.get("suffixe_commun", "")

    demandes = [x for x in re.split(r"[\s,;]+", args.ids) if x]
    inconnus = [x for x in demandes if x not in images]
    if inconnus:
        print(f"::error::ids absents des prompts : {inconnus}", file=sys.stderr)
        return 2
    ids = demandes or list(images)

    # Validation complète avant tout appel : aucun crédit dépensé si un prompt est fautif.
    erreurs = 0
    travail: list[tuple[str, str, str]] = []
    for vid in ids:
        if not RE_ID.match(vid):
            print(f"::error::id invalide dans les prompts : {vid}", file=sys.stderr)
            erreurs += 1
            continue
        for nom, prompt in images[vid].items():
            if not RE_NOM.match(nom):
                print(f"::error::{vid}/{nom} : nom attendu NN.jpg (les ressources ne se génèrent pas)", file=sys.stderr)
                erreurs += 1
                continue
            if not isinstance(prompt, str) or not prompt.strip():
                print(f"::error::{vid}/{nom} : prompt vide", file=sys.stderr)
                erreurs += 1
                continue
            complet = f"{prompt.strip()}, {suffixe}" if suffixe else prompt.strip()
            interdits = objets_interdits(complet)
            if interdits:
                print(f"::error::{vid}/{nom} : objet porteur de texte dans le prompt {interdits}", file=sys.stderr)
                erreurs += 1
                continue
            if len(complet) > 2048:
                print(f"::error::{vid}/{nom} : prompt de plus de 2048 caractères", file=sys.stderr)
                erreurs += 1
                continue
            travail.append((vid, nom, complet))
    if erreurs:
        return 2
    print(f"{len(travail)} prompt(s) valides pour {len(ids)} vidéo(s)")
    if args.verifier_seulement:
        return 0

    # Un espace ou un retour à la ligne collé avec le secret donne un HTTP 400.
    compte = os.environ.get("CF_ACCOUNT_ID", "").strip()
    jeton = os.environ.get("CF_API_TOKEN", "").strip()
    if not re.fullmatch(r"[0-9a-f]{32}", compte):
        print("::error::CF_ACCOUNT_ID doit faire 32 caractères hexadécimaux (0-9, a-f) : "
              "c'est l'identifiant de compte, pas l'adresse e-mail ni le jeton", file=sys.stderr)
        return 2
    if not compte or not jeton:
        print("::error::secrets CF_ACCOUNT_ID et CF_API_TOKEN requis", file=sys.stderr)
        return 2

    existants = set() if args.ecraser else charger_existants(Path(args.existants) if args.existants else None)
    sortie = Path(args.sortie)
    faites = sautees = echecs = 0
    for vid, nom, prompt in travail:
        if f"{vid}/{nom}" in existants:
            sautees += 1
            continue
        # Graine stable : relancer donne la même image tant que le prompt ne change pas.
        graine = int(hashlib.sha256(f"{vid}/{nom}/{prompt}".encode()).hexdigest()[:7], 16)
        try:
            image = appeler_flux(compte, jeton, modele, prompt, etapes, graine)
        except ErreurImage as e:
            print(f"::warning::{vid}/{nom} : {e}")
            echecs += 1
            if echecs >= 3 and faites == 0:
                print("::error::trois refus d'affilée sans aucune image : arrêt, voir le détail ci-dessus")
                break
            continue
        cible = sortie / vid / nom
        cible.parent.mkdir(parents=True, exist_ok=True)
        cible.write_bytes(image)
        faites += 1
        print(f"{vid}/{nom} : générée ({len(image) // 1024} Ko)")
    print(f"Bilan : {faites} générée(s), {sautees} déjà sur MEGA, {echecs} échec(s)")
    # Un échec n'empêche pas le dépôt des autres images ; le rendu prendra le repli.
    return 1 if echecs and not faites else 0


if __name__ == "__main__":
    sys.exit(main())
