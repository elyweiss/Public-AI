#!/usr/bin/env python3
"""Transforme le plan de la vidéo et la voix en données pour Remotion.

Entrées : plan.json (regie.py), voix/durees.json (voix.py), images/ (facultatif).
Sorties : public/donnees.json, les médias du rendu et effets.wav.

Tous les repères sont pris sur les mots de la voix. Les nombres affichés sont
ceux du script, jamais des estimations. Une image manquante est remplacée par
une vue satellite du lieu, puis par un fond coloré.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

import geographie as geo
import relief
import sons

AVANCE = 0.34      # une scène commence un peu avant sa phrase
QUEUE = 1.1        # tenue après le dernier mot
LIBELLES = {
    "points": "1 dot = {} square miles", "routes": "Main highways", "sans_route": "No road in", "vendu": "SOLD",
    "recu": "Receipt", "total": "Total", "choix": "Comment your state", "choix_pays": "Comment your country", "avis": "Tell me in the comments",
    "echelle": "Same scale", "relief": "Relief ×{}", "union": "{} of 50", "habitants": "Where people live", "total_aire": "",
}


def ordinal(n: int) -> str:
    return f"{n}" + ("th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th"))


def contexte(sujet: dict) -> dict:
    """Carte de fond : les 50 États, ou les pays autour."""
    cat = geo.catalogue()
    if sujet["genre"] == "etat":
        def ctx_de(l):
            if l["code"] == "AK":
                return lambda ll: geo.projeter(l, ll) * 0.36 + np.array([-0.285, 0.265])
            if l["code"] == "HI":
                return lambda ll: geo.projeter(l, ll) * 1.0 + np.array([-0.105, 0.285])
            return geo.albers_usa
        # Bord des 48 États : x de -0,37 à 0,37.
        formes = []
        for l in (v for k, v in cat.items() if k.startswith("etat:")):
            if l["nom"] in {f["nom"] for f in formes}:
                continue
            f = geo.forme_json(l, ctx_de(l), 0.004)
            formes.append({"nom": l["nom"], "rings": [{"ll": np.round(r["ll"], 2).tolist(), "ctx": np.round(r["ctx"], 4).tolist()} for r in f["rings"][:14]]})
        moi = geo.forme_json(sujet, ctx_de(sujet))
        return {"genre": "usa", "x": 0.0, "y": 0.035, "w": 0.75, "h": 0.58, "formes": [f for f in formes if f["nom"] != sujet["nom"]], "moi": moi}
    moi = geo.forme_json(sujet, lambda ll: geo.projeter(sujet, ll))
    rayon = max(moi["w"], moi["h"]) * 1.1 + 0.05
    formes = []
    for l in {id(v): v for k, v in cat.items() if k.startswith("pays:")}.values():
        if l["nom"] == sujet["nom"]:
            continue
        rings = []
        for ll in geo.anneaux_bruts("pays", l["i"]):
            xy = geo.projeter(sujet, ll)
            if np.hypot(*xy.T).min() > rayon * 1.7 or np.hypot(*xy.T).max() > 1.6:
                # Trop loin, ou si grand qu'il ferait le tour de la carte.
                if np.hypot(*xy.T).min() > rayon * 1.7 or np.hypot(*xy.T).max() > 1.95:
                    continue
            k = geo.simplifier(xy, rayon * 0.004)
            if len(k) >= 4 and geo.aire_plan(xy[k]) > (rayon * 0.012) ** 2:
                rings.append({"ll": np.round(ll[k], 2).tolist(), "ctx": np.round(xy[k], 4).tolist()})
        if rings:
            formes.append({"nom": l["nom"], "rings": rings})
    return {"genre": "monde", "x": 0.0, "y": 0.0, "w": rayon * 1.25, "h": rayon * 1.5, "formes": formes, "moi": moi}


def lumieres(lieu: dict, n: int = 850) -> list[list[float]]:
    """Points de lumière autour des villes, proportionnels à leur population."""
    vs = [v for v in geo.villes(lieu) if v["pop"] > 0][:140]
    if not vs:
        return []
    rng = np.random.default_rng(3)
    xy = geo.projeter(lieu, [v["ll"] for v in vs])
    poids = np.array([v["pop"] for v in vs], float) ** 0.85
    combien = np.maximum(1, np.round(poids / poids.sum() * n)).astype(int)
    taille = math.sqrt(geo.aire_mi2(lieu)) / geo.RAYON_MI
    out = []
    for p, k in zip(xy, combien):
        r = taille * 0.0042 * math.sqrt(k) * np.sqrt(-np.log(1 - rng.random(k * 3)))
        a = rng.random(k * 3) * 6.283
        q = p + np.column_stack([r * np.cos(a), r * np.sin(a)])
        q = q[geo.dans(geo._polys(lieu), q)][:k]
        out += [[round(float(x), 5), round(float(y), 5)] for x, y in q]
    return out


def preparer_image(src: Path, cible: Path) -> None:
    """FLUX rend du 1024 x 1024 : on recadre en hauteur et on agrandit proprement."""
    im = Image.open(src).convert("RGB")
    k = max(1188 / im.width, 2112 / im.height)
    if k > 1:
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2.2, 70, 2))
    g, h = max(0, (im.width - 1188) // 2), max(0, (im.height - 2112) // 2)
    im.crop((g, h, im.width - g, im.height - h)).save(cible, quality=90)


def joli(x: float) -> float:
    p = 10 ** math.floor(math.log10(x))
    return next(m * p for m in (1, 2, 2.5, 5, 10) if m * p >= x - 1e-9)


def monter(dossier: Path, public: Path) -> dict:
    plan = json.loads((dossier / "plan.json").read_text(encoding="utf-8"))
    durees = json.loads((dossier / "voix" / "durees.json").read_text(encoding="utf-8"))
    textes = {**LIBELLES, **plan["reglages"].get("libelles", {})}
    sujet = plan["sujet"]
    mots = [[{"t": m["t"], "a": m["debut_s"], "b": m["fin_s"]} for m in s["mots"]] for s in durees["scenes"]]
    if len(mots) != len(plan["phrases"]) or any(len(m) != len(p.split()) for m, p in zip(mots, plan["phrases"])):
        raise SystemExit("::error::la voix ne correspond pas au script : relancer la voix")
    # La dernière scène garde le temps d'écrire son appel à commenter.
    dernier = plan["plans"][-1]
    fin = max(durees["total_s"] + QUEUE, mots[dernier["phrases"][0]][0]["a"] + (4.6 if dernier.get("choix") else 2.4))

    def dire(ph, m):
        q = mots[ph]
        return q[max(0, min(len(q) - 1, m))]

    def nombre(n):
        if not n:
            return None
        for k in range(n["debut"], n["fin"] + 1):
            dire(n["ph"], k)["v"] = 1
        return {"val": n["val"], "texte": n.get("texte", ""), "unite": n["unite"], "prefixe": n["prefixe"], "suite": n["suite"], "titre": n.get("titre", ""),
                "a": dire(n["ph"], n["debut"])["a"], "b": dire(n["ph"], n["fin"])["b"]}

    def lieu_dit(l):
        for k, m in enumerate(mots[l["ph"]]):
            if k >= l["mot"] and k < l["mot"] + len(l["nom"].split()):
                m["v"] = 1
        return dire(l["ph"], l["mot"])["a"]

    public.mkdir(parents=True, exist_ok=True)
    aire = geo.aire_mi2(sujet)
    d: dict = {"fin": fin, "nom": sujet["nom"], "textes": textes, "ctx": contexte(sujet), "terres": geo.terres_monde(), "centre": geo.centre(sujet)}
    moi = d["ctx"]["moi"]
    # Point le plus à l'intérieur : la caméra y passe quand elle entre dans la forme.
    g = np.array(geo.grille_points(sujet, max(aire / 500, 0.5)))
    gros = np.array(max(moi["rings"], key=lambda r: geo.aire_plan(np.array(r["xy"])))["xy"])
    marge = np.array([np.hypot(*(gros - p).T).min() for p in g]) if len(g) else np.zeros(1)
    dedans = geo.dans([gros], g)
    marge = np.where(dedans, marge, 0)
    d["coeur"] = [float(v) for v in g[int(marge.argmax())]] + [float(marge.max())]

    sorties, credit = [], ""
    n_photo = n_relief = 0
    noms_secours = []
    # Endroits à photographier d'en haut si une image manque : des villes bien écartées.
    endroits: list = []
    for ll in [v["ll"] for v in geo.villes(sujet)[:40]]:
        c = geo.projeter(sujet, ll)[0]
        if all(np.hypot(*(c - e[0])) > 0.004 for e in endroits):
            endroits.append((c, ll))
    for i, p in enumerate(plan["plans"]):
        ph = p["phrases"]
        if p.get("depuis"):
            # Suite d'une longue phrase : la scène d'avant s'arrête à ce mot.
            voix = mots[ph[0]][p["depuis"]]["a"]
            sorties[-1]["dit"] = voix - 0.05
            a = voix - AVANCE
        else:
            voix = mots[ph[0]][0]["a"]
            a = 0.0 if i == 0 else max(voix - AVANCE, sorties[-1]["dit"] - 0.05)
        q = {"type": p["type"], "a": a, "voix": voix, "dit": mots[ph[-1]][-1]["b"]}
        genre = p["type"]
        if p.get("nombre"):
            q["nombre"] = nombre(p["nombre"])
        if p.get("autre"):
            l = p["autre"]
            f = geo.forme_json(l)
            q["autre"] = {"nom": l["nom"], "w": f["w"], "h": f["h"], "rings": [{"xy": r["xy"]} for r in f["rings"]], "t": lieu_dit(l), "aire": geo.aire_mi2(l)}
        if genre == "globe":
            q["taille"] = bool(p.get("taille"))
        elif genre == "points":
            l = p["autre"]
            b = geo.aire_mi2(l)
            unite = joli(max(max(aire, b) / 620, min(aire, b) / 260))
            q |= {"unite": f"{unite:,.0f}", "moi": geo.grille_points(sujet, unite), "lui": geo.grille_points(l, unite), "fois": p["fois"],
                  "reste": dire(p["reste"]["ph"], p["reste"]["mot"])["a"] if p["reste"] else None}
            fois = [k for k, m in enumerate(plan["phrases"][ph[0]].lower().split()) if m.strip(",.") in ("twice", "times")]
            q["double"] = dire(ph[0], fois[0])["a"] if fois else None
        elif genre in ("taille", "nombre") and p.get("nombre") and p["nombre"]["unite"] in ("sq mi", "km²"):
            unite = joli(aire / 520)
            q |= {"unite": f"{unite:,.0f}", "moi": geo.grille_points(sujet, unite)}
        elif genre == "nombre" and p["nombre"]["val"] == int(p["nombre"]["val"]) and 20 <= p["nombre"]["val"] <= 400 and not p["nombre"]["unite"]:
            # Petit nombre : exactement autant de points dans la forme.
            n, part = int(p["nombre"]["val"]), 1.0
            while len(pts := geo.grille_points(sujet, aire / n * part)) < n and part > 0.5:
                part *= 0.97
            if len(pts) >= n:
                q["moi"] = [pts[int(k * len(pts) / n)] for k in range(n)]
        elif genre == "routes":
            q |= {"routes": geo.routes(sujet), "coupe": bool(p.get("coupe"))}
            if p.get("coupe"):
                # Villes sans aucune grande route à proximité.
                pts = [np.array(r) for r in q["routes"]]
                vs = []
                for v in geo.villes(sujet):
                    c = geo.projeter(sujet, v["ll"])[0]
                    if all(np.hypot(*(r - c).T).min() > 0.012 for r in pts) and all(np.hypot(c[0] - o["xy"][0], c[1] - o["xy"][1]) > 0.028 for o in vs):
                        vs.append({"nom": v["nom"], "xy": [float(c[0]), float(c[1])]})
                q["villes"] = vs[:6]
        elif genre == "villes":
            q["villes"] = [{"nom": v["nom"], "pop": v["pop"], "xy": [float(x) for x in geo.projeter(sujet, v["ll"])[0]],
                            "t": lieu_dit(v) if v["mot"] >= 0 else q["voix"] + 0.35 * k} for k, v in enumerate(p["villes"])]
            q["routes"] = geo.routes(sujet)[:90]
        elif genre == "population":
            q["lumieres"] = lumieres(sujet)
        elif genre == "distance":
            c = d["centre"]
            if p.get("autre"):
                vers = geo.centre(p["autre"])
            elif sujet["genre"] == "etat":
                # « the mainland » : le point des 48 États le plus proche.
                pts = np.vstack([r for l in geo.catalogue().values() if l["genre"] == "etat" and l["code"] not in ("AK", "HI") for r in [np.vstack(geo.anneaux_bruts("etat", l["i"]))[::40]]])
                u = lambda x: np.column_stack([np.cos(np.radians(x[:, 1])) * np.cos(np.radians(x[:, 0])), np.cos(np.radians(x[:, 1])) * np.sin(np.radians(x[:, 0])), np.sin(np.radians(x[:, 1]))])
                vers = pts[int((u(pts) @ u(np.array([c]))[0]).argmax())].tolist()
            else:
                vers = None
            q["vers"] = vers
        elif genre == "date":
            q["annees"] = [nombre(n) for n in p["annees"]]
            if p.get("rang"):
                q["rang"] = nombre(p["rang"]) | {"texte": ordinal(int(p["rang"]["val"]))}
        elif genre == "bilan":
            q["faits"] = [{k: n[k] for k in ("val", "texte", "unite", "prefixe", "suite")} for n in p["faits"]]
        elif genre == "ticket":
            q["lignes"] = [{"titre": l["titre"], "valeur": l["valeur"], "t": dire(l["ph"], l["mot"])["a"]} for l in p["lignes"]]
            q["annee"] = p["annee"]["texte"] if p.get("annee") else ""
            if p.get("annee"):
                nombre(p["annee"])
            q["total"], q["par"] = nombre(p["total"]), nombre(p.get("par"))
        elif genre == "relief":
            s = p["sommet"]
            h = p.get("hauteur")
            metres = h["val"] * (0.3048 if h["unite"] == "ft" else 1.0) if h else None
            q["hauteur"] = nombre(h)
            q["nom"] = s["nom"]
            q["t_nom"] = lieu_dit(s)
            try:
                q["scene"] = relief.preparer(s["candidats"], metres, public, f"relief{n_relief}")
                n_relief += 1
            except Exception as e:
                print(f"::warning::relief indisponible ({type(e).__name__}) : remplacé par une scène de texte")
                q["type"] = "texte"
        elif genre == "photos":
            q["mode"] = n_photo % 3
            n_photo += 1
            vues = []
            for im in p["images"]:
                src = dossier / "images" / im["fichier"]
                if not src.is_file():
                    noms_secours.append(im["fichier"])
                    # Vue satellite d'un vrai endroit du lieu, différente à chaque fois.
                    v = endroits[(len(noms_secours) - 1) % len(endroits)][1] if endroits else d["centre"]
                    if len(noms_secours) > 14 or not relief.photo_aerienne(v, src):
                        continue
                    credit = "Contains modified Copernicus Sentinel data"
                preparer_image(src, public / im["fichier"])
                vues.append({"src": im["fichier"], "t": dire(im["ph"], im["mot"])["a"] if im["mot"] >= 0 else None})
            if vues:
                # La première est là dès le début ; les autres arrivent sur leur mot, ou à intervalles réguliers.
                debut, duree = q["a"], q["dit"] - q["a"]
                for k, v in enumerate(vues):
                    t = debut if k == 0 else v["t"] if v["t"] is not None else debut + duree * k / len(vues)
                    v["t"] = t if k == 0 else max(t - 0.15, vues[k - 1]["t"] + 0.85)
                vues = [v for k, v in enumerate(vues) if k == 0 or v["t"] < q["dit"] - 0.5]
                q["images"] = vues
                if credit:
                    q["credit"] = credit
            else:
                q["type"] = "texte"
        elif genre == "final":
            q["choix"] = bool(p.get("choix"))
        if q["type"] == "texte":
            q["mots"] = [m for k in ph for m in mots[k]]
        sorties.append(q)
    for q, r in zip(sorties, sorties[1:]):
        q["b"] = r["a"]
    sorties[-1]["b"] = fin
    # Le nom du lieu ressort dans les sous-titres.
    for m in (m for ph in mots for m in ph):
        if m["t"].strip(".,?!'’s").lower() in sujet["nom"].lower().split():
            m["v"] = 1
    d["phrases"], d["plans"] = mots, sorties
    (public / "donnees.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sons.effets(d, dossier / "effets.wav")
    print(f"{plan['id']} : {len(sorties)} scènes, {fin:.1f} s, {len(noms_secours)} image(s) de secours, "
          f"données {(public / 'donnees.json').stat().st_size // 1024} Ko")
    return d


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dossier", required=True)
    ap.add_argument("--public", required=True)
    ap.add_argument("--cache", default="cache-geo")
    args = ap.parse_args()
    geo.CACHE = Path(args.cache)
    monter(Path(args.dossier), Path(args.public))
    return 0


if __name__ == "__main__":
    sys.exit(main())
