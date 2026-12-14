#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
_gen_legal.py : génère les pages légales de koreanstories.fr.

Pourquoi un générateur : les coordonnées, le médiateur et la date reviennent dans
plusieurs pages. Les écrire à la main, c'est les voir se contredire un jour.
On change UNE valeur dans le fichier de configuration privé, on régénère, tout suit.

Configuration PRIVÉE (hors du dépôt, jamais publiée) :
  ../Korean Stories Fichier/03-Site et application/Refonte/legal-config.json   (ou --config chemin)

Pages produites :
  mentions-legales.html, confidentialite.html, cgv.html (CGU + CGV),
  cookies.html, remboursement.html, retractation.html, credits.html

Garde-fou : tant qu'un repère [À COMPLÉTER ...] ou [À CONFIRMER ...] reste dans une page,
_legal_lint.py refuse la mise en ligne. Les repères apparaissent quand :
  - afficher_nom_civil est false (le nom civil n'est écrit nulle part dans le dépôt),
  - le médiateur de la consommation n'est pas renseigné.

Usage :  python3 _gen_legal.py            (régénère les 7 pages)
         python3 _gen_legal.py --check    (affiche ce qui manque, n'écrit rien)
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent
DEFAULT_CONFIG = ROOT.parent / "Korean Stories Fichier" / "03-Site et application" / "Refonte" / "legal-config.json"


def load_config():
    path = DEFAULT_CONFIG
    if "--config" in sys.argv:
        path = pathlib.Path(sys.argv[sys.argv.index("--config") + 1])
    if not path.exists():
        sys.exit("Configuration introuvable : %s" % path)
    return json.loads(path.read_text(encoding="utf-8"))


CFG = load_config()
ED = CFG["editeur"]
HB = CFG["hebergeur"]


def marker(kind, label):
    return '<span class="placeholder-inline">[%s : %s]</span>' % (kind, label)


def nom_civil():
    if CFG.get("afficher_nom_civil") and ED.get("nom_civil"):
        return ED["nom_civil"]
    return marker("À CONFIRMER", "nom et prénom de l'entrepreneure individuelle")


def mediateur_bloc():
    m = CFG.get("mediateur")
    if not m:
        return marker("À COMPLÉTER", "médiateur de la consommation référencé par la CECMC")
    return ('<strong>%s</strong>, %s, <a href="%s" target="_blank" rel="noopener">%s</a>'
            % (m["nom"], m["adresse"], m["site"], m["site"].replace("https://", "")))


V = {
    "nom": nom_civil(),
    "nom_commercial": ED["nom_commercial"],
    "statut": ED["statut"],
    "siret": ED["siret"],
    "adresse": ED["adresse"],
    "email": ED["email"],
    "telephone": ED["telephone"],
    "tva": ED["tva"],
    "date_maj": CFG["date_maj"],
    "mediateur": mediateur_bloc(),
    "heb_nom": HB["nom"],
    "heb_adresse": HB["adresse"],
    "heb_tel": HB["telephone"],
    "heb_site": HB["site"],
    "firebase_region": CFG.get("firebase_region", ""),
    "essai": str(CFG.get("essai_gratuit_jours", 7)),
}


def fill(text):
    return re.sub(r"\{\{(\w+)\}\}", lambda m: V[m.group(1)], text)


# ─────────────────────────────────────────────────────────────────────────────
# Gabarit commun. Quand la refonte aura son nouveau socle de design, seul ce
# gabarit change : les textes restent, on régénère.
# ─────────────────────────────────────────────────────────────────────────────
HEAD = """<!DOCTYPE html>
<html lang="fr" data-theme="light">
<head>
<script>try{if(localStorage.getItem('ks_theme')==='dark')document.documentElement.setAttribute('data-theme','dark')}catch(e){}</script>
<script src="gate.js"></script>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>%(title)s · Korean Stories</title>
<link rel="canonical" href="https://koreanstories.fr/%(file)s"/>
  <meta name="description" content="%(desc)s">
  <meta name="robots" content="%(robots)s">
  <meta property="og:title" content="%(title)s : Korean Stories">
  <meta property="og:type" content="website">
  <meta property="og:url" content="https://koreanstories.fr/%(file)s">
  <link rel="stylesheet" href="design.css">
  <style>
    body{font-family:'Segoe UI',system-ui,sans-serif;margin:0;background:var(--bg);color:var(--tx)}
    h1{color:var(--t);margin:0 0 .4rem;font-family:'Playfair Display',serif;font-size:1.6rem}
    [data-theme="dark"] h1{color:#EDF2FA}
    h2{margin:1.6rem 0 .3rem;font-size:.98rem;font-weight:700;color:var(--tx)}
    h3{margin:.9rem 0 .2rem;font-size:.9rem;font-weight:700;color:var(--tx)}
    .lead{color:var(--tx-muted);font-size:.9rem;margin:.4rem 0 1.2rem;line-height:1.55}
    .card{background:var(--surf);border:1px solid var(--bd);border-radius:14px;padding:1.1rem 1.3rem;margin:.7rem 0;font-size:.92rem;line-height:1.6}
    .card strong{color:var(--tx)}
    .card a,.lnk-row a,.toc a:hover,.box a{color:var(--gold-text);font-weight:600}
    .card ul,.card ol{margin:.4rem 0;padding-left:1.2rem}
    .card li{padding:.15rem 0}
    .toc{background:var(--surf);border:1px solid var(--bd);border-radius:12px;padding:.7rem 1rem;margin:.8rem 0;font-size:.88rem}
    .toc a{display:block;padding:.35rem 0;color:var(--tx);text-decoration:none;border-bottom:1px solid rgba(0,0,0,.06)}
    .toc a:last-child{border-bottom:none}
    .toc a::before{content:'→ ';color:var(--gold-text);font-weight:700}
    .updated{color:var(--tx-muted);font-size:.8rem;font-style:italic;margin:.5rem 0 1rem}
    .placeholder-inline{background:rgba(245,158,11,.18);border-radius:4px;padding:0 .3rem;font-weight:700}
    .tblw{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:.6rem 0}
    .tbl{border-collapse:collapse;width:100%%;min-width:600px;font-size:.84rem;line-height:1.5}
    .tbl th,.tbl td{border:1px solid var(--bd);padding:.5rem .6rem;text-align:left;vertical-align:top}
    .tbl th{background:var(--surf);font-weight:700}
    .box{border:2px solid var(--gold-text);border-radius:12px;padding:.9rem 1.1rem;margin:.8rem 0;background:var(--surf);font-size:.9rem;line-height:1.6}
    .lnk-row{display:flex;flex-wrap:wrap;gap:.4rem 1.1rem;justify-content:center;margin:1.8rem 0 .6rem;font-size:.85rem}
    .lnk-row a{text-decoration:none}
    .fld{display:block;margin:.8rem 0}
    .fld>span{display:block;font-weight:600;font-size:.88rem;margin-bottom:.25rem}
    .fld input,.fld select,.fld textarea{width:100%%;box-sizing:border-box;padding:.65rem .75rem;border:1.5px solid var(--bd);border-radius:10px;background:var(--bg);color:var(--tx);font:inherit}
    .fld input:focus-visible,.fld select:focus-visible,.fld textarea:focus-visible,.btn-p:focus-visible,.card a:focus-visible,.lnk-row a:focus-visible,.toc a:focus-visible{outline:3px solid var(--gold-text);outline-offset:2px}
    .btn-p{background:var(--gold-text);color:#fff;border:0;border-radius:12px;padding:.8rem 1.4rem;font:inherit;font-weight:700;cursor:pointer}
    .hp{position:absolute;left:-9999px;height:0;overflow:hidden}
    .ok{border-left:4px solid #126A32;padding:.6rem .9rem;background:var(--surf);border-radius:0 10px 10px 0}
    .ko{border-left:4px solid #B91010;padding:.6rem .9rem;background:var(--surf);border-radius:0 10px 10px 0}
    .skip{position:absolute;left:-9999px}.skip:focus{left:8px;top:8px;background:#fff;color:#000;padding:.5rem .8rem;z-index:99999;border-radius:8px}
  </style>
<style>.bnav{padding-left:2px;padding-right:2px}.bni{padding:6px 4px;min-width:0}.bni span{font-size:8px;letter-spacing:.02em}</style>
<link rel="icon" type="image/png" href="Logo/Logo - KoreanStories_logo_4x4_bleu.png"/>
<link rel="apple-touch-icon" href="Logo/Logo - KoreanStories_logo_4x4_bleu.png"/>
</head>
<body>
<a class="skip" href="#contenu">Aller au contenu</a>
<nav class="bar"><button type="button" class="back-btn" aria-label="Retour" onclick="history.back()">←</button><span class="bar-title">%(title)s</span><button type="button" onclick="toggleTheme()" class="theme-btn" aria-label="Changer de thème"><svg aria-hidden="true" viewBox="0 0 24 24" style="width:16px;height:16px;display:inline-block;vertical-align:middle;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg></button></nav>
<div class="shell"><main class="main" id="contenu"><div style="padding:1rem">
"""

LINKS = """
  <nav class="lnk-row" aria-label="Documents légaux">
    <a href="mentions-legales.html">Mentions légales</a>
    <a href="cgv.html">CGU et CGV</a>
    <a href="confidentialite.html">Confidentialité</a>
    <a href="cookies.html">Cookies</a>
    <a href="remboursement.html">Remboursement et rétractation</a>
    <a href="credits.html">Crédits et licences</a>
    <a href="index.html">Accueil</a>
  </nav>
"""

TAIL = """
</div></main></div>
<script src="ks.js"></script>
<script>try{const t=localStorage.getItem('ks_theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}</script>
  <script src="ks-menu.js" defer></script>
%(extra)s</body></html>
"""


def page(file, title, desc, body, robots="index,follow", extra=""):
    html = (HEAD % dict(file=file, title=title, desc=desc, robots=robots)
            + fill(body) + LINKS + (TAIL % dict(extra=extra)))
    (ROOT / file).write_text(html, encoding="utf-8")
    left = len(re.findall(r"\[À (?:COMPLÉTER|CONFIRMER)", html))
    print("  %-22s %s%s" % (file, "ok", "  (%d repère(s) à remplir)" % left if left else ""))


# ═════════════════════════════════════════════════════════════════════════════
# MENTIONS LÉGALES
# ═════════════════════════════════════════════════════════════════════════════
MENTIONS = """
  <h1>Mentions légales</h1>
  <p class="lead">Informations sur l'éditeur et l'hébergeur de koreanstories.fr, conformément à l'article 6-III de la loi pour la confiance dans l'économie numérique (LCEN).</p>
  <p class="updated">Dernière mise à jour : {{date_maj}}</p>

  <nav class="toc" aria-label="Sommaire">
    <a href="#editeur">1. Éditeur du site</a>
    <a href="#hebergement">2. Hébergement</a>
    <a href="#propriete">3. Propriété intellectuelle et crédits</a>
    <a href="#donnees">4. Données personnelles et cookies</a>
    <a href="#signalement">5. Signaler un contenu</a>
    <a href="#responsabilite">6. Responsabilité</a>
    <a href="#droit">7. Droit applicable et médiation</a>
    <a href="#contact">8. Contact</a>
  </nav>

  <h2 id="editeur">1. Éditeur du site</h2>
  <div class="card">
    <p><strong>Site :</strong> Korean Stories, https://koreanstories.fr</p>
    <p><strong>Éditeur :</strong> {{nom}}, {{statut}}, exerçant sous le nom commercial « {{nom_commercial}} »</p>
    <p><strong>Adresse :</strong> {{adresse}}</p>
    <p><strong>Téléphone :</strong> {{telephone}}</p>
    <p><strong>E-mail :</strong> <a href="mailto:{{email}}">{{email}}</a></p>
    <p><strong>TVA :</strong> {{tva}}</p>
    <p><strong>Directeur de la publication :</strong> {{nom}}</p>
    <p style="font-size:.85rem;color:var(--tx-muted);margin-top:.6rem">Korean Stories est une plateforme d'apprentissage du coréen pour francophones. Le parcours d'apprentissage est gratuit. Des offres Premium payantes existent : voir les <a href="cgv.html">conditions générales</a>.</p>
  </div>

  <h2 id="hebergement">2. Hébergement</h2>
  <div class="card">
    <p><strong>Hébergeur du site :</strong> {{heb_nom}}</p>
    <p><strong>Adresse :</strong> {{heb_adresse}}</p>
    <p><strong>Téléphone :</strong> {{heb_tel}}</p>
    <p><strong>Site :</strong> <a href="{{heb_site}}" target="_blank" rel="noopener">{{heb_site}}</a></p>
    <p style="font-size:.85rem;color:var(--tx-muted);margin-top:.6rem">Les autres prestataires techniques (comptes, paiement, e-mails) sont décrits dans la <a href="confidentialite.html#destinataires">politique de confidentialité</a>.</p>
  </div>

  <h2 id="propriete">3. Propriété intellectuelle et crédits</h2>
  <div class="card">
    <p>Les textes des leçons, des exercices et des histoires, la structure du parcours et le code du site sont des créations de l'éditeur, protégés par le droit d'auteur. Toute reproduction ou réutilisation sans autorisation écrite est interdite, hors courte citation avec indication de la source.</p>
    <p>Le site utilise aussi des éléments de tiers (polices libres, photographies sous licence libre, données du dictionnaire krdict) et des illustrations produites avec l'aide d'outils d'intelligence artificielle générative. Les licences, les auteurs et ces mentions sont détaillés sur la page <a href="credits.html">Crédits et licences</a>.</p>
    <p>Korean Stories ne reproduit aucune parole de chanson protégée. Les marques citées appartiennent à leurs détenteurs et sont mentionnées à titre descriptif.</p>
  </div>

  <h2 id="donnees">4. Données personnelles et cookies</h2>
  <div class="card">
    <p>Le traitement de tes données est décrit dans la <a href="confidentialite.html">politique de confidentialité</a>. L'usage des cookies et du stockage local est décrit dans la <a href="cookies.html">politique cookies</a>, où tu peux aussi modifier ton choix à tout moment.</p>
  </div>

  <h2 id="signalement">5. Signaler un contenu</h2>
  <div class="card">
    <p>Pour signaler un contenu que tu estimes illicite ou une erreur, écris à <a href="mailto:{{email}}">{{email}}</a> en indiquant : la page concernée, ce qui pose problème et pourquoi, ainsi que ton nom et ton adresse e-mail (article 6-I-5 de la LCEN). Les erreurs pédagogiques sont corrigées dès qu'elles sont confirmées.</p>
  </div>

  <h2 id="responsabilite">6. Responsabilité</h2>
  <div class="card">
    <p>Les contenus sont relus avec soin, mais l'éditeur ne peut garantir l'absence totale d'erreur ou d'imprécision. L'éditeur ne peut être tenu responsable des dommages indirects résultant de l'usage du site, dans la limite de ce que permet la loi, et sans préjudice de tes droits de consommateur.</p>
  </div>

  <h2 id="droit">7. Droit applicable et médiation</h2>
  <div class="card">
    <p>Le site est soumis au <strong>droit français</strong>. En cas de difficulté, écris-nous d'abord : nous cherchons toujours une solution amiable.</p>
    <p>Conformément au Code de la consommation, tu peux recourir gratuitement à un médiateur de la consommation. Médiateur dont relève l'éditeur : {{mediateur}}.</p>
  </div>

  <h2 id="contact">8. Contact</h2>
  <div class="card">
    <p><strong>E-mail :</strong> <a href="mailto:{{email}}">{{email}}</a> (réponse habituelle sous 72 heures ouvrées)</p>
    <p><strong>Téléphone :</strong> {{telephone}}</p>
    <p><strong>Courrier :</strong> {{nom_commercial}}, {{adresse}}</p>
  </div>
"""

# ═════════════════════════════════════════════════════════════════════════════
# COOKIES ET STOCKAGE LOCAL
# ═════════════════════════════════════════════════════════════════════════════
COOKIES = """
  <h1>Cookies et stockage local</h1>
  <p class="lead">Ce que ton navigateur garde quand tu utilises Korean Stories, pourquoi, et comment changer d'avis.</p>
  <p class="updated">Dernière mise à jour : {{date_maj}}</p>

  <div class="box">
    <strong>L'essentiel.</strong> Korean Stories n'affiche aucune publicité, n'utilise aucun traceur publicitaire et n'intègre aucun réseau social. Une seule chose est facultative et désactivée par défaut : la <strong>mesure d'audience anonyme</strong>. Refuser est aussi simple qu'accepter.
  </div>

  <nav class="toc" aria-label="Sommaire">
    <a href="#necessaires">1. Ce qui est nécessaire</a>
    <a href="#audience">2. Ce qui demande ton accord</a>
    <a href="#choix">3. Changer ton choix</a>
    <a href="#tiers">4. Pages de nos prestataires</a>
  </nav>

  <h2 id="necessaires">1. Ce qui est nécessaire (aucun accord requis)</h2>
  <div class="card">
    <p>Ces éléments font fonctionner le service que tu demandes. Ils ne servent ni à te suivre ni à te profiler (article 82 de la loi Informatique et Libertés).</p>
    <div class="tblw" role="region" aria-label="Tableau des éléments nécessaires" tabindex="0">
    <table class="tbl">
      <thead><tr><th scope="col">Nom</th><th scope="col">À quoi ça sert</th><th scope="col">Durée</th></tr></thead>
      <tbody>
        <tr><td>Stockage local « ks_… » (environ 120 clés)</td><td>Ta progression, tes préférences (thème, voix, objectif du jour), tes favoris et notes. Sans cela, le site ne pourrait pas se souvenir de toi.</td><td>Jusqu'à ce que tu l'effaces (navigateur ou « Supprimer mon compte »)</td></tr>
        <tr><td>Connexion (Firebase Authentication)</td><td>Te garder connecté·e et synchroniser ta progression entre tes appareils, uniquement si tu as créé un compte.</td><td>Jusqu'à ta déconnexion</td></tr>
        <tr><td>ks_cookie_consent</td><td>Mémoriser ton choix sur cette page.</td><td>6 mois, puis le site te redemande</td></tr>
        <tr><td>Cache du site hors-ligne (service worker)</td><td>Faire fonctionner le site sans connexion et plus vite.</td><td>Jusqu'à la prochaine mise à jour du site</td></tr>
      </tbody>
    </table>
    </div>
  </div>

  <h2 id="audience">2. Ce qui demande ton accord : la mesure d'audience</h2>
  <div class="card">
    <p><strong>Cloudflare Web Analytics</strong> compte les pages vues pour que l'éditeur sache quelles leçons sont lues et lesquelles améliorer. Il n'utilise pas de cookie et ne crée pas de profil. <strong>Il n'est chargé que si tu l'acceptes.</strong> Sans ton accord, aucun script de mesure n'est chargé.</p>
    <p>Prestataire : Cloudflare, Inc. (États-Unis), certifié au Data Privacy Framework UE-États-Unis.</p>
  </div>

  <h2 id="choix">3. Changer ton choix</h2>
  <div class="card">
    <p>Tu peux modifier ou retirer ton accord à tout moment :</p>
    <p><button type="button" class="btn-p" id="ck-open">Gérer mes cookies</button></p>
    <p style="font-size:.85rem;color:var(--tx-muted)">Tu peux aussi effacer le stockage local depuis les réglages de ton navigateur. Cela supprime la progression enregistrée sur cet appareil (celle de ton compte reste dans ton espace).</p>
  </div>

  <h2 id="tiers">4. Pages hébergées par nos prestataires</h2>
  <div class="card">
    <p>Quand tu paies, tu quittes Korean Stories pour une page hébergée par <strong>Stripe</strong>, qui applique sa propre politique en matière de cookies. Korean Stories n'intègre aucun contenu Stripe, Google, Facebook, TikTok, Instagram ou YouTube dans ses pages : les liens vers ces services sont de simples liens, qui ne chargent rien tant que tu ne cliques pas.</p>
  </div>
"""
COOKIES_EXTRA = """<script>(function(){var b=document.getElementById('ck-open');if(!b)return;b.addEventListener('click',function(){if(window.KSCookieConsent&&KSCookieConsent.open)KSCookieConsent.open();});})();</script>
"""

# ═════════════════════════════════════════════════════════════════════════════
# CRÉDITS ET LICENCES
# ═════════════════════════════════════════════════════════════════════════════
CREDITS = """
  <h1>Crédits et licences</h1>
  <p class="lead">Ce qui n'a pas été créé de zéro, d'où ça vient et sous quelles conditions c'est utilisé.</p>
  <p class="updated">Dernière mise à jour : {{date_maj}}</p>

  <nav class="toc" aria-label="Sommaire">
    <a href="#polices">1. Polices de caractères</a>
    <a href="#images">2. Images et photographies</a>
    <a href="#ia">3. Illustrations générées avec l'IA</a>
    <a href="#voix">4. Voix de synthèse</a>
    <a href="#dico">5. Dictionnaire</a>
  </nav>

  <h2 id="polices">1. Polices de caractères</h2>
  <div class="card">
    <p>Toutes les polices sont hébergées sur le site (aucune requête vers un service tiers) et publiées sous <strong>SIL Open Font License 1.1</strong> (<a href="https://openfontlicense.org" target="_blank" rel="noopener">openfontlicense.org</a>), qui autorise l'usage commercial.</p>
    <ul>
      <li><strong>Inter</strong> (The Inter Project Authors)</li>
      <li><strong>Playfair Display</strong> (Claus Eggers Sørensen)</li>
      <li><strong>Noto Sans KR</strong> et <strong>Noto Serif KR</strong> (Google, Adobe)</li>
      <li><strong>Nanum Myeongjo</strong> (NAVER Corporation)</li>
      <li><strong>Spectral</strong> (Production Type)</li>
    </ul>
  </div>

  <h2 id="images">2. Images et photographies</h2>
  <div class="card">
    <p><strong>Wikimedia Commons.</strong> Les articles du blog illustrent des lieux et des objets avec des images de Wikimedia Commons, publiées sous licences Creative Commons ou dans le domaine public. Chaque image est créditée sous sa légende, avec un lien vers sa page d'origine qui indique l'auteur et la licence. Les images sont copiées sur ce site : elles ne sont pas chargées depuis les serveurs de Wikimedia.</p>
    <p><strong>Avatars.</strong> Les avatars du profil sont générés dans ton navigateur avec la bibliothèque DiceBear (licence MIT) et le style « Personas » de Draftbot (licence Creative Commons BY 4.0, <a href="https://www.dicebear.com/styles/personas/" rel="noopener">source</a>). Aucune donnée n'est envoyée à DiceBear.</p>
    <p><strong>unDraw.</strong> Les petites illustrations vectorielles des bannières de leçons viennent d'unDraw (licence libre, usage commercial autorisé, sans obligation de mention). Les fichiers sont copiés sur ce site.</p>
    <p><strong>Unsplash.</strong> Les photographies des pages « 한국 소식 » viennent d'Unsplash, sous licence Unsplash (usage libre, y compris commercial). Le photographe est cité sous chaque image.</p>
  </div>

  <h2 id="ia">3. Illustrations générées avec l'IA</h2>
  <div class="card">
    <p>Une partie des illustrations du site est produite avec l'aide d'outils d'intelligence artificielle générative, puis sélectionnée et relue par l'éditeur : les planches des histoires en BD (Mina, Joon et les autres personnages sont fictifs), les images qui accompagnent le vocabulaire et les illustrations des histoires-textes. Ces images représentent des scènes et des personnages imaginaires, jamais des personnes réelles. Le statut de droit d'auteur de telles images étant encore débattu, l'éditeur ne revendique sur elles que ce que la loi lui reconnaît.</p>
  </div>

  <h2 id="voix">4. Voix de synthèse</h2>
  <div class="card">
    <p>Les voix qui lisent le coréen sont des <strong>voix de synthèse</strong> (générées par ordinateur), pas des enregistrements de personnes. Elles sont produites avec des services de synthèse vocale neuronale. Elles servent à entendre la prononciation ; pour la précision d'un mot ou d'un son, consulte aussi des ressources de référence.</p>
  </div>

  <h2 id="dico">5. Dictionnaire</h2>
  <div class="card">
    <p>Le dictionnaire s'appuie en partie sur le <a href="https://krdict.korean.go.kr" target="_blank" rel="noopener" lang="ko">한국어기초사전</a> (Korean Learners' Dictionary) de l'<span lang="ko">국립국어원</span> (National Institute of Korean Language), publié sous licence <a href="https://creativecommons.org/licenses/by-sa/2.0/kr/" target="_blank" rel="noopener">Creative Commons Attribution-ShareAlike (CC BY-SA)</a>. Les traductions et explications en français sont rédigées par l'éditeur.</p>
  </div>
"""

# ═════════════════════════════════════════════════════════════════════════════
# POLITIQUE DE CONFIDENTIALITÉ
# ═════════════════════════════════════════════════════════════════════════════
CONFIDENTIALITE = """
  <h1>Politique de confidentialité</h1>
  <p class="lead">Quelles données Korean Stories garde sur toi, pourquoi, pendant combien de temps, et comment les récupérer ou les effacer.</p>
  <p class="updated">Dernière mise à jour : {{date_maj}}</p>

  <div class="box">
    <strong>En résumé.</strong> Tu peux apprendre sans partager grand-chose. Aucune publicité, aucune revente de données, aucun profilage. Les données que nous gardons servent à une seule chose : faire marcher ton compte et ton apprentissage. Tu peux tout télécharger et tout supprimer depuis tes réglages.
  </div>

  <nav class="toc" aria-label="Sommaire">
    <a href="#responsable">1. Qui est responsable</a>
    <a href="#donnees">2. Les données, leur finalité, leur durée</a>
    <a href="#jamais">3. Ce que nous ne faisons pas</a>
    <a href="#destinataires">4. Qui reçoit tes données</a>
    <a href="#transferts">5. Transferts hors de l'Union européenne</a>
    <a href="#mineurs">6. Moins de 15 ans</a>
    <a href="#droits">7. Tes droits</a>
    <a href="#securite">8. Sécurité</a>
    <a href="#cookies">9. Cookies et stockage local</a>
  </nav>

  <h2 id="responsable">1. Qui est responsable</h2>
  <div class="card">
    <p>Le responsable du traitement est {{nom_commercial}} (entreprise individuelle), {{adresse}}. Contact pour toute question sur tes données : <a href="mailto:{{email}}">{{email}}</a>. Aucun délégué à la protection des données n'est requis pour une structure de cette taille.</p>
  </div>

  <h2 id="donnees">2. Les données, leur finalité, leur durée</h2>
  <div class="card">
    <div class="tblw" role="region" aria-label="Tableau des données personnelles" tabindex="0">
    <table class="tbl">
      <thead><tr><th scope="col">Donnée</th><th scope="col">Pourquoi</th><th scope="col">Base légale</th><th scope="col">Durée</th></tr></thead>
      <tbody>
        <tr><td><strong>Compte</strong> : e-mail, mot de passe (jamais lisible par l'éditeur), prénom ou pseudo</td><td>Créer et sécuriser ton compte</td><td>Contrat (art. 6.1.b RGPD)</td><td>Jusqu'à la suppression du compte, ou après 24 mois sans connexion</td></tr>
        <tr><td><strong>Progression et préférences</strong> : leçons faites, XP, série, favoris, notes, thème, voix, objectif</td><td>Reprendre là où tu t'étais arrêté·e, sur tous tes appareils</td><td>Contrat</td><td>Comme le compte. Sans compte, ces données restent uniquement sur ton appareil</td></tr>
        <tr><td><strong>Classement public</strong> (facultatif) : prénom (premier mot seulement), XP, série, avatar</td><td>T'afficher dans le classement</td><td>Consentement (6.1.a), retirable à tout moment</td><td>Jusqu'à ce que tu quittes le classement (suppression immédiate)</td></tr>
        <tr><td><strong>Avis</strong> (facultatif) : prénom, note, commentaire, date, choix de publication</td><td>Publier ton avis, améliorer le site</td><td>Consentement</td><td>Jusqu'à ce que tu le supprimes, ou avec ton compte</td></tr>
        <tr><td><strong>Newsletter</strong> (facultatif) : e-mail, prénom si connu</td><td>T'envoyer la lettre</td><td>Consentement</td><td>Jusqu'à ta désinscription. Ensuite l'adresse reste marquée « désinscrite » pour ne plus te solliciter (intérêt légitime)</td></tr>
        <tr><td><strong>Achat Premium</strong> : e-mail, offre, date, montant, identifiant Stripe, clé de licence, statut</td><td>Te livrer l'accès, te facturer, gérer ton abonnement</td><td>Contrat ; obligation légale (comptabilité)</td><td>10 ans pour les pièces comptables ; clé et statut le temps de l'accès</td></tr>
        <tr><td><strong>Demande d'itinéraire de voyage</strong> : prénom, e-mail, dates, voyageurs, budget, envies et ce que tu écris (n'indique que l'utile)</td><td>Répondre à ta demande et préparer l'itinéraire</td><td>Mesures précontractuelles puis contrat (art. 6.1.b RGPD)</td><td>3 ans maximum après le dernier échange ; pièces comptables 10 ans</td></tr>
        <tr><td><strong>Demande de rétractation ou message</strong> : nom, e-mail, contenu</td><td>Traiter ta demande, te répondre</td><td>Contrat ; obligation légale ; intérêt légitime</td><td>Le temps du traitement puis 3 ans maximum</td></tr>
        <tr><td><strong>Données techniques</strong> : adresse IP, date, page demandée</td><td>Servir le site et le protéger</td><td>Intérêt légitime</td><td>Selon l'hébergeur et nos prestataires (journaux courts). L'éditeur n'y a pas accès</td></tr>
        <tr><td><strong>Mesure d'audience</strong> (facultative) : pages vues, pays, navigateur, et passage aux étapes des leçons (compteurs sans identifiant), sans cookie</td><td>Savoir quelles pages améliorer</td><td>Consentement</td><td>Selon Cloudflare ; rien n'est collecté sans ton accord</td></tr>
      </tbody>
    </table>
    </div>
    <p style="font-size:.85rem;color:var(--tx-muted)">Nous ne collectons ni ta date de naissance, ni ta localisation, ni ton numéro de téléphone, ni aucune donnée sensible.</p>
  </div>

  <h2 id="jamais">3. Ce que nous ne faisons pas</h2>
  <div class="card">
    <ul>
      <li>Pas de publicité et pas de revente ou de cession de tes données.</li>
      <li>Pas de profilage ni de décision automatisée te concernant.</li>
      <li>Pas de traceur publicitaire, pas de pixel, pas de réseau social embarqué.</li>
      <li>Pas de police de caractères, d'image ou d'avatar chargés depuis un service tiers : tout est hébergé sur le site, pour que ton adresse IP ne parte pas ailleurs à ton insu.</li>
    </ul>
  </div>

  <h2 id="destinataires">4. Qui reçoit tes données</h2>
  <div class="card">
    <p>Seuls les prestataires techniques ci-dessous traitent des données pour notre compte (sous-traitants). Ils n'ont pas le droit de les utiliser pour eux-mêmes.</p>
    <div class="tblw" role="region" aria-label="Tableau des prestataires" tabindex="0">
    <table class="tbl">
      <thead><tr><th scope="col">Prestataire</th><th scope="col">Rôle</th><th scope="col">Où</th></tr></thead>
      <tbody>
        <tr><td>GitHub, Inc.</td><td>Hébergement des pages du site</td><td>États-Unis</td></tr>
        <tr><td>Google (Firebase : authentification et base de données)</td><td>Comptes, synchronisation, classement, avis</td><td>Données stockées dans la région {{firebase_region}} ; société américaine</td></tr>
        <tr><td>Cloudflare, Inc.</td><td>Traitement des licences Premium, de la newsletter, des demandes d'itinéraire et de rétractation ; mesure d'audience si tu l'acceptes</td><td>États-Unis</td></tr>
        <tr><td>Stripe Payments Europe, Ltd. (Irlande) et Stripe, LLC</td><td>Paiement. L'éditeur ne voit jamais ton numéro de carte</td><td>Irlande, États-Unis</td></tr>
        <tr><td>Resend</td><td>Envoi des e-mails (licence, accusés de réception, newsletter)</td><td>États-Unis</td></tr>
      </tbody>
    </table>
    </div>
  </div>

  <h2 id="transferts">5. Transferts hors de l'Union européenne</h2>
  <div class="card">
    <p>Certains prestataires sont américains. Le transfert est encadré par le <strong>Data Privacy Framework UE-États-Unis</strong> (décision d'adéquation de la Commission européenne) : à la date du {{date_maj}}, la liste officielle des participants indique <strong>GitHub, Google LLC, Cloudflare et Stripe</strong> comme certifiés (statut « actif »), et <strong>Resend</strong> comme certifié avec le statut « actif, recertification en cours ». Pour Google (Firebase), des clauses contractuelles types de la Commission européenne figurent en outre dans ses conditions de traitement des données. Liste officielle : <a href="https://www.dataprivacyframework.gov/list" target="_blank" rel="noopener">dataprivacyframework.gov</a>.</p>
  </div>

  <h2 id="mineurs">6. Moins de 15 ans</h2>
  <div class="card">
    <p>En France, un mineur de moins de 15 ans ne peut pas donner seul son consentement pour des services en ligne (article 45 de la loi Informatique et Libertés). À l'inscription, nous te demandons si tu as 15 ans ou plus, sans te demander ta date de naissance.</p>
    <ul>
      <li>Si tu as <strong>15 ans ou plus</strong> : tu peux créer ton compte.</li>
      <li>Si tu as <strong>moins de 15 ans</strong> : nous demandons l'adresse e-mail d'un parent ou responsable légal, qui reçoit un message pour donner son accord. Tant que l'accord n'est pas donné, les fonctions publiques (classement, avis, newsletter) restent désactivées.</li>
      <li>L'<strong>achat du Premium</strong> est réservé aux personnes majeures, ou aux mineurs avec l'accord de leurs parents.</li>
    </ul>
    <p>Naviguer et apprendre sur le site sans créer de compte reste possible à tout âge.</p>
  </div>

  <h2 id="droits">7. Tes droits</h2>
  <div class="card">
    <p>Tu peux demander l'<strong>accès</strong>, la <strong>rectification</strong>, l'<strong>effacement</strong>, la <strong>limitation</strong>, la <strong>portabilité</strong> de tes données, t'<strong>opposer</strong> à un traitement ou <strong>retirer ton consentement</strong>, et définir des directives sur le sort de tes données après ton décès.</p>
    <ul>
      <li><strong>Télécharger mes données</strong> et <strong>Supprimer mon compte</strong> : dans <a href="reglages.html">Réglages</a>, en quelques clics, sans devoir nous écrire.</li>
      <li>Autre demande : <a href="mailto:{{email}}">{{email}}</a>. Réponse sous un mois.</li>
      <li>La suppression du compte efface ton profil, ta progression synchronisée, ta ligne de classement et tes avis, et te désinscrit de la newsletter. Nous conservons seulement ce que la loi impose (pièces comptables d'un achat, pendant 10 ans).</li>
    </ul>
    <p>Si tu estimes que tes droits ne sont pas respectés, tu peux saisir la CNIL : Commission Nationale de l'Informatique et des Libertés, 3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07, <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener">cnil.fr/fr/plaintes</a>.</p>
  </div>

  <h2 id="securite">8. Sécurité</h2>
  <div class="card">
    <p>Le site est servi en HTTPS. Les mots de passe sont gérés par Firebase Authentication et ne sont jamais visibles par l'éditeur. L'accès aux bases de données est restreint par des règles de sécurité. Les clés secrètes de paiement et d'e-mail ne figurent jamais dans le code du site. En cas de violation de données présentant un risque pour toi, nous en informons la CNIL et les personnes concernées dans les délais légaux.</p>
  </div>

  <h2 id="cookies">9. Cookies et stockage local</h2>
  <div class="card">
    <p>Voir la page <a href="cookies.html">Cookies et stockage local</a>.</p>
  </div>
"""

# ═════════════════════════════════════════════════════════════════════════════
# CONDITIONS GÉNÉRALES D'UTILISATION ET DE VENTE
# ═════════════════════════════════════════════════════════════════════════════
CGV = """
  <h1>Conditions générales d'utilisation et de vente</h1>
  <p class="lead">La partie A explique comment utiliser Korean Stories (gratuit). La partie B concerne l'achat du Premium. Si un point n'est pas clair, écris-nous.</p>
  <p class="updated">Dernière mise à jour : {{date_maj}}</p>

  <nav class="toc" aria-label="Sommaire">
    <a href="#a1">A. Utiliser Korean Stories</a>
    <a href="#b1">B. Acheter le Premium</a>
    <a href="#c1">C. Itinéraire de voyage</a>
    <a href="#b9">Garantie légale de conformité</a>
    <a href="#b11">Médiation et litiges</a>
  </nav>

  <h2 id="a1">A. Utiliser Korean Stories (CGU)</h2>

  <h3>A1. L'éditeur</h3>
  <div class="card"><p>{{nom_commercial}}, entreprise individuelle, {{adresse}}, téléphone {{telephone}}, <a href="mailto:{{email}}">{{email}}</a>. Identité complète : <a href="mentions-legales.html#editeur">mentions légales</a>.</p></div>

  <h3>A2. Le service gratuit</h3>
  <div class="card"><p>Le parcours d'apprentissage, les histoires, les exercices, les jeux et les outils sont gratuits, sans carte bancaire. L'éditeur n'a pas l'intention d'en restreindre l'accès. Le Premium ajoute du confort, il ne conditionne pas l'accès au contenu d'apprentissage.</p></div>

  <h3>A3. Le compte</h3>
  <div class="card">
    <p>Créer un compte permet de sauvegarder ta progression et de la retrouver sur tous tes appareils. Pour cela : avoir <strong>15 ans ou plus</strong>, ou l'accord d'un parent ou responsable légal (voir <a href="confidentialite.html#mineurs">politique de confidentialité, §6</a>) ; donner des informations exactes ; garder ton mot de passe confidentiel ; avoir un seul compte.</p>
    <p>Tu peux supprimer ton compte à tout moment dans <a href="reglages.html">Réglages</a>. L'éditeur peut suspendre un compte utilisé de façon frauduleuse ou abusive, après t'en avoir informé·e.</p>
  </div>

  <h3>A4. Règles d'usage</h3>
  <div class="card"><p>Tu t'engages à ne pas contourner les limites du service, à ne pas copier, revendre ou redistribuer les contenus (voir §A8) et à rester respectueux·se dans ce que tu publies (pseudo, avis) : pas de contenu illicite, haineux, ni de données personnelles d'autrui.</p></div>

  <h3>A5. Ce que tu publies (pseudo, avis)</h3>
  <div class="card"><p>Tu restes auteur·e de ce que tu écris. Tu autorises l'éditeur à l'afficher sur le site tant que tu le laisses publié. Tu peux le retirer à tout moment. L'éditeur peut retirer un avis contraire à la loi ou aux règles d'usage, mais <strong>ne retire jamais un avis uniquement parce qu'il est négatif</strong>.</p></div>

  <h3>A6. Disponibilité</h3>
  <div class="card"><p>L'éditeur fait au mieux pour que le site soit accessible en permanence, sans pouvoir le garantir (maintenance, incident, dépendance à des prestataires). Une partie du contenu fonctionne hors-ligne.</p></div>

  <h3>A7. Exactitude et responsabilité</h3>
  <div class="card"><p>Les contenus sont relus avec soin, sans garantie d'absence totale d'erreur. Aucun résultat d'apprentissage n'est garanti : il dépend de ton rythme et de ta pratique. L'éditeur n'est pas responsable des dommages indirects, dans la limite permise par la loi et sans préjudice de tes droits de consommateur.</p></div>

  <h3>A8. Propriété intellectuelle</h3>
  <div class="card"><p>Voir les <a href="mentions-legales.html#propriete">mentions légales, §3</a> et la page <a href="credits.html">Crédits et licences</a>. L'accès au site te donne un droit d'usage personnel, non exclusif, sans transfert de propriété.</p></div>

  <h3>A9. Données personnelles</h3>
  <div class="card"><p>Voir la <a href="confidentialite.html">politique de confidentialité</a>.</p></div>

  <h2 id="b1">B. Acheter le Premium (CGV)</h2>

  <h3>B1. Ce que contient chaque offre</h3>
  <div class="card">
    <p>Les deux offres donnent accès aux mêmes avantages :</p>
    <ul>
      <li>vies illimitées (sans Premium : 25 vies, dont une revient toutes les 30 minutes) ;</li>
      <li>les Livrets A1 et A2 au format PDF ;</li>
      <li>les 30 fiches PDF de révision ;</li>
      <li>le certificat de progression personnalisé ;</li>
      <li>l'accès anticipé aux nouvelles histoires, leçons et fonctionnalités ;</li>
      <li>le badge de soutien et l'album doré.</li>
    </ul>
    <p>Fonctionnement : un navigateur récent suffit ; une partie du contenu fonctionne hors-ligne ; aucune installation. Le Premium s'active avec une clé de licence reçue par e-mail.</p>
    <p><strong>Essai gratuit.</strong> L'offre mensuelle commence par {{essai}} jours d'essai gratuit. Aucun paiement n'est demandé pendant l'essai. À la fin de l'essai, l'abonnement ne se poursuit que si tu as ajouté un moyen de paiement ; sinon il s'arrête.</p>
  </div>

  <h3>B2. Prix</h3>
  <div class="card">
    <div class="tblw" role="region" aria-label="Tableau des prix" tabindex="0">
    <table class="tbl">
      <thead><tr><th scope="col">Offre</th><th scope="col">Prix</th><th scope="col">Paiement</th></tr></thead>
      <tbody>
        <tr><td>Premium mensuel</td><td>5 € par mois</td><td>Chaque mois, reconduction tacite, résiliable à tout moment</td></tr>
        <tr><td>Premium à vie</td><td>79 €</td><td>Une seule fois, sans reconduction</td></tr>
      </tbody>
    </table>
    </div>
    <p>Prix en euros. {{tva}} : le prix affiché est le prix à payer, <strong>sans frais supplémentaire</strong>. Le prix applicable est celui affiché au moment de la commande. Une évolution de prix ne s'applique jamais à un abonnement en cours sans t'en informer au préalable et te laisser résilier.</p>
  </div>

  <h3>B3. Commander</h3>
  <div class="card">
    <ol>
      <li>Tu choisis une offre sur la <a href="premium.html">page Premium</a>.</li>
      <li>Tu coches deux cases, qui ne sont jamais pré-cochées : l'acceptation des présentes conditions, et la demande d'accès immédiat avec la reconnaissance que tu perds ton droit de rétractation une fois le service pleinement exécuté (voir §B7).</li>
      <li>Tu es redirigé·e vers la page de paiement sécurisée de Stripe, où le bouton de validation indique clairement que ta commande t'oblige à payer.</li>
      <li>Tu reçois un e-mail de confirmation, qui reprend l'offre, le prix, ces conditions et ta demande d'accès immédiat, avec ta clé de licence.</li>
      <li>Tu actives le Premium dans Réglages, rubrique Premium.</li>
    </ol>
  </div>

  <h3>B4. Paiement</h3>
  <div class="card"><p>Le paiement est traité par <strong>Stripe</strong> (carte bancaire, Link). L'éditeur n'a jamais accès à ton numéro de carte. Une authentification forte (3D Secure) peut t'être demandée par ta banque.</p></div>

  <h3>B5. Accès</h3>
  <div class="card"><p>L'accès est immédiat : la clé de licence est envoyée par e-mail dès que le paiement est confirmé. Sans e-mail, vérifie tes courriers indésirables, puis écris-nous. La licence est personnelle : elle ne se prête ni ne se revend.</p></div>

  <h3>B6. Durée, reconduction et résiliation</h3>
  <div class="card">
    <p><strong>Mensuel.</strong> L'abonnement dure un mois, reconduit tacitement chaque mois, sans engagement. <strong>Tu peux résilier à tout moment, gratuitement et en ligne</strong>, depuis Réglages (rubrique Premium) ou la page Premium, avec le bouton « Gérer / résilier mon abonnement » (portail Stripe). La résiliation prend effet à la fin de la période déjà payée : tu gardes l'accès jusque-là, puis il s'arrête sans nouveau prélèvement. Un e-mail confirme la résiliation.</p>
    <p><strong>À vie.</strong> Paiement unique. « À vie » signifie pour toute la durée pendant laquelle le service Premium est exploité. Si le service devait s'arrêter définitivement, tu serais prévenu·e au moins 90 jours à l'avance et tu pourrais télécharger tes PDF et tes certificats.</p>
  </div>

  <h3>B7. Droit de rétractation</h3>
  <div class="card">
    <p>Tu disposes de <strong>14 jours</strong> à compter de la commande pour te rétracter, sans donner de motif (articles L221-18 et suivants du Code de la consommation). Tu peux le faire <strong>en ligne, gratuitement</strong>, avec la <a href="retractation.html">fonction de rétractation</a>, ou par e-mail ou courrier.</p>
    <p>Comme l'accès est immédiat, la loi te demande de le <strong>demander expressément</strong> et de reconnaître que :</p>
    <ul>
      <li>pour l'<strong>abonnement mensuel</strong> (service), si tu te rétractes après avoir demandé l'accès immédiat, tu paies seulement la part du service déjà utilisée, proportionnelle au prix (article L221-25) ; une fois le service entièrement exécuté, tu n'as plus de droit de rétractation ;</li>
      <li>pour l'<strong>offre à vie</strong> (contenu numérique fourni sans support matériel), une fois l'accès fourni avec ton accord exprès, tu perds ton droit de rétractation (article L221-28, 13°).</li>
    </ul>
    <p>Ce consentement est recueilli avant le paiement (case à cocher) puis confirmé par e-mail. Les détails sont sur la page <a href="remboursement.html">Remboursement et rétractation</a>, qui contient aussi le formulaire type de rétractation.</p>
  </div>

  <h3>B8. Remboursement</h3>
  <div class="card"><p>En cas de rétractation valable, tu es remboursé·e au plus tard 14 jours après que nous avons reçu ta décision, avec le même moyen de paiement, sans frais. Même hors rétractation, écris-nous en cas de paiement en double, de problème technique grave ou d'erreur : nous étudions chaque demande de bonne foi. Voir <a href="remboursement.html">Remboursement et rétractation</a>.</p></div>

  <h3 id="b9">B9. Garantie légale de conformité</h3>
  <div class="box">
    <p><strong>Garantie légale de conformité des contenus numériques et services numériques</strong> (articles L224-25-12 et suivants du Code de la consommation).</p>
    <p>Le vendeur fournit un contenu ou un service numérique conforme au contrat. Pour un service fourni de manière continue, comme l'abonnement mensuel ou l'accès à vie, il répond des défauts de conformité qui apparaissent pendant toute la période où le service est fourni. Pour une fourniture ponctuelle (par exemple un livret ou une fiche PDF), il répond des défauts existant au moment de la fourniture et apparaissant dans un délai de deux ans. Tu as droit aux mises à jour nécessaires au maintien de la conformité.</p>
    <p>En cas de défaut, tu peux demander que le contenu ou le service soit mis en conformité ; à défaut, tu peux obtenir une réduction du prix ou la résolution du contrat. Pour faire valoir cette garantie, écris à <a href="mailto:{{email}}">{{email}}</a>. Cette garantie s'applique sans frais pour toi.</p>
  </div>

  <h3>B10. Force majeure</h3>
  <div class="card"><p>L'éditeur n'est pas responsable d'un manquement dû à un événement de force majeure ou à la défaillance d'un prestataire hors de son contrôle, sans préjudice de tes droits de consommateur.</p></div>

  <h3 id="b11">B11. Médiation et litiges</h3>
  <div class="card">
    <p>Les présentes conditions sont soumises au <strong>droit français</strong>. En cas de litige, écris-nous d'abord à <a href="mailto:{{email}}">{{email}}</a> : nous cherchons une solution amiable.</p>
    <p>Tu peux recourir gratuitement à un médiateur de la consommation. Médiateur dont relève l'éditeur : {{mediateur}}.</p>
    <p>Tu peux aussi saisir le tribunal compétent selon les règles du Code de la consommation.</p>
  </div>

  <h3>B12. Modification des conditions</h3>
  <div class="card"><p>Les conditions applicables à une commande sont celles en vigueur le jour où tu la passes. Si elles changent pendant un abonnement, tu en es informé·e et tu peux résilier.</p></div>

  <h2 id="c1">C. Commander un itinéraire de voyage (CGV)</h2>

  <h3>C1. La prestation</h3>
  <div class="card">
    <p>Un service de <strong>conseil et de planification</strong> d'un voyage en Corée du Sud, livré par écrit (PDF et e-mail). Il ne comprend ni vente ni réservation de transport, d'hébergement ou d'activités : tu réserves toi-même auprès des prestataires de ton choix. Les horaires, prix et ouvertures peuvent changer après la livraison : vérifie-les avant de partir.</p>
    <ul>
      <li><strong>Essentiel, 15 €</strong> : itinéraire jour par jour, liste d'adresses, conseils transports et budget, 1 série de modifications. Livré sous 5 jours ouvrés.</li>
      <li><strong>Complet, 30 €</strong> : l'Essentiel, une fiche de phrases coréennes, des conseils de culture et de savoir-vivre, 2 séries de modifications. Livré sous 7 jours ouvrés.</li>
      <li><strong>Sérénité, 50 €</strong> : le Complet, un suivi par e-mail pendant le voyage, avec réponse sous 24 h ouvrées (heure française), et des ajustements sur place. Livré sous 7 jours ouvrés.</li>
    </ul>
    <p>Tarifs d'ouverture, pour un voyage jusqu'à 14 jours et 4 personnes. Au-delà de 14 jours : 5 € par semaine supplémentaire entamée.</p>
  </div>

  <h3>C2. Commande, paiement et délais</h3>
  <div class="card"><p>Le formulaire est une demande sans engagement. Après réponse (sous 48 h ouvrées), tu reçois le récapitulatif, le prix et le lien de paiement. La commande est ferme au paiement. Les délais de livraison courent à partir du paiement.</p></div>

  <h3>C3. Droit de rétractation</h3>
  <div class="card"><p>Tu as 14 jours à compter de ta commande pour te rétracter, avec la <a href="retractation.html">fonction de rétractation</a> ou par e-mail. Si tu demandes expressément que le travail commence avant la fin de ce délai et que tu te rétractes en cours de réalisation, tu paies la part du travail déjà fournie (art. L221-25 du Code de la consommation). Une fois la prestation entièrement réalisée, avec ton accord exprès et après que tu as reconnu perdre ce droit, la rétractation n'est plus possible (art. L221-28, 1°).</p></div>
"""

# ═════════════════════════════════════════════════════════════════════════════
# REMBOURSEMENT ET RÉTRACTATION
# ═════════════════════════════════════════════════════════════════════════════
REMBOURSEMENT = """
  <h1>Remboursement et rétractation</h1>
  <p class="lead">Comment te faire rembourser, en clair : tes droits, les délais, et comment faire.</p>
  <p class="updated">Dernière mise à jour : {{date_maj}}</p>

  <div class="box">
    <strong>En bref.</strong>
    <ul>
      <li>Tu as <strong>14 jours</strong> pour te rétracter après ta commande, sans donner de raison.</li>
      <li>Tu peux le faire <strong>en ligne, gratuitement</strong> : <a href="retractation.html">fonction de rétractation</a>. Tu reçois un accusé de réception par e-mail tout de suite.</li>
      <li>Remboursement <strong>au plus tard 14 jours</strong> après ta décision, avec le même moyen de paiement.</li>
    </ul>
  </div>

  <nav class="toc" aria-label="Sommaire">
    <a href="#droit">1. Ton droit de rétractation</a>
    <a href="#acces">2. Accès immédiat : ce que ça change</a>
    <a href="#comment">3. Comment faire</a>
    <a href="#delai">4. Délai et mode de remboursement</a>
    <a href="#resilier">5. Résilier n'est pas se rétracter</a>
    <a href="#autres">6. Autres cas</a>
    <a href="#modele">7. Formulaire type</a>
  </nav>

  <h2 id="droit">1. Ton droit de rétractation</h2>
  <div class="card"><p>Quand tu achètes à distance, tu as 14 jours à compter de la conclusion du contrat pour te rétracter, sans motif et sans pénalité (articles L221-18 et suivants du Code de la consommation).</p></div>

  <h2 id="acces">2. Accès immédiat : ce que ça change</h2>
  <div class="card">
    <p>Le Premium est un service numérique que tu peux utiliser tout de suite. Avant de payer, tu coches une case pour <strong>demander l'accès immédiat</strong> et reconnaître que tu perds ton droit de rétractation une fois le service pleinement exécuté. Cette demande est reprise dans l'e-mail de confirmation.</p>
    <ul>
      <li><strong>Premium mensuel.</strong> Si tu te rétractes dans les 14 jours alors que tu as déjà utilisé le service, tu ne paies que la part utilisée, proportionnelle au prix. Si tu te rétractes pendant l'essai gratuit, rien n'est dû.</li>
      <li><strong>Premium à vie.</strong> Une fois l'accès fourni avec ton accord exprès, la loi ne prévoit plus de rétractation (article L221-28, 13°). Nous étudions quand même toute demande de bonne foi (voir §6).</li>
    </ul>
  </div>

  <h2 id="comment">3. Comment faire</h2>
  <div class="card">
    <ol>
      <li>Remplis la <a href="retractation.html">fonction de rétractation</a> (2 minutes, sans compte nécessaire).</li>
      <li>Tu reçois immédiatement un accusé de réception par e-mail, avec la date et l'heure de ta demande.</li>
      <li>Nous traitons la demande et déclenchons le remboursement.</li>
    </ol>
    <p>Tu peux aussi écrire à <a href="mailto:{{email}}">{{email}}</a> ou à {{nom_commercial}}, {{adresse}}, ou utiliser le <a href="#modele">formulaire type</a> ci-dessous.</p>
  </div>

  <h2 id="delai">4. Délai et mode de remboursement</h2>
  <div class="card"><p>Nous te remboursons <strong>sans retard injustifié et au plus tard 14 jours</strong> après avoir été informés de ta décision, avec le <strong>même moyen de paiement</strong> que celui de l'achat, sans frais (article L221-24). Le délai bancaire d'apparition du crédit sur ton relevé dépend de ta banque.</p></div>

  <h2 id="resilier">5. Résilier n'est pas se rétracter</h2>
  <div class="card"><p>Pour arrêter l'abonnement mensuel, résilie-le à tout moment depuis Réglages, rubrique Premium (bouton « Gérer / résilier mon abonnement »). La résiliation arrête les prochains prélèvements ; tu gardes l'accès jusqu'à la fin de la période payée. La rétractation, elle, annule la commande dans les 14 jours.</p></div>

  <h2 id="autres">6. Autres cas</h2>
  <div class="card"><p>Paiement en double, erreur manifeste, problème technique grave qui t'empêche d'utiliser le service : écris-nous à <a href="mailto:{{email}}">{{email}}</a> en décrivant le problème. Nous répondons sous 72 heures ouvrées et nous étudions chaque demande de bonne foi, même au-delà des 14 jours. Si nous ne sommes pas d'accord, tu peux saisir le médiateur : {{mediateur}}.</p></div>

  <h2 id="modele">7. Formulaire type de rétractation</h2>
  <div class="card">
    <p>À l'attention de {{nom_commercial}}, {{adresse}}, <a href="mailto:{{email}}">{{email}}</a> :</p>
    <p><em>Je vous notifie par la présente ma rétractation du contrat portant sur la commande de l'offre suivante : [offre : Premium mensuel ou Premium à vie], commandée le [date], au nom de [ton nom], adresse e-mail utilisée pour la commande : [e-mail]. Date : [date]. Signature (uniquement en cas de notification papier).</em></p>
  </div>
"""

RETRACTATION = """
  <h1>Me rétracter</h1>
  <p class="lead">Fonction de rétractation en ligne, gratuite. Elle est valable pendant les 14 jours qui suivent ta commande. Pas besoin de compte ni de raison.</p>
  <p class="updated">Dernière mise à jour : {{date_maj}}</p>

  <div class="card">
    <form id="ret-form" novalidate>
      <label class="fld"><span>Ton nom (ou prénom) *</span><input id="r-nom" name="nom" autocomplete="name" required maxlength="80"></label>
      <label class="fld"><span>Adresse e-mail utilisée pour la commande *</span><input id="r-email" name="email" type="email" autocomplete="email" required maxlength="120"></label>
      <label class="fld"><span>Offre commandée *</span>
        <select id="r-offre" name="offre" required>
          <option value="">Choisir…</option>
          <option value="Premium mensuel">Premium mensuel (5 € par mois)</option>
          <option value="Premium à vie">Premium à vie (79 €)</option>
        </select>
      </label>
      <label class="fld"><span>Date de la commande (facultatif)</span><input id="r-date" name="date" type="date"></label>
      <label class="fld"><span>Message (facultatif)</span><textarea id="r-msg" name="message" rows="3" maxlength="800"></textarea></label>
      <div class="hp" aria-hidden="true"><label>Ne pas remplir <input id="r-hp" name="site" tabindex="-1" autocomplete="off"></label></div>
      <p style="font-size:.85rem;color:var(--tx-muted)">En envoyant ce formulaire, je notifie ma rétractation du contrat. Tu recevras immédiatement un accusé de réception par e-mail. Voir <a href="remboursement.html">Remboursement et rétractation</a> et la <a href="confidentialite.html">politique de confidentialité</a>.</p>
      <p><button type="submit" class="btn-p" id="r-send">Je me rétracte</button></p>
    </form>
    <div id="r-ok" class="ok" role="status" tabindex="-1" hidden></div>
    <div id="r-ko" class="ko" role="alert" hidden></div>
  </div>
"""

RETRACTATION_EXTRA = """<script>
(function(){
  var EP='https://ks-premium.delicate-voice-1d19.workers.dev/retractation';
  var f=document.getElementById('ret-form'); if(!f) return;
  var ok=document.getElementById('r-ok'), ko=document.getElementById('r-ko'), btn=document.getElementById('r-send');
  function mailto(d){
    var body='Je notifie ma rétractation du contrat.%0D%0AOffre : '+encodeURIComponent(d.offre)+'%0D%0ADate de commande : '+encodeURIComponent(d.date||'')+'%0D%0ANom : '+encodeURIComponent(d.nom)+'%0D%0AE-mail de la commande : '+encodeURIComponent(d.email);
    return 'mailto:{{email}}?subject='+encodeURIComponent('Rétractation')+'&body='+body;
  }
  f.addEventListener('submit',function(e){
    e.preventDefault(); ok.hidden=true; ko.hidden=true;
    var d={nom:f.nom.value.trim(),email:f.email.value.trim(),offre:f.offre.value,date:f.date.value,message:f.message.value.trim(),site:f.site.value};
    if(!d.nom||!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(d.email)||!d.offre){
      ko.textContent='Merci de renseigner ton nom, une adresse e-mail valide et l’offre commandée.'; ko.hidden=false; ko.focus&&ko.focus(); return;
    }
    btn.disabled=true; btn.textContent='Envoi…';
    fetch(EP,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)})
      .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
      .then(function(x){
        if(!x.ok||!x.j||!x.j.ok) throw new Error('echec');
        var recu=(x.j.recu||new Date().toLocaleString('fr-FR'));
        ok.innerHTML = (x.j.ack===false)
          ? '<strong>Ta rétractation est enregistrée</strong> le '+recu+'. L’e-mail d’accusé de réception n’a pas pu partir : garde cette page (ou une capture d’écran) comme preuve, nous te répondrons par e-mail. Remboursement au plus tard 14 jours après réception de ta décision.'
          : '<strong>Ta rétractation est enregistrée</strong> le '+recu+'. Un accusé de réception vient de t’être envoyé par e-mail. Nous te rembourserons au plus tard 14 jours après avoir reçu ta décision.';
        ok.hidden=false; f.hidden=true; ok.focus();
      })
      .catch(function(){
        ko.innerHTML='Le formulaire en ligne est momentanément indisponible. Ta demande n’est pas perdue : <a href="'+mailto(d)+'">envoie-la par e-mail</a> (le message est déjà rédigé). Elle sera prise en compte à la date d’envoi de ton e-mail.';
        ko.hidden=false; btn.disabled=false; btn.textContent='Je me rétracte';
      });
  });
})();
</script>
"""


def main():
    if "--check" in sys.argv:
        print("Valeurs :")
        for k in ("nom", "mediateur"):
            print("  %s -> %s" % (k, re.sub(r"<[^>]+>", "", V[k])))
        return
    print("Génération des pages légales :")
    page("mentions-legales.html", "Mentions légales",
         "Mentions légales de Korean Stories : éditeur, hébergeur, propriété intellectuelle, médiation et contact.",
         MENTIONS, robots="noindex,follow")
    page("confidentialite.html", "Politique de confidentialité",
         "Politique de confidentialité de Korean Stories : données collectées, finalités, durées, prestataires, droits et mineurs.",
         CONFIDENTIALITE)
    page("cgv.html", "Conditions générales d'utilisation et de vente",
         "Conditions générales d'utilisation et de vente de Korean Stories : service gratuit, offres Premium, prix, résiliation, rétractation, garantie, médiation.",
         CGV)
    page("cookies.html", "Cookies et stockage local",
         "Politique cookies de Korean Stories : ce qui est nécessaire, ce qui demande ton accord, comment changer ton choix.",
         COOKIES, extra=COOKIES_EXTRA)
    page("remboursement.html", "Remboursement et rétractation",
         "Remboursement et droit de rétractation sur Korean Stories : 14 jours, démarche en ligne, délais, formulaire type.",
         REMBOURSEMENT)
    page("retractation.html", "Me rétracter",
         "Fonction de rétractation en ligne de Korean Stories : annule ta commande Premium dans les 14 jours.",
         RETRACTATION, robots="noindex,follow", extra=fill(RETRACTATION_EXTRA))
    page("credits.html", "Crédits et licences",
         "Crédits et licences de Korean Stories : polices, images, illustrations générées par IA, voix de synthèse, dictionnaire.",
         CREDITS)


if __name__ == "__main__":
    main()
