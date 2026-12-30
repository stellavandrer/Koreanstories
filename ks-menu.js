/* ═══════════════════════════════════════════════════════════════════
   ks-menu.js — Menu hamburger global à sous-catégories.
   S'injecte tout seul : un bouton hamburger (dans la barre du haut .bar,
   sinon flottant) + un tiroir latéral organisé en rubriques.
   Réutilisable sur n'importe quelle page (charge le script, c'est tout).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__ksMenuLoaded) return;
  window.__ksMenuLoaded = true;

  /* ── Icônes (chemins SVG 24×24, stroke) ── */
  var IC = {
    learn:'<path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>',
    album:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    book:'<path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/>',
    dico:'<path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/><line x1="12" y1="7" x2="12" y2="21"/>',
    hangeul:'<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    grammar:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
    speak:'<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 010 7.07"/>',
    bolt:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    mix:'<path d="M16 3h5v5"/><path d="M21 3l-7 7"/><path d="M8 21H3v-5"/><path d="M3 21l7-7"/>',
    check:'<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>',
    refresh:'<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/>',
    pen:'<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18z"/><path d="M2 2l7.586 7.586"/>',
    cards:'<rect x="2" y="7" width="15" height="13" rx="2"/><path d="M7 7V5a2 2 0 012-2h11a2 2 0 012 2v11a2 2 0 01-2 2h-2"/>',
    star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    livret:'<path d="M4 3h10l5 5v13a1 1 0 01-1 1H4a1 1 0 01-1-1V4a1 1 0 011-1z"/><polyline points="14 3 14 8 19 8"/><line x1="7" y1="13" x2="15" y2="13"/><line x1="7" y1="17" x2="12" y2="17"/>',
    /* Même flamme que le compteur de série d'app.html : un seul symbole de
       série sur tout le site. */
    flamme:'<path d="M8.5 14.5A2.5 2.5 0 0011 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 01-7 7c-1.9 0-3.5-.5-4.8-1.5L8.5 14.5z"/>',
    chart:'<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0z"/><path d="M5 9a2 2 0 01-2-2V5h4M19 9a2 2 0 002-2V5h-4"/>',
    rank:'<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    user:'<path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>',
    help:'<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    /* Le tracé nommé « crown » dessinait une maison : Premium et TOPIK
       portaient donc tous deux une icône de maison. Vraie couronne ici,
       et une médaille pour l'examen. */
    crown:'<path d="M3 19h18"/><path d="M3 19l-1.2-9.6 5.9 3.8L12 4.4l4.3 8.8 5.9-3.8L21 19"/>',
    medaille:'<circle cx="12" cy="9" r="5.5"/><path d="M8.6 13.6L7.2 21.5 12 19l4.8 2.5-1.4-7.9"/>'
  };

  /* Un item : [href, libellé, icône, marque]. La marque 'or' signale une page
     à part (le Livret, seul produit à l'unité) : icône dorée + pastille.
     grid:true → la section s'affiche en deux colonnes. Réservé aux rubriques
     qu'on consulte de temps en temps : elles tenaient chacune une pleine
     colonne et repoussaient tout le reste hors de l'écran. */
  var SECTIONS = [
    /* Le Parcours porte une etiquette parce qu'il n'est pas une rubrique parmi
       sept : c'est le fil a suivre, et tout le reste vient en complement.
       Retour d'une cliente (2026-10) : « tout est un peu fouilli, il y a
       tellement de choses que je ne sais pas trop ou regarder ». Le menu
       etait pourtant deja range en quatre sections, et le tableau de bord
       n'offre que 7 destinations -- ce n'etait donc pas l'encombrement.
       Ce qui manquait, c'est de dire lequel des sept est la colonne
       vertebrale. */
    { title:'Apprendre', items:[
      ['cours.html','Parcours',IC.learn,null,'À SUIVRE'],
      ['histoires.html','Histoires',IC.book],
      ['vocabulaire.html','Vocabulaire par thème',IC.cards],
      ['dictionnaire.html','Dictionnaire',IC.dico],
      ['grammaire.html','Grammaire',IC.grammar]
    ]},
    /* Hangeul (tableau de référence) et les PDF à imprimer : utiles, mais pas
       à chaque visite. Ils quittent la liste visible pour la garder à 5 lignes. */
    { title:'Ressources', sub:true, items:[
      ['hangeul.html','Hangeul',IC.hangeul],
      /* Une seule entree pour TOUT ce qui s'imprime — livrets ET fiches.
         Avant : « Livret A1 a imprimer » ici, plus « Ressources » dans la
         liste secondaire : deux lignes pour la meme idee, et chaque nouveau
         livret (A2, puis B1, B2) en aurait ajoute une. Le menu grossissait
         a chaque parution. ressources.html accueille desormais les livrets
         en haut et les 30 fiches Premium en dessous : le menu, lui, ne bouge plus. */
      ['ressources.html','Livrets & fiches',IC.livret,'or','PDF']
    ]},
    /* Trois entrees de cette section se ressemblaient de nom : « Defi du
       jour », « Mix du jour » et « Revisions ». Ce sont pourtant trois
       choses differentes : un jeu chronometre, un quiz quotidien pioche
       dans ce qu'on a appris, et la repetition espacee. La troisieme
       portait le nom le plus vague pour l'outil le plus precis ; elle
       reprend celui qu'elle se donne elle-meme, « Revision
       intelligente ». Les libelles viennent des pages, pas d'ici. */
    { title:'Pratiquer', sub:true, items:[
      ['challenge.html','Défi du jour',IC.bolt],
      ['speaking.html','Speaking Practice',IC.speak],
      ['topik.html','Examen blanc TOPIK',IC.medaille],
      ['daily-mix.html','Mix du jour',IC.mix],
      ['exercice.html','Exercices',IC.check],
      ['revision.html','Révision intelligente',IC.refresh],
      ['ecriture.html','Écriture',IC.pen]
    ]},
    { title:'Outils gratuits', sub:true, items:[
      ['prenom-coreen.html','Ton prénom en coréen',IC.user],
      ['age-coreen.html','Ton âge coréen',IC.chart],
      ['nombres-coreen.html','Un nombre en coréen',IC.mix],
      ['heure-coreen.html','L\u2019heure en coréen',IC.refresh],
      ['prix-coreen.html','Les prix en wons',IC.refresh],
      ['date-coreen.html','La date en coréen',IC.cards]
    ]},
    { title:'Mon compte', grid:true, items:[
      ['progression.html','Ma progression',IC.chart],
      ['mes-mots.html','Bibliothèque',IC.star],
      ['profil.html','Profil',IC.user],
      ['reglages.html','Réglages',IC.gear],
      ['#premium','Premium',IC.crown]
    ]}
  ];

  /* Contenu et support : accessibles, mais en liens discrets plutot qu'en
     lignes pleines — ce ne sont pas des outils d'apprentissage et ils
     allongeaient le tiroir d'autant. */
  var SECONDARY = [
    ['boutique.html','Boutique'],
    ['blog.html','Blog'],
    ['aide.html','Aide'],
    ['a-propos.html','À propos'],
    ['avis.html','Avis']
  ];

  var here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

  /* ── Styles ── */
  var css = [
    '.ksm-btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 13px;border-radius:100px;background:var(--goldbg,#FBF2E3);border:1.5px solid var(--gold,#C9A96E);cursor:pointer;color:var(--gold-text,#71582B);font:700 12.5px/1 inherit;flex-shrink:0;-webkit-tap-highlight-color:transparent;transition:.15s}',
    '.ksm-btn:hover{filter:brightness(.97)}',
    '.ksm-btn .ksm-ico{display:flex;flex-direction:column;justify-content:center;gap:3px;width:15px}',
    '.ksm-btn .ksm-ico i{display:block;height:2px;border-radius:2px;background:currentColor}',
    '.ksm-btn .ksm-txt{letter-spacing:.01em}',
    '.ksm-btn.ksm-float{position:fixed;top:calc(10px + env(safe-area-inset-top));left:12px;z-index:1200;background:var(--surf,#fff);border-color:var(--gold-text,#71582B);box-shadow:0 4px 14px rgba(0,0,0,.16);height:38px;padding:0 15px}',
    '.ksm-side-btn{display:flex;align-items:center;gap:12px;width:100%;padding:11px 14px;border-radius:12px;border:1px dashed var(--bd,#DAE3F2);background:transparent;color:var(--t2,#475E78);font:600 14px/1 inherit;cursor:pointer;margin-top:6px}',
    '.ksm-side-btn:hover{border-color:var(--gold-text,#71582B);color:var(--gold-text,#806238)}',
    '.ksm-side-btn svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;flex-shrink:0}',
    '.ksm-overlay{position:fixed;inset:0;background:rgba(8,14,24,.55);backdrop-filter:blur(3px);opacity:0;visibility:hidden;transition:.3s;z-index:1300}',
    '.ksm-overlay.open{opacity:1;visibility:visible}',
    '.ksm-drawer{position:fixed;top:0;bottom:0;left:0;width:min(86vw,340px);background:var(--surf,#fff);z-index:1400;transform:translateX(-100%);transition:transform .32s cubic-bezier(.4,0,.2,1);display:flex;flex-direction:column;box-shadow:10px 0 40px rgba(0,0,0,.22)}',
    '.ksm-drawer.open{transform:none}',
    '.ksm-head{display:flex;align-items:center;justify-content:space-between;padding:calc(16px + env(safe-area-inset-top)) 18px 14px;border-bottom:1px solid var(--bd,#DAE3F2);flex-shrink:0}',
    '.ksm-logo{font-family:"Playfair Display",Georgia,serif;font-weight:700;font-size:19px;color:var(--t,#0D1823)}',
    '.ksm-logo em{color:var(--gold-text,#71582B);font-style:italic}',
    '.ksm-head-r{display:flex;align-items:center;gap:7px;flex-shrink:0}',
    '.ksm-close{width:38px;height:38px;border-radius:10px;border:none;background:var(--s2,#F5F7FF);cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--t2,#475E78)}',
    '.ksm-close svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:2.2;stroke-linecap:round}',
    '.ksm-close:hover{color:var(--gold-text,#806238)}',
    '.ksm-body{flex:1;overflow-y:auto;padding:10px 12px calc(16px + env(safe-area-inset-bottom));-webkit-overflow-scrolling:touch}',
    '.ksm-sec{margin-bottom:11px}',
    '.ksm-sec-t{font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--t3,#465E79);padding:0 10px;margin-bottom:3px}',
    '.ksm-link{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:10px;color:var(--t,#0D1823);text-decoration:none;font-size:14.5px;font-weight:500;transition:background .14s}',
    '.ksm-link:hover{background:var(--s2,#F5F7FF)}',
    '.ksm-link svg{width:19px;height:19px;stroke:var(--t3,#465E79);fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}',
    '.ksm-link.on{background:var(--goldbg,rgba(201,169,110,.1));color:var(--gold-text,#806238);font-weight:700}',
    '.ksm-link.on svg{stroke:var(--gold,#C9A96E)}',
    '.ksm-link.ksm-or svg{stroke:var(--gold,#C9A96E)}',
    '.ksm-tag{margin-left:auto;font:800 9.5px/1 inherit;letter-spacing:.09em;color:var(--gold-text,#806238);background:var(--goldbg,#FBF2E3);border:1px solid var(--gold,#C9A96E);border-radius:100px;padding:4px 7px;font-style:normal;flex-shrink:0}',
    /* Deux colonnes : les rubriques qu'on ouvre de temps en temps tenaient
       chacune une pleine colonne et poussaient le pied du tiroir hors champ. */
    '.ksm-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px}',
    '.ksm-tile{display:flex;align-items:center;gap:9px;padding:11px 10px;border-radius:10px;color:var(--t,#0D1823);text-decoration:none;font-size:13.5px;font-weight:500;transition:background .14s;min-width:0}',
    '.ksm-tile:hover{background:var(--s2,#F5F7FF)}',
    '.ksm-tile svg{width:17px;height:17px;stroke:var(--t3,#465E79);fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}',
    '.ksm-tile span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ksm-tile.on{background:var(--goldbg,rgba(201,169,110,.1));color:var(--gold-text,#806238);font-weight:700}',
    '.ksm-tile.on svg{stroke:var(--gold,#C9A96E)}',
    /* Bandeau série : lu dans localStorage, aucun script en plus a charger. */
    '.ksm-streak{display:flex;align-items:center;gap:9px;margin:-6px 0 14px;padding:10px 13px;border-radius:12px;background:var(--goldbg,#FBF2E3);border:1px solid var(--gold,#C9A96E);color:var(--gold-text,#806238);text-decoration:none;font:800 12.5px/1 inherit}',
    '.ksm-streak svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}',
    '.ksm-streak[hidden]{display:none}',
    '.ksm-streak i{margin-left:auto;font-style:normal;font-weight:600;opacity:.78;white-space:nowrap}',
    '.ksm-acc{display:flex;align-items:center;justify-content:space-between;width:100%;background:none;border:0;cursor:pointer;font:inherit;text-align:left;padding:6px 10px;margin:0 0 2px;border-radius:10px;font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--t3,#465E79)}',
    '.ksm-acc:hover{background:var(--s2,#F5F7FF);color:var(--gold-text,#806238)}',
    '.ksm-acc .ksm-n{font-weight:700;letter-spacing:0;text-transform:none;font-size:11px;opacity:.75;margin-left:8px}',
    '.ksm-acc svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s;flex-shrink:0}',
    '.ksm-acc[aria-expanded=true] svg{transform:rotate(180deg)}',
    '.ksm-sub[hidden]{display:none}',
    '.ksm-more{display:flex;flex-wrap:wrap;gap:4px 14px;padding:2px 10px 4px}',
    '.ksm-more a{font-size:12.5px;font-weight:600;color:var(--t3,#465E79);text-decoration:none;padding:5px 0;min-height:24px;display:inline-flex;align-items:center}',
    '.ksm-more a:hover{color:var(--gold-text,#806238);text-decoration:underline}',
    /* Deconnexion : volontairement discrete et tout en bas. Ce n'est pas une
       action du quotidien — lui donner le poids visuel d'une lecon serait la
       mettre sur le chemin de gens qui ne la cherchent pas. Elle reste
       neanmoins a sa place attendue : derniere ligne du tiroir. */
    '.ksm-out{display:none;align-items:center;gap:9px;width:calc(100% - 20px);margin:6px 10px 4px;padding:11px 13px;border-radius:11px;border:1px solid var(--bd,#DAE3F2);background:none;color:var(--t2,#475E78);font:600 13px/1 inherit;cursor:pointer;text-align:left;-webkit-tap-highlight-color:transparent;transition:border-color .15s,color .15s}',
    '.ksm-out[data-on="1"]{display:flex}',
    '.ksm-out:hover{border-color:#dc2626;color:var(--red-text)}',
    '.ksm-out svg{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}',
    /* --t2 et non --t3 pour l'adresse : --t3 (#465E79) ne fait que 2,5:1 sur
       le fond du tiroir, sous le 4,5:1 exige. C'est la taille et la graisse
       qui la mettent au second plan, pas un gris illisible. */
    '.ksm-out i{margin-left:auto;font-style:normal;font-weight:500;font-size:11.5px;color:var(--t2,#475E78);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:52%}',
    '.ksm-foot{padding:14px 16px;border-top:1px solid var(--bd,#DAE3F2);display:flex;gap:10px;flex-shrink:0}',
    '.ksm-foot a{flex:1;text-align:center;padding:11px;border-radius:11px;font-size:13.5px;font-weight:700;text-decoration:none}',
    '.ksm-cta{background:linear-gradient(135deg,#e0c48a,var(--gold,#C9A96E));color:#3a2c12}',
    '.ksm-ghost{border:1.5px solid var(--bd,#DAE3F2);color:var(--t2,#475E78)}',
    '.ksm-theme svg{stroke:var(--gold,#C9A96E);fill:none;stroke-width:2;stroke-linejoin:round}',
    '.ksm-search{display:flex;align-items:center;gap:10px;width:100%;margin-bottom:16px;padding:12px 14px;border-radius:12px;border:1px solid var(--bd,#DAE3F2);background:var(--s2,#F5F7FF);color:var(--t3,#465E79);font:500 14px/1 inherit;cursor:pointer;text-align:left;-webkit-tap-highlight-color:transparent;transition:border-color .15s}',
    '.ksm-search:hover{border-color:var(--gold-text,#71582B)}',
    '.ksm-search svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;flex-shrink:0}',
    '.ksm-search kbd{margin-left:auto;font:600 11px/1 inherit;background:var(--surf,#fff);border:1px solid var(--bd,#DAE3F2);border-radius:5px;padding:3px 6px;color:var(--t3,#465E79)}',
    '@media(max-width:600px){.ksm-search kbd{display:none}}'
  ].join('');
  var st = document.createElement('style'); st.textContent = css;
  document.head.appendChild(st);

  /* ── Construire le tiroir ── */
  function svg(p){ return '<svg viewBox="0 0 24 24">'+p+'</svg>'; }
  var html = '<div class="ksm-overlay" id="ksmOverlay"></div>'
    + '<aside class="ksm-drawer" id="ksmDrawer" role="dialog" aria-label="Menu" aria-modal="true">'
    + '<div class="ksm-head"><span class="ksm-logo">Korean <em>Stories</em></span>'
    + '<div class="ksm-head-r">'
    /* Le thème vivait tout en bas, dans une rubrique « Affichage » à lui seul :
       57 px pour un bouton, et personne ne descendait jusque-là. */
    + '<button class="ksm-close ksm-theme" id="ksmTheme" type="button" aria-label="Basculer en mode sombre"><svg viewBox="0 0 24 24" id="ksmThemeIco"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg></button>'
    + '<button class="ksm-close" id="ksmClose" aria-label="Fermer le menu"><svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>'
    + '</div></div>'
    + '<div class="ksm-body">'
    + '<button class="ksm-search" id="ksmSearch" type="button" aria-label="Rechercher dans tout le parcours">'+svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>')+'<span>Rechercher…</span><kbd>⌘K</kbd></button>'
    + '<a class="ksm-streak" id="ksmStreak" href="progression.html" hidden></a>';
  SECTIONS.forEach(function(sec){
    var cls = sec.grid ? 'ksm-tile' : 'ksm-link';
    html += '<div class="ksm-sec">'
          + (sec.sub ? '<button type="button" class="ksm-acc" aria-expanded="false"><span>'+sec.title+'<span class="ksm-n">'+sec.items.length+'</span></span>'+svg('<polyline points="6 9 12 15 18 9"/>')+'</button><div class="ksm-sub" hidden>'
                      : '<div class="ksm-sec-t">'+sec.title+'</div>')
          + (sec.grid ? '<div class="ksm-grid">' : '');
    sec.items.forEach(function(it){
      var on  = (it[0].toLowerCase() === here) ? ' on' : '';
      var or  = it[3] === 'or' ? ' ksm-or' : '';
      var tag = it[4] ? '<em class="ksm-tag">'+it[4]+'</em>' : '';
      if(it[0]==='#premium'){
        /* Le libellé et le href se décident a l'ouverture, pas ici :
           ks-premium.js peut se charger apres ce script. premium.html est le
           repli, donc un clic mene quelque part de sensé meme si le script
           manque (ksmPremSync bascule vers reglages.html pour un membre). */
        html += '<a class="'+cls+'" id="ksmPremium" href="premium.html">'+svg(it[2])+'<span>'+it[1]+'</span></a>';
      } else {
        html += '<a class="'+cls+on+or+'" href="'+it[0]+'">'+svg(it[2])+'<span>'+it[1]+'</span>'+tag+'</a>';
      }
    });
    html += (sec.grid ? '</div>' : '') + (sec.sub ? '</div>' : '') + '</div>';
  });
  html += '<div class="ksm-sec"><button type="button" class="ksm-acc" aria-expanded="false"><span>Le site<span class="ksm-n">'+SECONDARY.length+'</span></span>'+svg('<polyline points="6 9 12 15 18 9"/>')+'</button><div class="ksm-sub" hidden><div class="ksm-more">';
  SECONDARY.forEach(function(it){
    html += '<a href="'+it[0]+'">'+it[1]+'</a>';
  });
  html += '</div></div></div>';
  /* Rendu masque par defaut : c'est ksmOutSync() qui l'allume, et seulement
     pour un vrai compte. Un visiteur sans compte ne doit pas lire
     « Se deconnecter » — il n'est connecte a rien. */
  html += '<button class="ksm-out" id="ksmOut" type="button">'
        + svg('<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>')
        + '<span>Se déconnecter</span><i id="ksmOutWho"></i></button>';
  html += '</div>'
    + '<div class="ksm-foot"><a class="ksm-ghost" href="index.html">Accueil</a><a class="ksm-cta" href="app.html">Mon espace</a></div>'
    + '</aside>';
  var wrap = document.createElement('div');
  wrap.innerHTML = html;
  while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

  /* ── « Tu es ici » : surligne le hub d'une sous-page (orientation) ──
     Si aucun lien n'a matché exactement, on relie la famille de page
     (leçon, exercice, histoire, jeu…) à son entrée de menu. */
  if (!document.querySelector('.ksm-link.on, .ksm-tile.on')) {
    var HUBS = [
      [/^exercice\d/,                                            'exercice.html'],
      [/^histoire\d/,                                            'histoires.html'],
      [/^(lecon|quiz\d|jeu\d|flash\d|conseil\d|anecdote\d|pro\d|lect-|prem-)/, 'cours.html']
    ];
    for (var hi = 0; hi < HUBS.length; hi++) {
      if (HUBS[hi][0].test(here)) {
        var hub = document.querySelector('.ksm-link[href="' + HUBS[hi][1] + '"]');
        if (hub) hub.classList.add('on');
        break;
      }
    }
  }

  /* Rubriques repliables : fermées par défaut pour raccourcir le tiroir,
     sauf celle qui contient la page courante. Le choix est mémorisé. */
  (function(){
    var KEY='ks_menu_open', mem={};
    try{ mem=JSON.parse(localStorage.getItem(KEY)||'{}')||{}; }catch(e){}
    function reglage(btn,ouvert){ btn.setAttribute('aria-expanded',ouvert?'true':'false'); btn.nextElementSibling.hidden=!ouvert; }
    Array.prototype.forEach.call(document.querySelectorAll('.ksm-acc'),function(btn){
      var nom=btn.firstChild.firstChild.textContent, sub=btn.nextElementSibling;
      var contientCourante=!!sub.querySelector('.on')||Array.prototype.some.call(sub.querySelectorAll('a'),function(a){return (a.getAttribute('href')||'').toLowerCase()===here;});
      reglage(btn, contientCourante || !!mem[nom]);
      btn.addEventListener('click',function(){
        var o=btn.getAttribute('aria-expanded')!=='true'; reglage(btn,o); mem[nom]=o;
        try{ localStorage.setItem(KEY,JSON.stringify(mem)); }catch(e){}
      });
    });
  })();

  /* compteurs anonymes du parcours : ne font rien tant que l'adresse n'est pas renseignée dans ks-metrics.js */
  if(!window.ksMetric && !document.querySelector('script[src*="ks-metrics.js"]')){ var ms=document.createElement('script'); ms.src='ks-metrics.js'; ms.defer=true; document.body.appendChild(ms); }

  var overlay = document.getElementById('ksmOverlay');
  var drawer = document.getElementById('ksmDrawer');
  var menuTriggers = [];
  var lastFocused = null;

  function focusableIn(container){
    return Array.prototype.slice.call(container.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(function(el){ return el.offsetParent !== null; });
  }
  function trapTab(e){
    if (e.key !== 'Tab') return;
    var f = focusableIn(drawer);
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function open(){
    lastFocused = document.activeElement;
    /* Rafraîchi à chaque ouverture : la série, le statut Premium et l'état
       de connexion ont pu changer depuis le chargement de la page (activité
       terminée, achat, déconnexion dans un autre onglet…). */
    ksmProgSync(); ksmPremSync(); ksmOutSync();
    overlay.classList.add('open'); drawer.classList.add('open'); document.body.style.overflow='hidden';
    menuTriggers.forEach(function(b){ b.setAttribute('aria-expanded','true'); });
    document.addEventListener('keydown', trapTab);
    var f = focusableIn(drawer);
    if (f.length) f[0].focus();
  }
  function close(){
    overlay.classList.remove('open'); drawer.classList.remove('open'); document.body.style.overflow='';
    menuTriggers.forEach(function(b){ b.setAttribute('aria-expanded','false'); });
    document.removeEventListener('keydown', trapTab);
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }
  overlay.addEventListener('click', close);
  document.getElementById('ksmClose').addEventListener('click', close);
  document.addEventListener('keydown', function(e){ if(e.key==='Escape' && drawer.classList.contains('open')) close(); });

  /* ── Recherche globale (remplace le bouton loupe flottant) ── */
  var searchBtn = document.getElementById('ksmSearch');
  function openSearch(tries){
    if (window.KSSearch && window.KSSearch.open) { window.KSSearch.open(); return; }
    if (tries > 0) setTimeout(function(){ openSearch(tries - 1); }, 120);
  }
  if (searchBtn) searchBtn.addEventListener('click', function(){
    close();
    setTimeout(function(){ openSearch(10); }, 180);
  });

  /* ── Bascule thème (le menu remplace le bouton de l'ancienne sidebar) ── */
  var LUNE   = '<path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>';
  var SOLEIL = '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  var themeBtn = document.getElementById('ksmTheme'), themeIco = document.getElementById('ksmThemeIco');
  function ksmDark(){ return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function ksmThemeSync(){
    var d = ksmDark();
    if (themeIco) themeIco.innerHTML = d ? SOLEIL : LUNE;
    if (themeBtn) themeBtn.setAttribute('aria-label', d ? 'Basculer en mode clair' : 'Basculer en mode sombre');
  }
  ksmThemeSync();
  if (themeBtn) themeBtn.addEventListener('click', function () {
    if (typeof window.toggleTheme === 'function') { window.toggleTheme(); }
    else {
      var d = !ksmDark();
      if (d) document.documentElement.setAttribute('data-theme', 'dark');
      else document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('ks_theme', d ? 'dark' : 'light'); } catch (e) {}
    }
    ksmThemeSync();
  });

  /* ── Bandeau « où j'en suis » ──
     Série et XP se lisent directement dans localStorage : aucun script en plus
     à charger, donc rien de payé par les 440 pages qui embarquent ce menu.
     Rien à afficher tant que la personne n'a rien fait — un compteur à zéro
     n'encourage personne. */
  var streakEl = document.getElementById('ksmStreak');
  function milliers(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function ksmProgSync(){
    if (!streakEl) return;
    var s = 0, xp = 0;
    try { s  = parseInt(localStorage.getItem('ks_streak') || '0', 10) || 0; } catch (e) {}
    try { xp = parseInt(localStorage.getItem('ks_xp')     || '0', 10) || 0; } catch (e) {}
    if (!s && !xp) { streakEl.hidden = true; return; }
    var txt = s > 1 ? s + ' jours d’affilée'
            : s === 1 ? 'Premier jour, continue'
            : 'Ta série est retombée';
    streakEl.innerHTML = svg(IC.flamme) + '<span>' + txt + '</span><i>' + milliers(xp) + ' XP</i>';
    streakEl.hidden = false;
  }
  ksmProgSync();

  /* ── Premium : ne pas revendre à qui a déjà payé ──
     Évalué à chaque ouverture, car ks-premium.js peut se charger après nous. */
  var premLink = document.getElementById('ksmPremium');
  function ksmPremSync(){
    if (!premLink) return;
    var ok = false;
    try { ok = !!(window.KSPremium && window.KSPremium.isPremium()); } catch (e) {}
    premLink.dataset.prem = ok ? '1' : '0';
    premLink.querySelector('span').textContent = ok ? 'Ton Premium' : 'Premium';
    /* Le href suit l'etat, pas seulement le libelle : un clic normal est
       intercepte plus bas et ouvre la modale, mais un Cmd+clic, un clic
       milieu ou « copier l'adresse du lien » ignorent le listener. Sans
       ca, qui n'est pas Premium atterrissait dans Reglages. */
    premLink.setAttribute('href', ok ? 'reglages.html' : 'premium.html');
  }
  ksmPremSync();
  if (premLink) premLink.addEventListener('click', function (e) {
    if (premLink.dataset.prem === '1') return;   /* déjà Premium → reglages.html */
    e.preventDefault();
    if (window.KSPremium) KSPremium.openUpgrade();
    else location.href = 'premium.html';
  });

  /* ── Se déconnecter (demande de Stella, 2026-08-13) ──
     Existait déjà dans Réglages et Profil, mais il fallait connaître le
     chemin. Le menu est le seul endroit présent sur les 400+ pages.
     Réévalué à chaque ouverture comme la série et le Premium : on peut
     s'être connecté ou déconnecté depuis le chargement de la page. */
  var outBtn = document.getElementById('ksmOut');
  function ksmCompte(){
    try {
      var u = JSON.parse(localStorage.getItem('ks_user') || 'null');
      return (u && u.guest !== true) ? u : null;
    } catch (e) { return null; }
  }
  function ksmOutSync(){
    if (!outBtn) return;
    var u = ksmCompte();
    outBtn.dataset.on = u ? '1' : '0';
    var who = document.getElementById('ksmOutWho');
    if (who) who.textContent = u ? (u.email || u.name || '') : '';
  }
  ksmOutSync();
  if (outBtn) outBtn.addEventListener('click', function () {
    if (!confirm('Se déconnecter ? Ta progression est sauvegardée dans le cloud, tu la retrouveras à la reconnexion.')) return;
    outBtn.disabled = true;
    outBtn.querySelector('span').textContent = 'Déconnexion…';

    function finir(){
      try { localStorage.removeItem('ks_user'); } catch (e) {}
      location.href = 'bienvenue.html';
    }
    /* La phrase ci-dessus promet que la progression est sauvegardée : on
       la pousse donc AVANT de partir, au lieu de faire confiance au cycle
       automatique de ~12 s. Quelqu'un qui finit une leçon puis se
       déconnecte aussitôt perdrait sinon ce qu'il vient de faire.
       Plafonné à 1,5 s : une promesse tenue ne vaut pas de bloquer
       quelqu'un qui veut partir sur un réseau lent. */
    function pousser(){
      try {
        if (!(window.KSSync && KSSync.isAuthed && KSSync.isAuthed() && KSSync.push)) return Promise.resolve();
        return Promise.race([
          KSSync.push().catch(function(){}),
          new Promise(function(r){ setTimeout(r, 1500); })
        ]);
      } catch (e) { return Promise.resolve(); }
    }
    pousser().then(function(){
      if (typeof firebase !== 'undefined' && firebase.auth) {
        firebase.auth().signOut().then(finir).catch(finir);
      } else {
        finir();
      }
    });
  });

  /* ── Bouton déclencheur ── */
  function makeBtn(cls){ var b=document.createElement('button'); b.className='ksm-btn'+(cls?' '+cls:''); b.setAttribute('aria-label','Ouvrir le menu'); b.setAttribute('aria-expanded','false'); b.innerHTML='<span class="ksm-ico"><i></i><i></i><i></i></span><span class="ksm-txt">Menu</span>'; b.addEventListener('click',open); menuTriggers.push(b); return b; }
  var bar = document.querySelector('nav.bar, .bar, .read-top, .top');
  var barBtn = null;
  if (bar) { barBtn = makeBtn(); bar.insertBefore(barBtn, bar.firstChild); }
  else { document.body.appendChild(makeBtn('ksm-float')); }
  /* Sur desktop avec sidebar, ajoute un accès « Tout le menu » */
  var sideNav = document.querySelector('.side-nav');
  if (sideNav) {
    /* La sidebar fournit déjà la navigation : on masque le bouton « Menu » de la
       barre quand la sidebar est RÉELLEMENT visible (évite le doublon), et on le
       réaffiche dès qu'elle est cachée (mobile). Basé sur la visibilité réelle,
       pas sur un breakpoint supposé → sûr sur toutes les pages. */
    if (barBtn) {
      var syncBtn = function(){ barBtn.style.display = (sideNav.offsetParent !== null) ? 'none' : ''; };
      syncBtn();
      window.addEventListener('resize', syncBtn);
    }
    var sb = document.createElement('button');
    sb.className = 'ksm-side-btn';
    sb.setAttribute('aria-expanded', 'false');
    sb.innerHTML = '<svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg> Tout le menu';
    sb.addEventListener('click', open);
    menuTriggers.push(sb);
    sideNav.appendChild(sb);
  }

  /* XP : explication en infobulle (ordinateur) et pour les lecteurs d'écran. */
  document.querySelectorAll('.bar-xp, .side-xp').forEach(function (x) {
    if (!x.title) x.title = 'XP : des points d\'expérience. Tu en gagnes à chaque activité terminée.';
  });

  /* ── Logo cliquable → tableau de bord (app.html), sur toutes les pages ── */
  document.querySelectorAll('.bar-logo, .side-logo, .ksm-logo').forEach(function (lg) {
    lg.style.cursor = 'pointer';
    lg.style.pointerEvents = 'auto';
    /* Cible tactile : le logo mesurait 20 px de haut, sous le minimum de 24. */
    lg.style.minHeight = '24px';
    /* Ne pas forcer l'affichage : un style en ligne écrasait la règle CSS qui
       masque le logo sur téléphone (il chevauchait les boutons note/favori). */
    if (getComputedStyle(lg).display !== 'none') {
      lg.style.display = 'inline-flex';
      lg.style.alignItems = 'center';
    }
    lg.setAttribute('role', 'link');
    lg.setAttribute('aria-label', 'Aller au tableau de bord');
    lg.setAttribute('tabindex', '0');
    lg.addEventListener('click', function () { location.href = 'app.html'; });
    lg.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); location.href = 'app.html'; }
    });
  });
})();
