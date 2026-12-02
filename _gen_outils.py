#!/usr/bin/env python3
"""Génère les pages-outils de nombres, d'heure et de date en coréen.
Elles réutilisent l'habillage de age-coreen.html (même feuille de style, mêmes classes ag-*) :
python3 _gen_outils.py   (depuis la racine du site)
Règle : tout le coréen affiché est CALCULÉ par le script de la page, jamais tapé à la main phrase par phrase.
Pas d'audio ici : la règle du site interdit la voix du navigateur, et ces textes ne sont pas dans le manifeste."""
import re, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent
BASE = (ROOT / "age-coreen.html").read_text(encoding="utf-8")
CSS_END = BASE.index("</style>") + len("</style>")
HEAD_SCRIPTS = BASE[: BASE.index("<title>")]          # doctype, thème, gate, meta de base
HEAD_STYLES = BASE[BASE.index('<link rel="preload" href="fonts/ks-fonts.css"'): CSS_END]

SIGNE_OK = ""

PAGES = [
    dict(
        slug="nombres-coreen",
        title="Écrire un nombre en coréen · chiffres sino-coréens et natifs · Korean Stories",
        desc="Entre un nombre : tu obtiens sa lecture en coréen (sino-coréen pour les prix et les dates, natif pour les objets et l'âge), avec la prononciation en lettres latines. Gratuit, sans inscription.",
        ogt="Un nombre en coréen : écris-le, lis-le, comprends lequel utiliser",
        kicker="Gratuit · sans inscription",
        h1="Un nombre <em>en coréen</em>",
        lead="Entre un nombre. Tu vois comment on le lit en coréen, pour un prix comme pour compter des objets.",
        form='<form class="ag-form" id="xForm" autocomplete="off" onsubmit="return false"><input type="number" id="xIn" inputmode="numeric" min="0" max="9999999999999" step="1" placeholder="Par exemple : 35000" aria-label="Un nombre entier"></form>',
        hint="Rien n'est envoyé nulle part : le calcul se fait dans ton navigateur.",
        empty="Ton nombre en coréen apparaîtra ici.",
        res='''<div class="ag-label">Nombre sino-coréen · <span lang="ko" class="kr">한자어 수</span></div>
        <div class="ag-kr"><div class="ag-kr-big" id="xSino" lang="ko"></div><div class="ag-kr-rom" id="xSinoRom"></div></div>
        <div class="ag-rep"><div class="ag-rep-l">Pour un prix</div><div class="ag-rep-kr" id="xWon" lang="ko"></div><div class="ag-rep-fr" id="xWonFr"></div></div>
        <div id="xNatBlock" hidden>
          <div class="ag-label" style="margin-top:18px">Nombre natif · <span lang="ko" class="kr">고유어 수</span></div>
          <div class="ag-kr"><div class="ag-kr-big" id="xNat" lang="ko"></div><div class="ag-kr-rom" id="xNatRom"></div></div>
          <div class="ag-rep"><div class="ag-rep-l">Devant un compteur (objets, personnes, âge)</div><div class="ag-rep-kr" id="xNatC" lang="ko"></div><div class="ag-rep-fr" id="xNatCFr"></div></div>
        </div>
        <div class="ag-copie" id="xNote"></div>''',
        sections=[
            ("Deux familles de nombres, <em>deux usages</em>", '''<p>Le coréen a deux séries de nombres. Les <strong>sino-coréens</strong> (<span lang="ko" class="kr">일, 이, 삼…</span>) servent pour les prix, les dates, les numéros de téléphone, les étages, les minutes. Les <strong>natifs</strong> (<span lang="ko" class="kr">하나, 둘, 셋…</span>) servent pour compter des objets, des personnes, des animaux, pour l'âge et pour les heures.</p>
<p>Les natifs s'arrêtent à 99 : au-delà, on revient au sino-coréen. C'est pourquoi l'outil ne te propose le nombre natif que de 1 à 99.</p>'''),
            ("Comment le lire", '''<p>Le sino-coréen se construit comme un calcul : <span lang="ko" class="kr">삼십오</span> est « trois-dix-cinq », donc 35. On compte par blocs de quatre chiffres (<span lang="ko" class="kr">만</span> = 10 000, <span lang="ko" class="kr">억</span> = 100 000 000), pas par blocs de trois comme en français.</p>
<p>Avec un compteur, quatre natifs se raccourcissent : <span lang="ko" class="kr">하나 → 한</span>, <span lang="ko" class="kr">둘 → 두</span>, <span lang="ko" class="kr">셋 → 세</span>, <span lang="ko" class="kr">넷 → 네</span>, et <span lang="ko" class="kr">스물 → 스무</span> pour vingt.</p>'''),
        ],
        faq=[
            ("Quand utiliser les nombres sino-coréens ?", "Pour les prix en won, les dates, les mois, les numéros de téléphone, les étages et les minutes. Exemple : 35 000 won se lit avec le sino-coréen."),
            ("Quand utiliser les nombres natifs ?", "Pour compter des objets, des personnes et des animaux avec un compteur, pour dire son âge et pour les heures. Ils existent de 1 à 99 seulement."),
            ("Pourquoi 스물 devient 스무 ?", "Devant un compteur comme 살 (âge) ou 개 (objets), vingt prend la forme courte 스무 : on dit 스무 살, jamais 스물 살."),
            ("Comment lit-on 10 000 en coréen ?", "On dit simplement 만, sans « un » devant. Les grands nombres coréens se comptent par groupes de quatre chiffres : 만 (10 000), 억 (100 millions), 조 (1 000 milliards)."),
        ],
        nxt=("Tu sais compter. Maintenant, dis l'heure.", "heure-coreen.html", "Dire l'heure en coréen →", "lecon42.html", "La leçon sur l'heure, les jours et les mois"),
        js=r'''
var SD=['영','일','이','삼','사','오','육','칠','팔','구'];
var SR={'영':'yeong','일':'il','이':'i','삼':'sam','사':'sa','오':'o','육':'yuk','칠':'chil','팔':'pal','구':'gu','십':'sip','백':'baek','천':'cheon','만':'man','억':'eok','조':'jo','원':'won'};
var NU=['','하나','둘','셋','넷','다섯','여섯','일곱','여덟','아홉'], NUC=['','한','두','세','네','다섯','여섯','일곱','여덟','아홉'];
var NT=['','열','스물','서른','마흔','쉰','예순','일흔','여든','아흔'];
var NR={'하나':'hana','둘':'dul','셋':'set','넷':'net','다섯':'daseot','여섯':'yeoseot','일곱':'ilgop','여덟':'yeodeol','아홉':'ahop','열':'yeol','스물':'seumul','서른':'seoreun','마흔':'maheun','쉰':'swin','예순':'yesun','일흔':'ilheun','여든':'yeodeun','아흔':'aheun','한':'han','두':'du','세':'se','네':'ne','스무':'seumu'};
function groupe(g){var th=Math.floor(g/1000),h=Math.floor(g/100)%10,t=Math.floor(g/10)%10,o=g%10,s='';
  if(th)s+=(th>1?SD[th]:'')+'천'; if(h)s+=(h>1?SD[h]:'')+'백'; if(t)s+=(t>1?SD[t]:'')+'십'; if(o)s+=SD[o]; return s;}
function sino(n){ if(n===0)return '영'; var U=['','만','억','조'],out=[],i=0,gs=[];
  while(n>0){gs.push(n%10000);n=Math.floor(n/10000);}
  for(i=gs.length-1;i>=0;i--){ if(!gs[i])continue; var s=groupe(gs[i]); if(gs[i]===1&&U[i]==='만')s=''; out.push(s+U[i]); } return out.join(' '); }
function romSino(s){return s.split(' ').map(function(b){return b.split('').map(function(c){return SR[c]||c;}).join('-');}).join(' ');}
function natif(n,compteur){ if(n<1||n>99)return ''; var t=Math.floor(n/10),o=n%10; if(compteur&&n===20)return '스무'; return NT[t]+(compteur?NUC[o]:NU[o]); }
function romNat(s){var out=[],i=0,toks=['스무','스물','서른','마흔','예순','일흔','여든','아흔','열','쉰','하나','다섯','여섯','일곱','여덟','아홉','둘','셋','넷','한','두','세','네'];
  while(i<s.length){var f=false;for(var k=0;k<toks.length;k++){if(s.indexOf(toks[k],i)===i){out.push(NR[toks[k]]);i+=toks[k].length;f=true;break;}} if(!f)i++;} return out.join(' ');}
var el=function(id){return document.getElementById(id);};
function rendre(){var raw=el('xIn').value.trim();
  if(raw===''){el('xEmpty').hidden=false;el('xErr').hidden=true;el('xRes').hidden=true;return;}
  var n=Number(raw);
  if(!isFinite(n)||n<0||Math.floor(n)!==n||n>9999999999999){el('xEmpty').hidden=true;el('xRes').hidden=true;el('xErr').hidden=false;el('xErr').textContent='Entre un nombre entier entre 0 et 9 999 999 999 999.';return;}
  el('xEmpty').hidden=true;el('xErr').hidden=true;el('xRes').hidden=false;
  var s=sino(n); el('xSino').textContent=s; el('xSinoRom').textContent=romSino(s)+'  (syllabe par syllabe)';
  el('xWon').textContent=s+' 원'; el('xWonFr').textContent=n.toLocaleString('fr-FR')+' wons';
  var nb=el('xNatBlock'); if(n>=1&&n<=99){var a=natif(n,false),c=natif(n,true); nb.hidden=false; el('xNat').textContent=a; el('xNatRom').textContent=romNat(a);
    el('xNatC').textContent=c+' 개 · '+c+' 살'; el('xNatCFr').textContent=n+' objets · '+n+' ans';
    el('xNote').textContent='Pour les objets et l’âge, on emploie le nombre natif.';} else {nb.hidden=true;
    el('xNote').textContent=n===0?'Zéro se dit 영 (ou 공 pour un numéro de téléphone).':'Au-delà de 99, le coréen n’a plus de nombre natif : on utilise le sino-coréen, même pour compter.';}
}
el('xIn').addEventListener('input',rendre); rendre();
''',
    ),
    dict(
        slug="heure-coreen",
        title="Dire l'heure en coréen · 몇 시예요 · Korean Stories",
        desc="Choisis une heure : tu obtiens comment la dire en coréen (heures en nombres natifs, minutes en sino-coréens, 오전/오후, 반), avec la prononciation. Gratuit, sans inscription.",
        ogt="Quelle heure est-il en coréen ? Choisis une heure, lis-la",
        kicker="Gratuit · sans inscription",
        h1="Dire l'heure <em>en coréen</em>",
        lead="Choisis une heure. Tu vois comment la dire, et pourquoi on mélange deux séries de nombres.",
        form='<form class="ag-form" id="xForm" autocomplete="off" onsubmit="return false"><input type="time" id="xIn" aria-label="Une heure"></form>',
        hint="Rien n'est envoyé nulle part : le calcul se fait dans ton navigateur.",
        empty="L'heure en coréen apparaîtra ici.",
        res='''<div class="ag-label">Il est… · <span lang="ko" class="kr">지금 몇 시예요?</span></div>
        <div class="ag-kr"><div class="ag-kr-big" id="xKr" lang="ko"></div><div class="ag-kr-rom" id="xRom"></div></div>
        <div class="ag-rep" id="xAltB" hidden><div class="ag-rep-l">Autre façon de le dire</div><div class="ag-rep-kr" id="xAlt" lang="ko"></div><div class="ag-rep-fr" id="xAltFr"></div></div>
        <div class="ag-copie" id="xNote"></div>''',
        sections=[
            ("Les heures en natif, les minutes en <em>sino-coréen</em>", '''<p>Pour dire l'heure, le coréen mélange les deux séries : les <strong>heures</strong> se disent avec les nombres natifs (<span lang="ko" class="kr">한 시, 두 시, 세 시…</span>) et les <strong>minutes</strong> avec les nombres sino-coréens (<span lang="ko" class="kr">십 분, 이십 분, 삼십 분…</span>). Exemple : <span lang="ko" class="kr">세 시 이십 분</span> pour 3 h 20.</p>
<p>Les mots <span lang="ko" class="kr">시</span> (heure) et <span lang="ko" class="kr">분</span> (minute) restent après le nombre. Pour la demi-heure, on dit souvent <span lang="ko" class="kr">반</span> : <span lang="ko" class="kr">세 시 반</span>.</p>'''),
            ("Matin, après-midi", '''<p><span lang="ko" class="kr">오전</span> (matin) et <span lang="ko" class="kr">오후</span> (après-midi) se placent <strong>avant</strong> l'heure : <span lang="ko" class="kr">오후 세 시</span> = 15 h. Dans la conversation, on compte surtout sur 12 heures ; le format 24 h (<span lang="ko" class="kr">열다섯 시</span> pour 15 h) se rencontre plutôt dans les horaires officiels.</p>'''),
        ],
        faq=[
            ("Comment demande-t-on l'heure en coréen ?", "On dit 지금 몇 시예요 ?, littéralement « maintenant, combien d'heures est-ce ? »."),
            ("Pourquoi les heures et les minutes n'utilisent-elles pas les mêmes nombres ?", "Parce que le coréen emploie les nombres natifs pour compter les heures, comme pour les objets, et les nombres sino-coréens pour les minutes, comme pour les dates ou les prix."),
            ("Comment dit-on « et demie » ?", "Avec 반 : 세 시 반 veut dire 3 h 30. On peut aussi dire 세 시 삼십 분, qui est plus précis."),
            ("Comment dit-on midi et minuit ?", "Midi se dit 정오 (ou 낮 열두 시), minuit 자정 (ou 밤 열두 시)."),
        ],
        nxt=("Tu sais dire l'heure. Passons à la date.", "date-coreen.html", "Dire la date en coréen →", "lecon42.html", "La leçon sur l'heure, les jours et les mois"),
        js=r'''
var NUC=['','한','두','세','네','다섯','여섯','일곱','여덟','아홉','열','열한','열두'];
var HR={'한':'han','두':'du','세':'se','네':'ne','다섯':'daseot','여섯':'yeoseot','일곱':'ilgop','여덟':'yeodeol','아홉':'ahop','열':'yeol','열한':'yeol-han','열두':'yeol-du'};
var SD=['','일','이','삼','사','오','육','칠','팔','구'],SR={'일':'il','이':'i','삼':'sam','사':'sa','오':'o','육':'yuk','칠':'chil','팔':'pal','구':'gu','십':'sip'};
function minutes(m){var t=Math.floor(m/10),o=m%10,s=''; if(t)s+=(t>1?SD[t]:'')+'십'; if(o)s+=SD[o]; return s;}
function romSino(s){return s.split('').map(function(c){return SR[c]||c;}).join('-');}
var el=function(id){return document.getElementById(id);};
function rendre(){var v=el('xIn').value; if(!v){el('xEmpty').hidden=false;el('xRes').hidden=true;return;}
  var p=v.split(':'),h=parseInt(p[0],10),m=parseInt(p[1],10); el('xEmpty').hidden=true;el('xRes').hidden=false;
  el('xAltB').hidden=true; el('xNote').textContent='';
  if(m===0&&h===0){el('xKr').textContent='자정'; el('xRom').textContent='jajeong'; el('xAlt').textContent='밤 열두 시'; el('xAltFr').textContent='minuit : « nuit, douze heures »'; el('xAltB').hidden=false; return;}
  if(m===0&&h===12){el('xKr').textContent='정오'; el('xRom').textContent='jeongo'; el('xAlt').textContent='낮 열두 시'; el('xAltFr').textContent='midi : « jour, douze heures »'; el('xAltB').hidden=false; return;}
  var per=h<12?'오전':'오후', h12=h%12||12, hh=NUC[h12];
  var base=per+' '+hh+' 시', rom=(h<12?'ojeon':'ohu')+' '+HR[hh]+' si';
  if(m===0){el('xKr').textContent=base+' 정각'; el('xRom').textContent=rom+' jeonggak'; el('xNote').textContent='정각 veut dire « pile ».';}
  else {var ms=minutes(m); el('xKr').textContent=base+' '+ms+' 분'; el('xRom').textContent=rom+' '+romSino(ms)+' bun';
    if(m===30){el('xAlt').textContent=base+' 반'; el('xAltFr').textContent='3 h 30 se dit aussi avec 반, « la moitié »'.replace('3 h 30',h12+' h 30'); el('xAltB').hidden=false;}
  }
  el('xNote').textContent=(el('xNote').textContent||'')+(h<12?'':' ')+ (h>=12?'Après-midi et soir : 오후. À l\u2019oral, on compte surtout sur 12 heures.':'Avant midi : 오전.');
}
el('xIn').addEventListener('input',rendre); rendre();
''',
    ),
    dict(
        slug="date-coreen",
        title="Dire la date en coréen · jours, mois, années · Korean Stories",
        desc="Choisis une date : tu obtiens comment la dire en coréen (année, mois, jour, jour de la semaine), y compris les mois irréguliers 유월 et 시월. Gratuit, sans inscription.",
        ogt="La date en coréen : choisis un jour, lis-le à voix haute",
        kicker="Gratuit · sans inscription",
        h1="La date <em>en coréen</em>",
        lead="Choisis une date. Tu vois comment l'écrire et la lire en coréen, avec le jour de la semaine.",
        form='<form class="ag-form" id="xForm" autocomplete="off" onsubmit="return false"><input type="date" id="xIn" aria-label="Une date"></form>',
        hint="Rien n'est envoyé nulle part : le calcul se fait dans ton navigateur.",
        empty="La date en coréen apparaîtra ici.",
        res='''<div class="ag-label">On est le… · <span lang="ko" class="kr">오늘은 며칠이에요?</span></div>
        <div class="ag-kr"><div class="ag-kr-big" id="xKr" lang="ko"></div><div class="ag-kr-rom" id="xRom"></div></div>
        <div class="ag-rep"><div class="ag-rep-l">À voix haute</div><div class="ag-rep-kr" id="xLu" lang="ko"></div><div class="ag-rep-fr" id="xLuRom"></div></div>
        <div class="ag-copie" id="xNote"></div>''',
        sections=[
            ("L'ordre est <em>l'inverse</em> du nôtre", '''<p>En coréen, on va du plus grand au plus petit : l'<strong>année</strong> (<span lang="ko" class="kr">년</span>), puis le <strong>mois</strong> (<span lang="ko" class="kr">월</span>), puis le <strong>jour</strong> (<span lang="ko" class="kr">일</span>), et le jour de la semaine à la fin. Tout se lit avec les nombres sino-coréens.</p>'''),
            ("Deux mois à connaître par cœur", '''<p>Les mois se forment avec le nombre et <span lang="ko" class="kr">월</span>, sauf deux : juin se dit <span lang="ko" class="kr">유월</span> (et non 육월) et octobre <span lang="ko" class="kr">시월</span> (et non 십월). L'outil applique ces deux exceptions pour toi.</p>'''),
        ],
        faq=[
            ("Comment demande-t-on la date en coréen ?", "On dit 오늘은 며칠이에요 ?, « quel jour du mois sommes-nous aujourd'hui ? »."),
            ("Pourquoi juin se dit-il 유월 et non 육월 ?", "C'est une exception d'écriture : 육월 est devenu 유월 à l'usage. Octobre suit la même logique : 시월 au lieu de 십월."),
            ("Comment dit-on les jours de la semaine ?", "Avec 요일 après un idéogramme : 월요일 (lundi), 화요일 (mardi), 수요일 (mercredi), 목요일 (jeudi), 금요일 (vendredi), 토요일 (samedi), 일요일 (dimanche)."),
            ("Comment écrit-on une date en coréen ?", "En allant de l'année au jour : 2026년 12월 1일. L'année vient en premier, le contraire du français."),
        ],
        nxt=("Tu sais dire la date. Et les prix ?", "prix-coreen.html", "Lire un prix en wons →", "lecon42.html", "La leçon sur l'heure, les jours et les mois"),
        js=r'''
var SD=['','일','이','삼','사','오','육','칠','팔','구'];
var SR={'일':'il','이':'i','삼':'sam','사':'sa','오':'o','육':'yuk','칠':'chil','팔':'pal','구':'gu','십':'sip','백':'baek','천':'cheon','영':'yeong'};
var JOURS=['일요일','월요일','화요일','수요일','목요일','금요일','토요일'],JR=['il-yo-il','wol-yo-il','hwa-yo-il','su-yo-il','mok-yo-il','geum-yo-il','to-yo-il'];
function groupe(g){var th=Math.floor(g/1000),h=Math.floor(g/100)%10,t=Math.floor(g/10)%10,o=g%10,s='';
  if(th)s+=(th>1?SD[th]:'')+'천'; if(h)s+=(h>1?SD[h]:'')+'백'; if(t)s+=(t>1?SD[t]:'')+'십'; if(o)s+=SD[o]; return s;}
function sino(n){return groupe(n);}
function rom(s){return s.split('').map(function(c){return SR[c]||c;}).join('-');}
var el=function(id){return document.getElementById(id);};
function rendre(){var v=el('xIn').value; if(!v){el('xEmpty').hidden=false;el('xRes').hidden=true;return;}
  var p=v.split('-'),y=parseInt(p[0],10),m=parseInt(p[1],10),d=parseInt(p[2],10); if(y>9999||y<1000){el('xEmpty').hidden=false;el('xRes').hidden=true;return;}
  el('xEmpty').hidden=true;el('xRes').hidden=false;
  var wd=new Date(y,m-1,d).getDay(), mois=(m===6)?'유월':(m===10)?'시월':sino(m)+'월', moisR=(m===6)?'yu-wol':(m===10)?'si-wol':rom(sino(m))+'-wol';
  var ys=sino(y), ds=sino(d);
  el('xKr').textContent=y+'년 '+m+'월 '+d+'일 '+JOURS[wd];
  el('xRom').textContent='';
  el('xLu').textContent=ys+'년 '+mois+' '+ds+'일 '+JOURS[wd];
  el('xLuRom').textContent=rom(ys)+'-nyeon '+moisR+' '+rom(ds)+'-il '+JR[wd];
  el('xNote').textContent=(m===6||m===10)?'Attention : '+(m===6?'juin = 유월':'octobre = 시월')+', une exception.':'';
}
el('xIn').addEventListener('input',rendre); rendre();
''',
    ),
    dict(
        slug="prix-coreen",
        title="Lire un prix en wons · dire combien ça coûte en coréen · Korean Stories",
        desc="Entre un prix en wons : tu obtiens comment le lire en coréen, la phrase à dire en boutique et le détail en billets et pièces coréens. Gratuit, sans inscription.",
        ogt="Un prix en wons : lis-le en coréen comme au marché",
        kicker="Gratuit · sans inscription",
        h1="Un prix <em>en wons</em>",
        lead="Tape un prix. Tu vois comment le dire en coréen, et avec quels billets le payer.",
        form='<form class="ag-form" id="xForm" autocomplete="off" onsubmit="return false"><input type="number" id="xIn" inputmode="numeric" min="1" max="9999999999" step="10" placeholder="Par exemple : 12500" aria-label="Un prix en wons"></form>',
        hint="Rien n'est envoyé nulle part : le calcul se fait dans ton navigateur.",
        empty="Ton prix en coréen apparaîtra ici.",
        res='''<div class="ag-label">Le prix · <span lang="ko" class="kr">가격</span></div>
        <div class="ag-kr"><div class="ag-kr-big" id="xKr" lang="ko"></div><div class="ag-kr-rom" id="xRom"></div></div>
        <div class="ag-rep"><div class="ag-rep-l">En boutique</div><div class="ag-rep-kr" id="xPh" lang="ko"></div><div class="ag-rep-fr" id="xPhFr"></div></div>
        <div class="ag-rep"><div class="ag-rep-l">Pour payer juste</div><div class="ag-rep-kr" id="xBil" lang="ko"></div><div class="ag-rep-fr" id="xBilFr"></div></div>
        <div class="ag-copie" id="xNote"></div>''',
        sections=[
            ("Un prix se lit en <em>sino-coréen</em>", '''<p>Les prix se disent avec les nombres sino-coréens (<span lang="ko" class="kr">일, 이, 삼…</span>), suivis de <span lang="ko" class="kr">원</span>, le won. On compte par blocs de quatre chiffres : <span lang="ko" class="kr">만</span> vaut 10 000, si bien que 35 000 wons se lisent <span lang="ko" class="kr">삼만 오천 원</span>, « trois dix-mille, cinq mille wons ».</p>
<p>Devant <span lang="ko" class="kr">십, 백, 천, 만</span>, on ne dit pas « un » : 1 000 wons, c'est <span lang="ko" class="kr">천 원</span>, et 10 000 wons, <span lang="ko" class="kr">만 원</span>.</p>'''),
            ("Les billets et les pièces", '''<p>Il existe quatre billets : <span lang="ko" class="kr">오만 원</span> (50 000), <span lang="ko" class="kr">만 원</span> (10 000), <span lang="ko" class="kr">오천 원</span> (5 000) et <span lang="ko" class="kr">천 원</span> (1 000). Les pièces courantes valent 500, 100, 50 et 10 wons : c'est pourquoi un prix coréen se termine presque toujours par un zéro.</p>
<p>Pour parler d'un billet, on ajoute <span lang="ko" class="kr">짜리</span> : <span lang="ko" class="kr">만 원짜리</span>, « un billet de 10 000 wons », ou un article qui coûte 10 000 wons.</p>'''),
        ],
        faq=[
            ("Comment demande-t-on le prix en coréen ?", "On dit 얼마예요 ?, « combien est-ce ? ». En montrant l'objet : 이거 얼마예요 ?"),
            ("Comment dit-on « c'est trop cher » ?", "너무 비싸요. Sur un marché traditionnel, on peut ajouter 좀 깎아 주세요, « faites-moi un petit prix » ; dans les magasins, les prix sont fixes."),
            ("Pourquoi dit-on 만 원 et pas 일만 원 ?", "Parce que devant 십, 백, 천 et 만, le chiffre un ne se prononce pas : 천 원, 만 원. On le garde en revanche devant 억 : 일억 원."),
            ("Que veut dire 짜리 ?", "짜리 indique la valeur d'un billet ou d'un article : 오천 원짜리 est un billet de 5 000 wons, ou une chose qui coûte 5 000 wons."),
        ],
        nxt=("Prêt pour le marché ?", "histoire2-extrait.html", "Lire l'histoire « Au marché » →", "nombres-coreen.html", "Écrire n'importe quel nombre en coréen"),
        js=r'''
var SD=['영','일','이','삼','사','오','육','칠','팔','구'];
var SR={'영':'yeong','일':'il','이':'i','삼':'sam','사':'sa','오':'o','육':'yuk','칠':'chil','팔':'pal','구':'gu','십':'sip','백':'baek','천':'cheon','만':'man','억':'eok'};
function groupe(g){var th=Math.floor(g/1000),h=Math.floor(g/100)%10,t=Math.floor(g/10)%10,o=g%10,s='';
  if(th)s+=(th>1?SD[th]:'')+'천'; if(h)s+=(h>1?SD[h]:'')+'백'; if(t)s+=(t>1?SD[t]:'')+'십'; if(o)s+=SD[o]; return s;}
function sino(n){ var U=['','만','억'],out=[],gs=[],i;
  while(n>0){gs.push(n%10000);n=Math.floor(n/10000);}
  for(i=gs.length-1;i>=0;i--){ if(!gs[i])continue; var s=groupe(gs[i]); if(gs[i]===1&&U[i]==='만')s=''; out.push(s+U[i]); } return out.join(' '); }
function rom(s){return s.split(' ').map(function(b){return b.split('').map(function(c){return SR[c]||c;}).join('-');}).join(' ');}
var VAL=[50000,10000,5000,1000,500,100,50,10];
var NOM={50000:'오만 원',10000:'만 원',5000:'오천 원',1000:'천 원',500:'오백 원',100:'백 원',50:'오십 원',10:'십 원'};
var el=function(id){return document.getElementById(id);};
function rendre(){var raw=el('xIn').value.trim();
  if(raw===''){el('xEmpty').hidden=false;el('xErr').hidden=true;el('xRes').hidden=true;return;}
  var n=Number(raw);
  if(!isFinite(n)||n<1||Math.floor(n)!==n||n>9999999999){el('xEmpty').hidden=true;el('xRes').hidden=true;el('xErr').hidden=false;el('xErr').textContent='Entre un prix entier entre 1 et 9 999 999 999 wons.';return;}
  el('xEmpty').hidden=true;el('xErr').hidden=true;el('xRes').hidden=false;
  var s=sino(n); el('xKr').textContent=s+' 원'; el('xRom').textContent=rom(s)+' won';
  el('xPh').textContent='이거 '+s+' 원이에요.'; el('xPhFr').textContent='« Ça coûte '+n.toLocaleString('fr-FR')+' wons. » Pour demander le prix : 이거 얼마예요 ?';
  var r=n,parts=[],fr=[];
  VAL.forEach(function(v){var k=Math.floor(r/v); if(k){r-=k*v; parts.push(NOM[v]+(v>=1000?'짜리 '+k+'장':'짜리 '+k+'개')); fr.push(k+' × '+v.toLocaleString('fr-FR')+(v>=1000?' (billet)':' (pièce)'));}});
  if(n>500000){el('xBil').textContent='카드로 할게요.'; el('xBilFr').textContent='Au-delà de 500 000 wons, on paie plutôt par carte : « je vais payer par carte ».';}
  else {el('xBil').textContent=parts.join(', '); el('xBilFr').textContent=fr.join(' + ');}
  el('xNote').textContent=n>500000?'':r?'La plus petite pièce vaut 10 wons : les prix coréens se terminent par un zéro.':'On compte les billets avec 장 et les pièces avec 개.';
}
el('xIn').addEventListener('input',rendre); rendre();
''',
    ),
]


def build(p):
    h = HEAD_SCRIPTS
    url = "https://koreanstories.fr/%s.html" % p["slug"]
    h += '<title>%s</title>\n  <link rel="canonical" href="%s"/>\n' % (p["title"], url)
    h += '  <meta name="description" content="%s"/>\n' % p["desc"]
    h += '  <meta property="og:title" content="%s"/>\n  <meta property="og:description" content="%s"/>\n  <meta property="og:type" content="website"/>\n' % (p["ogt"], p["desc"])
    h += '<meta property="og:image" content="https://koreanstories.fr/Logo/Logo - KoreanStories.png"/>\n<meta name="twitter:image" content="https://koreanstories.fr/Logo/Logo - KoreanStories.png"/>\n'
    h += '  <meta property="og:locale" content="fr_FR"/>\n  <meta property="og:site_name" content="Korean Stories"/>\n  <meta property="og:url" content="%s"/>\n  <meta name="twitter:card" content="summary"/>\n' % url
    ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in p["faq"]]}
    h += '<script type="application/ld+json">%s</script>\n' % json.dumps(ld, ensure_ascii=False)
    h += HEAD_STYLES + "\n</head>\n<body>\n\n<main id=\"contenu\" tabindex=\"-1\">\n"
    h += '<div class="ag-hero">\n  <span class="ag-kicker">%s</span>\n  <h1>%s</h1>\n  <p class="lead">%s</p>\n  %s\n  <p class="ag-hint">%s</p>\n</div>\n' % (
        p["kicker"], p["h1"], p["lead"], p["form"], p["hint"])
    h += '<div class="pw">\n  <div class="ag-out"><div class="ag-card">\n    <div class="ag-empty" id="xEmpty">%s</div>\n    <div class="ag-err" id="xErr" hidden></div>\n    <div id="xRes" hidden>\n      %s\n    </div>\n  </div></div>\n' % (p["empty"], p["res"])
    for t, body in p["sections"]:
        h += '\n  <div class="ag-sec">\n    <h2>%s</h2>\n    %s\n  </div>\n' % (t, body)
    h += '\n  <div class="ag-sec">\n    <h2>Les questions <em>qu\'on se pose</em></h2>\n    <div class="ag-faq">\n'
    for q, a in p["faq"]:
        h += '      <details class="ag-q">\n        <summary>%s</summary>\n        <p>%s</p>\n      </details>\n' % (q, a)
    h += '    </div>\n  </div>\n'
    t1, href1, lab1, href2, lab2 = p["nxt"]
    h += '\n  <div class="ag-next">\n    <h2>%s</h2>\n    <p>La suite est gratuite.</p>\n    <a class="cta" href="%s">%s</a>\n    <a class="cta2" href="%s">%s</a>\n  </div>\n</div>\n</main>\n' % (t1, href1, lab1, href2, lab2)
    h += '<script src="ks.js" defer></script>\n<script>(function(){\'use strict\';\n%s\n})();</script>\n</body>\n</html>\n' % p["js"]
    (ROOT / (p["slug"] + ".html")).write_text(h, encoding="utf-8")
    print("écrit", p["slug"] + ".html", len(h))


if __name__ == "__main__":
    for p in PAGES:
        build(p)
