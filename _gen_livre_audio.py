#!/usr/bin/env python3
"""Génère livres/coreen-au-quotidien/index.html : lecteur façon Spotify pour les audios du livre.

Données : _livre_audio_coreen-au-quotidien.json (numéro, titre coréen, titre français, durée en secondes).
Les mp3 sont dans livres/coreen-au-quotidien/audio/NNN.mp3 (voix de synthèse ElevenLabs).
Un autre livre : copier ce script, changer DATA, SORTIE, PARTIES et les textes.
"""
import json, html

DATA = '_livre_audio_coreen-au-quotidien.json'
SORTIE = 'livres/coreen-au-quotidien/index.html'
TITRE = 'Le coréen au quotidien'
PARTIES = [  # id, nom, voix, de, à, couleur 1, couleur 2
    (1, 'Débutant', 'Soojin', 1, 50, '#2F5B4E', '#527F70'),
    (2, 'Intermédiaire', 'Ian', 51, 100, '#B23A2B', '#C04C3B'),
    (3, 'Avancé', 'Hoon', 101, 140, '#19302A', '#3F6558'),
]
items = json.load(open(DATA, encoding='utf8'))


def mmss(t):
    return f'{t // 60}:{t % 60:02d}'


def ligne(i):
    n = i['n']
    return (
        f'<li class="t" id="h{n}" data-n="{n}" data-t="{html.escape((i["ko"] + " " + i["fr"]).lower())}">'
        f'<button class="row" type="button" data-n="{n}" aria-label="Écouter l\'histoire {n}, {html.escape(i["fr"])}">'
        f'<span class="num"><b>{n}</b><svg class="ic-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>'
        f'<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></span>'
        f'<span class="tx"><span class="ko" lang="ko">{html.escape(i["ko"])}</span><span class="fr">{html.escape(i["fr"])}</span></span>'
        f'<span class="du">{mmss(i["d"])}</span></button>'
        f'<a class="dl" href="audio/{n:03d}.mp3" download="coreen-au-quotidien-histoire-{n:03d}.mp3" '
        f'aria-label="Télécharger l\'histoire {n}" title="Télécharger">'
        f'<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg></a></li>'
    )


sections, menu = '', ''
for pid, nom, voix, a, b, c1, c2 in PARTIES:
    sel = [i for i in items if a <= i['n'] <= b]
    tot = sum(i['d'] for i in sel)
    duree = f'{tot // 3600} h {(tot % 3600) // 60:02d}' if tot >= 3600 else f'{tot // 60} min'
    menu += (
        f'<button class="pl" type="button" id="pl{pid}" aria-controls="p{pid}" data-p="{pid}" style="--c1:{c1};--c2:{c2}">'
        f'<span class="pl-img"><b>{pid}</b></span>'
        f'<span class="pl-tx"><b>{nom}</b><span>Histoires {a} à {b}</span></span></button>'
    )
    sections += (
        f'<section class="partie" id="p{pid}" role="tabpanel" aria-labelledby="pl{pid}" data-p="{pid}" style="--c1:{c1};--c2:{c2}" hidden>'
        f'<div class="hero"><div class="hero-img"><b>{pid}</b></div><div class="hero-tx">'
        f'<span class="etiq">Partie {pid}</span><h2>{nom}</h2>'
        f'<p>{len(sel)} histoires · {duree} · voix de {voix}</p></div>'
        f'<button class="gros" type="button" data-p="{pid}" aria-label="Lire la partie {pid} {nom}">'
        f'<svg class="ic-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>'
        f'<svg class="ic-pause" viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button></div>'
        f'<ol class="liste">' + ''.join(ligne(i) for i in sel) + '</ol></section>'
    )

PAGE = '''<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#1F3A32">
<title>__TITRE__ · les audios du livre</title>
<link rel="stylesheet" href="../../fonts/ks-fonts.css">
<link rel="stylesheet" href="../../fonts/ks-fonts-kr.css">
<style>
:root{color-scheme:light;--ink:#1F3A32;--gris:#5C6B66;--or:#B23A2B;--orf:#B23A2B;--bord:rgba(27,54,49,.12);--carte:rgba(255,255,255,.8);--c1:#B23A2B;--c2:#C04C3B;--vert:#1F3A32;--creme:#F3EDE0;--sauge:#CFD8CF;--bar:76px}
*{box-sizing:border-box;margin:0;-webkit-tap-highlight-color:transparent}
html{scroll-behavior:smooth}
html,body{overflow-x:hidden}
body{font-family:'Inter',system-ui,sans-serif;color:var(--ink);line-height:1.45;-webkit-text-size-adjust:100%;min-height:100vh;
background-color:#F3EDE0;
padding-bottom:calc(var(--bar) + 24px + env(safe-area-inset-bottom))}
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
svg{display:block}
.app{max-width:1180px;margin:0 auto;padding:0 14px;overflow-x:clip}
.side,.main{min-width:0}
/* en-tête : le vert de la couverture */
.side{background:var(--vert);color:var(--creme);margin:0 -14px;padding:34px 22px 28px;border-radius:0 0 32px 32px}
.livre{display:block}
.stamp{display:inline-grid;place-items:center;width:52px;height:52px;border-radius:3px;background:var(--or);color:#fff;font-family:'Noto Sans KR',sans-serif;font-weight:700;font-size:26px}
.livre .m{margin-top:22px;font-size:11.5px;font-weight:500;letter-spacing:.22em;text-transform:uppercase;color:#CFD8CF}
.livre h1{font-family:'Spectral',Georgia,serif;font-weight:500;font-size:42px;line-height:1.08;margin-top:12px;color:var(--creme);letter-spacing:-.01em}
.livre .kr{font-family:'Noto Sans KR',sans-serif;font-weight:500;font-size:19px;margin-top:14px;color:var(--creme)}
.livre .s{color:#CFD8CF;font-size:15px;margin-top:8px}
.rech{position:relative;display:block;margin-top:28px}
.rech svg{position:absolute;left:16px;top:50%;transform:translateY(-50%);width:20px;height:20px;fill:none;stroke:var(--gris);stroke-width:2;stroke-linecap:round}
.rech input{width:100%;font:inherit;font-size:16px;font-weight:600;padding:15px 16px 15px 46px;border:2px solid transparent;border-radius:99px;background:var(--creme);color:var(--ink);outline:none}
.rech input:focus{border-color:var(--or)}
.menu{display:flex;gap:8px;margin-top:16px}
.pl{flex:1;min-width:0;display:flex;gap:8px;align-items:center;justify-content:center;padding:11px 8px;border-radius:99px;background:rgba(243,237,224,.12);border:2px solid transparent;color:var(--creme);text-align:center}
.pl-img{display:none;flex:none;width:36px;height:36px;border-radius:10px;background:var(--or);place-items:center;color:#fff;font-weight:800}
.pl-tx b{display:block;font-size:14px;line-height:1.1;white-space:nowrap}
.pl-tx span{display:none;font-size:12.5px;opacity:.7}
.pl[aria-selected="true"]{background:var(--creme);color:var(--vert)}
.aide{display:none}
/* liste */
.main{padding-bottom:10px}
.partie{margin-top:18px}
.hero{display:flex;align-items:center;gap:14px;padding:18px 16px;border-radius:22px;background:linear-gradient(135deg,var(--c1),var(--c2));color:#fff;position:relative;box-shadow:0 14px 34px -12px var(--c1)}
.hero-img{display:none}
.hero-tx{min-width:0;flex:1}
.etiq{font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;opacity:.9}
.hero h2{font-family:'Spectral',Georgia,serif;font-weight:500;font-size:32px;line-height:1.05;margin:2px 0 4px}
.hero p{font-size:13.5px;opacity:.95}
.gros{flex:none;width:58px;height:58px;border-radius:50%;background:#fff;color:var(--c1);display:grid;place-items:center;box-shadow:0 8px 20px rgba(0,0,0,.18);transition:transform .15s}
.gros:active{transform:scale(.93)}
.gros svg{width:28px;height:28px;fill:currentColor;grid-area:1/1}
.gros .ic-pause{display:none}
.partie.joue .gros .ic-play{display:none}.partie.joue .gros .ic-pause{display:block}
.liste{list-style:none;padding:0;margin-top:12px;display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.t{display:flex;align-items:center;border-radius:14px;scroll-margin:90px 0 120px}
.t{background:rgba(255,255,255,.55)}.t:hover{background:rgba(255,255,255,.9)}
.t.cible{background:rgba(255,255,255,.95);box-shadow:0 0 0 2px var(--or)}
.row{flex:1;min-width:0;display:flex;align-items:center;gap:12px;padding:9px 6px 9px 8px;text-align:left;border-radius:14px}
.num{flex:none;width:34px;height:34px;display:grid;place-items:center;position:relative}
.num b{grid-area:1/1;font-size:15px;color:var(--gris);font-variant-numeric:tabular-nums}
.num .ic-play{grid-area:1/1;width:24px;height:24px;fill:var(--ink);opacity:0}
.eq{grid-area:1/1;display:none;gap:2px;align-items:flex-end;height:16px}
.eq i{width:3px;background:var(--c1);border-radius:2px;animation:eq 0.9s ease-in-out infinite}
.eq i:nth-child(2){animation-delay:.2s}.eq i:nth-child(3){animation-delay:.4s}
@keyframes eq{0%,100%{height:4px}50%{height:16px}}
.tx{min-width:0;flex:1;display:block}
.ko{display:block;font-family:'Noto Sans KR',sans-serif;font-weight:700;font-size:17px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fr{display:block;color:var(--gris);font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.du{flex:none;color:var(--gris);font-size:13px;font-variant-numeric:tabular-nums}
.t.actif .ko{color:var(--c1)}
.t.actif .num b,.t.actif .ic-play{display:none}
.t.actif .eq{display:flex}
.t.actif.pause .eq i{animation:none}
.t.actif.pause .eq i:nth-child(1){height:8px}.t.actif.pause .eq i:nth-child(2){height:14px}.t.actif.pause .eq i:nth-child(3){height:10px}
.dl{flex:none;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;color:var(--gris);margin-right:2px}
.dl svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.dl:hover{background:rgba(20,33,58,.08);color:var(--ink)}
.vide{display:none;text-align:center;color:var(--gris);padding:34px 0}
.recherche .hero{display:none}
.recherche .partie{margin-top:6px}
.avis{margin:34px 0 6px;padding:22px;border-radius:20px;background:#fff;border:2px solid var(--bord);display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between}
.avis-tx{display:grid;gap:4px;flex:1 1 260px}.avis-tx b{font-family:'Spectral',Georgia,serif;font-size:21px;font-weight:600}.avis-tx span{color:var(--gris);font-size:15px}
.avis-btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:99px;background:var(--ink);color:#fff;font-weight:700;font-size:15px;text-decoration:none}
.avis-btn:hover{background:#14302a}.avis-btn:focus-visible,.aide a:focus-visible{outline:3px solid var(--or);outline-offset:3px}
 .aide a{color:var(--creme);text-decoration:underline;text-underline-offset:3px}
.foot{text-align:center;color:var(--gris);font-size:13px;padding:30px 0 10px}
.foot a{color:var(--orf);font-weight:600}
/* lecteur fixe */
.lecteur{position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(250,246,237,.96);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-top:1px solid var(--bord);padding-bottom:env(safe-area-inset-bottom)}
.prog{position:absolute;left:0;right:0;top:-1px;height:4px;background:rgba(20,33,58,.1);cursor:pointer}
.prog i{display:block;height:100%;width:0;background:var(--or)}
.l-in{max-width:1180px;margin:0 auto;height:var(--bar);display:flex;align-items:center;gap:10px;padding:0 12px}
.l-cur{flex:1;min-width:0;display:flex;align-items:center;gap:11px}
.l-img{flex:none;width:46px;height:46px;border-radius:11px;background:linear-gradient(135deg,var(--c1),var(--c2));color:#fff;display:grid;place-items:center;font-weight:800;font-size:16px}
.l-tx{min-width:0}
.l-tx b{display:block;font-family:'Noto Sans KR',sans-serif;font-size:15.5px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l-tx span{display:block;font-size:12.5px;color:var(--gris);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l-ctl{flex:none;display:flex;align-items:center;gap:2px}
.ib{width:44px;height:44px;border-radius:50%;display:grid;place-items:center}
.ib svg{width:24px;height:24px;fill:var(--ink)}
.ib:hover{background:rgba(20,33,58,.07)}
.ib[disabled]{opacity:.3;cursor:default}
.pp{width:52px;height:52px;background:var(--ink)}
.pp svg{fill:#fff;width:26px;height:26px;grid-area:1/1}
.pp:hover{background:#2C4F46}
.pp .ic-pause{display:none}
.lit .pp .ic-play{display:none}.lit .pp .ic-pause{display:block}
.l-ex{flex:none;display:flex;align-items:center;gap:4px}
.vit{min-height:44px;height:44px;min-width:50px;padding:0 10px;border-radius:99px;border:2px solid var(--bord);font-weight:800;font-size:13px;background:#fff}
.vit.lent{background:var(--ink);color:#fff;border-color:var(--ink)}
.skip{position:absolute;left:12px;top:-60px;z-index:100;background:var(--creme);color:var(--ink);padding:12px 16px;border-radius:10px;font-weight:700;text-decoration:none;border:2px solid var(--ink)}
.skip:focus{top:12px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.mode{min-height:44px;height:44px;padding:0 12px;border-radius:99px;border:2px solid var(--bord);font-weight:800;font-size:13px;background:#fff;white-space:nowrap}
.mode.on{background:var(--ink);color:#fff;border-color:var(--ink)}
@media(max-width:480px){.mode{padding:0 9px;font-size:12px}.vit{min-width:44px;padding:0 8px;font-size:12px}.l-ex{gap:6px}.l-img{display:none}}
.l-dl{display:none}
.l-t{display:none;font-size:12px;color:var(--gris);font-variant-numeric:tabular-nums;min-width:38px}
.ib:focus-visible,.row:focus-visible,.pl:focus-visible,.vit:focus-visible,.mode:focus-visible,.dl:focus-visible,.gros:focus-visible{outline:3px solid var(--or);outline-offset:2px}
.l-vide .l-ctl .ib:not(.pp){display:none}
/* ordinateur */
@media(min-width:900px){
 body{padding-bottom:calc(var(--bar) + 30px)}
 .app{display:grid;grid-template-columns:320px minmax(0,1fr);gap:34px;padding:0 28px;align-items:start}
 .side{position:sticky;top:24px;margin:24px 0 0;padding:34px 26px;border-radius:28px;max-height:calc(100vh - var(--bar) - 48px);overflow-y:auto;scrollbar-width:none}
 .livre h1{font-size:44px}
 .menu{flex-direction:column;margin-top:22px;gap:6px}
 .pl{border-radius:16px;padding:9px 12px 9px 9px;width:100%;justify-content:flex-start;text-align:left}
 .pl-img{display:grid}
 .pl-tx b{font-size:16px}.pl-tx span{display:block}
 .pl[aria-selected="true"] .pl-img{background:var(--vert)}
 .aide{display:block;margin-top:22px;padding:16px;border-radius:16px;background:rgba(243,237,224,.1);font-size:14px;color:#CFD8CF}
 .aide b{color:var(--creme)}
 .aide ol{padding-left:18px;margin:6px 0 0;display:grid;gap:4px}
 .main{padding-top:34px}
 .partie{margin-top:0}
 .hero{padding:26px;gap:22px;border-radius:26px}
 .hero-img{display:grid;flex:none;width:150px;height:150px;border-radius:20px;background:rgba(255,255,255,.22);place-items:center;font-size:64px;font-weight:800;box-shadow:inset 0 0 0 2px rgba(255,255,255,.35)}
 .hero h2{font-size:48px}
 .hero p{font-size:15px}
 .gros{width:68px;height:68px}
 .t{border-radius:12px}
 .row{padding:10px 8px}
 .ko{font-size:18px}.fr{font-size:14.5px}
 .l-cur{flex:0 0 28%}
 .l-ctl{flex:1;justify-content:center;gap:10px}
 .l-t{display:block}
 .l-mid{flex:1;max-width:560px;display:flex;align-items:center;gap:10px}
 .l-mid .prog{position:static;flex:1;height:6px;border-radius:9px}
 .l-mid .prog i{border-radius:9px}
 .l-dl{display:grid}
 .l-in{padding:0 22px;gap:18px}
 .lecteur>.prog{display:none}
}
@media(max-width:899px){.l-mid{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
</style>
</head>
<body>
<a class="skip" href="#main">Aller aux histoires</a>
<div class="sr" id="statut" role="status" aria-live="polite"></div>
<div class="app">
<aside class="side">
 <div class="livre"><div class="stamp" lang="ko">한</div><p class="m">Coréen · Français · 140 histoires</p><h1>Le coréen<br>au quotidien</h1><p class="kr" lang="ko">일상 속 한국어</p><p class="s">Les audios du livre</p></div>
 <label class="rech"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
 <input id="q" type="search" inputmode="search" placeholder="Numéro ou titre, ex. 56" aria-label="Chercher une histoire par numéro ou par titre" autocomplete="off"></label>
 <div class="menu" role="tablist" aria-label="Parties du livre">__MENU__</div>
 <div class="aide"><b>Comment faire ?</b><ol><li>Repère le numéro de l'histoire dans ton livre.</li><li>Tape-le dans la recherche, ou choisis-la dans la liste.</li><li>Appuie sur lecture. Tu peux ralentir la voix en bas.</li><li>Et n'oublie pas de <a href="https://www.amazon.fr/dp/B0HTK6XQFJ" target="_blank" rel="noopener">laisser un avis sur Amazon<span class="sr"> (s'ouvre dans un nouvel onglet)</span></a>.</li></ol></div>
</aside>
<main class="main" id="main">
__SECTIONS__
<p class="vide" id="vide">Aucune histoire ne correspond. Essaie un numéro entre 1 et 140.</p>
<aside class="avis" aria-labelledby="avis-t"><div class="avis-tx"><b id="avis-t">Ce livre t'a plu ?</b><span>N'oublie pas de laisser un avis sur Amazon : ça aide d'autres apprenants à le trouver.</span></div><a class="avis-btn" href="https://www.amazon.fr/dp/B0HTK6XQFJ" target="_blank" rel="noopener">Laisser un avis sur Amazon<span class="sr"> (s'ouvre dans un nouvel onglet)</span></a></aside>
<p class="foot">Voix de synthèse · <a href="https://koreanstories.fr/">koreanstories.fr</a></p>
</main>
</div>
<div class="lecteur l-vide" id="lecteur" aria-label="Lecteur">
 <div class="prog" id="prog" role="slider" aria-label="Position dans la piste" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0"><i></i></div>
 <div class="l-in">
  <div class="l-cur"><div class="l-img" id="limg">♪</div><div class="l-tx"><b id="lko" lang="ko">Choisis une histoire</b><span id="lfr">Appuie sur une piste pour écouter</span></div></div>
  <div class="l-ctl">
   <button class="ib" id="prev" type="button" aria-label="Histoire précédente" disabled><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM9.5 12L19 5v14z"/></svg></button>
   <button class="ib pp" id="pp" type="button" aria-label="Lecture / pause"><svg class="ic-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg><svg class="ic-pause" viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
   <button class="ib" id="next" type="button" aria-label="Histoire suivante"><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM14.5 12L5 19V5z"/></svg></button>
  </div>
  <div class="l-mid"><span class="l-t" id="t1">0:00</span><div class="prog" id="prog2"><i></i></div><span class="l-t" id="t2">0:00</span></div>
  <div class="l-ex">
   <button class="mode" id="mode" type="button" aria-label="Mode de lecture : suite automatique" title="Changer le mode de lecture">Suite</button>
   <button class="vit" id="vit" type="button" aria-label="Vitesse de lecture" title="Changer la vitesse">1×</button>
   <a class="ib l-dl" id="ldl" href="#" download aria-label="Télécharger cette histoire" title="Télécharger"><svg viewBox="0 0 24 24" style="fill:none;stroke:var(--ink);stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg></a>
  </div>
 </div>
</div>
<script>
(function(){
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
var lignes=$$('.t'),N=lignes.length,aud=new Audio(),cur=-1,rate=1,RATES=[1,0.85,0.7],ls=window.localStorage;
var MODES=['suite','hasard','relecture'],mode='suite',hist=[],vus={};
aud.preload='none';aud.preservesPitch=true;aud.webkitPreservesPitch=true;
function T(n){return document.getElementById('h'+n)}
function fmt(t){t=Math.floor(t||0);return Math.floor(t/60)+':'+('0'+t%60).slice(-2)}
function partieDe(n){return n<=50?1:n<=100?2:3}
/* parties */
function montre(p,sansScroll){
 $$('.partie').forEach(function(s){s.hidden=String(s.dataset.p)!==String(p)});
 $$('.pl').forEach(function(b){b.setAttribute('aria-selected',String(b.dataset.p)===String(p));b.setAttribute('role','tab');b.tabIndex=String(b.dataset.p)===String(p)?0:-1});
 try{ls.setItem('ks_livre_p',p)}catch(e){}
 if(!sansScroll&&window.innerWidth<900)window.scrollTo({top:0,behavior:'smooth'});
}
$$('.pl').forEach(function(b,i,all){
 b.addEventListener('click',function(){q.value='';filtre();montre(b.dataset.p)});
 b.addEventListener('keydown',function(e){
  var d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(e.key==='Home')d=-99;if(e.key==='End')d=99;if(!d)return;
  e.preventDefault();var j=d===-99?0:d===99?all.length-1:(i+d+all.length)%all.length;all[j].focus();q.value='';filtre();montre(all[j].dataset.p,true);
 });
});
/* lecteur */
var L=$('#lecteur'),pp=$('#pp'),pb=$('#prog'),pb2=$('#prog2');
function maj(){
 var lit=cur>-1&&!aud.paused;
 L.classList.toggle('lit',lit);
 lignes.forEach(function(l,i){l.classList.toggle('actif',i===cur);l.classList.toggle('pause',i===cur&&!lit)});
 $$('.partie').forEach(function(s){s.classList.toggle('joue',lit&&cur>-1&&String(partieDe(cur+1))===s.dataset.p)});
 $('#prev').disabled=cur<0||(mode==='hasard'?hist.length<1&&aud.currentTime<=4:cur<=0);$('#next').disabled=cur<0||(mode==='hasard'?false:cur>=N-1);
}
function charge(i,lire){
 if(i<0||i>=N)return;cur=i;vus[i]=1;var n=i+1,l=lignes[i];
 aud.src='audio/'+('00'+n).slice(-3)+'.mp3';aud.playbackRate=rate;
 var ko=$('.ko',l).textContent,fr=$('.fr',l).textContent,p=partieDe(n),s=$('#p'+p);
 $('#lko').textContent=ko;$('#lfr').textContent='Histoire '+n+' · '+fr;$('#limg').textContent=n;
 var cs=getComputedStyle(s);L.style.setProperty('--c1',cs.getPropertyValue('--c1'));L.style.setProperty('--c2',cs.getPropertyValue('--c2'));
 var d=$('#ldl');d.href='audio/'+('00'+n).slice(-3)+'.mp3';d.setAttribute('download','coreen-au-quotidien-histoire-'+('00'+n).slice(-3)+'.mp3');
 L.classList.remove('l-vide');
 $$('.prog i').forEach(function(x){x.style.width='0'});$('#t1').textContent='0:00';$('#t2').textContent=fmt(parseInt($('.du',l).dataset.s||0));
 try{ls.setItem('ks_livre_last',n)}catch(e){}
 $('#statut').textContent='Histoire '+n+' : '+fr;
 if('mediaSession' in navigator){try{navigator.mediaSession.metadata=new MediaMetadata({title:ko+' · '+fr,artist:'Le coréen au quotidien',album:'Histoire '+n})}catch(e){}}
 if(lire){var pr=aud.play();if(pr&&pr.catch)pr.catch(function(){maj()})}
 maj();
}
function toggle(){
 if(cur<0){charge(0,true);return}
 if(aud.paused){var pr=aud.play();if(pr&&pr.catch)pr.catch(function(){})}else aud.pause();
}
lignes.forEach(function(l,i){
 $('.row',l).addEventListener('click',function(){ if(cur===i)toggle(); else charge(i,true)});
});
$$('.gros').forEach(function(g){g.addEventListener('click',function(){
 var p=+g.dataset.p,first=(p-1)*50;
 if(cur>-1&&partieDe(cur+1)===p)toggle();else charge(p===1?0:p===2?50:100,true);
})});
pp.addEventListener('click',toggle);
function suivante(){
 if(mode==='hasard'){
  var libres=[];for(var i=0;i<N;i++){if(!vus[i]&&i!==cur)libres.push(i)}
  if(!libres.length){vus={};for(var j=0;j<N;j++){if(j!==cur)libres.push(j)}}
  var k=libres[Math.floor(Math.random()*libres.length)];
  if(cur>-1)hist.push(cur);return charge(k,true);
 }
 if(cur<N-1)charge(cur+1,true);else maj();
}
function precedente(){
 if(aud.currentTime>4){aud.currentTime=0;return}
 if(mode==='hasard'){if(hist.length)charge(hist.pop(),true);return}
 charge(cur-1,true);
}
$('#prev').addEventListener('click',precedente);
$('#next').addEventListener('click',suivante);
/* mode de lecture : suite, au hasard, relecture de la même histoire */
var mb=$('#mode'),LIB={suite:'Suite',hasard:'Hasard',relecture:'Répéter'},ARIA={suite:'suite automatique, histoire suivante',hasard:'au hasard',relecture:'relecture de la même histoire'};
function setMode(m,save){
 mode=m;mb.textContent=LIB[m];mb.classList.toggle('on',m!=='suite');
 mb.setAttribute('aria-label','Mode de lecture : '+ARIA[m]);
 if(save)$('#statut').textContent='Mode de lecture : '+ARIA[m];
 aud.loop=false;
 if(save){try{ls.setItem('ks_livre_mode',m)}catch(e){}}
 maj();
}
mb.addEventListener('click',function(){setMode(MODES[(MODES.indexOf(mode)+1)%MODES.length],true)});
try{var m0=ls.getItem('ks_livre_mode');if(MODES.indexOf(m0)>-1)setMode(m0,false)}catch(e){}
aud.addEventListener('play',maj);aud.addEventListener('pause',maj);
aud.addEventListener('ended',function(){
 if(mode==='relecture'){aud.currentTime=0;var pr=aud.play();if(pr&&pr.catch)pr.catch(function(){maj()});return}
 suivante();
});
aud.addEventListener('timeupdate',function(){
 if(!aud.duration)return;var p=100*aud.currentTime/aud.duration;
 $$('.prog i').forEach(function(x){x.style.width=p+'%'});
 $('#t1').textContent=fmt(aud.currentTime);$('#t2').textContent=fmt(aud.duration);pb.setAttribute('aria-valuenow',Math.round(p));pb.setAttribute('aria-valuetext',fmt(aud.currentTime)+' sur '+fmt(aud.duration));
});
aud.addEventListener('error',function(){$('#lfr').textContent='Piste indisponible, réessaie.'});
function seek(e,el){var r=el.getBoundingClientRect();if(aud.duration)aud.currentTime=aud.duration*Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))}
pb.addEventListener('click',function(e){seek(e,pb)});pb2.addEventListener('click',function(e){seek(e,pb2)});
pb.addEventListener('keydown',function(e){if(e.key==='ArrowRight')aud.currentTime+=5;if(e.key==='ArrowLeft')aud.currentTime-=5});
/* vitesse */
var v=$('#vit');
function vitesse(r){rate=r;aud.playbackRate=r;v.textContent=(r+'').replace('.',',')+'×';v.classList.toggle('lent',r<1);try{ls.setItem('ks_livre_rate',r)}catch(e){}}
v.addEventListener('click',function(){vitesse(RATES[(RATES.indexOf(rate)+1)%RATES.length])});
try{var r0=parseFloat(ls.getItem('ks_livre_rate'));if(RATES.indexOf(r0)>-1)vitesse(r0)}catch(e){}
/* durées pour la barre */
lignes.forEach(function(l){var d=$('.du',l),p=d.textContent.split(':');d.dataset.s=(+p[0])*60+(+p[1])});
/* recherche */
var q=$('#q'),vide=$('#vide'),main=$('#main');
function filtre(){
 var s=q.value.trim().toLowerCase(),n=0;
 main.classList.toggle('recherche',!!s);
 if(!s){montre(ls.getItem('ks_livre_p')||1,true);lignes.forEach(function(l){l.style.display=''});vide.style.display='none';return}
 $$('.partie').forEach(function(p){p.hidden=false});
 lignes.forEach(function(l){var ok=l.dataset.n===s||l.dataset.t.indexOf(s)>-1;l.style.display=ok?'':'none';if(ok)n++});
 $$('.partie').forEach(function(p){p.hidden=![].some.call($$('.t',p),function(l){return l.style.display!=='none'})});
 vide.style.display=n?'none':'block';
}
q.addEventListener('input',filtre);
/* clavier */
document.addEventListener('keydown',function(e){
 if(/INPUT|TEXTAREA/.test(document.activeElement.tagName))return;
 if(e.code==='Space'&&document.activeElement.tagName!=='BUTTON'){e.preventDefault();toggle()}
 if(e.key==='ArrowRight'&&cur>-1){aud.currentTime+=10}
 if(e.key==='ArrowLeft'&&cur>-1){aud.currentTime-=10}
 if(e.key==='n')charge(cur+1,true);if(e.key==='p')charge(cur-1,true);
});
if('mediaSession' in navigator){try{
 navigator.mediaSession.setActionHandler('play',toggle);navigator.mediaSession.setActionHandler('pause',toggle);
 navigator.mediaSession.setActionHandler('nexttrack',suivante);
 navigator.mediaSession.setActionHandler('previoustrack',precedente);
}catch(e){}}
/* départ : #h56 ouvre la bonne partie et met la piste en évidence */
function cible(){
 var m=location.hash.match(/^#h(\\d+)$/);
 if(m&&T(m[1])){var n=+m[1];montre(partieDe(n),true);var l=T(n);l.classList.add('cible');setTimeout(function(){l.scrollIntoView({block:'center'})},80);
  if(cur<0){charge(n-1,false)}
 }else{var p=ls.getItem('ks_livre_p');montre(p&&$('#p'+p)?p:1,true)}
}
cible();window.addEventListener('hashchange',cible);
maj();
})();
</script>
</body>
</html>'''

out = (PAGE.replace('__TITRE__', TITRE).replace('__MENU__', menu).replace('__SECTIONS__', sections))
open(SORTIE, 'w', encoding='utf8').write(out)
print('ok', len(out))
