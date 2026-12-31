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
    (1, 'Débutant', 'Soojin', 1, 50, '#4F7F5C', '#7FAA89'),
    (2, 'Intermédiaire', 'Ian', 51, 100, '#A87F3A', '#D2AE69'),
    (3, 'Avancé', 'Hoon', 101, 140, '#2A3F66', '#51709F'),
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
        f'<button class="pl" type="button" data-p="{pid}" style="--c1:{c1};--c2:{c2}">'
        f'<span class="pl-img"><b>{pid}</b></span>'
        f'<span class="pl-tx"><b>{nom}</b><span>Histoires {a} à {b}</span></span></button>'
    )
    sections += (
        f'<section class="partie" id="p{pid}" data-p="{pid}" style="--c1:{c1};--c2:{c2}" hidden>'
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
<meta name="theme-color" content="#E9F1E6">
<title>__TITRE__ · les audios du livre</title>
<link rel="stylesheet" href="../../fonts/ks-fonts.css">
<link rel="stylesheet" href="../../fonts/ks-fonts-kr.css">
<style>
:root{color-scheme:light;--ink:#14213A;--gris:#5B6678;--or:#B8924E;--orf:#7A5A1E;--bord:rgba(20,33,58,.1);--carte:rgba(255,255,255,.9);--c1:#A87F3A;--c2:#D2AE69;--bar:76px}
*{box-sizing:border-box;margin:0;-webkit-tap-highlight-color:transparent}
html{scroll-behavior:smooth}
html,body{overflow-x:hidden}
body{font-family:'Inter',system-ui,sans-serif;color:var(--ink);line-height:1.45;-webkit-text-size-adjust:100%;min-height:100vh;
background-color:#DDE9DA;background-image:linear-gradient(180deg,#E9F1E6 0,#D6E5D3 100%);background-attachment:fixed;
padding-bottom:calc(var(--bar) + 24px + env(safe-area-inset-bottom))}
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
svg{display:block}
.app{max-width:1180px;margin:0 auto;padding:0 14px;overflow-x:clip}
.side,.main{min-width:0}
/* barre latérale / en-tête */
.side{padding:20px 0 6px}
.livre{display:flex;gap:14px;align-items:center}
.couv{flex:none;width:64px;height:64px;border-radius:14px;background:linear-gradient(135deg,#14213A,#3A4F7A);color:#F0C987;display:grid;place-items:center;font-family:'Noto Sans KR',sans-serif;font-weight:700;font-size:15px;line-height:1.15;text-align:center;box-shadow:0 8px 20px rgba(20,33,58,.25)}
.livre .m{font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--orf)}
.livre h1{font-family:'Playfair Display',Georgia,serif;font-size:24px;line-height:1.1;margin-top:2px}
.livre .s{color:var(--gris);font-size:13.5px;margin-top:3px}
.rech{position:relative;margin-top:16px}
.rech svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);width:20px;height:20px;fill:none;stroke:var(--gris);stroke-width:2;stroke-linecap:round}
.rech input{width:100%;font:inherit;font-size:16px;font-weight:600;padding:13px 14px 13px 44px;border:2px solid transparent;border-radius:99px;background:rgba(255,255,255,.9);color:var(--ink);outline:none;box-shadow:0 1px 3px rgba(20,33,58,.08)}
.rech input:focus{border-color:var(--or)}
.menu{display:flex;gap:6px;margin-top:14px;padding-bottom:2px}
.pl{flex:1;min-width:0;display:flex;gap:8px;align-items:center;justify-content:center;padding:10px 8px;border-radius:99px;background:rgba(255,255,255,.7);border:2px solid transparent;text-align:left}
.pl-img{display:none;flex:none;width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,var(--c1),var(--c2));place-items:center;color:#fff;font-weight:800}
.pl-tx b{display:block;font-size:14px;line-height:1.1;white-space:nowrap}
.pl-tx span{display:none;font-size:12.5px;color:var(--gris)}
.pl[aria-selected="true"]{background:#fff;border-color:var(--c1);box-shadow:0 4px 14px rgba(20,33,58,.1)}
.aide{display:none}
/* liste */
.main{padding-bottom:10px}
.partie{margin-top:18px}
.hero{display:flex;align-items:center;gap:14px;padding:18px 16px;border-radius:22px;background:linear-gradient(135deg,var(--c1),var(--c2));color:#fff;position:relative;box-shadow:0 14px 34px -12px var(--c1)}
.hero-img{display:none}
.hero-tx{min-width:0;flex:1}
.etiq{font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;opacity:.9}
.hero h2{font-family:'Playfair Display',Georgia,serif;font-size:32px;line-height:1.05;margin:2px 0 4px}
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
.foot{text-align:center;color:var(--gris);font-size:13px;padding:30px 0 10px}
.foot a{color:var(--orf);font-weight:600}
/* lecteur fixe */
.lecteur{position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(255,255,255,.95);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-top:1px solid var(--bord);padding-bottom:env(safe-area-inset-bottom)}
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
.pp:hover{background:#26375C}
.pp .ic-pause{display:none}
.lit .pp .ic-play{display:none}.lit .pp .ic-pause{display:block}
.l-ex{flex:none;display:flex;align-items:center;gap:4px}
.vit{height:34px;min-width:50px;padding:0 10px;border-radius:99px;border:2px solid var(--bord);font-weight:800;font-size:13px;background:#fff}
.vit.lent{background:var(--ink);color:#fff;border-color:var(--ink)}
.l-dl{display:none}
.l-t{display:none;font-size:12px;color:var(--gris);font-variant-numeric:tabular-nums;min-width:38px}
.ib:focus-visible,.row:focus-visible,.pl:focus-visible,.vit:focus-visible,.dl:focus-visible,.gros:focus-visible{outline:3px solid var(--or);outline-offset:2px}
.l-vide .l-ctl .ib:not(.pp){display:none}
/* ordinateur */
@media(min-width:900px){
 body{padding-bottom:calc(var(--bar) + 30px)}
 .app{display:grid;grid-template-columns:300px minmax(0,1fr);gap:34px;padding:0 28px;align-items:start}
 .side{position:sticky;top:0;padding:34px 0 calc(var(--bar) + 24px);max-height:100vh;overflow-y:auto;scrollbar-width:none}
 .livre{flex-direction:column;align-items:flex-start;gap:16px}
 .couv{width:148px;height:148px;border-radius:22px;font-size:30px;box-shadow:0 18px 40px rgba(20,33,58,.3)}
 .livre h1{font-size:34px}
 .menu{flex-direction:column;overflow:visible;margin-top:22px;gap:6px}
 .pl{border-radius:18px;padding:9px 12px 9px 9px;width:100%;justify-content:flex-start}
 .pl-img{display:grid;width:46px;height:46px;border-radius:12px;font-size:18px}
 .pl-tx b{font-size:16px}.pl-tx span{display:block}
 .aide{display:block;margin-top:22px;padding:16px;border-radius:18px;background:var(--carte);font-size:14px;color:var(--gris)}
 .aide b{color:var(--ink)}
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
<div class="app">
<aside class="side">
 <div class="livre"><div class="couv" lang="ko">일상<br>속<br>한국어</div>
 <div><p class="m">Korean Stories</p><h1>__TITRE__</h1><p class="s">Les audios du livre</p></div></div>
 <label class="rech"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
 <input id="q" type="search" inputmode="search" placeholder="Numéro ou titre, ex. 56" aria-label="Chercher une histoire par numéro ou par titre" autocomplete="off"></label>
 <div class="menu" role="tablist" aria-label="Parties du livre">__MENU__</div>
 <div class="aide"><b>Comment faire ?</b><ol><li>Repère le numéro de l'histoire dans ton livre.</li><li>Tape-le dans la recherche, ou choisis-la dans la liste.</li><li>Appuie sur lecture. Tu peux ralentir la voix en bas.</li></ol></div>
</aside>
<main class="main" id="main">
__SECTIONS__
<p class="vide" id="vide">Aucune histoire ne correspond. Essaie un numéro entre 1 et 140.</p>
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
   <button class="vit" id="vit" type="button" aria-label="Vitesse de lecture" title="Changer la vitesse">1×</button>
   <a class="ib l-dl" id="ldl" href="#" download aria-label="Télécharger cette histoire" title="Télécharger"><svg viewBox="0 0 24 24" style="fill:none;stroke:var(--ink);stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg></a>
  </div>
 </div>
</div>
<script>
(function(){
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
var lignes=$$('.t'),N=lignes.length,aud=new Audio(),cur=-1,rate=1,RATES=[1,0.85,0.7],ls=window.localStorage;
aud.preload='none';aud.preservesPitch=true;aud.webkitPreservesPitch=true;
function T(n){return document.getElementById('h'+n)}
function fmt(t){t=Math.floor(t||0);return Math.floor(t/60)+':'+('0'+t%60).slice(-2)}
function partieDe(n){return n<=50?1:n<=100?2:3}
/* parties */
function montre(p,sansScroll){
 $$('.partie').forEach(function(s){s.hidden=String(s.dataset.p)!==String(p)});
 $$('.pl').forEach(function(b){b.setAttribute('aria-selected',String(b.dataset.p)===String(p));b.setAttribute('role','tab')});
 try{ls.setItem('ks_livre_p',p)}catch(e){}
 if(!sansScroll&&window.innerWidth<900)window.scrollTo({top:0,behavior:'smooth'});
}
$$('.pl').forEach(function(b){b.addEventListener('click',function(){q.value='';filtre();montre(b.dataset.p)})});
/* lecteur */
var L=$('#lecteur'),pp=$('#pp'),pb=$('#prog'),pb2=$('#prog2');
function maj(){
 var lit=cur>-1&&!aud.paused;
 L.classList.toggle('lit',lit);
 lignes.forEach(function(l,i){l.classList.toggle('actif',i===cur);l.classList.toggle('pause',i===cur&&!lit)});
 $$('.partie').forEach(function(s){s.classList.toggle('joue',lit&&cur>-1&&String(partieDe(cur+1))===s.dataset.p)});
 $('#prev').disabled=cur<=0;$('#next').disabled=cur<0||cur>=N-1;
}
function charge(i,lire){
 if(i<0||i>=N)return;cur=i;var n=i+1,l=lignes[i];
 aud.src='audio/'+('00'+n).slice(-3)+'.mp3';aud.playbackRate=rate;
 var ko=$('.ko',l).textContent,fr=$('.fr',l).textContent,p=partieDe(n),s=$('#p'+p);
 $('#lko').textContent=ko;$('#lfr').textContent='Histoire '+n+' · '+fr;$('#limg').textContent=n;
 var cs=getComputedStyle(s);L.style.setProperty('--c1',cs.getPropertyValue('--c1'));L.style.setProperty('--c2',cs.getPropertyValue('--c2'));
 var d=$('#ldl');d.href='audio/'+('00'+n).slice(-3)+'.mp3';d.setAttribute('download','coreen-au-quotidien-histoire-'+('00'+n).slice(-3)+'.mp3');
 L.classList.remove('l-vide');
 $$('.prog i').forEach(function(x){x.style.width='0'});$('#t1').textContent='0:00';$('#t2').textContent=fmt(parseInt($('.du',l).dataset.s||0));
 try{ls.setItem('ks_livre_last',n)}catch(e){}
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
$('#prev').addEventListener('click',function(){ if(aud.currentTime>4)aud.currentTime=0;else charge(cur-1,true)});
$('#next').addEventListener('click',function(){charge(cur+1,true)});
aud.addEventListener('play',maj);aud.addEventListener('pause',maj);
aud.addEventListener('ended',function(){ if(cur<N-1)charge(cur+1,true);else maj()});
aud.addEventListener('timeupdate',function(){
 if(!aud.duration)return;var p=100*aud.currentTime/aud.duration;
 $$('.prog i').forEach(function(x){x.style.width=p+'%'});
 $('#t1').textContent=fmt(aud.currentTime);$('#t2').textContent=fmt(aud.duration);pb.setAttribute('aria-valuenow',Math.round(p));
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
 navigator.mediaSession.setActionHandler('nexttrack',function(){charge(cur+1,true)});
 navigator.mediaSession.setActionHandler('previoustrack',function(){charge(cur-1,true)});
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
