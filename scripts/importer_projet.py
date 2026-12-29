#!/usr/bin/env python3
"""Copie les fichiers déposés dans l'interface vers MEGA, les vérifie, puis lance Supervisor.

Le dépôt est un brouillon de release du dépôt privé : ses pièces jointes sont les
fichiers, son texte (JSON) est la fiche de suivi lue par l'interface.
Rien n'est lancé si une vérification échoue.

Les journaux sont publics : ils ne montrent que des nombres et un code d'erreur.
Le message complet, avec les noms de fichiers, va dans la fiche privée.

Variables : JETON_PRIVE, JETON_ACTIONS, DEPOT, PROJET, DEPOT_PRIVE, GITHUB_REPOSITORY,
GITHUB_REF_NAME, et la configuration rclone de .github/actions/mega.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

API = os.environ.get("GITHUB_API_URL", "https://api.github.com")


class Arret(Exception):
    """code : visible dans le journal public ; message : gardé dans la fiche privée."""

    def __init__(self, code, message):
        super().__init__(code)
        self.code, self.message = code, message


class SansRedirection(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def appel(methode, chemin, jeton, corps=None, accepte="application/vnd.github+json"):
    """GitHub redirige les téléchargements vers un autre site : le jeton n'y est pas envoyé."""
    req = urllib.request.Request(API + chemin, method=methode, data=json.dumps(corps).encode() if corps is not None else None, headers={
        "Authorization": f"Bearer {jeton}", "Accept": accepte, "User-Agent": "importer-projet",
        "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json"})
    try:
        return urllib.request.build_opener(SansRedirection).open(req, timeout=300)
    except urllib.error.HTTPError as e:
        if e.code in (301, 302, 307, 308):
            return urllib.request.urlopen(e.headers["Location"], timeout=300)
        raise


def lire(methode, chemin, jeton, corps=None):
    with appel(methode, chemin, jeton, corps) as r:
        brut = r.read()
    return json.loads(brut) if brut else {}


def existe(depot_prive, fichier, branche, jeton):
    try:
        lire("GET", f"/repos/{depot_prive}/contents/{fichier}?ref={branche}", jeton)
        return True
    except urllib.error.HTTPError:
        return False


def telecharger(depot_prive, piece, cible, jeton):
    for essai in range(4):
        try:
            with appel("GET", f"/repos/{depot_prive}/releases/assets/{piece['id']}", jeton, accepte="application/octet-stream") as r, \
                    open(cible, "wb") as f:
                while bloc := r.read(1 << 20):
                    f.write(bloc)
            if cible.stat().st_size == piece["size"]:
                return True
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            pass
        time.sleep(3 * 2 ** essai)
    return False


def rclone(*args):
    return subprocess.run(["rclone", *args], capture_output=True, text=True)


def presents(dossier):
    """{nom: taille} du dossier MEGA ; vide s'il n'existe pas encore."""
    r = rclone("lsjson", dossier, "--files-only", "--recursive")
    if r.returncode == 3:  # rclone : dossier introuvable
        return {}
    if r.returncode:
        raise Arret("ERR_MEGA_LECTURE", "MEGA ne répond pas, ou la connexion est refusée. Réessayez dans quelques minutes.")
    return {f["Path"]: f["Size"] for f in json.loads(r.stdout or "[]")}


def copier(fiche, pieces, depot_prive, jeton, mega):
    """Premier envoi : tous les fichiers. Ensuite (fiche["dossier"]) : seulement les ajouts, le reste est deja sur MEGA."""
    ajout = bool(fiche.get("dossier"))
    liste = ([] if ajout else fiche["fichiers"]) + fiche.get("ajouts", [])
    attendus = {f["nom"]: f["taille"] for f in liste}
    if any("/" in nom or nom.startswith(".") for nom in attendus):
        raise Arret("ERR_NOM_FICHIER", "Un nom de fichier est refusé.")

    avant = presents(mega)
    etrangers = [] if ajout else sorted(set(avant) - set(attendus))
    if etrangers:
        raise Arret("ERR_MEGA_AUTRES_FICHIERS",
                    f"Le dossier {fiche['projet']}/inputs contient déjà d'autres fichiers sur MEGA : {', '.join(etrangers)}. "
                    "Retirez-les, ou choisissez un autre nom de projet.")
    if (ajout or not fiche.get("remplacer")) and any(avant.get(n, attendus[n]) != attendus[n] for n in attendus):
        raise Arret("ERR_MEGA_FICHIER_DIFFERENT",
                    f"Le dossier {fiche['projet']}/inputs contient déjà un fichier du même nom, mais différent. Choisissez un autre nom de projet.")

    with tempfile.TemporaryDirectory() as tmp:
        for f in liste:
            piece = pieces.get(f["piece"])
            if not piece or piece["size"] != f["taille"] or not telecharger(depot_prive, piece, Path(tmp, f["nom"]), jeton):
                raise Arret("ERR_DEPOT_INCOMPLET", f"{f['nom']} n'a pas pu être relu en entier. Réessayez.")
        if attendus:
            copie = rclone("copy", tmp, mega, "--ignore-times")
        else:
            copie = rclone("mkdir", mega)
        if copie.returncode:
            raise Arret("ERR_MEGA_COPIE", "La copie vers MEGA a échoué. Vérifiez l'espace libre sur MEGA, puis réessayez.")

    for essai in range(4):
        apres = presents(mega)
        if (attendus.items() <= apres.items()) if ajout else apres == attendus:
            print(f"MEGA : {len(attendus)} fichier(s) vérifié(s)")
            return
        time.sleep(3 * 2 ** essai)
    raise Arret("ERR_MEGA_VERIFICATION", "Après la copie, les fichiers sur MEGA ne correspondent pas à ceux envoyés. Réessayez.")


def main():
    env = os.environ
    jeton, prive, projet = env["JETON_PRIVE"], env["DEPOT_PRIVE"], env["PROJET"]
    if not re.fullmatch(r"[A-Za-z0-9_-]{2,60}", projet) or not env["DEPOT"].isdigit():
        print("::error::ERR_PARAMETRES")
        return 1
    chemin = f"/repos/{prive}/releases/{env['DEPOT']}"
    try:
        release = lire("GET", chemin, jeton)
        fiche = json.loads(release["body"])
    except (urllib.error.URLError, ValueError, KeyError):
        print("::error::ERR_DEPOT_INTROUVABLE")
        return 1
    if not release.get("draft") or fiche.get("projet") != projet:
        print("::error::ERR_DEPOT_INTROUVABLE")
        return 1
    if fiche.get("superviseur"):
        print("Projet déjà lancé : rien à faire")
        return 0

    pieces = {p["name"]: p for p in release["assets"] if p["state"] == "uploaded"}
    branche = env["GITHUB_REF_NAME"]
    try:
        # images.md suffit pour créer les images ; les vidéos demandent scenario.md.
        textes = ["images.md", "scenario.md"] if fiche.get("mode") == "images" else ["scenario.md"]
        if not any(existe(prive, f"projets/{projet}/{nom}", branche, jeton) for nom in textes):
            raise Arret("ERR_SCENARIO_ABSENT", f"{' ou '.join(textes)} est absent du dépôt privé.")
        copier(fiche, pieces, prive, jeton, f"mega:{projet}/inputs")
        fiche["fichiers"] += fiche.pop("ajouts", [])
        fiche["dossier"] = True
        try:
            lance = lire("POST", f"/repos/{env['GITHUB_REPOSITORY']}/actions/workflows/supervisor.yml/dispatches", env["JETON_ACTIONS"], {
                "ref": branche, "return_run_details": True,
                "inputs": {"project_name": projet, "scenario_path": "", "langue": fiche["langue"], "aspect_ratio": fiche["format"],
                           "start_from_stage": "plan", "scene_id": fiche.get("images_mega") or "all", "depot": env["DEPOT"],
                           "stop_after_stage": "images" if fiche.get("mode") == "images" else "fin"}})
        except urllib.error.HTTPError as e:
            raise Arret(f"ERR_SUPERVISOR_{e.code}", "Les fichiers sont sur MEGA, mais GitHub a refusé de lancer Supervisor.")
        fiche.pop("erreur", None)
        fiche["superviseur"] = lance.get("workflow_run_id") or int(str(lance["run_url"]).rsplit("/", 1)[-1])
        lire("PATCH", chemin, jeton, {"body": json.dumps(fiche, ensure_ascii=False)})
        print("Supervisor lancé")
    except Arret as e:
        fiche["erreur"] = e.message
        lire("PATCH", chemin, jeton, {"body": json.dumps(fiche, ensure_ascii=False)})
        print(f"::error::{e.code}")
        return 1

    # Les fichiers sont sur MEGA : le stockage temporaire est vidé, la fiche de suivi reste.
    # Les apercus aussi : ils montrent les images que le projet garde.
    for p in release["assets"]:
        if p["name"].startswith("image-"):
            continue
        try:
            lire("DELETE", f"/repos/{prive}/releases/assets/{p['id']}", jeton)
        except urllib.error.URLError:
            print("::warning::une pièce temporaire n'a pas pu être supprimée")
    return 0


if __name__ == "__main__":
    sys.exit(main())
