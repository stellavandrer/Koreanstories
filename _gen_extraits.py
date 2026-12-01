#!/usr/bin/env python3
"""Génère, pour chacune des 42 histoires illustrées, une page publique d'extraits
(histoireN-extrait.html) et un index (histoires-extraits.html), lisibles par les moteurs de recherche.
Source : histoireN-bd.html (aucune phrase n'est écrite ici). Lancer depuis la racine du site :
python3 _gen_extraits.py   (nécessite beautifulsoup4)
Les pages complètes restent derrière le compte ; l'extrait donne les premières répliques et renvoie vers elles."""
import re, json, html, pathlib
from bs4 import BeautifulSoup

ROOT = pathlib.Path(__file__).resolve().parent
BASE = (ROOT / "age-coreen.html").read_text(encoding="utf-8")
HEAD_SCRIPTS = BASE[: BASE.index("<title>")]
HEAD_STYLES = BASE[BASE.index('<link rel="preload" href="fonts/ks-fonts.css"'): BASE.index("</style>") + len("</style>")]
EXTRA_CSS = """<style>
.ex-img{display:block;width:100%;border-radius:16px;margin:0 0 18px;filter:grayscale(1) contrast(1.2)}
.ex-l{margin:0 0 16px;padding:0 0 14px;border-bottom:1px solid var(--bd,#e0e0e0)}
.ex-l:last-of-type{border-bottom:0}
.ex-who{font-size:.72rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--gold-text,#71582B);margin-bottom:3px}
.ex-kr{font-family:'Noto Sans KR',sans-serif;font-size:1.25rem;font-weight:700;line-height:1.5;color:var(--tx)}
.ex-fr{font-size:.95rem;color:var(--tx-muted,#5B6B7F);margin-top:2px}
.ex-narr{font-style:italic;color:var(--tx-muted,#5B6B7F);margin:0 0 16px}
.ex-nav{display:flex;justify-content:space-between;gap:12px;margin:22px 0 0;font-size:.9rem;flex-wrap:wrap}
.ex-nav a{color:var(--gold-text,#71582B);font-weight:700;text-decoration:none}
.ex-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;margin-top:18px}
.ex-card{display:block;text-decoration:none;color:inherit;background:var(--surf,#fff);border:1px solid var(--bd,#e0e0e0);border-radius:14px;overflow:hidden}
.ex-card img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;filter:grayscale(1) contrast(1.2)}
.ex-card span{display:block;padding:8px 10px 10px;font-size:.8rem;color:var(--tx-muted,#5B6B7F)}
.ex-card b{display:block;font-family:'Noto Sans KR',sans-serif;font-size:.95rem;color:var(--tx);margin-bottom:2px}
</style>"""


def clean(el):
    return re.sub(r"\s+", " ", el.get_text("")).strip()


def parse(n):
    t = (ROOT / f"histoire{n}-bd.html").read_text(encoding="utf-8")
    s = BeautifulSoup(t, "html.parser")
    for x in s(["script", "style", "svg"]):
        x.decompose()
    badge = clean(s.select_one(".splash-badge"))
    kr = clean(s.select_one(".splash-kr"))
    fr = clean(s.select_one(".splash-fr"))
    narr = [clean(x) for x in s.select(".narr")]
    lines = []
    for c in s.select(".case"):
        k, f = c.select_one(".kr"), c.select_one(".fr")
        if not k:
            continue
        w = c.select_one(".who")
        lines.append((clean(w) if w else "", clean(k), clean(f) if f else ""))
    m = re.search(r"· ([A-Za-z0-9 ]+?)(?: ·|$)", badge)
    niveau = m.group(1).strip() if m else ""
    return dict(n=n, badge=badge, kr=kr, fr=fr, narr=narr, lines=lines, niveau=niveau)


def esc(s):
    return html.escape(s, quote=True)


def page(d, prev, nxt):
    n = d["n"]
    url = f"https://koreanstories.fr/histoire{n}-extrait.html"
    cover = f"img/stories/m{n}-cover.webp"
    titre = f"Histoire {n} : {d['kr']}"
    desc = f"{titre} ({d['fr']}), {('niveau ' + d['niveau']) if d['niveau'] else 'histoire illustrée'}. Lis les premières répliques en coréen avec la traduction française, puis la suite en bande dessinée sur Korean Stories."
    h = HEAD_SCRIPTS
    h += f"<title>{esc(titre)} · {esc(d['fr'])} · Korean Stories</title>\n  <link rel=\"canonical\" href=\"{url}\"/>\n"
    h += f'  <meta name="description" content="{esc(desc)}"/>\n  <meta property="og:title" content="{esc(titre)} : {esc(d["fr"])}"/>\n  <meta property="og:description" content="{esc(desc)}"/>\n  <meta property="og:type" content="article"/>\n'
    h += f'  <meta property="og:image" content="https://koreanstories.fr/{cover}"/>\n  <meta name="twitter:image" content="https://koreanstories.fr/{cover}"/>\n  <meta property="og:locale" content="fr_FR"/>\n  <meta property="og:site_name" content="Korean Stories"/>\n  <meta property="og:url" content="{url}"/>\n  <meta name="twitter:card" content="summary_large_image"/>\n'
    ld = {"@context": "https://schema.org", "@type": "CreativeWork", "name": titre, "alternateName": d["fr"], "inLanguage": ["ko", "fr"],
          "learningResourceType": "histoire illustrée bilingue", "educationalLevel": d["niveau"], "image": f"https://koreanstories.fr/{cover}",
          "isPartOf": {"@type": "WebSite", "name": "Korean Stories", "url": "https://koreanstories.fr/"}, "url": url}
    h += '<script type="application/ld+json">%s</script>\n' % json.dumps(ld, ensure_ascii=False)
    h += HEAD_STYLES + "\n" + EXTRA_CSS + "\n</head>\n<body>\n\n<main id=\"contenu\" tabindex=\"-1\">\n"
    h += f'<div class="ag-hero">\n  <span class="ag-kicker">{esc(d["badge"])}</span>\n  <h1 lang="ko">{esc(d["kr"])}</h1>\n  <p class="lead">{esc(d["fr"])}</p>\n</div>\n<div class="pw">\n  <div class="ag-out"><div class="ag-card" style="text-align:left">\n'
    h += f'    <img class="ex-img" src="{cover}" alt="Illustration de l\'histoire {n} : {esc(d["fr"])}" width="1342" height="750" fetchpriority="high">\n'
    if d["narr"]:
        h += f'    <p class="ex-narr">{esc(d["narr"][0])}</p>\n'
    nb = 4 if any(w for w, _, _ in d["lines"]) else 2
    for w, k, f in d["lines"][:nb]:
        h += '    <div class="ex-l">' + (f'<div class="ex-who">{esc(w)}</div>' if w else "") + f'<div class="ex-kr" lang="ko">{esc(k)}</div>' + (f'<div class="ex-fr">{esc(f)}</div>' if f else "") + '</div>\n'
    h += '  </div></div>\n'
    h += f'  <div class="ag-next">\n    <h2>Lire la suite en bande dessinée</h2>\n    <p>L\'histoire complète est illustrée, traduite phrase par phrase et lue à voix haute. Elle est gratuite avec un compte.</p>\n    <a class="cta" href="histoire{n}-bd.html">Lire l\'histoire complète →</a>\n    <a class="cta2" href="histoires-extraits.html">Voir les 42 histoires</a>\n  </div>\n'
    nav = '  <div class="ex-nav">'
    nav += (f'<a href="histoire{prev["n"]}-extrait.html">← Histoire {prev["n"]} : {esc(prev["kr"])}</a>' if prev else "<span></span>")
    nav += (f'<a href="histoire{nxt["n"]}-extrait.html">Histoire {nxt["n"]} : {esc(nxt["kr"])} →</a>' if nxt else "<span></span>")
    h += nav + "</div>\n</div>\n</main>\n</body>\n</html>\n"
    (ROOT / f"histoire{n}-extrait.html").write_text(h, encoding="utf-8")


def index(ds):
    url = "https://koreanstories.fr/histoires-extraits.html"
    desc = "Les 42 histoires illustrées de Korean Stories, du premier mot de coréen au niveau B2 : lis un extrait de chacune, en coréen avec la traduction française."
    h = HEAD_SCRIPTS + "<title>Les 42 histoires illustrées pour apprendre le coréen · Korean Stories</title>\n"
    h += f'  <link rel="canonical" href="{url}"/>\n  <meta name="description" content="{esc(desc)}"/>\n  <meta property="og:title" content="Apprendre le coréen en 42 histoires illustrées"/>\n  <meta property="og:description" content="{esc(desc)}"/>\n  <meta property="og:type" content="website"/>\n  <meta property="og:image" content="https://koreanstories.fr/img/stories/m1-cover.webp"/>\n  <meta property="og:url" content="{url}"/>\n  <meta property="og:locale" content="fr_FR"/>\n  <meta name="twitter:card" content="summary_large_image"/>\n'
    h += HEAD_STYLES + "\n" + EXTRA_CSS + "\n</head>\n<body>\n\n<main id=\"contenu\" tabindex=\"-1\">\n"
    h += '<div class="ag-hero">\n  <span class="ag-kicker">42 histoires · du hangeul au B2</span>\n  <h1>Apprendre le coréen <em>en histoires</em></h1>\n  <p class="lead">Des scènes de la vie à Séoul, illustrées, en coréen avec la traduction. Lis un extrait de chacune.</p>\n</div>\n<div class="pw">\n  <div class="ex-grid">\n'
    for d in ds:
        n = d["n"]
        h += f'    <a class="ex-card" href="histoire{n}-extrait.html"><img src="img/stories/m{n}-cover.webp" alt="Histoire {n} : {esc(d["fr"])}" width="1342" height="750" loading="lazy"><span><b lang="ko">{esc(d["kr"])}</b>Histoire {n} · {esc(d["fr"])}</span></a>\n'
    h += '  </div>\n  <div class="ag-next">\n    <h2>Lire les histoires en entier</h2>\n    <p>Chaque histoire est lue à voix haute, traduite phrase par phrase, et gratuite avec un compte.</p>\n    <a class="cta" href="app.html">Commencer, c\'est gratuit →</a>\n  </div>\n</div>\n</main>\n</body>\n</html>\n'
    (ROOT / "histoires-extraits.html").write_text(h, encoding="utf-8")


if __name__ == "__main__":
    ds = [parse(n) for n in range(1, 43)]
    for i, d in enumerate(ds):
        page(d, ds[i - 1] if i else None, ds[i + 1] if i + 1 < len(ds) else None)
    index(ds)
    print("pages écrites :", len(ds) + 1)
    # lignes à coller dans la liste publique et le plan du site
    (ROOT / "_extraits_liste.txt").write_text("\n".join(f"histoire{d['n']}-extrait.html" for d in ds) + "\nhistoires-extraits.html\n", encoding="utf-8")
