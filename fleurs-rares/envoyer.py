"""Envoie les vidéos à Buffer, qui les publie sur TikTok.

Sans argument : remplit les prochaines places libres du calendrier, une toutes les 1 h 40 min 48 s,
avec la file d'attente (MEGA, videos/fleurs-rares/a-publier/). Les vidéos de a-publier/priorite/
passent d'abord, puis les autres dans l'ordre de leur nom.
--video <texte> : publie tout de suite la vidéo la plus récente dont le nom contient ce texte,
avec une musique neuve.
--remettre <textes> : remet en tête de file des vidéos refusées par TikTok, puis envoie la file.
--verifier : contrôle la clé, la chaîne TikTok et les dernières publications, sans rien envoyer.

Les journaux d'un dépôt public sont lisibles par tous : ni nom de compte, ni identifiant affiché.
"""
import argparse
import base64
import json
import os
import random
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin

ICI = Path(__file__).parent
API = os.environ.get("BUFFER_API", "https://api.buffer.com")
DEPOT = os.environ.get("BUFFER_DEPOT", "https://uploads.buffer.com/uploads")
VIDEOS = "mega:videos/fleurs-rares"
# Le calendrier : première place, puis une place tous les ECART.
PREMIERE, ECART = datetime(2026, 12, 28, 19, 5, tzinfo=timezone.utc), timedelta(days=7) / 100
# Peu d'avance dans Buffer : une vidéo prioritaire n'attend que les deux ou trois déjà programmées.
FENETRE = timedelta(hours=5)
# TikTok accepte 15 publications sur 24 heures glissantes : une reste libre pour une publication à la main.
PAR_JOUR = 14
# Les vidéos de priorite/ attendent la validation : passer à True pour les publier.
PRIORITE_VALIDEE = True
MORCEAU = 90 * 1024 * 1024  # Buffer refuse plus de 100 Mo par requête.


def arret(message):
    sys.exit(f"::error::{message}")


def requete(url, donnees, entetes, methode="POST"):
    cle = os.environ.get("BUFFER_API_TOKEN", "").strip()
    if not cle:
        arret("secret BUFFER_API_TOKEN absent du dépôt")
    # Sans nom d'agent explicite, certains pare-feu refusent celui de Python.
    r = urllib.request.Request(url, donnees, {"Authorization": f"Bearer {cle}", "User-Agent": "fleurs-rares/1.0", **entetes}, method=methode)
    try:
        with urllib.request.urlopen(r, timeout=600) as rep:
            return rep.headers, rep.read()
    except urllib.error.HTTPError as e:
        aide = {401: " (clé refusée)", 403: " (autorisation manquante sur la clé)", 429: " (trop de requêtes)"}.get(e.code, "")
        arret(f"Buffer a répondu {e.code}{aide} : {e.read().decode(errors='replace')[:300]}")


def graphql(question, **variables):
    _, corps = requete(API, json.dumps({"query": question, "variables": variables}).encode(), {"Content-Type": "application/json"})
    rep = json.loads(corps)
    if rep.get("errors"):
        arret("Buffer : " + " ; ".join(e.get("message", "?") for e in rep["errors"])[:300])
    return rep["data"]


def chaine_tiktok():
    trouvees = []
    for org in graphql("query { account { organizations { id } } }")["account"]["organizations"]:
        q = "query($i: ChannelsInput!) { channels(input: $i) { id service isDisconnected isLocked } }"
        trouvees += [(org["id"], c) for c in graphql(q, i={"organizationId": org["id"]})["channels"] if c["service"].lower() == "tiktok"]
    choix = os.environ.get("BUFFER_CHANNEL_ID", "").strip()
    if choix:
        trouvees = [x for x in trouvees if x[1]["id"] == choix]
    if not trouvees:
        arret("aucun compte TikTok connecté dans Buffer")
    if len(trouvees) > 1:
        arret(f"{len(trouvees)} comptes TikTok dans Buffer : ajouter le secret BUFFER_CHANNEL_ID pour en choisir un")
    organisation, chaine = trouvees[0]
    if chaine["isDisconnected"] or chaine["isLocked"]:
        arret("le compte TikTok est à reconnecter ou à débloquer dans Buffer")
    print("Buffer répond, un compte TikTok est prêt.")
    return organisation, chaine["id"]


def deposer(fichier, organisation):
    """Protocole tus : la première requête crée le dépôt, les suivantes le complètent."""
    def b64(x):
        return base64.b64encode(x.encode()).decode()

    taille, envoye, url = fichier.stat().st_size, 0, DEPOT
    with open(fichier, "rb") as f:
        while envoye < taille:
            bloc = f.read(MORCEAU)
            entetes = {"Tus-Resumable": "1.0.0", "Content-Type": "application/offset+octet-stream"}
            if envoye == 0:
                entetes |= {"Upload-Length": str(taille), "Upload-Metadata": f"filename {b64(fichier.name)},organizationId {b64(organisation)}"}
            else:
                entetes["Upload-Offset"] = str(envoye)
            tete, corps = requete(url, bloc, entetes, "POST" if envoye == 0 else "PATCH")
            if envoye == 0 and tete.get("Location"):
                url = urljoin(DEPOT, tete["Location"])
            envoye += len(bloc)
    media = json.loads(corps)
    media = media.get("asset", media)
    attente = 5
    while media.get("status") == "processing":
        if attente > 300:
            arret("Buffer n'a pas fini de préparer la vidéo")
        time.sleep(min(attente, 60))
        attente *= 2
        q = "query($i: AssetsInput!) { assets(input: $i) { edges { node { id status } } } }"
        noeuds = graphql(q, i={"organizationId": organisation, "ids": [media["id"]]})["assets"]["edges"]
        media = next((n["node"] for n in noeuds if n["node"]["id"] == media["id"]), media)
    if media.get("status", "ready") != "ready":
        arret(f"vidéo refusée par Buffer ({media.get('status')})")
    return media["id"]


def programmer(fichier, nom, quand, chaine, organisation, mode):
    """Choisit la miniature, écrit la description en anglais et programme la publication."""
    textes = json.loads((ICI / "legendes.json").read_text(encoding="utf-8"))
    mots = nom.split("_")
    genre = next((g for g in ("fetes", "nature") if any(k in mots for k in textes[g])), "fleurs")
    sujet = next((v for k, v in textes[genre].items() if k in mots), "Rare Flower")
    couleur = next((v for k, v in textes["couleurs"].items() if k in mots), "")
    titre = f"{couleur} {sujet}".strip()
    # Le nom porte la date et l'heure : le tirage change d'une vidéo à l'autre.
    hasard = random.Random(nom)
    texte = hasard.choice(textes["textes fetes" if genre == "fetes" else "textes"]).format(nom=titre) + "\n\n"
    texte += textes["hashtags fetes"] if genre == "fetes" else hasard.choice(textes["hashtags"]) + " " + textes["cinquième hashtag"][genre]
    r = subprocess.run(["bash", str(ICI / "miniature.sh"), str(fichier)], capture_output=True, text=True)
    if r.returncode:
        arret(f"miniature non choisie : {r.stderr[-300:]}")
    media = deposer(fichier, organisation)
    # Buffer refuse une heure déjà passée.
    quand = max(quand, datetime.now(timezone.utc) + timedelta(minutes=2))
    q = """mutation($i: CreatePostInput!) { createPost(input: $i) {
      ... on PostActionSuccess { post { id status } } ... on MutationError { message } } }"""
    rep = graphql(q, i={
        "text": texte,
        "channelId": chaine,
        "schedulingType": {"automatique": "automatic", "notification": "notification"}[mode],
        "mode": "customScheduled",
        "dueAt": quand.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "assets": [{"video": {"id": media, "metadata": {"thumbnailOffset": int(r.stdout)}}}],
    })["createPost"]
    if not rep.get("post"):
        arret(f"publication refusée par Buffer : {rep.get('message', '?')[:300]}")
    ligne = f"{titre} : programmée le {quand:%d/%m à %H:%M} GMT"
    print(ligne)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(f"- {ligne}\n")
    return rep["post"]["id"]


def suivre(identifiant):
    """Attend la fin de la publication, 15 minutes au plus."""
    for _ in range(30):
        time.sleep(30)
        etat = graphql("query($i: PostInput!) { post(input: $i) { status } }", i={"id": identifiant})["post"]["status"]
        if etat == "sent":
            return print("Vidéo publiée sur TikTok.")
        if etat == "error":
            arret("TikTok a refusé la publication, le détail est dans Buffer")
    print(f"::warning::publication encore en cours ({etat}), à suivre dans Buffer")


def publications(chaine, organisation):
    """Les publications récentes et à venir dans Buffer, de la plus ancienne à la plus tardive."""
    q = """query($i: PostsInput!) { posts(first: 40, input: $i) {
      edges { node { status dueAt error { message } } } } }"""
    noeuds = graphql(q, i={"organizationId": organisation, "sort": [{"field": "dueAt", "direction": "desc"}], "filter": {"channelIds": [chaine]}})["posts"]["edges"]
    return sorted(((datetime.fromisoformat(n["node"]["dueAt"].replace("Z", "+00:00")), n["node"]) for n in noeuds if n["node"]["dueAt"]), key=lambda x: x[0])


def bilan(posts):
    """Affiche l'état des publications des dernières 24 heures : un refus de TikTok se voit dans le journal."""
    hier = datetime.now(timezone.utc) - timedelta(days=1)
    for quand, post in posts:
        if quand < hier:
            continue
        print(f"Publication du {quand:%d/%m à %H:%M} GMT : {post['status']}")
        if post["status"] == "error":
            print(f"::warning::TikTok a refusé la publication de {quand:%H:%M} GMT : {((post['error'] or {}).get('message') or '?')[:200]}")


def rclone(*arguments):
    r = subprocess.run(["rclone", *arguments], capture_output=True, text=True)
    if r.returncode:
        arret(f"MEGA : {r.stderr[-300:]}")
    return r.stdout


def lister(dossier):
    return sorted(x for x in rclone("lsf", "--files-only", dossier).split("\n") if x.endswith(".mp4"))


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--verifier", action="store_true")
    ap.add_argument("--video", default="")
    ap.add_argument("--remettre", default="", help="morceaux de noms, séparés par des virgules")
    ap.add_argument("--mode", choices=["automatique", "notification"], default="automatique")
    a = ap.parse_args()
    maintenant = datetime.now(timezone.utc)
    if a.verifier:
        organisation, chaine = chaine_tiktok()
        bilan(publications(chaine, organisation))
        return

    if a.video:
        # Le nom finit par la date de fabrication : la plus récente est la plus grande.
        noms = sorted((n for n in lister(VIDEOS) if a.video in n), key=lambda n: n.rsplit("_", 1)[-1])
        if not noms:
            arret("aucune vidéo de ce nom dans videos/fleurs-rares/")
        nom = noms[-1]
        organisation, chaine = chaine_tiktok()
        rclone("copyto", f"{VIDEOS}/{nom}", "source.mp4")
        graine = int(os.environ.get("GITHUB_RUN_ID", time.time())) * 256
        subprocess.run(["bash", str(ICI / "sonoriser.sh"), "source.mp4", str(graine), "publier.mp4"], check=True)
        poste = programmer(Path("publier.mp4"), nom, datetime.now(timezone.utc), chaine, organisation, a.mode)
        rclone("copyto", "publier.mp4", f"{VIDEOS}/publiees/{maintenant:%Y%m%dT%H%M}_{nom}")
        if a.mode == "automatique":
            suivre(poste)
        return

    rclone("mkdir", f"{VIDEOS}/a-publier/priorite")
    if a.remettre:
        publiees = lister(f"{VIDEOS}/publiees")
        for texte in filter(None, (t.strip() for t in a.remettre.split(","))):
            noms = [n for n in publiees if texte in n]
            if len(noms) != 1:
                arret(f"{len(noms)} vidéo(s) dans publiees/ pour « {texte} », il en faut une seule")
            rclone("moveto", f"{VIDEOS}/publiees/{noms[0]}", f"{VIDEOS}/a-publier/priorite/{noms[0]}")
    urgentes = lister(f"{VIDEOS}/a-publier/priorite") if PRIORITE_VALIDEE else []
    file = [f"priorite/{n}" for n in urgentes] + lister(f"{VIDEOS}/a-publier")
    print(f"{len(file)} vidéo(s) en attente")
    if not file:
        return
    organisation, chaine = chaine_tiktok()
    posts = publications(chaine, organisation)
    bilan(posts)
    # Une place est prise si Buffer a déjà une publication à moins d'une demi-place d'elle.
    # Une publication refusée ne prend ni place, ni part de la limite du jour.
    prises = [quand for quand, post in posts if post["status"] != "error"]
    jour = timedelta(days=1)
    place = PREMIERE
    while file and place < datetime.now(timezone.utc) + FENETRE:
        libre = place > datetime.now(timezone.utc) + timedelta(minutes=5) and all(abs(place - p) >= ECART / 2 for p in prises)
        if libre and sum(place - jour < p <= place for p in prises) < PAR_JOUR:
            nom = file.pop(0)
            rclone("copyto", f"{VIDEOS}/a-publier/{nom}", "publier.mp4")
            programmer(Path("publier.mp4"), nom.split("/")[-1], place, chaine, organisation, a.mode)
            prises.append(place)
            rclone("moveto", f"{VIDEOS}/a-publier/{nom}", f"{VIDEOS}/publiees/{nom.split('/')[-1]}")
        place += ECART


if __name__ == "__main__":
    main()
