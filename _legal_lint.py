#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""_legal_lint.py : refuse la mise en ligne tant qu'une page légale contient un trou ou une référence périmée.
Usage : python3 _legal_lint.py   (code de sortie 1 si un problème est trouvé)"""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent
PAGES = ["mentions-legales.html", "confidentialite.html", "cgv.html", "cookies.html",
         "remboursement.html", "retractation.html", "credits.html"]
BAD = [
    (r"\[À (?:COMPLÉTER|CONFIRMER)[^\]]*\]", "repère à remplir"),
    (r"medicys", "MEDICYS est déréférencé par la CECMC depuis le 15/02/2021"),
    (r"ec\.europa\.eu/consumers/odr", "la plateforme européenne RLL/ODR est fermée depuis le 20/07/2025"),
    (r"L217-1", "L217-1 concerne les biens ; contenus numériques : L224-25-12 et suivants"),
    (r"api\.dicebear\.com", "service tiers (adresse IP) : à héberger localement"),
    (r"—", "tiret cadratin interdit sur le site"),
]
bad = 0
for p in PAGES:
    t = (ROOT / p).read_text(encoding="utf-8")
    for rx, why in BAD:
        for m in re.finditer(rx, t, re.I):
            bad += 1
            print("  %-24s %s : %s" % (p, why, m.group(0)[:70]))
            break
print("OK, rien à signaler." if not bad else "\n%d problème(s). Mise en ligne bloquée." % bad)
sys.exit(1 if bad else 0)
