#!/usr/bin/env python3
"""Transforme le plan (regie.py) et la voix (voix.py) en données pour Remotion.

Entrées : plan.json, voix/durees.json, node_modules (police Inter, moteur physique).
Sorties : public/donnees.json, public/billes*.bin et effets.wav.

Tous les instants du film sont calculés ici, sur les mots de la voix. L'image et
les bruitages lisent les mêmes valeurs. Les nombres affichés sont ceux du script.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ICI = Path(__file__).resolve().parent
AVANCE = 0.45  # une scène commence un peu avant sa phrase
PANNEAUX, STUDIO, NUIT = {"intro", "face", "verdict", "question"}, {"tours", "tubes"}, {"duree", "limite"}


def glyphes(noms: list[str]) -> dict:
    """Contours des lettres des deux noms, pour les extruder en 3D."""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.ttLib import TTFont
    from fontTools.ttLib.removeOverlaps import removeOverlaps
    from fontTools.varLib.instancer import instantiateVariableFont

    dossier = ICI / "node_modules" / "@fontsource-variable" / "inter" / "files"
    polices = [instantiateVariableFont(TTFont(dossier / f"inter-{j}-wght-normal.woff2"), {"wght": 800}) for j in ("latin", "latin-ext")]
    # Les lettres d'une police variable se chevauchent elles-mêmes : on soude leurs contours.
    for f in polices:
        c = f.getBestCmap()
        removeOverlaps(f, sorted({c[ord(x)] for n in noms for x in n + unicodedata.normalize("NFKD", n) if ord(x) in c}))
    u, mots = polices[0]["head"].unitsPerEm, []
    for nom in noms:
        x, lettres = 0.0, []
        for ch in nom:
            f = next((p for p in polices if ord(ch) in p.getBestCmap()), None)
            if f is None:
                ch = unicodedata.normalize("NFKD", ch)[0]
                f = next((p for p in polices if ord(ch) in p.getBestCmap()), None)
                if f is None:
                    continue
            g, n = f.getGlyphSet(), f.getBestCmap()[ord(ch)]
            p = SVGPathPen(g)
            g[n].draw(p)
            if p.getCommands():
                lettres.append({"d": p.getCommands(), "x": x / u})
            x += g[n].width - 0.035 * u
        mots.append({"l": lettres, "w": max(0.5, x / u)})
    return {"u": u, "mots": mots}


def lisible(h: str) -> str:
    """Assombrit une couleur trop claire pour porter du texte blanc."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    for _ in range(40):
        lin = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
        if 1.05 / (0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] + 0.05) >= 3.3:
            break
        c = [v * 0.95 for v in c]
    return "#" + "".join(f"{round(v * 255):02x}" for v in c)


def unites(maxi: float):
    p = 10 ** math.floor(math.log10(maxi)) / 100
    return [m * p * 10 ** e for e in range(4) for m in (1, 2, 2.5, 5)]


def unite_plaque(a: float, b: float) -> float:
    """Valeur d'une plaque : la plus petite qui donne des piles entières, dix plaques au plus."""
    ok = [u for u in unites(max(a, b)) if max(a, b) / u <= 10.5]
    rond = [u for u in ok if all(abs(v / u - round(v / u)) < 0.02 and round(v / u) >= 1 for v in (a, b))]
    return min(rond or ok)


def unite_bille(a: float, b: float) -> tuple[float, int, int]:
    """Valeur d'une bille : une par unité si le compte est petit, sinon 150 à 500 billes."""
    if max(a, b) <= 60 and all(abs(v - round(v)) < 1e-6 for v in (a, b)):
        return 1, round(a), round(b)
    ok = [u for u in unites(max(a, b)) if max(a, b) / u <= 500.5]
    u = min(ok)
    return u, max(1, round(a / u)), max(1, round(b / u))


def ecrire(v: float, fr: bool) -> str:
    s = f"{v:,.6f}".rstrip("0").rstrip(".")
    return s.replace(",", "\u00a0").replace(".", ",") if fr else s


def valeur_courte(v: float, n: dict, fr: bool) -> str:
    if v >= 1e6:
        g, l = (1e9, "\u00a0Md" if fr else "B") if v >= 1e9 else (1e6, "\u00a0M" if fr else "M")
        return n["avant"] + ecrire(v / g, fr) + l + n["s2"]
    return n["avant"] + ecrire(v, fr) + (n["s1"] if v < 2 else n["s2"])


def etaler(dossier: Path, durees: dict, duree_min: float) -> dict:
    """Voix un peu courte : les silences entre les phrases s'allongent, 0,45 s au plus chacun."""
    import numpy as np
    import soundfile as sf

    voix, sr = sf.read(dossier / "voix" / "complet.wav", dtype="float32")
    sc = durees["scenes"]
    manque = duree_min + 0.6 - (durees["total_s"] + 3.0)
    plus = min(0.45, max(0.0, manque / max(1, len(sc) - 1)))
    morceaux, debut = [], 0
    for k, s in enumerate(sc):
        coupe = round((s["debut_s"] + s["duree_s"]) * sr) if k + 1 < len(sc) else len(voix)
        morceaux += [voix[debut:coupe], np.zeros(round(plus * sr) if k + 1 < len(sc) else 0, "float32")]
        debut = coupe
        for m in s["mots"]:
            m["debut_s"], m["fin_s"] = round(m["debut_s"] + k * plus, 3), round(m["fin_s"] + k * plus, 3)
    sf.write(dossier / "voix-finale.wav", np.concatenate(morceaux), sr)
    durees["total_s"] += plus * (len(sc) - 1)
    if durees["total_s"] + 3.0 < duree_min:
        # Arrêt avant le rendu, qui est long : une vidéo trop courte ne serait pas gardée.
        raise SystemExit(f"::error::vidéo de {durees['total_s'] + 3.0:.0f} s, il en faut {duree_min:.0f} : ajouter "
                         f"environ {round((duree_min - durees['total_s'] - 3.0) * 3 + 5)} mots au script")
    return durees


def monter(dossier: Path, public: Path) -> dict:
    plan = json.loads((dossier / "plan.json").read_text(encoding="utf-8"))
    durees = json.loads((dossier / "voix" / "durees.json").read_text(encoding="utf-8"))
    durees = etaler(dossier, durees, plan["duree_min_s"])
    fr = plan["fr"]
    mots = [[{"t": m["t"], "a": m["debut_s"], "b": m["fin_s"]} for m in s["mots"]] for s in durees["scenes"]]
    if len(mots) != len(plan["phrases"]) or any(len(m) != len(p.split()) for m, p in zip(mots, plan["phrases"])):
        raise SystemExit("::error::la voix ne correspond pas au script : relancer la voix")
    public.mkdir(parents=True, exist_ok=True)

    def dire(ph, m):
        q = mots[ph]
        return q[max(0, min(len(q) - 1, m))]

    def marquer(v):
        for k in range(v["debut"], v["fin"] + 1):
            dire(v["ph"], k)["v"] = 1
        return dire(v["ph"], v["debut"])["a"]

    def repere(r):
        dire(r["ph"], r["mot"])["v"] = 1
        return dire(r["ph"], r["mot"])["a"]

    sorties: list[dict] = []
    sims: list[dict] = []
    n_texte = 0
    fin_voix = durees["total_s"]
    for i, p in enumerate(plan["plans"]):
        ph, genre = p["phrases"], p["type"]
        voix, dit = mots[ph[0]][0]["a"], mots[ph[-1]][-1]["b"]
        a = 0.0 if i == 0 else max(voix - AVANCE, sorties[-1]["dit"] - 0.12)
        q = {"type": genre, "a": round(a, 3), "voix": voix, "dit": dit, "qui": p.get("qui", "")}
        # --- passage d'une scène à l'autre
        avant = sorties[-1]["type"] if sorties else None
        if avant is None or (avant in PANNEAUX and genre in PANNEAUX) or (avant in STUDIO and genre in STUDIO):
            tr, d = "suite", 0.0
        elif genre in PANNEAUX:
            tr, d = "volet", 0.42
        elif avant in PANNEAUX and genre not in NUIT:
            tr, d = "ouvre", 0.0
        elif avant in STUDIO and genre in NUIT:
            tr, d = "file", 0.4
        else:
            tr, d = ("cercle" if avant in NUIT or i % 2 else "rideau"), 0.48
        q["tr"], q["sw"] = tr, round(a + d, 3)
        sw = q["sw"]
        if genre == "intro":
            t = [dire(ph[0], p["noms"][e])["a"] if p["noms"].get(e) is not None else None for e in "ab"]
            q["tb"] = max(0.55, (t[1] if t[1] is not None else voix + 0.9) - 0.3)
        elif genre in STUDIO:
            va, vb = p["a"], p["b"]
            if p.get("multiple"):
                ta = tb = sw + 0.45
                marquer(va)
            else:
                ta, tb = marquer(va), marquer(vb)
            q |= {"multiple": bool(p.get("multiple")), "titre": p["titre"], "periode": p["periode"]}
            if genre == "tours":
                u = unite_plaque(va["val"], vb["val"])
                cotes = []
                for v, t in ((va, ta), (vb, tb)):
                    n = v["val"] / u
                    k = max(1, math.ceil(n - 0.02))
                    cotes.append({"texte": v["texte"], "t": round(max(t - 0.06, sw + 0.5), 3), "n": k, "part": round(1 if n >= k - 0.02 else n - k + 1, 4),
                                  "compte": [valeur_courte(u * (j + 1), v, fr) for j in range(k - 1)] + [v["texte"]]})
                q |= {"cotes": cotes, "plaque": valeur_courte(u, va, fr), "pas": round(min(0.09, 1.0 / max(c["n"] for c in cotes)), 4)}
                calme = max(c["t"] + c["n"] * q["pas"] for c in cotes)
            else:
                u, na, nb = (0.02, round(va["val"] / 0.02), round(vb["val"] / 0.02)) if p.get("multiple") else unite_bille(va["val"], vb["val"])
                if max(na, nb) > 500:
                    u = max(va["val"], vb["val"]) / 500
                    na, nb = max(1, round(va["val"] / u)), max(1, round(vb["val"] / u))
                r = min(0.46, (4.4 * math.pi * 0.62 / (max(na, nb) * 4 / 3 * math.pi)) ** (1 / 3))
                if max(na, nb) <= 60:
                    r = min(r, 0.40)
                coule = 1.5 if max(na, nb) > 60 else 0.9
                t0 = sw + 0.35
                deb = [max(0.0, t - 0.45 - t0) for t in (ta, tb)]
                images = math.ceil((max(deb) + coule + 2.2) * 60)
                nom = f"billes{len(sims)}.bin"
                sims.append({"sortie": str((public / nom).resolve()), "na": na, "nb": nb, "r": round(r, 4), "ta": deb[0], "tb": deb[1], "coule": coule, "images": images})
                m = max(na, nb)
                cotes = [{"texte": v["texte"], "n": n, "t": round(t0 + dd + max(0.35, coule * n / m), 3)} for v, n, dd in ((va, na, deb[0]), (vb, nb, deb[1]))]
                if p.get("multiple"):
                    petit = plan["ca"] if va["val"] <= vb["val"] else plan["cb"]
                    pc = ecrire(round(100 * u, 2), fr)
                    legende = f"1 bille = {pc} % de la part de {petit}" if fr else f"1 ball = {pc}% of {petit}'s share"
                else:
                    legende = ("1 bille = " if fr else "1 ball = ") + valeur_courte(u, va, fr).strip()
                    if va["s1"].strip().endswith("s") and va["s1"] == va["s2"] and u == 1:
                        legende = legende[:-1]
                q |= {"cotes": cotes, "fichier": nom, "r": round(r, 4), "t0": round(t0, 3), "images": images, "na": na, "legende": legende}
                calme = max(c["t"] for c in cotes)
                if p.get("parts"):
                    q["parts"] = {"texte": p["parts"]["texte"], "t": round(max(repere(p["parts"]) - 0.35, calme + 0.4), 3), "n": [round(va["val"]), round(vb["val"])]}
            if p.get("ratio"):
                q["ratio"] = {"texte": p["ratio"]["texte"], "t": round(max(repere(p["ratio"]) - 0.08, calme + 0.15), 3)}
        elif genre == "duree":
            va, vb = p["a"], p["b"]
            t = sorted((marquer(va), marquer(vb)))
            petit, grand = sorted((va["val"], vb["val"]))
            t1 = max(t[0] + 0.15, sw + 1.1)
            t2 = t1 if petit == grand else max(t[1] + 0.15, t1 + 0.9)
            u = next(x for x in unites(grand) if grand / x <= 6.01)
            if all(abs(v - round(v)) < 1e-6 for v in (petit, grand)) and u < 1:
                u = 1
            q |= {"titre": p["titre"], "t1": round(t1, 3), "t2": round(t2, 3), "vals": [va["val"], vb["val"]], "textes": [va["texte"], vb["texte"]],
                  "reperes": [[round(k * u, 4), valeur_courte(round(k * u, 4), va, fr).strip()] for k in range(1, int(grand / u + 0.001) + 1)]}
            if p.get("ratio"):
                q["ratio"] = {"texte": p["ratio"]["texte"], "t": round(max(repere(p["ratio"]) - 0.08, t2 + 0.5), 3)}
        elif genre == "limite":
            t = repere({"ph": ph[0], "mot": p["mot"]})
            n = p["valeur"]
            if n:
                marquer(n)
            q["texte"] = p["texte"]
            q["choc"] = round(max(t, sw + 1.0), 3)
            temps = n and n["s1"].strip() in ("h", "min", "jour", "jours", "day", "days", "semaine", "semaines", "week", "weeks", "mois", "month", "months")
            q["portes"] = [valeur_courte(n["val"] * (k + 1), n, fr).strip() for k in range(6)] if temps else [("LIMITE" if fr else "LIMIT")] * 6
            if p.get("libre"):
                q["libre"] = round(max(repere(p["libre"]) - 0.05, q["choc"] + 0.7), 3)
                q["libre_texte"] = (("Pas de limite" if fr else "No limit") + ((" de " + n["texte"] if fr else ": " + n["texte"]) if n and fr else ""))
        elif genre == "carte":
            n = p["valeur"]
            q |= {"texte": p["texte"], "nom": plan["c" + p["qui"]], "periode": p["periode"], "t": round(sw + 0.05, 3)}
            if n:
                q["valeur"] = {"texte": n["texte"], "val": n["val"], "avant": n["avant"], "s": n["s1"] if n["val"] < 2 else n["s2"], "t": round(max(marquer(n) - 0.1, sw + 0.35), 3)}
                if p["periode"]:
                    q["eventail"] = round(max(dit - 0.75, q["valeur"]["t"] + 0.9), 3)
                    m = re.search(r"mois|month|an|year|semaine|week|jour|day", p["periode"])
                    q["cycle"] = m.group(0)[:1].upper() + m.group(0)[1:] if m else ""
            else:
                dire(ph[0], p["mot"])["v"] = 1
        elif genre == "commun":
            q |= {"texte": p["texte"], "t": round(max(dire(ph[0], p["mot"])["a"] - 0.1, sw + 0.75), 3)}
        elif genre == "verdict":
            q |= {"t": round(max(dire(ph[0], p["mot"])["a"] - 0.35, sw + (0.55 if tr == "volet" else 0.05)), 3), "puces": p["puces"]}
        elif genre == "face":
            suite = [[round(max(dire(ph[0], m)["a"] - 0.35, sw + 0.05), 3), e] for m, e in p.get("suite", [])]
            # Deux noms trop rapprochés : on garde un seul mouvement.
            q["suite"] = [x for k, x in enumerate(suite) if k + 1 == len(suite) or suite[k + 1][0] - x[0] > 0.7] if suite else [[round(sw + 0.05, 3), p["qui"]]]
        elif genre == "texte":
            q["mots"] = [m for k in ph for m in mots[k]]
            q["sombre"] = n_texte % 2 == 1
            n_texte += 1
        elif genre == "question":
            q["t"] = round(sw + 0.25, 3)
            q["texte"] = f"{plan['ca']} {'ou' if fr else 'or'} {plan['cb']}{chr(160) if fr else ''}?"
        sorties.append(q)
    for q, r in zip(sorties, sorties[1:]):
        q["b"] = r["a"]
        q["couvert"] = r["tr"] in ("cercle", "rideau", "volet")  # recouverte par la suivante : pas de fondu
    fin = max(fin_voix + 1.4, sorties[-1]["a"] + 3.6 + (1.4 if plan["note"] else 0))
    sorties[-1]["b"] = fin

    # Les noms ressortent dans les sous-titres ; en français, le signe est détaché du mot.
    noms = {w.lower() for n in (plan["ca"], plan["cb"]) for w in n.split()}
    for ligne in mots:
        for m in ligne:
            if re.sub(r"[^\w+]", "", m["t"]).lower() in {re.sub(r"[^\w+]", "", n) for n in noms} and m["t"][:1].isupper():
                m["n"] = 1
            if fr:
                m["t"] = re.sub(r"(?<=\w)([?!:;»])", "\u00a0\\1", m["t"])
    if sims:
        (dossier / "billes.json").write_text(json.dumps(sims), encoding="utf-8")
        subprocess.run(["node", str(ICI / "billes.mjs"), str((dossier / "billes.json").resolve())], check=True)
    d = {"fin": round(fin, 3), "fr": fr, "noms": [plan["ca"], plan["cb"]], "couleurs": [lisible(c) for c in plan["couleurs"]], "note": plan["note"],
         "glyphes": glyphes([plan["ca"], plan["cb"]]), "phrases": mots, "plans": sorties}
    (public / "donnees.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    import sons

    sons.effets(d, public, dossier / "effets.wav")
    print(f"{plan['id']} : {len(sorties)} scènes, {fin:.1f} s, {sum(s['na'] + s['nb'] for s in sims)} billes simulées")
    return d


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dossier", required=True)
    ap.add_argument("--public", required=True)
    args = ap.parse_args()
    monter(Path(args.dossier), Path(args.public))
    return 0


if __name__ == "__main__":
    sys.exit(main())
