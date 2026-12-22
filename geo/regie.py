#!/usr/bin/env python3
"""Régie automatique : lit un script (texte brut) et choisit les scènes.

  geo/<nom>.txt du dépôt privé
      1re ligne   le titre
      ensuite     ce que dit la voix, mot pour mot

Règles :
  - aucun texte n'est réécrit et aucun chiffre n'est inventé : tout ce qui
    s'affiche vient du script, ou se calcule à partir de lui ;
  - un choix de scène est déterministe : le même script donne la même vidéo ;
  - en cas de doute, la phrase reçoit une image ou un plan de texte.

Les journaux d'un dépôt public sont lisibles par tous : ce fichier n'affiche
que des numéros de phrase et des noms de scène, jamais le texte.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

import geographie as geo

RE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
RE_PHRASE = re.compile(r"(?<=[.!?…])\s+")
RE_CONSIGNE = re.compile(r"\s*\{([^{}]*)\}")


class ErreurScript(Exception):
    pass


# ---------------------------------------------------------------- nombres écrits en anglais
UNITES = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
                                     "fifteen sixteen seventeen eighteen nineteen".split())}
DIZAINES = {w: 10 * (i + 2) for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split())}
ECHELLES = {"thousand": 10 ** 3, "million": 10 ** 6, "billion": 10 ** 9, "trillion": 10 ** 12}
ORDINAUX = {"first": 1, "second": 2, "third": 3, "fifth": 5, "eighth": 8, "ninth": 9, "twelfth": 12}
for _w, _n in {**UNITES, **DIZAINES}.items():
    if _n >= 4 and _n not in (5, 8, 9, 12):
        ORDINAUX[(_w[:-1] + "ieth") if _w.endswith("y") else _w + "th"] = _n
PREFIXES = {("more", "than"): "more than", ("less", "than"): "less than", ("about",): "about", ("around",): "around",
            ("nearly",): "nearly", ("almost",): "almost", ("over",): "over", ("under",): "under", ("only",): "only",
            ("roughly",): "roughly", ("at", "least"): "at least"}
UNITES_MESURE = [(("square", "miles"), "sq mi"), (("square", "kilometers"), "km²"), (("square", "kilometres"), "km²"),
                 (("miles",), "miles"), (("mile",), "mile"), (("kilometers",), "km"), (("kilometres",), "km"), (("feet",), "ft"),
                 (("meters",), "m"), (("metres",), "m"), (("percent",), "%"), (("dollars",), "$"), (("cents",), "¢"),
                 (("degrees",), "°"), (("hours",), "hours"), (("years",), "years")]
PEUPLE = {"people", "residents", "inhabitants", "citizens", "population", "live", "lives", "crowded", "populations", "populated"}


def decouper(phrase: str) -> list[dict]:
    """Mots de la phrase ; les mots composés avec un trait d'union gardent leur position."""
    return [{"t": m, "n": re.sub(r"[^\w'-]", "", m.lower().replace("’", "'"))} for m in phrase.split()]


def _sous_mots(mots):
    for i, m in enumerate(mots):
        for p in (m["n"].split("-") if re.fullmatch(r"[a-z]+(-[a-z]+)+", m["n"]) else [m["n"]]):
            yield i, p, m["t"]


def nombres(mots: list[dict]) -> list[dict]:
    """Repère les nombres, écrits en lettres ou en chiffres, avec leur unité."""
    sm = [(i, p, bool(re.search(r"[,.;:?!]$", t)) and p == re.sub(r"[^\w'-]", "", t.lower()).split("-")[-1]) for i, p, t in _sous_mots(mots)]
    out, k = [], 0
    while k < len(sm):
        i0, p, _ = sm[k]
        brut = mots[i0]["t"].strip(",.;:?!()")
        m = re.fullmatch(r"\$?(\d[\d,]*(?:\.\d+)?)(%)?", brut)
        val, j, genre, dollar = None, k, "nombre", brut.startswith("$")
        if m:
            val = float(m.group(1).replace(",", ""))
            j = k + 1
            if "," not in m.group(1) and "." not in m.group(1) and 1400 <= val <= 2100 and not dollar:
                genre = "annee"
            while j < len(sm) and sm[j][1] in ECHELLES and not sm[j - 1][2]:
                val *= ECHELLES[sm[j][1]]
                genre = "nombre"
                j += 1
        elif re.fullmatch(r"\d+(st|nd|rd|th)", p):
            val, j, genre = float(p[:-2]), k + 1, "rang"
        elif p in UNITES or p in DIZAINES or p in ORDINAUX:
            total, cour, vus, annee = 0.0, 0.0, 0, None
            dec = None
            while j < len(sm):
                q = sm[j][1]
                if j > k and sm[j - 1][2]:  # une virgule ferme le nombre
                    break
                if q in ORDINAUX:
                    n = ORDINAUX[q]
                    if j == k or cour % 100 == 0 or (cour % 10 == 0 and n < 10):
                        cour += n
                        genre = "rang"
                        j += 1
                    break
                if dec is not None and q in UNITES and UNITES[q] < 10:
                    dec += q and str(UNITES[q])
                elif q in UNITES or q in DIZAINES:
                    n = UNITES.get(q, DIZAINES.get(q))
                    if vus and n >= 10 and 10 <= cour < 100 and cour % 1 == 0 and total == 0 and (cour < 20 or cour == 20) and annee is None:
                        annee = cour * 100  # eighteen | sixty-seven
                        cour = n
                        genre = "annee"
                    elif vus and cour % 100 and not (cour % 10 == 0 and cour % 100 >= 20 and n < 10):
                        break
                    else:
                        cour += n
                elif q in ("oh", "o") and 15 <= cour <= 20 and annee is None and j + 1 < len(sm) and sm[j + 1][1] in UNITES:
                    annee, cour, genre = cour * 100, 0, "annee"
                elif q == "hundred" and vus:
                    cour = (cour or 1) * 100
                elif q in ECHELLES and vus:
                    if dec is not None:
                        cour += float("0." + (dec or "0"))
                        dec = None
                    total += (cour or 1) * ECHELLES[q]
                    cour = 0
                elif q == "point" and vus and j + 1 < len(sm) and sm[j + 1][1] in UNITES:
                    dec = ""
                elif q == "and" and vus and j + 1 < len(sm) and cour % 100 == 0 and (sm[j + 1][1] in UNITES or sm[j + 1][1] in DIZAINES) and cour:
                    pass
                else:
                    break
                vus += 1
                j += 1
            if dec:
                cour += float("0." + dec)
            val = total + cour + (annee or 0)
            if genre == "annee" and not 1000 <= val <= 2100:
                genre = "nombre"
        if val is None:
            k += 1
            continue
        fin = sm[j - 1][0]
        suite = [x["n"] for x in mots[fin + 1:fin + 4]] if not re.search(r"[,.;:?!]$", mots[fin]["t"]) else []
        unite, lu = "", 0
        if m and m.group(2):
            unite = "%"
        if dollar:
            unite = "$"
        for forme, u in UNITES_MESURE:
            if tuple(suite[:len(forme)]) == forme:
                unite, lu = u, len(forme)
                break
        if unite and genre == "annee" and unite != "years":
            genre = "nombre"
        prefixe = ""
        for forme, pf in PREFIXES.items():
            if i0 >= len(forme) and tuple(x["n"] for x in mots[i0 - len(forme):i0]) == forme:
                prefixe = pf
        reste = []
        if not re.search(r"[,.;:?!]$", mots[fin + lu]["t"]):
            for x in mots[fin + lu + 1:]:
                reste.append(x["t"].strip(",.;:?!"))
                if re.search(r"[,.;:?!]$", x["t"]) or len(reste) >= 5:
                    break
        while reste and reste[-1].lower() in STOP:
            reste.pop()
        # Le nom qui suit le nombre : « 254 counties », « 14,000 islands ».
        if reste and reste[0].lower() not in STOP:
            reste = reste[:1] if reste[0].lower().endswith("s") or reste[0].lower() == "people" else reste[:2]
        elif not unite:
            reste = []
        out.append({"debut": i0, "fin": fin + lu, "val": val, "genre": genre, "unite": unite, "prefixe": prefixe, "suite": " ".join(reste)})
        k = max(j, k + 1)
    # « one », « two »... isolés : ce sont des mots, pas des chiffres à montrer.
    return [n for n in out if not (n["genre"] == "nombre" and n["val"] < 10 and not n["unite"])]


STOP = set("a an the of in on at to for from with and or but by is are was were it its than that this into as any which who whose all "
           "every each only just still so then not no be been has have had will would can could".split())


def afficher(n: dict) -> str:
    v = n["val"]
    s = f"{v:,.0f}" if v == int(v) else f"{v:,.2f}".rstrip("0").rstrip(".")
    u = n["unite"]
    if u == "$":
        return "$" + s
    if u == "¢":
        return f"${v / 100:.2f}"
    return s + (u if u in ("%", "°") else f" {u}" if u else "")


# ---------------------------------------------------------------- images : du mot au plan
# Ce que la voix nomme -> ce que le modèle d'images doit montrer. Jamais d'objet porteur de texte.
CONCEPTS = [
    (r"gold", "gold nuggets in a miner's pan with clear river water, extreme close-up"),
    (r"oil|petroleum", "oil pumpjack silhouettes against a glowing sunset sky"),
    (r"fish(ing|eries)?|salmon", "small fishing boat on rough cold sea at dawn, spray in the air"),
    (r"beach(es)?", "empty sandy beach with turquoise waves seen from above"),
    (r"rainforests?|jungle", "dense misty rainforest with giant ferns and a waterfall"),
    (r"forests?|woods|trees", "endless forest canopy in morning mist seen from above"),
    (r"deserts?", "vast desert dunes and rock formations at golden hour"),
    (r"plains|prairies?|grassland", "wide open plains with tall grass under a huge sky"),
    (r"volcano(es)?|volcanic|lava|erupt\w*", "glowing lava flow entering the ocean at night, steam rising"),
    (r"glaciers?|ice|frozen|arctic", "blue glacier ice wall and floating icebergs in cold light"),
    (r"snow|winter|cold", "snow covered wilderness under a pale winter sun"),
    (r"mountains?|peaks?", "layered mountain ridges fading into the distance at sunrise"),
    (r"islands?|chain|archipelago", "chain of green islands in a deep blue ocean seen from high above"),
    (r"ocean|sea|waves?|pacific|atlantic", "powerful ocean waves under dramatic light, aerial view"),
    (r"rivers?", "winding river through a green valley seen from high above"),
    (r"lakes?", "mirror-still mountain lake at sunrise"),
    (r"canyons?|gorge", "deep layered red canyon with a river far below"),
    (r"coast(line)?s?|shores?|gulf", "rugged coastline with cliffs and white surf seen from above"),
    (r"cattle|ranch(es)?|cowboys?", "herd of cattle crossing a dusty ranch at sunset"),
    (r"farm(s|ing|ers)?|crops?|wheat|corn|agricultur\w*", "golden crop fields in geometric patterns seen from above"),
    (r"wine|vineyards?", "rows of vineyards on rolling hills at golden hour"),
    (r"coffee", "ripe red coffee cherries on a branch, close-up, soft light"),
    (r"army|war|battles?|soldiers?", "old stone fort on a hill under a stormy sky, nineteenth century atmosphere"),
    (r"president|government|capitol|capital", "grand white neoclassical building with columns at blue hour"),
    (r"money|economy|trade(?! winds?)|rich|wealth\w*|bargain|price", "stack of old gold coins on dark wood, close-up, warm light"),
    (r"flags?|star", "single bright star in a deep blue twilight sky above a dark horizon"),
    (r"ships?|sail\w*|explorers?|settlers?|purchase\w*|treaty|deal", "old wooden sailing ship in a misty bay, nineteenth century atmosphere"),
    (r"ports?|harbou?r", "busy harbor at dusk with cranes and warm lights, seen from above"),
    (r"trains?|railroads?|railways?", "long train crossing a wide empty landscape, aerial view"),
    (r"roads?|highways?|driv\w+", "empty straight highway running to the horizon, aerial view"),
    (r"space|rockets?|nasa", "rocket rising through the clouds at night, long exposure"),
    (r"technology|tech|computers?|chips?", "glowing circuit patterns in deep blue light, abstract macro"),
    (r"factor(y|ies)|industry|industrial|cars?", "large industrial plant at blue hour with steam"),
    (r"storms?|hurricanes?|tornado(es)?|winds?", "massive supercell storm cloud over open land, dramatic light"),
    (r"sun|sunny|hot|heat|warm", "low sun over a shimmering dry landscape, heat haze"),
    (r"animals?|wildlife|bears?|wolves|bison", "large brown bear by a river in the wild, soft morning light"),
    (r"temples?|shrines?|castles?|palaces?", "ancient temple on a hillside in morning mist"),
    (r"cit(y|ies)|crowded|urban|population", "dense city skyline at blue hour seen from a helicopter"),
    (r"towns?|villages?", "small remote town with scattered lights at dusk seen from above"),
    (r"nature|wild|wilderness|landscapes?", "untouched wilderness valley at sunrise"),
]
SUFFIXE = ("vertical composition, cinematic photography, natural light, high detail, photorealistic, "
           "no people in the foreground, no text, no letters, no words, no logos")
GENERIQUES = ["wide aerial view of the landscape of {lieu} at golden hour", "dramatic sky over the open land of {lieu}",
              "texture of the natural ground and rocks of {lieu}, close-up, raking light", "remote valley in {lieu} at sunrise, light fog",
              "horizon of {lieu} at blue hour, very wide view"]


# Objets qui portent du texte : le modèle d'images y écrirait n'importe quoi.
OBJETS_ECRITS = r"\b(maps?|signs?|flags?|books?|newspapers?|posters?|calendars?|clocks?|screens?|phones?|money|coins?|bills?|labels?|menus?|names?|called|words?|letters?|numbers?|census|laws?|constitution|treaty)\b"


def plans_images(phrase: str, lieu: str, combien: int, deja: set) -> list[dict]:
    """Descriptions d'images pour une phrase, dans l'ordre où la voix les nomme."""
    bas = phrase.lower()
    trouves = []
    for motif, desc in CONCEPTS:
        m = re.search(rf"\b({motif})\b", bas)
        if m:
            trouves.append((m.start(), len(bas[:m.start()].split()), desc))
    trouves.sort()
    out = []
    for _, rang, desc in trouves:
        if desc not in deja and len(out) < max(combien, 3):
            deja.add(desc)
            out.append({"prompt": f"{desc}, {lieu}, {SUFFIXE}", "mot": rang})
    if not out and len(phrase.split()) >= 5 and not re.search(OBJETS_ECRITS, bas) and not nombres(decouper(phrase)):
        # Aucun motif connu : la phrase elle-même décrit l'image.
        out.append({"prompt": f"{phrase.strip().rstrip('.!?')}, scene in {lieu}, {SUFFIXE}", "mot": -1})
    for g in GENERIQUES:
        if len(out) >= combien:
            break
        d = g.format(lieu=lieu)
        if d not in deja:
            deja.add(d)
            out.append({"prompt": f"{d}, {SUFFIXE}", "mot": -1})
    return out


# ---------------------------------------------------------------- lieux cités
def lieux_cites(mots: list[dict], usa: bool) -> list[dict]:
    cat = geo.catalogue()
    out, i = [], 0
    while i < len(mots):
        pris = 0
        for n in (4, 3, 2, 1):
            g = mots[i:i + n]
            if len(g) < n or not g[0]["t"][:1].isupper() and not (g[0]["n"] == "the"):
                continue
            if any(re.search(r"[,.;:?!]$", x["t"]) for x in g[:-1]):
                continue
            nom = geo.sans_accent(re.sub(r"'s$", "", " ".join(re.sub(r"[^\w' -]", "", x["t"]) for x in g)).replace("'s", ""))
            if nom in ("us",) and g[0]["t"].strip(",.;:?!") != "US":
                continue
            l = (cat.get("etat:" + nom) or cat.get("pays:" + nom)) if usa else (cat.get("pays:" + nom) or cat.get("etat:" + nom))
            # « North America », « the Republic of Texas » : on ne prend pas un bout d'un autre nom.
            if l and i > 0 and mots[i - 1]["n"] in ("north", "south", "central", "latin", "gulf", "new") and n == 1:
                l = None
            if l:
                out.append({**l, "mot": i + n - 1})
                pris = n
                break
        i += pris or 1
    return out


def meme(a: dict, b: dict) -> bool:
    return a["genre"] == b["genre"] and a["i"] == b["i"]


def villes_citees(mots, villes) -> list[dict]:
    noms = {geo.sans_accent(re.sub(r"\s+", " ", v["nom"])): v for v in reversed(villes)}
    out, i = [], 0
    while i < len(mots):
        pris = 0
        for n in (3, 2, 1):
            g = mots[i:i + n]
            if len(g) == n and g[0]["t"][:1].isupper():
                v = noms.get(geo.sans_accent(" ".join(re.sub(r"[^\w' -]", "", x["t"]) for x in g)))
                if v and (i > 0 or n > 1 or v["pop"] > 50000):
                    out.append({**v, "mot": i + n - 1})
                    pris = n
                    break
        i += pris or 1
    return out


def relief_cite(mots, lieu) -> dict | None:
    for i in range(len(mots)):
        for n in (4, 3, 2, 1):
            g = mots[i:i + n]
            if len(g) < n or not all(x["t"][:1].isupper() for x in g) or any(re.search(r"[,.;:?!]$", x["t"]) for x in g[:-1]):
                continue
            nom = " ".join(re.sub(r"[^\w' -]", "", x["t"]) for x in g)
            if len(nom) < 4 or (i == 0 and n == 1 and nom.lower() in STOP) or geo.sans_accent(nom) == geo.sans_accent(lieu["nom"]):
                continue
            t = geo.chercher_relief(lieu, nom)
            if t:
                return {"nom": nom, "mot": i + n - 1, "candidats": t[:12]}
    return None


# ---------------------------------------------------------------- choix des scènes
def a(bas: str, motif: str) -> bool:
    return re.search(rf"\b({motif})\b", bas) is not None


SUPERLATIF = r"biggest|largest|smallest|huge|bigger|larger|smaller|vast|giant|enormous|tiny"
ACHAT = r"bought|purchased|acquired|sold|paid"
GENRES_IMPOSABLES = {"image", "texte", "globe", "taille", "routes", "villes", "population", "contour", "nombre", "date"}


def groupe_nominal(mots, sens) -> str:
    """Quelques mots avant (-1) ou après (+1) un verbe, jusqu'à la ponctuation."""
    out = []
    for m in (reversed(mots) if sens < 0 else mots):
        if sens < 0 and re.search(r"[,.;:?!]$", m["t"]):
            break
        if m["n"] in ("for", "from", "in", "on", "to", "by") or (sens < 0 and m["n"] in ("when", "that", "which", "then", "and")):
            break
        out.append(m["t"].strip(",.;:?!"))
        if len(out) >= 5 or (sens > 0 and re.search(r"[,.;:?!]$", m["t"])):
            break
    s = " ".join(reversed(out) if sens < 0 else out)
    return re.sub(r"^(the|a|an) ", "", s, flags=re.I)


def couper_longs(plans: list[dict], phrases: list[str], sujet: dict, deja: set) -> list[dict]:
    """Une date ou un nombre déjà dit ne reste pas affiché jusqu'au bout d'une longue phrase :
    des images prennent le relais."""
    out = []
    for p in plans:
        out.append(p)
        reperes = {"date": [*p.get("annees", []), p.get("rang")], "nombre": [p.get("nombre")], "villes": p.get("villes", [])}.get(p["type"])
        if not reperes:
            continue
        i = p["phrases"][-1]
        fin = max((r.get("fin", r.get("mot", 0)) for r in reperes if r and r["ph"] == i), default=None)
        mots = phrases[i].split()
        # On coupe à la ponctuation qui suit, sinon trois mots plus loin.
        if fin is None or len(mots) - fin < 10:
            continue
        k = next((j + 1 for j in range(fin, len(mots) - 6) if re.search(r"[,;:]$", mots[j]) and j - fin < 6), fin + 4)
        reste = " ".join(mots[k:])
        ims = plans_images(reste, sujet["nom"], max(1, min(3, round((len(mots) - k) / 6))), deja)
        for im in ims:
            im["ph"] = i
            im["mot"] = im["mot"] + k if im["mot"] >= 0 else -1
        out.append({"type": "photos", "phrases": [i], "depuis": k, "images": ims})
    return out


def dater(x, i: int) -> None:
    """Note, sur chaque repère de mot tout juste créé, le numéro de sa phrase."""
    if isinstance(x, dict):
        if ("mot" in x or "debut" in x) and "ph" not in x:
            x["ph"] = i
        for v in x.values():
            dater(v, i)
    elif isinstance(x, list):
        for v in x:
            dater(v, i)


def composer(titre: str, phrases: list[str], consignes: list[str | None], sujet: dict) -> list[dict]:
    usa = sujet["genre"] == "etat"
    villes = geo.villes(sujet)
    plans: list[dict] = []
    deja_images: set = set()
    vus: set = set()
    faits: list[dict] = []
    attente: list[int] = []
    demi = [q.strip().endswith("?") for q in phrases]
    # La fin : la dernière question, et ce qui la suit s'il ne reste presque rien.
    debut_fin = len(phrases) - 1
    if len(phrases) > 1 and not demi[-1] and demi[-2] and len(phrases[-1].split()) <= 9:
        debut_fin = len(phrases) - 2

    def ajouter(genre, i, **d):
        plans.append({"type": genre, "phrases": attente + [i], **d})
        attente.clear()
        vus.add(genre)

    def prolonger(i, **d):
        plans[-1]["phrases"].append(i)
        plans[-1].update(d)

    for i, ph in enumerate(phrases):
        dater(plans, i - 1)
        mots = decouper(ph)
        bas = " ".join(m["n"] for m in mots)
        nb = nombres(mots)
        lx = lieux_cites(mots, usa)
        autres = [l for l in lx if not meme(l, sujet) and l["nom"] != "United States"]
        annees = [n for n in nb if n["genre"] == "annee"]
        rangs = [n for n in nb if n["genre"] == "rang"]
        quant = [n for n in nb if n["genre"] == "nombre"]
        argent = [n for n in quant if n["unite"] in ("$", "¢")]
        surface = [n for n in quant if n["unite"] in ("sq mi", "km²")]
        gens = a(bas, "|".join(PEUPLE) + r"|census|[a-z]+ans residents") or a(bas, "populations?")
        prec = plans[-1] if plans else None
        if not rangs and a(bas, r"number [a-z-]+") and a(bas, "state|union|joined|admitted"):
            rangs = [n for n in quant if n["debut"] and mots[n["debut"] - 1]["n"] == "number"]
            quant = [n for n in quant if n not in rangs]
        # « the second biggest state » n'est pas une date d'entrée dans l'Union.
        rangs = [n for n in rangs if a(bas, "union|joined?|admitted") or (n["fin"] + 1 < len(mots) and mots[n["fin"] + 1]["n"] == "state")]
        habitants = [n for n in quant if not n["unite"] and n["val"] >= 1000 and gens and
                     (not n["suite"] or n["suite"].split()[0].lower() in PEUPLE or re.search(r"(ans|ese|ers)$", n["suite"].split()[0].lower()))]
        concepts = sum(1 for m, d in CONCEPTS if a(bas, m) and d not in deja_images)
        for n in quant + annees:
            n["suite"] = re.sub(r"(\s*\b(above|below|in|of|the|an?|at|on|to|and|from|by|for|with|across|every|each|per)\b)+$", "", n["suite"])
            n["texte"] = f"{n['val']:.0f}" if n["genre"] == "annee" else afficher(n)
        c = consignes[i]
        impose = None
        if c:
            cle, _, reste = c.partition(":")
            cle = cle.strip().lower()
            if cle not in GENRES_IMPOSABLES:
                raise ErreurScript(f"phrase {i + 1} : consigne inconnue ; possibles : {', '.join(sorted(GENRES_IMPOSABLES))}")
            impose = (cle, reste.strip())

        def images(desc=""):
            n = max(1, min(3, round(len(mots) / 6)))
            l = ([{"prompt": f"{desc}, {SUFFIXE}", "mot": -1}] if desc else plans_images(ph, sujet["nom"], n, deja_images))
            ajouter("photos", i, images=l)

        def texte():
            ajouter("texte", i)

        def population(n=None):
            ajouter("population", i, nombre=n)

        def nombre(n):
            ajouter("nombre", i, nombre=n)

        def date():
            ajouter("date", i, annees=annees[:2], rang=rangs[0] if rangs and rangs[0]["val"] <= 50 and usa else None)

        # --- scène demandée à la main dans le script
        if impose:
            g, d = impose
            if g == "image":
                images(d)
            elif g == "population":
                population(next((n for n in quant if not n["unite"]), None))
            elif g == "nombre" and quant:
                nombre(quant[0])
            elif g == "date" and annees:
                date()
            elif g == "villes" and villes:
                ajouter("villes", i, villes=villes_citees(mots, villes) or [{**v, "mot": -1} for v in villes[:4]])
            elif g in ("globe", "taille", "routes", "contour"):
                ajouter(g, i, **({"nombre": surface[0] if surface else None} if g == "taille" else {}))
            else:
                texte()
            continue
        # --- fin
        if i >= debut_fin:
            if i == debut_fin:
                ajouter("final", i, choix=a(bas, "which (state|country)"))
            else:
                prolonger(i)
            continue
        # --- le bilan reste à l'écran pendant la phrase qui le détaille
        if prec and prec["type"] == "bilan" and len(prec["phrases"]) == 1:
            prolonger(i)
            if habitants and len(prec["faits"]) < 4:
                prec["faits"].append({**habitants[0], "suite": "people"})
            continue
        # --- phrase de deux ou trois mots : trop courte pour un plan à elle seule
        if len(mots) <= 3 and i:
            if prec["type"] == "texte":
                prolonger(i)
            else:
                attente.append(i)
            continue
        # --- début
        if i == 0:
            ajouter("globe", i, taille=a(bas, SUPERLATIF) and not gens)
            continue
        peak = relief_cite(mots, sujet) if a(bas, r"mount|mountain|mountains|peak|volcano|volcanoes|tall|tallest|taller|feet|high|highest|summit|meters|crater|rises|active") else None
        hauteur = next((n for n in quant if n["unite"] in ("ft", "m")), None)
        if a(bas, ACHAT) and argent:
            v = next(k for k, m in enumerate(mots) if re.fullmatch(ACHAT, m["n"]))
            de = next((k for k in range(v, len(mots)) if mots[k]["n"] == "from"), None)
            avant, apres = groupe_nominal(mots[:v], -1), groupe_nominal(mots[v + 1:], 1)
            passif = v > 0 and mots[v - 1]["n"] in ("was", "were", "is")
            lignes = []
            if mots[v]["n"] == "sold" and not passif and avant and "to" in [m["n"] for m in mots[v:]]:
                # « Spain sold Florida to the United States »
                k = next(j for j in range(v, len(mots)) if mots[j]["n"] == "to")
                a_qui = groupe_nominal(mots[k + 1:], 1)
                if a_qui:
                    lignes.append({"titre": "Buyer", "valeur": a_qui, "mot": k + 1})
                lignes.append({"titre": "Item", "valeur": "1 × " + (apres or sujet["nom"]), "mot": v + 1})
                lignes.append({"titre": "Seller", "valeur": avant, "mot": max(0, v - 1)})
                lignes.sort(key=lambda x: x["mot"])
                apres = avant = ""
            if not passif and mots[v]["n"] != "sold" and avant:
                lignes.append({"titre": "Buyer", "valeur": avant, "mot": max(0, v - 1)})
            if apres and not passif:
                lignes.append({"titre": "Item", "valeur": "1 × " + apres, "mot": v + 1})
            elif avant:
                lignes.append({"titre": "Item", "valeur": "1 × " + avant, "mot": max(0, v - 1)})
            if de is not None:
                qui = groupe_nominal(mots[de + 1:], 1)
                if qui:
                    lignes.append({"titre": "Seller", "valeur": qui, "mot": de + 1})
            ajouter("ticket", i, annee=annees[0] if annees else None, lignes=lignes[:3], total=argent[0], par=None)
            faits.append({**argent[0], "suite": "price paid"})
        elif prec and prec["type"] == "ticket" and argent and not prec["par"] and a(bas, "acre|mile|person|head|each|works out"):
            n = argent[0]
            suite = re.sub(r"^(an?|per|each|for) ", "", n["suite"])
            prolonger(i, par={**n, "titre": f"Price per {suite}" if suite else "That is"})
        elif peak:
            if prec and prec["type"] == "relief" and geo.sans_accent(prec["sommet"]["nom"]) == geo.sans_accent(peak["nom"]):
                prolonger(i, **({"hauteur": hauteur} if hauteur and not prec["hauteur"] else {}))
            else:
                ajouter("relief", i, sommet=peak, hauteur=hauteur)
            if hauteur:
                faits.append({**hauteur, "suite": peak["nom"]})
        elif prec and prec["type"] == "relief" and len(prec["phrases"]) < 2 and a(bas, "taller|tallest|summit|base|climb|climbers|higher"):
            prolonger(i)
        elif autres and a(bas, r"fit|fits|twice|times (the size|bigger|larger)") and not gens:
            n = 2 if a(bas, "twice") else next((int(x["val"]) for x in quant if x["val"] >= 2), None)
            if n is None:
                n = next((UNITES[m["n"]] for m in mots if 2 <= UNITES.get(m["n"], 0) <= 9), 1)
            ajouter("points", i, autre=autres[0], fois=n, reste=next(({"mot": k} for k, m in enumerate(mots) if m["n"] in ("room", "space", "spare", "leftover")), None))
        elif autres and not gens and not annees and a(bas, SUPERLATIF + r"|second|size|area") and "superpose" not in vus:
            ajouter("superpose", i, autre=autres[0], nombre=surface[0] if surface else None)
            faits += [{**n, "suite": "total area"} for n in surface[:1]]
        elif len(villes_citees(mots, villes)) >= (2 if annees else 1) and not a(bas, r"near|mountains?"):
            ajouter("villes", i, villes=villes_citees(mots, villes)[:7])
        elif any(n["unite"] in ("miles", "km") for n in quant) and a(bas, "from|away|between|mainland"):
            ajouter("distance", i, nombre=next(n for n in quant if n["unite"] in ("miles", "km")), autre=autres[0] if autres else None)
        elif a(bas, r"roads?|highways?|driving|drive") and "routes" not in vus:
            ajouter("routes", i, coupe=a(bas, r"cannot|can't|no roads?|not|without"))
        elif habitants:
            n = habitants[0]
            faits.append({**n, "suite": "people"})
            if prec["type"] == "population" and not prec["nombre"]:
                prolonger(i, nombre=n)
            elif any(p["type"] == "population" and p["nombre"] for p in plans):
                nombre({**n, "suite": "people"})
            else:
                population(n)
        elif surface:
            faits.append({**surface[0], "suite": "total area"})
            if "taille" in vus or (plans[0].get("taille") and i == 1):
                nombre(surface[0])
            else:
                ajouter("taille", i, nombre=surface[0])
        elif a(bas, "in numbers|in short|in a nutshell|to sum up|in summary") and sum(1 for f in faits if f["suite"]) >= 2:
            ajouter("bilan", i, faits=[f for f in faits if f["suite"]][:4])
        elif concepts >= 3 and not annees and not a(bas, "coastline"):
            images()
        elif annees or rangs:
            date()
            if annees and a(bas, "state|union|joined|admitted|independen\\w+"):
                faits.append({**annees[-1], "suite": "statehood" if a(bas, "state|union") else "independence"})
        elif a(bas, r"coast|coastline|borders?|islands?|shoreline") and "contour" not in vus:
            ajouter("contour", i, nombre=next((n for n in quant), None))
        elif quant:
            faits.append({**quant[0], "suite": "coastline" if a(bas, "coast|coastline|shoreline") else quant[0]["suite"]})
            nombre(quant[0])
        elif gens and "population" not in vus:
            population()
        elif a(bas, SUPERLATIF) and "taille" not in vus and not plans[0].get("taille") and len(mots) <= 12:
            ajouter("taille", i, nombre=None)
        elif any(re.search(rf"\b({m})\b", ph.lower()) for m, d in CONCEPTS if d not in deja_images) or (prec and prec["type"] == "texte") or len(mots) > 11:
            images()
        else:
            texte()
    dater(plans, len(phrases) - 1)
    return couper_longs(plans, phrases, sujet, deja_images)


# ---------------------------------------------------------------- lecture et sortie
def lire_script(chemin: Path) -> dict:
    if not RE_ID.match(chemin.stem):
        raise ErreurScript(f"nom de fichier invalide : {chemin.name} (minuscules, chiffres et tirets, par exemple new-york.txt)")
    try:
        brut = chemin.read_text(encoding="utf-8-sig").replace("\r", "")
    except UnicodeDecodeError:
        raise ErreurScript(f"{chemin.name} : enregistrer le fichier en UTF-8") from None
    lignes = [l.strip() for l in brut.split("\n")]
    lignes = [l for l in lignes if not l.startswith("//")]
    while lignes and not lignes[0]:
        lignes.pop(0)
    if not lignes:
        raise ErreurScript(f"{chemin.name} : fichier vide")
    titre = lignes.pop(0).lstrip("#").strip()
    force = None
    while lignes and (not lignes[0] or re.match(r"(?i)(lieu|place)\s*:", lignes[0])):
        l = lignes.pop(0)
        if l:
            force = l.split(":", 1)[1].strip()
    phrases, consignes = [], []
    for par in "\n".join(lignes).split("\n"):
        # Une consigne {…} suit sa phrase : on la rattache avant de découper.
        par = re.sub(r"([.!?…])\s*\{([^{}]*)\}", r" {\2}\1", par)
        for ph in RE_PHRASE.split(par.strip()):
            if not ph.strip():
                continue
            m = RE_CONSIGNE.search(ph)
            consignes.append(m.group(1).strip() if m else None)
            phrases.append(RE_CONSIGNE.sub("", ph).strip())
    if len(phrases) < 3:
        raise ErreurScript(f"{chemin.name} : il faut un titre sur la première ligne, puis au moins trois phrases")
    if len(phrases) > 99:
        raise ErreurScript(f"{chemin.name} : 99 phrases au maximum")
    return {"id": chemin.stem, "titre": titre, "force": force, "phrases": phrases, "consignes": consignes}


def trouver_sujet(s: dict) -> dict:
    texte = " ".join(s["phrases"])
    usa = bool(re.search(r"\b(states?|America|American|U\.?S\.?|United States)\b", s["titre"] + " " + texte))
    if s["force"]:
        l = lieux_cites(decouper(s["force"].title() if s["force"].islower() else s["force"]), usa)
        if not l:
            raise ErreurScript("lieu demandé inconnu : écrire le nom anglais d'un État américain ou d'un pays")
        return l[0]
    for source in (s["titre"], texte):
        l = [x for x in lieux_cites(decouper(source), usa)]
        # « … the US bought » : le pays entier ne passe qu'en dernier.
        l.sort(key=lambda x: x["nom"] == "United States")
        if l:
            return l[0]
    raise ErreurScript("aucun État ni pays reconnu : ajouter une ligne « Lieu: Texas » sous le titre")


def regler(prive: Path) -> dict:
    p = prive / "geo" / "reglages.json"
    if not p.is_file():
        raise ErreurScript("geo/reglages.json est absent du dépôt privé")
    try:
        r = json.loads(p.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        raise ErreurScript(f"geo/reglages.json : JSON invalide, ligne {e.lineno}") from None
    for c in ("langue", "qwen"):
        if c not in r:
            raise ErreurScript(f"geo/reglages.json : champ « {c} » absent")
    for c in ("modele", "extrait", "transcription"):
        if not str(r["qwen"].get(c, "")).strip():
            raise ErreurScript(f"geo/reglages.json : qwen.{c} est vide")
    return r


def signature(s: dict, reglages: dict) -> str:
    """Change quand le script ou les réglages changent : la vidéo est alors refaite."""
    return hashlib.sha256(json.dumps([s, reglages], sort_keys=True).encode()).hexdigest()[:16]


def sortie_github(**kv) -> None:
    lignes = "".join(f"{k}={v}\n" for k, v in kv.items())
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(lignes)
    else:
        print(lignes, end="")


def cmd_lister(args) -> None:
    prive = Path(args.prive)
    reglages = regler(prive)
    fichiers = sorted((prive / "geo").glob("*.txt"))
    demandes = [re.sub(r"\.txt$", "", x) for x in re.split(r"[\s,;]+", args.scripts or "") if x]
    noms = {f.stem for f in fichiers}
    if [d for d in demandes if d not in noms]:
        raise ErreurScript(f"script introuvable dans geo/ : {[d for d in demandes if d not in noms]} ; présents : {sorted(noms)}")
    faits = set(Path(args.faits).read_text().split()) if args.faits and Path(args.faits).is_file() else set()
    ids, erreurs = [], 0
    for f in fichiers:
        if demandes and f.stem not in demandes:
            continue
        try:
            s = lire_script(f)
            trouver_sujet(s)
            n = sum(len(p.split()) for p in s["phrases"])
            if n < reglages.get("mots_min", 160):
                raise ErreurScript(f"{f.stem} : {n} mots, il en faut au moins {reglages.get('mots_min', 160)} pour dépasser une minute")
        except ErreurScript as e:
            # Un script fautif n'empêche pas les autres de sortir.
            print(f"::error::{f.stem} : {e}")
            erreurs += 1
            continue
        if not demandes and f"{s['id']}-{signature(s, reglages)}" in faits:
            print(f"{s['id']} : déjà produite, passée")
            continue
        ids.append(s["id"])
    if erreurs and not ids:
        raise ErreurScript("aucun script utilisable")
    print(f"{len(ids)} vidéo(s) à produire")
    sortie_github(ids=json.dumps(ids, separators=(",", ":")), nombre=len(ids))


def cmd_plan(args) -> None:
    prive = Path(args.prive)
    reglages = regler(prive)
    s = lire_script(prive / "geo" / f"{args.id}.txt")
    sujet = trouver_sujet(s)
    plans = composer(s["titre"], s["phrases"], s["consignes"], sujet)
    n = 0
    for p in plans:
        for im in p.get("images", []):
            n += 1
            im["fichier"] = hashlib.sha256(im["prompt"].encode()).hexdigest()[:14] + ".jpg"
    out = Path(args.sortie)
    out.mkdir(parents=True, exist_ok=True)
    (out / "plan.json").write_text(json.dumps({"id": s["id"], "sujet": sujet, "phrases": s["phrases"], "plans": plans, "reglages": reglages},
                                              ensure_ascii=False, indent=1), encoding="utf-8")
    # Même format que l'ancienne chaîne pour la voix : une « scène » par phrase.
    (out / "script.json").write_text(json.dumps({
        "id": s["id"], "langue": reglages["langue"], "qwen": reglages["qwen"], "mots": sum(len(p.split()) for p in s["phrases"]),
        "scenes": [{"numero": f"{k:02d}", "texte": p} for k, p in enumerate(s["phrases"], 1)]}, ensure_ascii=False), encoding="utf-8")
    print(f"{s['id']} : {len(s['phrases'])} phrases, {len(plans)} plans, {n} image(s) à créer")
    print("  " + " > ".join(p["type"] for p in plans))
    sortie_github(extrait=reglages["qwen"]["extrait"], modele=reglages["qwen"]["modele"], signature=signature(s, reglages))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("commande", choices=["lister", "plan"])
    ap.add_argument("--prive", required=True)
    ap.add_argument("--cache", default="cache-geo")
    ap.add_argument("--scripts", default="")
    ap.add_argument("--faits")
    ap.add_argument("--id")
    ap.add_argument("--sortie")
    args = ap.parse_args()
    geo.CACHE = Path(args.cache)
    try:
        (cmd_lister if args.commande == "lister" else cmd_plan)(args)
    except ErreurScript as e:
        print(f"::error::{e}")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
