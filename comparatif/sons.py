"""Bruitages synthétisés, calés sur les mêmes instants que l'image. Aucun fichier tiers."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

SR = 48000


def effets(d: dict, public: Path, sortie: Path) -> None:
    rng = np.random.default_rng(7)
    N = int(d["fin"] * SR)
    fx = np.zeros((N, 2))

    def filtre(x, f, k, o=2):
        return sosfilt(butter(o, f, k, fs=SR, output="sos"), x)

    def temps(s):
        return np.arange(max(1, int(s * SR))) / SR

    def poser(x, t, g=1.0, pan=0.0):
        n = int(t * SR)
        if n < 0:
            x, n = x[-n:], 0
        x = x[:max(0, N - n)]
        fx[n:n + len(x), 0] += x * g * np.cos((pan + 1) * np.pi / 4) * 1.414
        fx[n:n + len(x), 1] += x * g * np.sin((pan + 1) * np.pi / 4) * 1.414

    def souffle(d,f0,f1,pic=.55):
        t=temps(d); x=rng.standard_normal(len(t)); out=np.zeros_like(x); B=24
        for b in range(B+1):
            c=f0*(f1/f0)**(b/B); e=np.clip(1-np.abs(t/d*B-b),0,1); out+=filtre(x,[c*.7,min(c*1.5,20000)],'band',1)*e
        u=t/d; return out*np.where(u<pic,(u/pic)**2.2,((1-u)/(1-pic))**1.8)
    def coup(f=62,d=.5,cl=.25):
        t=temps(d); p=np.cumsum(f*(1+2.2*np.exp(-t*38)))/SR; return np.sin(2*np.pi*p)*np.exp(-t*9)+cl*filtre(rng.standard_normal(len(t)),2600,'low')*np.exp(-t*170)
    def tic(f=2400,d=.05):
        t=temps(d); return (np.sin(2*np.pi*f*t)*.5+filtre(rng.standard_normal(len(t)),[1800,7000],'band')*.8)*np.exp(-t*160)
    def bille(f):
        t=temps(.09); return (np.sin(2*np.pi*f*t)+.4*np.sin(2*np.pi*f*2.71*t))*np.exp(-t*75)
    def laser(d=.5,f=95):
        t=temps(d); return np.tanh(3*np.sin(2*np.pi*f*t)+1.5*np.sin(2*np.pi*f*2.01*t))*np.exp(-t*7)*.5+filtre(rng.standard_normal(len(t)),[2500,9000],'band')*np.exp(-t*22)
    def verre(d=1.1):
        t=temps(d); x=np.zeros_like(t)
        for _ in range(46):
            f=2200+6500*rng.random(); t0=rng.random()**2*.55; x+=np.where(t>t0,np.sin(2*np.pi*f*(t-t0))*np.exp(-np.clip(t-t0,0,9)*(18+30*rng.random())),0)*rng.random()*.18
        return x+filtre(rng.standard_normal(len(t)),3500,'high')*np.exp(-t*16)*.6
    def cloche(f,d=1.2):
        t=temps(d); return sum(a*np.sin(2*np.pi*f*h*t)*np.exp(-t*k) for h,a,k in[(1,.6,4),(2,.3,6),(3.01,.15,9)])

    def nom(t, pan=0.0):  # lettres 3D qui se posent
        for i in range(4):
            poser(coup(74 + 6 * i, .3, .5), t + i * .05, .10, pan)

    precedent = None
    for p in d["plans"]:
        a, g, tr, sw = p["a"], p["type"], p["tr"], p["sw"]
        if tr == "volet":
            poser(souffle(.5, 300, 3000, .9), a - .08, .12)
            poser(coup(46, 1.0, .9), a + .42, .36)
            nom(a + .75)
        elif tr == "ouvre":
            poser(souffle(.8, 2400, 350, .4), a, .08)
        elif tr == "file":
            poser(souffle(1.0, 300, 3800, .55), a - .1, .17)
            poser(coup(40, 1.4, .1), a + .6, .34)
        elif tr in ("cercle", "rideau"):
            poser(souffle(.8, 400, 3000, .6), a - .1, .10)
            poser(coup(50, .7, .2), a + .42, .20)
        elif precedent and precedent["type"] in ("tours", "tubes"):
            poser(souffle(.7, 2000, 300, .5), a, .08)
        if g == "intro":
            nom(.12, -.2)
            poser(souffle(.6, 400, 3000, .7), p["tb"] - .2, .08)
            poser(coup(46, .8, .2), p["tb"] + .35, .30)
            nom(p["tb"] + .3, .2)
        elif g == "tours":
            for c, pan in zip(p["cotes"], (-.3, .3)):
                for i in range(c["n"]):
                    poser(coup(74 + 7 * i, .3, 1.1), c["t"] + i * p["pas"], .17, pan)
                    poser(tic(1300 + 110 * i, .05), c["t"] + i * p["pas"], .09, pan)
        elif g == "tubes":
            B = np.fromfile(public / p["fichier"], np.int16).reshape(p["images"], -1, 3) / 1000.0
            vy = np.diff(B[..., 1], axis=0) * 60
            grave = 1.0 if p["r"] < .25 else .55
            force = .028 if p["r"] < .25 else .09
            for i in range(B.shape[1]):
                n = 0
                for f in range(1, len(vy) - 1):
                    if B[f, i, 1] < 20 and -60 < vy[f - 1, i] < -3 and vy[f, i] > vy[f - 1, i] * .45 and n < 2:
                        poser(bille(grave * (1500 + 1500 * rng.random() + (500 if i < p["na"] else 0))), p["t0"] + f / 60, force * min(1, -vy[f - 1, i] / 9), float(np.clip(B[f, i, 0] / 2.6, -.9, .9)))
                        n += 1
            for c, pan in zip(p["cotes"], (-.3, .3)):
                poser(cloche(784, .6), c["t"], .05, pan)
            if p.get("parts"):
                for i in range(max(p["parts"]["n"])):
                    poser(cloche(660 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][i % 12] / 12), .5), p["parts"]["t"] + i * .075, .045, .3)
        elif g == "duree":
            for t in {p["t1"], p["t2"]}:
                poser(coup(58, .6, 1), t, .28)
                poser(cloche(660 if t == p["t1"] else 988, .9), t, .07)
            t = temps(max(.3, p["t2"] - sw))
            poser(filtre(rng.standard_normal(len(t)), [70, 260], "band") * np.clip(t / .6, 0, 1) * np.clip((t[-1] - t) / .1, 0, 1), sw, .10)
        elif g == "limite":
            t = temps(max(.3, p["choc"] - sw))
            poser(filtre(rng.standard_normal(len(t)), [70, 260], "band") * np.clip(t / .8, 0, 1) * np.clip((t[-1] - t) / .1, 0, 1), sw, .10)
            poser(laser(.6, 82), p["choc"], .17, -.35)
            poser(coup(58, .6, 1), p["choc"], .28, -.2)
            for k in range(1, 6):
                poser(laser(.3, 110 + 12 * k), p["choc"] + .47 + k * .17, .07 / k ** .4)
            if p.get("libre"):
                poser(verre(), p["libre"], .22, .1)
                poser(coup(44, 1.1, .5), p["libre"], .34)
                poser(souffle(1.3, 200, 5200, .8), p["libre"] + .05, .16)
        elif g == "carte":
            poser(souffle(.7, 700, 2600, .5), p["t"], .07)
            v = p.get("valeur")
            if v:
                for i in range(20):
                    poser(tic(1500 + 45 * i, .03), v["t"] + .85 * (.5 - np.cos(np.pi * i / 19) / 2), .055)
                poser(cloche(880), v["t"] + .85, .07)
            else:
                poser(cloche(784), p["t"] + .5, .06)
            if p.get("eventail"):
                for i in range(3):
                    poser(souffle(.28, 900, 4200, .4), p["eventail"] + .07 + i * .07, .07, .2 * i)
        elif g == "commun":
            poser(souffle(.6, 500, 2200, .5), p["t"], .08)
            poser(cloche(784, .7), p["t"] + .62, .06, -.3)
            poser(cloche(988, .7), p["t"] + .74, .06, .3)
        elif g == "texte":
            for m in p["mots"]:
                poser(coup(82, .2, .7), m["a"], .06)
        elif g == "verdict":
            poser(souffle(.8, 350, 1900, .5), p["t"], .09)
            poser(coup(56, .5, .6), p["t"] + .5, .24)
            for i in range(len(p["puces"])):
                poser(tic(1500 + 200 * i, .06), p["t"] + .5 + i * .13, .11)
        elif g == "face":
            for t, _ in p["suite"]:
                poser(souffle(.7, 350, 1700, .5), t, .07)
                poser(coup(60, .4, .5), t + .5, .16)
        elif g == "question":
            for i in range(len(p["texte"])):
                poser(tic(2400 + 300 * rng.random(), .022), p["t"] + .5 + i * .055, .06)
            poser(cloche(1046, 1.0), p["t"] + .7 + len(p["texte"]) * .055, .07)
        if p.get("ratio"):
            poser(coup(50, .9, .5), p["ratio"]["t"] + .08, .32)
        precedent = p
    fin = np.clip((d["fin"] - np.arange(N) / SR) / .7, 0, 1)
    sf.write(sortie, np.tanh(fx * fin[:, None] * .9) * .9, SR)
