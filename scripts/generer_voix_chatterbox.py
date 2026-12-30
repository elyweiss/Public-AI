#!/usr/bin/env python3
"""Stage 2, voix en arabe : Chatterbox Multilingual (Resemble AI, licence MIT).

Qwen3-TTS ne prend pas l'arabe en charge : une phrase peut ne jamais finir. Le francais et
l'anglais restent sur Qwen3-TTS. Memes options et memes fichiers que generate_audio_qwen.py,
dont l'assemblage, le minutage des mots et les empreintes sont repris tels quels.
Chatterbox clone la voix sans transcription. Les journaux sont publics : aucun texte affiche.
"""
import argparse
import json
import sys
from pathlib import Path

from generate_audio_qwen import ErreurVoix, produire

LANGUES = {"Arabic": "ar"}
ESSAIS = 3


def duree_max(texte):
    """Bien plus que le debit normal (environ 12 lettres par seconde) : au-dela, la phrase a deraille."""
    return 3 + len(texte) / 5


class MoteurChatterbox:
    def __init__(self, modele, ref_audio, _transcription, langue):
        import torch
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS

        if langue not in LANGUES:
            raise ErreurVoix(f"langue '{langue}' non prevue avec Chatterbox")
        self.langue = LANGUES[langue]
        appareil = "cuda" if torch.cuda.is_available() else "cpu"
        print(f"Chargement du modele {modele} sur {appareil}")
        self.modele = ChatterboxMultilingualTTS.from_pretrained(device=appareil)
        self.modele.prepare_conditionals(str(ref_audio))

    def dire(self, texte):
        limite = duree_max(texte)
        for essai in range(1, ESSAIS + 1):
            audio = self.modele.generate(texte, language_id=self.langue).squeeze(0).numpy()
            duree = len(audio) / self.modele.sr
            if 0.4 < duree <= limite:
                return audio, self.modele.sr
            print(f"  phrase de {duree:.1f} s, attendu {limite:.1f} s au plus : essai {essai} sur {ESSAIS}")
        raise ErreurVoix("une phrase n'a pas pu etre dite correctement : la raccourcir, ou changer l'audio a cloner")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", required=True)
    ap.add_argument("--reference", required=True)
    ap.add_argument("--sortie", required=True)
    ap.add_argument("--duree-min", type=float, default=0)
    ap.add_argument("--silence", type=float, default=0.35)
    args = ap.parse_args()
    try:
        script = json.loads(Path(args.script).read_text(encoding="utf-8"))
        produire(script, Path(args.reference), Path(args.sortie), args.duree_min, args.silence, MoteurChatterbox)
    except ErreurVoix as e:
        print(f"::error::{e}", file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
