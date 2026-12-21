#!/usr/bin/env python3
"""Voix off clonée avec Qwen3-TTS, une piste par scène, puis complet.wav.

Entrées : le script extrait par prepare.py et l'extrait de référence
(chemin qwen.extrait du brief, récupéré depuis MEGA). La langue vient UNIQUEMENT du
champ "langue" du fichier de contenu.

Sorties, dans --sortie (qui est ensuite déposé sur MEGA tel quel) :
  01.wav, 02.wav ...   une piste par scène
(Si qwen.debut_s est renseigné, seule la fin de l'extrait, à partir de cette
seconde, sert au clonage ; la transcription doit correspondre à cette partie.)
  complet.wav          les scènes bout à bout, séparées par un court silence
  durees.json          début et durée de chaque scène, durée totale
  empreintes.json      empreinte de ce qui a produit chaque piste

Relancer ne refait que ce qui manque : une piste dont l'empreinte (modèle,
langue, extrait, transcription, texte de la scène) n'a pas changé est gardée.

La durée de la voix fixe la durée de la vidéo : le script échoue si elle
est inférieure à --duree-min secondes.

Les journaux d'un dépôt public sont lisibles par tous : aucun texte de scène
ni la transcription de l'extrait ne sont jamais affichés.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

TAUX = 24000  # fréquence de travail des pistes (celle de Qwen3-TTS 12 Hz)
MARQUEUR_A_REMPLACER = "A REMPLACER"


class ErreurVoix(Exception):
    pass


def sha256_fichier(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for bloc in iter(lambda: f.read(1 << 20), b""):
            h.update(bloc)
    return h.hexdigest()


def empreinte(modele: str, langue: str, ref_sha: str, transcription: str, texte: str) -> str:
    h = hashlib.sha256()
    for morceau in (modele, langue, ref_sha, transcription, texte):
        h.update(morceau.encode("utf-8"))
        h.update(b"\x00")
    return h.hexdigest()


def duree_wav(p: Path) -> float:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
        check=True, capture_output=True, text=True,
    )
    return float(r.stdout.strip())


class MoteurQwen:
    """Charge le modèle une fois et prépare l'empreinte vocale une fois."""

    def __init__(self, modele: str, ref_audio: Path, ref_texte: str, langue: str):
        import torch  # import tardif : le module reste importable sans torch
        from qwen_tts import Qwen3TTSModel

        cuda = torch.cuda.is_available()
        options = {"device_map": "cuda:0" if cuda else "cpu",
                   "dtype": torch.bfloat16 if cuda else torch.float32}
        print(f"Chargement du modèle {modele} sur {'GPU' if cuda else 'CPU'}")
        self.modele = Qwen3TTSModel.from_pretrained(modele, **options)
        langues = self.modele.get_supported_languages()
        if langues is not None and langue.lower() not in langues and langue.lower() != "auto":
            raise ErreurVoix(f"langue '{langue}' non prise en charge par le modèle ; possibles : {langues}")
        self.langue = langue
        self.invite = self.modele.create_voice_clone_prompt(
            ref_audio=str(ref_audio), ref_text=ref_texte, x_vector_only_mode=False
        )

    def dire(self, texte: str):
        wavs, sr = self.modele.generate_voice_clone(
            text=texte, language=self.langue, voice_clone_prompt=self.invite
        )
        return wavs[0], sr


def ecrire_wav(chemin: Path, audio, sr: int) -> None:
    """Écrit la piste en mono 16 bits à TAUX Hz (rééchantillonnage par sox)."""
    import numpy as np
    import soundfile as sf

    audio = np.asarray(audio, dtype=np.float32).reshape(-1)
    if audio.size == 0:
        raise ErreurVoix(f"{chemin.name} : le modèle a renvoyé une piste vide")
    with tempfile.TemporaryDirectory() as tmp:
        brut = Path(tmp) / "brut.wav"
        sf.write(brut, audio, sr, subtype="FLOAT")
        # Normalisation de crête légère et retrait des silences de bord.
        subprocess.run(
            ["sox", "-V1", str(brut), "-b", "16", "-c", "1", str(chemin), "rate", "-v", str(TAUX),
             "silence", "1", "0.05", "0.2%", "reverse", "silence", "1", "0.05", "0.2%", "reverse",
             "gain", "-n", "-1"],
            check=True,
        )


def assembler(pistes: list[Path], silence_s: float, sortie: Path) -> None:
    """Concatène les pistes avec ffmpeg. La liste utilise des chemins ABSOLUS :
    le démultiplexeur concat résout les chemins relatifs depuis le dossier de
    la liste, pas depuis le dossier courant."""
    with tempfile.TemporaryDirectory() as tmp:
        tmpd = Path(tmp).resolve()
        silence = tmpd / "silence.wav"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"anullsrc=r={TAUX}:cl=mono",
             "-t", f"{silence_s:.3f}", "-c:a", "pcm_s16le", str(silence)],
            check=True,
        )
        liste = tmpd / "liste.txt"
        lignes = []
        for i, p in enumerate(pistes):
            chemin = p.resolve()
            if not chemin.is_absolute():
                raise ErreurVoix("chemin non absolu dans la liste de concaténation")
            lignes.append(f"file '{chemin.as_posix()}'")
            if i < len(pistes) - 1:
                lignes.append(f"file '{silence.as_posix()}'")
        liste.write_text("\n".join(lignes) + "\n", encoding="utf-8")
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(liste),
             "-c:a", "pcm_s16le", "-ar", str(TAUX), "-ac", "1", str(sortie.resolve())],
            check=True,
        )


def produire(script: dict, ref_audio: Path, sortie: Path, duree_min: float, silence_s: float,
             fabrique_moteur=MoteurQwen) -> dict:
    qwen = script["qwen"]
    langue = script["langue"]  # seule source de la langue
    transcription = qwen["transcription"]
    if MARQUEUR_A_REMPLACER in transcription:
        raise ErreurVoix("qwen.transcription n'est pas renseignée dans le brief (marqueur 'A REMPLACER')")
    if not ref_audio.is_file() or ref_audio.stat().st_size == 0:
        raise ErreurVoix("extrait de référence introuvable ou vide")

    sortie.mkdir(parents=True, exist_ok=True)
    # qwen.debut_s : ne garder que la fin de l'extrait, à partir de cette
    # seconde. La transcription doit alors correspondre à la partie gardée.
    debut = float(qwen.get("debut_s", 0) or 0)
    if debut > 0:
        coupe = sortie.parent / "reference-coupee.wav"
        subprocess.run(["sox", "-V1", str(ref_audio), str(coupe), "trim", f"{debut:.3f}"], check=True)
        if duree_wav(coupe) < 3.0:
            raise ErreurVoix("qwen.debut_s laisse moins de 3 s d'extrait de référence")
        ref_audio = coupe
        print(f"Extrait de référence coupé à partir de {debut:.2f} s : {duree_wav(coupe):.2f} s gardées")
    ref_sha = sha256_fichier(ref_audio)
    anciennes = {}
    f_emp = sortie / "empreintes.json"
    if f_emp.is_file():
        try:
            anciennes = json.loads(f_emp.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            anciennes = {}

    nouvelles: dict[str, str] = {}
    moteur = None
    pistes: list[Path] = []
    for sc in script["scenes"]:
        num = sc["numero"]
        piste = sortie / f"{num}.wav"
        emp = empreinte(qwen["modele"], langue, ref_sha, transcription, sc["texte"])
        if piste.is_file() and anciennes.get(num) == emp:
            print(f"scène {num} : déjà produite, conservée")
        else:
            if moteur is None:
                moteur = fabrique_moteur(qwen["modele"], ref_audio, transcription, langue)
            t0 = time.time()
            audio, sr = moteur.dire(sc["texte"])
            ecrire_wav(piste, audio, sr)
            print(f"scène {num} : {duree_wav(piste):.2f} s de voix en {time.time() - t0:.0f} s")
        nouvelles[num] = emp
        pistes.append(piste)

    # Pistes d'une version précédente qui n'existent plus dans le script.
    gardees = {p.name for p in pistes}
    for vieux in sortie.glob("[0-9][0-9].wav"):
        if vieux.name not in gardees:
            vieux.unlink()

    complet = sortie / "complet.wav"
    assembler(pistes, silence_s, complet)

    scenes, debut = [], 0.0
    for i, p in enumerate(pistes):
        d = duree_wav(p)
        scenes.append({"numero": p.stem, "debut_s": round(debut, 4), "duree_s": round(d, 4)})
        debut += d + (silence_s if i < len(pistes) - 1 else 0.0)
    total = duree_wav(complet)
    durees = {"id": script["id"], "silence_entre_scenes_s": silence_s, "scenes": scenes, "total_s": round(total, 4)}
    (sortie / "durees.json").write_text(json.dumps(durees, indent=2), encoding="utf-8")
    f_emp.write_text(json.dumps(nouvelles, indent=2), encoding="utf-8")

    print(f"{script['id']} : voix off complète de {total:.2f} s ({script.get('mots', '?')} mots)")
    if total < duree_min:
        raise ErreurVoix(
            f"voix off de {total:.2f} s, en dessous du minimum de {duree_min:.0f} s : "
            "allonger le texte des scènes dans le brief"
        )
    return durees


def main() -> int:
    ap = argparse.ArgumentParser(description="Voix off clonée avec Qwen3-TTS")
    ap.add_argument("--script", required=True, help="script JSON produit par prepare.py extraire")
    ap.add_argument("--reference", required=True, help="extrait de référence (wav)")
    ap.add_argument("--sortie", required=True, help="dossier des pistes (miroir de medias/voix-off/<id>/)")
    ap.add_argument("--duree-min", type=float, default=60.0)
    ap.add_argument("--silence", type=float, default=0.35, help="silence entre deux scènes, en secondes")
    args = ap.parse_args()
    for outil in ("ffmpeg", "ffprobe", "sox"):
        if shutil.which(outil) is None:
            print(f"::error::{outil} est introuvable (sox est requis par Qwen3-TTS)", file=sys.stderr)
            return 2
    try:
        script = json.loads(Path(args.script).read_text(encoding="utf-8"))
        produire(script, Path(args.reference), Path(args.sortie), args.duree_min, args.silence)
    except ErreurVoix as e:
        print(f"::error::{e}", file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
