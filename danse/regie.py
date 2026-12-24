#!/usr/bin/env python3
"""Régie des vidéos de danse : lit le petit texte, écoute la musique, choisit la tenue, le décor, le public et les gestes.

  python regie.py lister --prive prive --faits faits.txt --noms "" --sortie plans   (dans le workflow)
  python regie.py plan --texte danse.txt --audio danse.mp3 --sortie public          (une seule vidéo)
Aucune étape n'affiche le texte : les journaux d'un dépôt public sont lisibles par tous.
"""
import argparse
import hashlib
import json
import math
import os
import random
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

import rythme

ICI = Path(__file__).resolve().parent
GESTES = json.loads((ICI / "gestes.json").read_text(encoding="utf-8"))["gestes"]
FPS, DUREE_MAX, IMAGES_PAR_PARTIE, PARTIES_MAX = 30, 90, 90, 16
SONS = (".mp3", ".m4a", ".wav", ".aac", ".ogg", ".opus", ".flac")

# ---------------------------------------------------------------- le petit texte

COULEURS = {
    "bleu ciel": "#79aef2", "bleu clair": "#79aef2", "bleu nuit": "#1c2c5e", "bleu fonce": "#22408c", "bleu marine": "#1c2c5e", "bleu roi": "#2b58c8",
    "indigo": "#2f3f9c", "turquoise": "#2fa9b0", "bleu": "#79aef2", "vert fonce": "#1f5a40", "vert clair": "#8fc79a", "vert": "#2f8a5c", "blanc casse": "#efe6d4",
    "blanc": "#f1efea", "noir": "#1d1d25", "gris": "#8d939c", "rouge": "#b3242c", "bordeaux": "#6a1a2a", "rose": "#e08aa6", "orange": "#dc7a2c", "jaune": "#e6b93c",
    "dore": "#c8902e", "or": "#c8902e", "marron": "#7f441e", "brun": "#7f441e", "beige": "#d8bd92", "sable": "#d8bd92", "creme": "#efe6d4", "violet": "#6c4a9c", "mauve": "#a583c4",
}
FEMININ = {"bleue": "bleu", "verte": "vert", "blanche": "blanc", "noire": "noir", "grise": "gris", "doree": "dore", "brune": "brun", "violette": "violet", "foncee": "fonce", "claire": "clair", "cassee": "casse"}
HABITS = {"daraa": "daraa tenue boubou robe tunique habit vetement grand", "broderie": "broderie broderies brode brodee motif motifs", "turban": "turban cheche haouli foulard", "blanc": "pantalon chemise", "cuir": "sandale sandales chaussure chaussures", "voiles": "voile voiles melhfa melhfas"}
HABITS = {m: k for k, v in HABITS.items() for m in v.split()}
LIEUX = {"cour": "cour maison village patio", "desert": "desert dune dunes sahara", "plage": "plage mer ocean bord", "tente": "tente khaima interieur mariage fete salon"}
MOMENTS = {"soir": "soir soiree coucher crepuscule", "nuit": "nuit etoile etoiles feu lune", "jour": "jour journee matin midi plein"}
PUBLIC = set("public spectateur spectateurs spectatrice spectatrices femme femmes foule gens personne personnes".split())
NOMBRES = {"une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6, "sept": 7}
VITESSES = {"lente": "lent lente lentement calme douce doux doucement tranquille", "rapide": "rapide rapides rapidement vite energique dynamique vive vif fort forte explosive", "normale": "normal normale moyen moyenne modere moderee"}
DANSE = set("danse danser danseur geste gestes mouvement mouvements choregraphie pas".split())
VIDES = set("a au aux avec avant apres assis assise assises ce ces d dans de des du elle elles en est et fait font il ils je l la le les leur leurs ma mais mes moi mon ne on ou par pas petit petite plus pour puis que qui sa sans se ses si son sous sur tres tout toute tous toutes un une veux video avatar couleur decor scene lieu musique cote ensuite fin debut finir commence commencer duree secondes seconde s sec min minute minutes style beaucoup quelques bien porte porter style avoir y ton c".split())


def simple(t):
    t = unicodedata.normalize("NFKD", t.lower().replace("œ", "oe").replace("’", "'"))
    return "".join(c for c in t if not unicodedata.combining(c))


def dedans(mots, texte):
    return any(re.search(rf"(?<![a-z]){re.escape(m)}(?![a-z])", texte) for m in mots)


def lire_texte(brut):
    """Le texte est libre. Chaque morceau, entre deux virgules ou deux points, parle d'une chose."""
    r = {"couleurs": {"daraa": COULEURS["bleu ciel"], "broderie": None, "turban": COULEURS["blanc"], "blanc": "#f4f3f0", "cuir": "#1d1a19"}, "lunettes": True, "voiles": None, "lieu": "cour", "moment": "jour", "nombre": 5, "tape": True, "sections": [], "debut": 0.0, "duree": None, "ignores": []}
    t = simple(brut); connus = set(VIDES); parties = []
    # durées : « 30 secondes », « à partir de 12 s »
    def temps(m):
        v = float(m["n"].replace(",", ".")) * (60 if m["u"].startswith("min") else 1); r["debut" if m["d"] else "duree"] = v; return ","
    t = re.sub(r"(?P<d>(?:a partir de|debut|commencer? a|depuis)\s*:?\s*)?(?:duree\s*:?\s*(?:de\s*)?)?(?:pendant\s*)?(?P<n>\d+(?:[.,]\d+)?)\s*(?P<u>secondes?|sec|s|minutes?|min)(?![a-z])", temps, t)
    morceaux = [m.strip() for m in re.split(r"[,;.\n!?]+", re.sub(r"(?<=[a-z])'(?=[a-z])", "' ", t)) if m.strip()]
    danse = False
    for m in morceaux:
        mots = re.findall(r"#[0-9a-f]{6}|[a-z]+|\d+", m); s = set(mots)
        if s & PUBLIC:
            danse = False; connus |= PUBLIC
            if "sans" in s or "aucun" in s: r["nombre"] = 0
            for w in mots: r["nombre"] = max(1, min(7, int(w))) if w.isdigit() else NOMBRES[w] if w in NOMBRES and w != "une" else r["nombre"]
            if s & {"nombreux", "nombreuse", "foule", "grand", "grande", "beaucoup"}: r["nombre"] = 7
            if s & {"petit", "peu"}: r["nombre"] = 3
            if s & {"regarde", "regardent", "ecoute", "ecoutent", "silencieux", "calme", "immobile"} and not s & {"tape", "tapent", "applaudit", "applaudissent", "frappe", "frappent"}: r["tape"] = False
            connus |= {"nombreux", "nombreuse", "grand", "grande", "peu", "regarde", "regardent", "ecoute", "ecoutent", "silencieux", "calme", "immobile", "tape", "tapent", "applaudit", "applaudissent", "frappe", "frappent", "mains", "aucun", "autour"} | set(NOMBRES)
        habit = None if not (s & set(HABITS)) else ("voiles" if s & {"voile", "voiles", "melhfa", "melhfas"} else "daraa")
        if habit or "lunettes" in s or (s & PUBLIC and habit):
            danse = False; connus |= set(HABITS) | {"lunettes", "soleil"}
            if "lunettes" in s: r["lunettes"] = not re.search(r"(sans|pas de)\s+(\w+\s+){0,2}lunettes", m)
            q = " ".join(FEMININ.get(w.rstrip("s") if w not in ("gris",) else w, w.rstrip("s") if w.rstrip("s") in COULEURS else w) for w in mots).split(); i = 0; cible = habit
            while i < len(q):
                if mots[i] in HABITS: cible = HABITS[mots[i]]; i += 1; continue
                deux = " ".join(q[i:i + 2]); c = deux if deux in COULEURS else q[i] if q[i] in COULEURS or q[i].startswith("#") else None
                if c and cible:
                    v = COULEURS.get(c, c); connus |= set(mots[i:i + (2 if c == deux and deux in COULEURS else 1)])
                    if cible == "voiles": r["voiles"] = v
                    else: r["couleurs"][cible] = v
                    i += 2 if deux in COULEURS else 1
                else: i += 1
            continue
        if s & PUBLIC: continue
        gestes = [g["groupe"] for g in GESTES if dedans([g["nom"], *g["mots"]], m)]
        vites = [k for k, v in VITESSES.items() if s & set(v.split())]
        if danse and re.match(r"(puis|ensuite|et|apres|avec|a la fin|enfin)\b", m) or s & DANSE or gestes or vites:
            suite = danse and re.match(r"(puis|ensuite|apres|a la fin|enfin)\b", m); danse = True
            for k, bout in enumerate(re.split(r"\b(?:puis|ensuite|apres|a la fin|enfin)\b", re.sub(r"^(puis|ensuite|apres|a la fin|enfin)\b", "", m))):
                b = set(re.findall(r"[a-z]+", bout)); v = next((k2 for k2, l in VITESSES.items() if b & set(l.split())), None)
                g = [x["groupe"] for x in GESTES if dedans([x["nom"], *x["mots"]], bout)]
                if v and g == ["balance"]: g = []  # « douce » règle la vitesse, pas le geste
                g = list(dict.fromkeys(g))
                if not (v or g or b & DANSE) and not bout.strip(): continue
                if r["sections"] and k == 0 and not suite: # même partie, on complète
                    r["sections"][-1]["vitesse"] = r["sections"][-1]["vitesse"] or v; r["sections"][-1]["gestes"] += [x for x in g if x not in r["sections"][-1]["gestes"]]
                else: r["sections"].append({"vitesse": v, "gestes": g})
            connus |= DANSE | {w for l in VITESSES.values() for w in l.split()} | {w for x in GESTES if dedans([x["nom"], *x["mots"]], m) for y in [x["nom"], *x["mots"]] for w in y.split()}
        lieu = next((k for k, v in LIEUX.items() if s & set(v.split())), None); mo = next((k for k, v in MOMENTS.items() if s & set(v.split())), None)
        if lieu or mo:
            connus |= {w for v in (*LIEUX.values(), *MOMENTS.values()) for w in v.split()} | {"sable", "soleil", "camp", "ciel"}; r["lieu"] = lieu or r["lieu"]; r["moment"] = mo or r["moment"]
    d = r["couleurs"]["daraa"]
    if not r["couleurs"]["broderie"]: r["couleurs"]["broderie"] = "#7f441e" if d in (COULEURS["bleu ciel"], COULEURS["beige"], COULEURS["creme"], COULEURS["vert clair"], COULEURS["mauve"], COULEURS["rose"]) else "#e9e2d2" if d in (COULEURS["dore"], COULEURS["orange"], COULEURS["marron"], COULEURS["rouge"]) else "#c8902e"
    r["sections"] = r["sections"] or [{"vitesse": None, "gestes": []}]
    r["ignores"] = sorted({w for w in re.findall(r"[a-z]{3,}", t) if w not in connus and w.rstrip("s") not in connus and FEMININ.get(w.rstrip("s"), "") not in connus})
    return r


# ---------------------------------------------------------------- la danse


def miroir(c):
    return [c[0], -c[1], c[2], c[3], c[5], c[4], c[6], -(c[7] if len(c) > 7 else 0)]


def choregraphie(texte, son, graine):
    """Assemble les gestes sur les pas. Rend les pas (en secondes) et les clés de mouvement."""
    rng = random.Random(graine); B, P, fin = son["battements"], son["periode"], son["duree"]; n = len(texte["sections"]); base = 2 if P < 0.34 else 0.5 if P > 0.72 else 1
    pas, cles, journal, tours, vus, i = [], [], [], 0, [], 0.0
    instant = lambda x: B[int(x)] + (B[min(int(x) + 1, len(B) - 1)] - B[int(x)]) * (x - int(x)) if x < len(B) - 1 else B[-1] + (x - len(B) + 1) * P
    vol, att = son["volume"], son["attaques"]; e = (vol - vol.mean()) / (vol.std() + 3) + (att - att.mean()) / (att.std() + 0.4)
    suite = 0
    for s, sec in enumerate(texte["sections"]):
        limite = fin * (s + 1) / n if s < n - 1 else fin - 2.4 * min(1.0, max(0.42, P * base))
        while instant(i) < limite:
            t = instant(i); v = sec["vitesse"]
            if v is None:  # la danse suit l'énergie de la musique
                z = e[int(t / 0.5):int(t / 0.5) + max(2, int(8 * P * base / 0.5))]; z = float(z.mean()) if len(z) else 0.0; cible = min(0.85, max(0.25, 0.52 + 0.22 * z)); lent = False
            else: cible = {"lente": 0.2, "normale": 0.5, "rapide": 0.8}[v]; lent = v == "lente"
            q = base * 2 if lent and P * base * 2 <= 0.95 else base / 2 if v == "rapide" and P * base > 0.62 else base
            reste = sum(1 for k in range(9) if instant(i + k * q) < limite)
            voulus = sec["gestes"]; choix = [g for g in GESTES if g["groupe"] in voulus] if voulus else GESTES
            if voulus and voulus != ["traditionnelle"] and len(vus) % 3 == 2: choix = [g for g in GESTES if g["groupe"] not in voulus and g["groupe"] in ("traditionnelle", "balance")]
            if voulus == ["traditionnelle"]: g = choix[suite % len(choix)]; suite += 1
            else:
                ok = [g for g in choix if (reste >= 8 or not g.get("tours")) and g["nom"] not in vus[-2:]] or [g for g in choix if g["nom"] not in vus[-1:]] or choix
                poids = [math.exp(-((g["intensite"] - cible) / 0.28) ** 2) * (0.8 if g["groupe"] == "traditionnelle" else 1) + (0.6 if voulus else 0.004) for g in ok]; g = rng.choices(ok, poids)[0]
            m = g["miroir"] and rng.random() < 0.5; long = min(g["temps"], max(1, reste)); amp = 0.8 if lent else 1.0; tr = 0.5 if lent else 1.1 if v == "rapide" else 1.0
            for c in g["cles"]:
                if c[0] >= long - 0.2 and c[0] > 0: break
                c = miroir(c) if m else c; tt = instant(i + c[0] * q)
                if cles and tt - cles[-1][0] < 0.14: continue
                cles.append([round(tt, 3), c[1] + tours * 360, round(c[2] * amp, 1), round(c[3] * amp, 3), c[4], c[5], round(min(1, c[6] * tr), 2), c[7] if len(c) > 7 else 0])
            if long == g["temps"]: tours += (-1 if m else 1) * g.get("tours", 0)
            pas += [round(instant(i + k * q), 3) for k in range(long)]; vus.append(g["nom"]); journal.append((round(t, 1), g["nom"] + (" (en miroir)" if m else ""), v or "selon la musique")); i += long * q
    # final : face au public, bras ouverts
    t = instant(i); o = tours * 360; q = base
    while cles and cles[-1][0] > t - 0.2: cles.pop()
    cles += [[round(t, 3), o + 6, 10, 0.07, [0.42, -0.42, 0.06], [0.42, -0.42, 0.06], 0.2, 0], [round(t + min(0.9, 1.5 * P * base), 3), o, 3, 0.04, [0.58, 0.02, 0.14], [0.58, 0.02, 0.14], 0.1, 0], [round(fin + 2, 3), o, 4, 0.05, [0.57, -0.02, 0.16], [0.57, -0.02, 0.16], 0.1, 0]]
    while instant(i) < fin + 2: pas.append(round(instant(i), 3)); i += q
    p = cles[0]; cles[:0] = [[-3.0, p[1], 6, 0.03, [0.22, -0.56, 0.06], [0.22, -0.56, 0.06], 0, 0], [-0.6, p[1], p[2] * 0.6 + 4, 0.06, [0.32, -0.5, 0.0], [0.32, -0.5, 0.0], 0.1, p[7]]]
    if cles[2][0] < 0.05: cles[2][0] = 0.05
    return pas, cles, journal


def faire_plan(txt, audio, nom):
    texte = lire_texte(txt); son = rythme.analyser(audio, texte["debut"], min(texte["duree"] or DUREE_MAX, DUREE_MAX)); graine = hashlib.sha256((nom + txt).encode()).hexdigest()
    pas, cles, journal = choregraphie(texte, son, graine); images = int(son["duree"] * FPS); total = max(1, min(PARTIES_MAX, math.ceil(images / IMAGES_PAR_PARTIE)))
    plan = {"images": images, "duree": round(images / FPS, 4), "debut": texte["debut"], "parties": total, "battements": son["battements"], "pas": pas, "cles": cles, "couleurs": texte["couleurs"], "lunettes": texte["lunettes"], "lieu": texte["lieu"], "moment": texte["moment"], "public": {"nombre": texte["nombre"], "tape": texte["tape"], "voiles": texte["voiles"]}}
    nomc = lambda h: next((k for k, v in COULEURS.items() if v == h), h)
    lu = [f"Musique : {son['duree']:.1f} s, " + ("pas de rythme net, pas réguliers toutes les 0,5 s" if son["sans_rythme"] else f"un temps toutes les {son['periode']:.2f} s ({60 / son['periode']:.0f} par minute)"),
          f"Tenue : daraa {nomc(texte['couleurs']['daraa'])}, broderies {nomc(texte['couleurs']['broderie'])}, turban {nomc(texte['couleurs']['turban'])}, " + ("lunettes" if texte["lunettes"] else "sans lunettes"),
          f"Décor : {texte['lieu']}, {texte['moment']}", f"Public : {texte['nombre']} personne(s)" + (", tape des mains" if texte["tape"] and texte["nombre"] else ""), "Danse :"] + [f"  {t:5.1f} s  {g}, {v}" for t, g, v in journal]
    if texte["ignores"]: lu.append("Mots non compris : " + ", ".join(texte["ignores"]))
    return plan, "\n".join(lu) + "\n"


# ---------------------------------------------------------------- le workflow


def sortie(cle, valeur):
    f = os.environ.get("GITHUB_OUTPUT")
    if f: open(f, "a", encoding="utf-8").write(f"{cle}={valeur}\n")


def cle_de(f):
    return re.sub(r"[^a-z0-9]+", "-", simple(f.stem)).strip("-")[:60] or "danse"


def audio_de(f):
    return next((x for x in sorted(f.parent.iterdir()) if x.suffix.lower() in SONS and x.stem.lower() == f.stem.lower()), None)


def couper_son(a):
    """Coupe la musique du dépôt privé à la durée de la vidéo, avec une fin en fondu."""
    plan = json.loads(Path(a.plan).read_text()); f = next(x for x in sorted((Path(a.prive) / "danse").glob("*.txt")) if cle_de(x) == a.id); d = plan["duree"]
    fondus = f"afade=t=out:st={max(0, d - 1.2):.3f}:d={min(1.2, d):.3f}" + (",afade=t=in:d=0.08" if plan["debut"] else "")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(plan["debut"]), "-i", str(audio_de(f)), "-map", "0:a:0", "-af", f"aresample=48000,apad,atrim=0:{d},{fondus}", "-ac", "2", "-c:a", "pcm_s16le", a.sortie], check=True)


def lister(a):
    dossier = Path(a.prive) / "danse"; faits = set(Path(a.faits).read_text(encoding="utf-8").split()) if a.faits else set(); veut = {re.sub(r"[^a-z0-9]+", "-", simple(x.strip().removesuffix(".txt"))).strip("-") for x in (a.noms or "").split(",") if x.strip()}
    ids, parties, erreurs, trouves = [], [], 0, set()
    for f in sorted(dossier.glob("*.txt")):
        id_ = cle_de(f); trouves.add(id_)
        if veut and id_ not in veut or id_ in ids: continue
        audio = audio_de(f)
        if not audio: print(f"::warning::{id_} : aucun fichier audio du même nom dans Private-AI/danse"); erreurs += bool(veut); continue
        txt = f.read_text(encoding="utf-8-sig"); sign = hashlib.sha256(txt.encode() + audio.read_bytes()).hexdigest()[:12]
        if not veut and f"{id_}-{sign}" in faits: continue
        if len(ids) >= a.max: print("::notice::d'autres vidéos attendent : elles partiront au prochain lancement"); break
        try: plan, lu = faire_plan(txt, audio, id_)
        except ValueError as e: print(f"::warning::{id_} : {e}"); erreurs += 1; continue
        d = Path(a.sortie) / id_; d.mkdir(parents=True, exist_ok=True); plan["signature"] = sign
        (d / "plan.json").write_text(json.dumps(plan)); Path(a.lecture).mkdir(parents=True, exist_ok=True); (Path(a.lecture) / f"{id_}.txt").write_text(lu, encoding="utf-8")
        ids.append(id_); n = plan["parties"]; parties += [{"id": id_, "numero": k, "total": n} for k in range(n)]; print(f"{id_} : {plan['images']} images, {n} machine(s)" + (", certains mots du texte n'ont pas été compris (détail sur MEGA)" if "non compris" in lu else ""))
    for x in veut - trouves: print(f"::error::{x} : introuvable dans Private-AI/danse"); erreurs += 1
    sortie("ids", json.dumps(ids)); sortie("parties", json.dumps(parties)); sortie("nombre", len(ids)); print(f"{len(ids)} vidéo(s) à produire")
    if erreurs and not ids: sys.exit(1)


def main():
    p = argparse.ArgumentParser(); s = p.add_subparsers(dest="action", required=True)
    l = s.add_parser("lister"); l.add_argument("--prive", required=True); l.add_argument("--faits"); l.add_argument("--noms", default=""); l.add_argument("--sortie", required=True); l.add_argument("--lecture", required=True); l.add_argument("--max", type=int, default=4)
    q = s.add_parser("plan"); q.add_argument("--texte", required=True); q.add_argument("--audio", required=True); q.add_argument("--sortie", required=True)
    b = s.add_parser("son"); b.add_argument("--prive", required=True); b.add_argument("--id", required=True); b.add_argument("--plan", required=True); b.add_argument("--sortie", required=True)
    a = p.parse_args()
    if a.action == "lister": return lister(a)
    if a.action == "son": return couper_son(a)
    plan, lu = faire_plan(Path(a.texte).read_text(encoding="utf-8-sig"), a.audio, Path(a.texte).stem); Path(a.sortie).mkdir(parents=True, exist_ok=True); (Path(a.sortie) / "plan.json").write_text(json.dumps(plan)); print(lu)


if __name__ == "__main__":
    main()
