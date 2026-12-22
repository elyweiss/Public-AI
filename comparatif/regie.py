#!/usr/bin/env python3
"""Régie du mode comparaison : lit un script (texte brut) et choisit les animations.

  comparatif/<nom>.txt du dépôt privé
      1re ligne   les deux choix : « Claude Pro vs Claude Ultra »
      ensuite     ce que dit la voix, mot pour mot (français ou anglais)

Règles :
  - aucun chiffre n'est inventé : tout ce qui s'affiche vient du script, ou se
    calcule à partir de lui ;
  - le choix est déterministe : le même script donne la même vidéo ;
  - en cas de doute, la phrase reçoit une scène simple (nom en 3D ou texte animé).

Les journaux d'un dépôt public sont lisibles par tous : ce fichier n'affiche que
des numéros de phrase et des noms de scène, jamais le texte.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sys
from pathlib import Path

RE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
RE_PHRASE = re.compile(r"(?<=[.!?…])\s+")
RE_CONSIGNE = re.compile(r"\s*\{([^{}]*)\}")
RE_CONTRE = re.compile(r"\s+(?:vs\.?|versus|contre|against|ou|or)\s+", re.I)
CONSIGNES = {"texte", "nom", "prix", "quantite", "duree", "carte", "commun", "verdict"}
COULEURS = ("#f2541b", "#5b3df5")


class ErreurScript(Exception):
    pass


# ---------------------------------------------------------------- mots et nombres
FR = {w: i for i, w in enumerate("zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize".split())}
FR |= {"une": 1, "vingt": 20, "vingts": 20, "trente": 30, "quarante": 40, "cinquante": 50, "soixante": 60, "septante": 70, "huitante": 80, "nonante": 90}
EN = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
                                 "seventeen eighteen nineteen".split())}
EN |= {w: 10 * (i + 2) for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split())}
CENT = {"cent", "cents", "hundred"}
MILLE = {"mille": 1e3, "thousand": 1e3, "million": 1e6, "millions": 1e6, "milliard": 1e9, "milliards": 1e9, "billion": 1e9}
FOIS = {"fois", "times", "x", "×"}

# mot -> (famille, avant, après au singulier, après au pluriel)
MESURES: dict[str, tuple[str, str, str, str]] = {}
for _mots, _v in [
    ("$ dollar dollars", ("argent$", "$", "", "")), ("€ euro euros", ("argent€", "", " €", " €")), ("£ pound pounds livres", ("argent£", "£", "", "")),
    ("franc francs fcfa cfa", ("argentF", "", " F CFA", " F CFA")),
    ("an ans année années", ("temps-an", "", " an", " ans")), ("year years", ("temps-an", "", " year", " years")),
    ("mois", ("temps-mois", "", " mois", " mois")), ("month months", ("temps-mois", "", " month", " months")),
    ("semaine semaines", ("temps-semaine", "", " semaine", " semaines")), ("week weeks", ("temps-semaine", "", " week", " weeks")),
    ("jour jours", ("temps-jour", "", " jour", " jours")), ("day days", ("temps-jour", "", " day", " days")),
    ("heure heures", ("temps-heure", "", " h", " h")), ("hour hours", ("temps-heure", "", " h", " h")),
    ("minute minutes", ("temps-minute", "", " min", " min")), ("seconde secondes second seconds", ("temps-seconde", "", " s", " s")),
    ("% percent", ("%", "", " %", " %")), ("watt watts w", ("watt", "", " W", " W")), ("go giga gigas gigaoctets", ("go", "", " Go", " Go")),
    ("gb gigabyte gigabytes gigs", ("go", "", " GB", " GB")), ("to téraoctets", ("to", "", " To", " To")), ("tb terabytes", ("to", "", " TB", " TB")),
    ("kg kilo kilos kilograms kilogrammes", ("kg", "", " kg", " kg")), ("km kilomètres kilometers", ("km", "", " km", " km")), ("miles mile", ("mile", "", " mi", " mi")),
    ("litres litre liters liter", ("litre", "", " L", " L")), ("mah", ("mah", "", " mAh", " mAh")), ("pouces pouce inches inch", ("pouce", "", " in", " in")),
]:
    for _m in _mots.split():
        MESURES[_m] = _v
PETITS = set("a an the un une des du de la le les l d et and ou or to of for in on with à au aux en pour par per sur avec plus more less moins than que qu très very "
             "aussi also only seulement chaque every each is are est sont it elle il ils elles its son sa ses this that ce cette vous you".split())
PERIODES = [(r"(?:par|chaque|tous les) mois|mensuels?|/mois", "par mois"), (r"(?:par|chaque) an(?:née)?|/an", "par an"), (r"(?:par|chaque) semaine", "par semaine"), (r"(?:par|chaque) jour", "par jour"),
            (r"(?:a|per|each|every) month|monthly", "per month"), (r"(?:a|per|each|every) year|yearly", "per year"), (r"(?:a|per|each|every) week|weekly", "per week"), (r"(?:a|per|each|every) day|daily", "per day")]


def net(m: str) -> str:
    m = m.lower().replace("’", "'").strip(" ,.;:?!…()«»\"\u00a0")
    return re.sub(r"^(?:d|l|qu|s|n|c|j)'", "", m)


def ferme(m: str) -> bool:
    return bool(re.search(r"[,.;:?!…]$", m))


def nombres(mots: list[str]) -> list[dict]:
    """Nombres écrits en lettres ou en chiffres, avec leur unité. debut et fin : mots couverts."""
    sous = [(i, p) for i, m in enumerate(mots) for p in ([net(m)] if re.search(r"\d", m) else net(m).split("-"))]
    out, k = [], 0
    while k < len(sous):
        i0, p = sous[k]
        j, val, collee, devise = k, None, "", ""
        m = re.fullmatch(r"([$€£]?)(\d+(?:[.,]\d+)*)([a-zà-ÿ%$€£×]*)", p)
        if m:
            devise, brut, collee = m.groups()
            # « 1 050 » et « 1,050 » : milliers ; « 89,99 » et « 89.99 » : décimales
            while j + 1 < len(sous) and re.fullmatch(r"\d{3}", sous[j + 1][1]) and re.fullmatch(r"\d{1,3}(?: ?\d{3})*", brut) and not collee and not ferme(mots[sous[j][0]]):
                brut += sous[j + 1][1]
                j += 1
            if re.fullmatch(r"\d{1,3}(?:,\d{3})+", brut):
                brut = brut.replace(",", "")
            val = float(brut.replace(",", ".")) if brut.count(".") + brut.count(",") <= 1 else None
            j += 1
            while val is not None and j < len(sous) and sous[j][1] in MILLE and not ferme(mots[sous[j - 1][0]]):
                val *= MILLE[sous[j][1]]
                j += 1
        elif p in FR or p in EN or p in ("mille", "cent"):
            total = cour = 0.0
            dec, an = "", False
            while j < len(sous):
                q = sous[j][1]
                if j > k and sous[j][0] != sous[j - 1][0] and ferme(mots[sous[j - 1][0]]):
                    break
                if q in FR or q in EN:
                    n = FR.get(q, EN.get(q))
                    if dec:
                        if n > 99:
                            break
                        dec += str(n)
                    elif q in ("vingt", "vingts") and cour % 100 == 4:
                        cour += 76
                    elif q in EN and j > k and n >= 10 and 13 <= cour <= 20 and total == 0:
                        an, cour = True, cour * 100 + n
                    elif j > k and cour % 100 and not (cour % 10 == 0 and (n < 10 or (q in FR and cour % 100 in (60, 80) and n < 20))) and not (q in FR and cour % 100 in (70, 90) and 7 <= n < 10):
                        break
                    else:
                        cour += n
                elif q in CENT:
                    if q == "cents" and j > k and sous[j - 1][1] in EN and sous[j - 1][1] not in FR:
                        break  # « fifty cents »
                    cour = (cour or 1) * 100
                elif q in MILLE:
                    if dec:
                        cour, dec = float(f"{int(cour)}{dec}"), ""
                    total += (cour or 1) * MILLE[q]
                    cour = 0
                elif q in ("virgule", "point") and j > k and j + 1 < len(sous) and (sous[j + 1][1] in FR or sous[j + 1][1] in EN):
                    dec = "."
                elif q in ("et", "and") and j > k and j + 1 < len(sous) and sous[j + 1][1] in (FR if q == "et" else EN) and (cour % 100 == 0 or sous[j + 1][1] in ("un", "une", "onze")) and cour:
                    pass
                else:
                    break
                j += 1
            val = total + (float(f"{int(cour)}{dec}") if dec else cour)
            if an and 1300 <= val <= 2100:
                k = j
                continue  # une année n'est pas une mesure
        if val is None:
            k += 1
            continue
        suite = sous[j][1] if j < len(sous) and not (ferme(mots[sous[j - 1][0]]) and sous[j][0] != sous[j - 1][0]) else ""
        n = {"val": val, "debut": i0, "fin": sous[j - 1][0], "fam": "", "avant": "", "s1": "", "s2": "", "nom": ""}
        cle = devise or collee or suite
        prend = not devise and not collee
        if cle == "pour" and j + 1 < len(sous) and sous[j + 1][1] == "cent":
            cle, j = "%", j + 1
        if cle in FOIS:
            n["fam"] = "fois"
        elif cle in MESURES and not (cle in ("to", "go", "w") and not m):  # « one to four » n'est pas « 1 To »
            n["fam"], n["avant"], n["s1"], n["s2"] = MESURES[cle]
            if cle.startswith("franc") and j + 1 < len(sous) and sous[j + 1][1] == "cfa":
                j += 1
        elif p in ("un", "une", "one") and j == k + 1:
            k += 1
            continue  # article, pas une quantité
        elif re.fullmatch(r"(?:1[89]|20)\d\d", p) and not suite.endswith("s"):
            k = j
            continue
        elif suite and suite.isalpha() and suite not in PETITS and len(suite) > 2:
            n["fam"], n["nom"], n["s1"], n["s2"] = "nom-" + suite.rstrip("s"), suite, " " + suite, " " + suite
        else:
            prend = False
        if n["fam"]:
            if prend and j < len(sous):
                n["fin"] = sous[j][0]
                j += 1
            out.append(n)
        k = max(j, k + 1)
    # « de un à quatre » est une fourchette, pas une valeur
    ns = [net(m) for m in mots]
    out = [n for n in out if not (n["fam"].startswith("nom-") and n["debut"] and ns[n["debut"] - 1] in ("les", "tous", "toutes", "the", "these", "ces", "vos", "your", "nos"))]
    return [n for n in out if not (n["debut"] >= 2 and ns[n["debut"] - 1] in ("to", "à", "-") and (re.search(r"\d", ns[n["debut"] - 2]) or ns[n["debut"] - 2] in FR or ns[n["debut"] - 2] in EN))]


def ecrire_nombre(v: float, fr: bool) -> str:
    s = f"{v:,.2f}" if abs(v - round(v)) > 1e-6 else f"{round(v):,}"
    if abs(v - round(v)) > 1e-6 and s.endswith("0") and abs(v * 10 - round(v * 10)) < 1e-6:
        s = s[:-1]
    return s.replace(",", "\u00a0").replace(".", ",") if fr else s


def afficher(n: dict, fr: bool) -> str:
    if n["avant"] == "$" and abs(n["val"] - round(n["val"])) > 1e-6:
        return n["avant"] + (f"{n['val']:,.2f}".replace(",", "\u00a0").replace(".", ",") if fr else f"{n['val']:,.2f}")
    if n["val"] >= 1e6:
        g, l = (1e9, "\u00a0Md" if fr else "B") if n["val"] >= 1e9 else (1e6, "\u00a0M" if fr else "M")
        return n["avant"] + ecrire_nombre(round(n["val"] / g, 2), fr) + l + n["s2"]
    return n["avant"] + ecrire_nombre(n["val"], fr) + (n["s1"] if n["val"] < 2 else n["s2"])


# ---------------------------------------------------------------- les deux choix
def noms_courts(a: str, b: str) -> tuple[str, str]:
    """« Claude Pro » et « Claude Ultra » deviennent « Pro » et « Ultra »."""
    x, y = a.split(), b.split()
    while len(x) > 1 and len(y) > 1 and x[0].lower() == y[0].lower() and re.search(r"[^\W\d]{2}", " ".join(x[1:])) and re.search(r"[^\W\d]{2}", " ".join(y[1:])):
        x, y = x[1:], y[1:]
    while len(x) > 1 and len(y) > 1 and x[-1].lower() == y[-1].lower():
        x, y = x[:-1], y[:-1]
    meme = {w.lower() for w in x} & {w.lower() for w in y}

    def court(l):
        # Une référence comme « DCC-3200P1 » est retirée si le reste suffit.
        s = [w for w in l if not re.search(r"\d", w)]
        l = s if s and not meme and len(" ".join(l)) > 10 else l
        return " ".join(l) if len(" ".join(l)) <= 14 else l[0]
    return court(x), court(y)


def reperes(nom: str, court: str, autre: str) -> list[list[str]]:
    """Façons de nommer un choix dans une phrase, de la plus longue à la plus courte."""
    r = [[net(w) for w in s.split()] for s in (nom, court)]
    autres = {net(w) for w in autre.split()}
    r += [[net(w)] for w in nom.split() if net(w) not in autres and len(net(w)) > 2 and net(w) not in PETITS]
    return [x for i, x in enumerate(r) if x and x not in r[:i]]


def cites(mots: list[str], rep: dict) -> list[tuple[int, str, int]]:
    out, k = [], 0
    ns = [net(m) for m in mots]
    while k < len(ns):
        trouve = None
        for e in "ab":
            for r in rep[e]:
                if ns[k:k + len(r)] == r and (not trouve or len(r) > trouve[2]):
                    trouve = (k, e, len(r))
        # Le mot du nom doit être écrit comme un nom : « Pro », pas « pro ».
        if trouve and mots[trouve[0]].strip("«\"(")[:1].islower() and rep["maj" + trouve[1]]:
            trouve = None
        if trouve:
            out.append(trouve)
            k += trouve[2]
        else:
            k += 1
    return out


# ---------------------------------------------------------------- lecture du sens
A = lambda s: re.compile(r"(?<!\w)(?:" + s + r")(?!\w)", re.I)
PLUS_CHER = A(r"chers?|chère|expensive|costs?|coûte|price|prix|pricier")
EGAL = A(r"même prix|au même|la même chose|pareil|identiques?|égalité|à égalité|same price|the same|equal|identical|tie|tied|revient au même")
DEUX = A(r"les deux|tous les deux|toutes les deux|both|each of them|l'un comme l'autre|either one")
LIMITE = A(r"limites?|limités?|limitée|bloqués?|plafonds?|quotas?|limit|limits|limited|cap|capped|restricted|throttled")
LIBRE = A(r"sans (?:aucune )?limite|pas de limite|aucune limite|illimités?|illimitée?s?|disparaît|disparaissent|no limits?|without (?:any )?limits?|unlimited|removes?|disappears?|vanish(?:es)?|goes away|is gone|supprime|lève")
DUREE = A(r"garanti\w*|warranty|warranties|guaranteed?|autonomie|batterie|battery|dure|durent|lasts?|tient|couvert\w*|covered|covers?|livraison|delivery|délai|essai|trial")
VERBES_CHOIX = r"choisissez|choisis|prenez|prends|passez à|passe à|optez pour|opte pour|choose|pick|go for|go with|get|take|grab|buy|achetez|upgrade to|switch to"
CHOIX = A(VERBES_CHOIX + r"|suffit|is enough|is all you need|gagne|l'emporte|wins?|winner|gagnant|meilleur choix|best choice|better choice|is for you|est pour vous|est fait\w* pour|convient|makes sense|better value|vaut le coup|worth it")
QUESTION = A(r"vous|tu|toi|you|your|comment|commentaires?|lequel|laquelle|which|would")
VERBES = A(r"a|ont|has|have|offre|offers?|inclut|includes?|ajoute|adds?|propose|donne|gives?|comes with|vient avec|possède|permet|lets you|gets?|brings?|apporte|est|is|are|sont|se|uses?|utilise|makes?|prépare|remplit|brews?|holds?|contient|covers?|couvre")
NON = re.compile(r"(?<!\w)(?:n'|ne |pas |aucune? |sans |not |no |never |without |lacks?(?!\w)|jamais )|n't(?!\w)|(?<!\w)pas[.!]", re.I)
PRONOM = A(r"il|elle|son|sa|ses|celui-ci|celle-ci|it|its")


def etiquette(mots: list[str], de: int, a: int, prendre: int = 5) -> str:
    """Quelques mots du script, sans les petits mots du bord, coupés à la ponctuation."""
    out = []
    for m in mots[de:a]:
        out.append(m)
        if ferme(m) or len(out) >= prendre + 3:
            break
    while out and (net(out[0]) in PETITS or VERBES.fullmatch(net(out[0]) or "?")) and not ferme(out[0]):
        out.pop(0)
    out = out[:prendre]
    while out and net(out[-1]) in PETITS:
        out.pop()
    s = " ".join(out).strip(" ,.;:?!…")
    s = re.sub(r"^(?:d|l)['’]", "", s)
    for motif, _ in PERIODES:
        s = re.sub(r"[ ,]*(?<!\w)(?:" + motif + r")$", "", s, flags=re.I)
    return s[:1].upper() + s[1:] if s else ""


def lire(phrase: str, rep: dict, dernier: str | None) -> dict:
    """Ce que dit une phrase : les choix cités, les mesures et à qui elles se rapportent."""
    mots = phrase.split()
    c, ns = cites(mots, rep), nombres(mots)
    dans_nom = {k + d for k, _, l in c for d in range(l)}
    ns = [n for n in ns if n["debut"] not in dans_nom]
    bas = phrase.lower().replace("’", "'")
    periode = next((t for motif, t in PERIODES if re.search(r"(?<!\w)(?:" + motif + r")(?!\w)", bas)), "")
    # propositions : coupées aux virgules et aux mots qui opposent
    prop, p = [], 0
    for i, m in enumerate(mots):
        if i and net(m) in ("contre", "versus", "vs", "against", "while", "tandis", "alors", "but", "mais", "whereas", "et", "and"):
            p += not any(n["debut"] < i <= n["fin"] for n in ns)
        prop.append(p)
        p += ferme(m)
    for n in ns:
        n["qui"] = None
        ici = [x for x in c if prop[x[0]] == prop[n["debut"]]]
        if ici:
            n["qui"] = min(ici, key=lambda x: abs(x[0] - n["debut"]))[1]
        elif avant := [x for x in c if x[0] < n["debut"]]:
            n["qui"] = avant[-1][1]
        elif DEUX.search(bas) or re.search(r"(?<!\w)(chacune?|each)(?!\w)", bas):
            n["qui"] = "ab"
        elif PRONOM.search(bas) and dernier:
            n["qui"] = dernier
    mes = [n for n in ns if n["fam"] != "fois"]
    # « vingt dollars contre deux cents » : le second nombre reprend l'unité du premier
    libres = [n for n in mes if n["qui"] is None]
    if len(mes) == 1 and not c:
        m = re.search(r"(?<!\w)(contre|versus|vs|against)(?!\w)", bas)
        if m:
            i = len(phrase[:m.start()].split())
            nu = nombres([x for x in mots[i + 1:]] + ["unités"])
            if nu and nu[0]["fam"].startswith("nom-"):
                d = nu[0]
                fin = min(len(mots) - 1, i + 1 + d["fin"])
                libres = [mes[0], {**mes[0], "val": d["val"], "debut": i + 1 + d["debut"], "fin": fin}]
                mes = libres
                ns = mes
    if len(libres) == 2 and len(mes) == 2 and libres[0]["fam"] == libres[1]["fam"]:
        libres[0]["qui"], libres[1]["qui"] = "a", "b"
    return {"mots": mots, "bas": bas, "cites": c, "qui": sorted({x[1] for x in c}), "mes": mes, "fois": [n for n in ns if n["fam"] == "fois"], "periode": periode}


def famille(n: dict) -> str:
    return "argent" if n["fam"].startswith("argent") else "temps" if n["fam"].startswith("temps") else n["fam"]


def composer(s: dict) -> list[dict]:
    """Le plan de la vidéo : une liste de scènes, chacune couvrant une ou plusieurs phrases."""
    fr = s["fr"]
    rep = {"a": reperes(s["a"], s["ca"], s["b"]), "b": reperes(s["b"], s["cb"], s["a"])}
    for e in "ab":
        rep["maj" + e] = s[e][:1].isupper()
    P = []
    dernier = None
    for ph in s["phrases"]:
        l = lire(ph, rep, dernier)
        P.append(l)
        if len(l["qui"]) == 1:
            dernier = l["qui"][0]
        elif l["qui"]:
            dernier = l["cites"][-1][1]
    plans: list[dict] = []
    faits: dict[str, list[dict]] = {"a": [], "b": []}
    prix: dict[str, float] = {}
    nb_vues = {"tours": 0, "tubes": 0}

    def fait(e, texte, poids, cle):
        faits[e] = [f for f in faits[e] if f["cle"] != cle] + [{"t": texte, "p": poids, "cle": cle}]

    def valeur(n, i):
        return {"val": n["val"], "texte": afficher(n, fr), "ph": i, "debut": n["debut"], "fin": n["fin"], "avant": n["avant"], "s1": n["s1"], "s2": n["s2"]}

    def ajouter(type_, phs, **kv):
        plans.append({"type": type_, "phrases": phs, **kv})
        return plans[-1]

    i, fin = 0, len(P)
    while i < fin:
        l, dit = P[i], s["consignes"][i]
        bas, qui, mes = l["bas"], l["qui"], l["mes"]
        derniere = i == fin - 1
        prec = plans[-1] if plans else None
        if i == 0:
            ouverture = {e: next((c[0] for c in l["cites"] if c[1] == e), None) for e in "ab"}
            ajouter("intro", [i], noms=ouverture)
            i += 1
            continue
        if derniere and "?" in s["phrases"][i] and QUESTION.search(bas):
            ajouter("question", [i])
            i += 1
            continue
        if dit == "texte":
            ajouter("texte", [i])
            i += 1
            continue
        if dit == "nom" and qui:
            ajouter("face", [i], qui=qui[0] if len(qui) == 1 else "")
            i += 1
            continue
        # --- à qui conseiller quoi
        if (CHOIX.search(bas) or dit == "verdict") and (len(qui) == 1 or (len(qui) == 2 and not mes)):
            e = qui[0] if len(qui) == 1 else None
            if e is None:  # « prenez Ultra plutôt que Pro » : le nom qui suit le verbe
                m = A(VERBES_CHOIX).search(bas)
                k = len(bas[:m.end()].split()) if m else 0
                e = next((c[1] for c in l["cites"] if c[0] >= k), l["cites"][0][1])
            t = next(c for c in l["cites"] if c[1] == e)[0]
            forts = [f for f in faits[e] if f["p"] >= 5] or faits[e]
            ch = [f["t"] for f in sorted(forts, key=lambda f: -f["p"])[:3]]
            ajouter("verdict", [i], qui=e, mot=t, puces=ch)
            i += 1
            continue
        # --- rapport entre les deux : « dix fois plus cher », « dix fois plus d'utilisation »
        if l["fois"] and not mes and dit is None:
            n = l["fois"][0]
            moins = bool(re.search(r"(?<!\w)(moins|less|fewer|cheaper|smaller|slower)(?!\w)", bas))
            reste = [k for k in range(n["fin"] + 1, len(l["mots"]))]
            suite = etiquette(l["mots"], reste[0], len(l["mots"]), 3) if reste else ""
            pareil = prec and "a" in prec and abs(max(prec["a"]["val"], prec["b"]["val"]) / min(prec["a"]["val"], prec["b"]["val"]) - n["val"]) < 0.06 * n["val"]
            quoi = re.search(r"(?<!\w)(plus de|plus d'|more \w{4,}|moins de|moins d'|fewer|less \w{4,})", bas)
            if prec and prec["type"] in ("tours", "tubes", "duree") and not prec.get("ratio") and (PLUS_CHER.search(bas) or not suite or (pareil and not quoi)):
                prec["ratio"] = {"texte": f"×{ecrire_nombre(n['val'], fr)}", "ph": i, "mot": n["debut"]}
                prec["phrases"].append(i)
                i += 1
                continue
            e = qui[0] if qui else dernier_grand(prec, prix)
            if e and suite and 1 < n["val"] <= 60:
                g = {"a": "b", "b": "a"}[e] if moins else e
                v = {"a": 1.0, "b": 1.0} | {g: n["val"]}
                p = ajouter("tubes", [i], multiple=True, titre=suite, periode=l["periode"], **{x: {"val": v[x], "texte": ecrire_nombre(v[x], fr) + "×", "ph": i, "debut": n["debut"], "fin": n["fin"], "avant": "", "s1": "×", "s2": "×"} for x in "ab"})
                nb_vues["tubes"] += 1
                fait(g, f"{ecrire_nombre(n['val'], fr)}× {suite[:1].lower() + suite[1:]}", 8, "fois-" + suite.lower())
                if i + 1 < fin and P[i + 1]["qui"] == [] and not P[i + 1]["mes"] and EGAL.search(P[i + 1]["bas"]):
                    # Même rapport pour le prix : chaque part coûte pareil, et ça se voit.
                    if len(prix) == 2 and min(prix.values()) > 0 and abs(max(prix.values()) / min(prix.values()) - n["val"]) < 0.02 * n["val"] and prix[g] == max(prix.values()) and n["val"] == int(n["val"]) and n["val"] <= 12:
                        m = EGAL.search(P[i + 1]["bas"])
                        p["parts"] = {"texte": s["prix_texte"][{"a": "b", "b": "a"}[g]], "ph": i + 1, "mot": len(P[i + 1]["bas"][:m.start()].split())}
                        p["phrases"].append(i + 1)
                        i += 1
                i += 1
                continue
        # --- égalité dite juste après une comparaison
        if prec and prec["type"] in ("tours", "tubes") and not mes and not qui and EGAL.search(bas) and not prec.get("ratio"):
            m = EGAL.search(bas)
            prec["ratio"] = {"texte": "=", "ph": i, "mot": len(bas[:m.start()].split())}
            prec["phrases"].append(i)
            i += 1
            continue
        # --- une limite, et celui qui n'en a pas
        libre = bool(LIBRE.search(bas))
        if LIMITE.search(bas) and not libre and len(qui) == 1 and dit is None:
            e, o = qui[0], {"a": "b", "b": "a"}[qui[0]]
            m = LIMITE.search(bas)
            n = next((x for x in mes if x["fam"].startswith("temps")), None) or next(iter(mes), None)
            p = ajouter("limite", [i], qui=e, mot=len(bas[:m.start()].split()), valeur=valeur(n, i) if n else None,
                        texte=(("Limite de " if fr else "Limit: ") + afficher(n, fr)) if n else etiquette(l["mots"], len(bas[:m.start()].split()), len(l["mots"]), 4))
            if i + 1 < fin and LIBRE.search(P[i + 1]["bas"]) and P[i + 1]["qui"] in ([o], []):
                m = LIBRE.search(P[i + 1]["bas"])
                p["libre"] = {"ph": i + 1, "mot": len(P[i + 1]["bas"][:m.start()].split())}
                p["phrases"].append(i + 1)
                fait(o, (("Pas de limite de " if fr else "No ") + afficher(n, fr) + ("" if fr else " limit")) if n else ("Sans limite" if fr else "No limit"), 9, "limite")
                i += 1
            i += 1
            continue
        # --- deux mesures comparables, dans la phrase ou à cheval sur deux phrases
        par = {}
        ph_de = {}
        for n in mes:
            for e in (n["qui"] or ""):
                if e not in par or par[e]["fam"] == n["fam"]:
                    par[e], ph_de[e] = n, i
        phs = [i]
        if len(par) == 1 and i + 1 < fin:
            e = next(iter(par))
            o = {"a": "b", "b": "a"}[e]
            for n in P[i + 1]["mes"]:
                if (n["qui"] or "") == o and n["fam"] == par[e]["fam"] and not LIMITE.search(P[i + 1]["bas"]):
                    par[o], ph_de[o] = n, i + 1
                    phs = [i, i + 1]
        if len(par) == 2 and par["a"]["fam"] == par["b"]["fam"] and min(par["a"]["val"], par["b"]["val"]) > 0:
            n = par["a"]
            va, vb = valeur(par["a"], ph_de["a"]), valeur(par["b"], ph_de["b"])
            bas2 = " ".join(P[k]["bas"] for k in phs)
            periode = next((P[k]["periode"] for k in phs if P[k]["periode"]), "")
            grand, petit = max(va["val"], vb["val"]), min(va["val"], vb["val"])
            fam = famille(n)
            m = DUREE.search(bas2)
            titre = ""
            if fam == "temps" or m:
                mot = m.group(0) if m else ""
                titre = mot[:1].upper() + mot[1:] if re.match(r"garantie|warranty|autonomie|batterie|battery|livraison|delivery|délai|essai|trial", mot) else ""
            if fam == "temps" and dit not in ("prix", "quantite") or dit == "duree":
                genre = "duree"
            elif fam == "argent" and dit != "quantite" or dit == "prix":
                genre = "tours"
            else:
                genre = "tubes" if grand / petit <= 60 and nb_vues["tubes"] <= nb_vues["tours"] + 1 or dit == "quantite" else "tours"
            nb_vues[genre] = nb_vues.get(genre, 0) + 1
            ajouter(genre, phs, a=va, b=vb, periode=periode if fam == "argent" else "", titre=titre)
            for e, v in (("a", va), ("b", vb)):
                if fam == "argent":
                    prix[e] = v["val"]
                    s.setdefault("prix_texte", {})[e] = v["texte"]
                    fait(e, v["texte"] + (" " + periode if periode else ""), 10 if v["val"] == petit else 3, "prix")
                else:
                    fait(e, (titre + (" : " if fr else ": ") if titre else "") + v["texte"], 7 if v["val"] == grand else 2, fam + titre)
            # « Passons à la garantie. » : la petite phrase d'annonce fait partie de la scène.
            if len(plans) > 2 and plans[-2]["type"] == "texte" and s["consignes"][plans[-2]["phrases"][0]] is None and len(P[plans[-2]["phrases"][0]]["mots"]) <= 6 and "?" not in s["phrases"][plans[-2]["phrases"][0]]:
                annonce = plans.pop(-2)
                plans[-1]["phrases"] = annonce["phrases"] + plans[-1]["phrases"]
                m = DUREE.search(P[annonce["phrases"][0]]["bas"])
                if m and not plans[-1]["titre"] and genre == "duree":
                    plans[-1]["titre"] = m.group(0)[:1].upper() + m.group(0)[1:]
                    for e, v in (("a", va), ("b", vb)):
                        fait(e, plans[-1]["titre"] + (" : " if fr else ": ") + v["texte"], 7 if v["val"] == grand else 2, fam + titre)
            i = phs[-1] + 1
            continue
        # --- commun aux deux
        if (DEUX.search(bas) or dit == "commun") and not mes:
            m = DEUX.search(bas)
            k = len(bas[:m.start()].split()) if m else len(l["mots"])
            v = VERBES.search(bas[m.end():]) if m and k <= 3 else None
            if m and k <= 3:
                j = len(bas[:m.end() + v.end()].split()) if v else len(bas[:m.end()].split()) + 1
                txt = etiquette(l["mots"], j, len(l["mots"]), 5)
            else:
                txt = ""
            if not txt:
                v = VERBES.search(bas)
                txt = etiquette(l["mots"], 0, len(bas[:v.start()].split()) if v and len(bas[:v.start()].split()) > 1 else k, 4)
            if txt:
                ajouter("commun", [i], texte=txt, mot=min(k, len(l["mots"]) - 1))
                i += 1
                continue
        # --- un atout d'un seul côté
        e = qui[0] if len(qui) == 1 else (dernier if False else None)
        if e is None and not qui and PRONOM.search(" ".join(bas.split()[:3])):  # plus loin, « elle » reprend un nom de la phrase
            e = next((x["qui"] for x in mes if x["qui"] in ("a", "b")), None) or avant_cite(P, i)
        if e in ("a", "b") and NON.search(bas) and dit != "carte":
            ajouter("face", [i], qui=e)  # une absence n'est jamais montrée comme un atout
            i += 1
            continue
        if e in ("a", "b"):
            n = next((x for x in mes if x["qui"] in (e, None)), None)
            if n:
                j = n["fin"] + 1
                txt = etiquette(l["mots"], j, len(l["mots"]), 4) if j < len(l["mots"]) and not ferme(l["mots"][n["fin"]]) else ""
                if n["nom"] and not txt:
                    txt = n["nom"][:1].upper() + n["nom"][1:]
                ajouter("carte", [i], qui=e, texte=txt or s["c" + e], valeur=valeur(n, i), periode=l["periode"])
                de = re.match(r"(de |d')", " ".join(l["mots"][j:j + 1]).lower().replace("’", "'") + " ") if j < len(l["mots"]) else None
                fait(e, afficher(n, fr) + (" " + (de.group(1) if de else "") + txt[:1].lower() + txt[1:] if txt and not n["nom"] else ""), 6, "carte-" + txt.lower())
                i += 1
                continue
            pos = [c for c in l["cites"] if c[1] == e]
            debut = pos[0][0] + pos[0][2] if pos else 0
            v = VERBES.search(" ".join(net(x) for x in l["mots"][debut:]))
            if v and len(l["mots"]) - debut >= 3 or dit == "carte":
                j = debut + (len(" ".join(net(x) for x in l["mots"][debut:])[:v.end()].split()) if v else 0)
                txt = etiquette(l["mots"], j, len(l["mots"]), 5)
                if txt and len(txt) <= 46:
                    ajouter("carte", [i], qui=e, texte=txt, valeur=None, periode="", mot=min(j, len(l["mots"]) - 1))
                    if len(txt) <= 26:
                        fait(e, txt, 5, "carte-" + txt.lower())
                    i += 1
                    continue
            ajouter("face", [i], qui=e)
            i += 1
            continue
        if len(qui) == 2:
            # Chacun son mot : le nom grandit quand la voix le dit.
            ajouter("face", [i], qui="", suite=[[c[0], c[1]] for c in l["cites"]])
            i += 1
            continue
        ajouter("texte", [i])
        i += 1
    return plans


def dernier_grand(prec: dict | None, prix: dict) -> str | None:
    if prec and prec["type"] in ("tours", "tubes", "duree"):
        return "a" if prec["a"]["val"] > prec["b"]["val"] else "b"
    if len(prix) == 2:
        return max(prix, key=prix.get)
    return None


def avant_cite(P: list[dict], i: int) -> str | None:
    for l in reversed(P[:i]):
        if l["cites"]:
            return l["cites"][-1][1]
    return None


# ---------------------------------------------------------------- lecture du fichier
def lire_script(chemin: Path) -> dict:
    lignes = [l.strip() for l in chemin.read_text(encoding="utf-8-sig").splitlines()]
    pleines = [l for l in lignes if l]
    if not pleines:
        raise ErreurScript("script vide")
    s = {"titre": pleines[0].lstrip("# "), "note": "", "couleurs": list(COULEURS), "langue": None}
    corps = []
    for l in pleines[1:]:
        m = re.match(r"(?i)(couleurs?|colou?rs?|note|langue|language|noms?|names?)\s*:\s*(.+)$", l)
        if m and not corps:
            cle, v = m.group(1).lower(), m.group(2).strip()
            if cle.startswith("co"):
                h = re.findall(r"#[0-9a-fA-F]{6}\b", v)
                if len(h) != 2:
                    raise ErreurScript("Couleurs : il faut deux couleurs, par exemple #f2541b #5b3df5")
                s["couleurs"] = h
            elif cle == "note":
                s["note"] = v
            elif cle.startswith("lang"):
                s["langue"] = v
            else:
                s["noms"] = v
        else:
            corps.append(l)
    choix = [x.strip(" .!?") for x in RE_CONTRE.split(re.split(r"\s*[:|–—]\s*", s.get("noms", s["titre"]))[0])]
    if len(choix) != 2 or not all(choix):
        raise ErreurScript("la première ligne doit nommer les deux choix, par exemple « Claude Pro vs Claude Ultra »")
    s["a"], s["b"] = choix
    if s["a"].lower() == s["b"].lower():
        raise ErreurScript("les deux choix ont le même nom")
    s["ca"], s["cb"] = noms_courts(*choix)
    texte = " ".join(corps)
    phrases, consignes = [], []
    for p in RE_PHRASE.split(re.sub(r"([.!?…])\s*(\{[^{}]*\})", r" \2\1", texte)):
        c = RE_CONSIGNE.search(p)
        dite = re.sub(r"\s+", " ", RE_CONSIGNE.sub("", p)).strip()
        dite = re.sub(r"(\w)\s+([.])", r"\1\2", dite)
        # « Ultra ? » : le signe reste collé au mot, il ne compte pas comme un mot.
        dite = re.sub(r"\s+([?!:;»])", r"\1", dite).replace("« ", "«")
        if not re.search(r"\w", dite):
            continue
        k = c.group(1).strip().lower().replace("é", "e") if c else None
        if k is not None and k not in CONSIGNES:
            raise ErreurScript(f"phrase {len(phrases) + 1} : consigne inconnue ; possibles : {', '.join(sorted(CONSIGNES))}")
        phrases.append(dite)
        consignes.append(k)
    if len(phrases) < 4:
        raise ErreurScript("il faut au moins quatre phrases")
    s["phrases"], s["consignes"] = phrases, consignes
    s["mots"] = sum(len(p.split()) for p in phrases)
    fr = len(re.findall(r"(?<!\w)(?:le|la|les|est|vous|avec|pour|une|des|et)(?!\w)", texte.lower()))
    en = len(re.findall(r"(?<!\w)(?:the|is|you|with|for|and|of|it|to)(?!\w)", texte.lower()))
    s["langue"] = s["langue"] or ("French" if fr > en else "English")
    s["fr"] = s["langue"].lower().startswith("fr")
    return s


def regler(prive: Path) -> dict:
    f = prive / "comparatif" / "reglages.json"
    if not f.is_file():
        raise ErreurScript("comparatif/reglages.json introuvable dans le dépôt privé")
    r = json.loads(f.read_text(encoding="utf-8"))
    for k in ("modele", "extrait", "transcription"):
        if not r.get("qwen", {}).get(k):
            raise ErreurScript(f"reglages.json : qwen.{k} manque")
    return r


def assez_long(s: dict, reglages: dict) -> float:
    duree_min = float(reglages.get("duree_min_s", 60))
    il_faut = math.ceil(duree_min * (175 if s["fr"] else 160) / 60)
    if s["mots"] < il_faut:
        raise ErreurScript(f"{s['mots']} mots, il en faut au moins {il_faut} pour {duree_min:.0f} s (réglage duree_min_s de reglages.json)")
    return duree_min


def signature(chemin: Path, reglages: dict) -> str:
    return hashlib.sha256((chemin.read_text(encoding="utf-8-sig") + json.dumps(reglages, sort_keys=True)).encode()).hexdigest()[:12]


def sortie_github(**kv) -> None:
    f = os.environ.get("GITHUB_OUTPUT")
    if f:
        with open(f, "a", encoding="utf-8") as h:
            for k, v in kv.items():
                h.write(f"{k}={v}\n")


def cmd_lister(args) -> int:
    prive = Path(args.prive)
    reglages = regler(prive)
    faits = set(Path(args.faits).read_text(encoding="utf-8").split()) if args.faits else set()
    tous = {f.stem: f for f in sorted((prive / "comparatif").glob("*.txt"))}
    voulus = [x.strip().removesuffix(".txt") for x in args.scripts.split(",") if x.strip()]
    if inconnus := [v for v in voulus if v not in tous]:
        raise ErreurScript(f"{len(inconnus)} nom(s) demandé(s) sans fichier dans comparatif/")
    ids, erreurs = [], 0
    for nom, f in tous.items():
        if voulus and nom not in voulus:
            continue
        if not RE_ID.match(nom):
            print("::error::un nom de fichier contient autre chose que des minuscules, des chiffres et des tirets")
            erreurs += 1
            continue
        if not voulus and f"{nom}-{signature(f, reglages)}" in faits:
            continue
        try:
            s = lire_script(f)
            assez_long(s, reglages)
            composer(s)
        except ErreurScript as e:
            print(f"::error::{nom} : {e}")
            erreurs += 1
            continue
        ids.append(nom)
    print(f"{len(ids)} vidéo(s) à produire, {erreurs} script(s) à corriger")
    sortie_github(ids=json.dumps(ids), nombre=len(ids))
    return 1 if erreurs and not ids else 0


def cmd_plan(args) -> int:
    prive, sortie = Path(args.prive), Path(args.sortie)
    if not RE_ID.match(args.id or ""):
        raise ErreurScript("nom de script invalide")
    reglages, f = regler(prive), prive / "comparatif" / f"{args.id}.txt"
    s = lire_script(f)
    plans = composer(s)
    duree_min = assez_long(s, reglages)
    sortie.mkdir(parents=True, exist_ok=True)
    plan = {"id": args.id, **{k: s[k] for k in ("titre", "a", "b", "ca", "cb", "couleurs", "note", "fr", "phrases")}, "duree_min_s": duree_min, "plans": plans}
    (sortie / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    script = {"id": args.id, "langue": s["langue"], "qwen": reglages["qwen"], "mots": s["mots"],
              "scenes": [{"numero": f"{i + 1:02d}", "texte": p} for i, p in enumerate(s["phrases"])]}
    (sortie / "script.json").write_text(json.dumps(script, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{args.id} : {len(s['phrases'])} phrases, {s['mots']} mots, {len(plans)} scènes")
    for p in plans:
        print(f"  phrase{'s' if len(p['phrases']) > 1 else ''} {', '.join(str(k + 1) for k in p['phrases'])} : {p['type']}")
    sortie_github(signature=signature(f, reglages), extrait=reglages["qwen"]["extrait"], modele=reglages["qwen"]["modele"].replace("/", "-"), duree_min=duree_min)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("commande", choices=["lister", "plan"])
    ap.add_argument("--prive", required=True)
    ap.add_argument("--scripts", default="")
    ap.add_argument("--faits")
    ap.add_argument("--id")
    ap.add_argument("--sortie")
    args = ap.parse_args()
    try:
        return cmd_lister(args) if args.commande == "lister" else cmd_plan(args)
    except ErreurScript as e:
        print(f"::error::{e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
