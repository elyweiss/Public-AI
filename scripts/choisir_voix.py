#!/usr/bin/env python3
"""Stage 2 : choisit la voix a cloner et prepare le script de Qwen3-TTS.

Qwen3-TTS clone une voix a partir d'un audio ET de sa transcription exacte.
Dans <projet>/inputs sur MEGA : voix_ref.wav (ou mp3, m4a...) et voix_ref.txt, meme nom.
En arabe, la voix est faite par Chatterbox, qui n'a pas besoin de la transcription.
Sans aucun audio dans inputs, la voix habituelle, deja transcrite, est utilisee.
Les journaux sont publics : ni texte ni transcription affiches.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

CHATTERBOX = "ResembleAI/chatterbox-multilingual"
AUDIO = {".wav", ".mp3", ".m4a", ".aac", ".ogg", ".opus", ".flac"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--brief", required=True)
    ap.add_argument("--inputs", required=True)
    ap.add_argument("--script", required=True, help="script a ecrire")
    ap.add_argument("--reference", required=True, help="extrait wav a ecrire")
    args = ap.parse_args()
    brief = json.loads(Path(args.brief).read_text(encoding="utf-8"))
    fichiers = [p for p in sorted(Path(args.inputs).rglob("*")) if p.is_file()]
    audios = [p for p in fichiers if p.suffix.lower() in AUDIO]
    textes = [p for p in fichiers if p.suffix.lower() == ".txt"]
    arabe = brief["langue"] in ("Arabic", "Auto")  # "Auto" : projets arabes crees avant Chatterbox
    if arabe:
        brief["langue"] = "Arabic"
        brief["qwen"]["modele"] = CHATTERBOX
    demande = Path(brief.pop("voix_ref", "")).stem.lower()

    if audios:
        nommes = [p for p in audios if p.stem.lower() == demande]
        if not nommes and len(audios) > 1:
            print("::error::plusieurs audios dans inputs : indiquer lequel avec voix_ref dans scenario.md")
            return 1
        audio = (nommes or audios)[0]
        meme_nom = [p for p in textes if p.stem.lower() == audio.stem.lower()]
        candidats = meme_nom or (textes if len(textes) == 1 else [])
        transcription = " ".join(candidats[0].read_text(encoding="utf-8-sig").split()) if candidats else ""
        if not transcription and not arabe:
            print(f"::error::transcription absente : ajouter {audio.stem}.txt dans inputs, avec les mots exacts de {audio.name}")
            return 1
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(audio), "-ar", "24000", "-ac", "1", args.reference], check=True)
        brief["qwen"]["transcription"] = transcription
        print(f"Voix clonee : {audio.name}")
    else:
        subprocess.run(["rclone", "copyto", f"mega:{brief['qwen']['extrait']}", args.reference], check=True)
        print("Aucun audio dans inputs : voix habituelle")
    Path(args.script).write_text(json.dumps(brief, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
