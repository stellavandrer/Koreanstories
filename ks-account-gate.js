/* ═══════════════════════════════════════════════════════════════════
   ks-account-gate.js — Inscription obligatoire pour utiliser le site.
   ──────────────────────────────────────────────────────────────────
   Demande de Stella (2026-08-05) : « le site accessible seulement par
   inscription ». Remplace le modele « essai libre puis compte requis »
   du 2026-07-14 : le mode invite ne donne plus acces au contenu.

   Ce qui reste PUBLIC (liste ci-dessous) : la page d'accueil, les 61
   articles de blog, les pages legales, la page Premium, les pages de
   connexion / inscription, les avis et l'aide. C'est la vitrine et le
   canal d'acquisition — la fermer reviendrait a couper le seul moyen
   qu'ont les gens de decouvrir le site.

   Tout le reste — lecons, exercices, jeux, quiz, histoires, planches
   BD, tableau de bord et outils — demande un compte.

   ⚠️ LIMITE A CONNAITRE : c'est un rideau cote navigateur, pas un
   verrou. Le site est statique (GitHub Pages, aucun serveur) : le HTML
   des pages reste telechargeable par quelqu'un qui desactive
   JavaScript ou lit le code source. Cela arrete le visiteur ordinaire,
   pas quelqu'un de determine. Un vrai verrou demanderait de servir les
   pages depuis un serveur qui verifie la session.

   Pour rouvrir une page au public, il suffit d'ajouter son nom de
   fichier a PUBLIC ci-dessous.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* Pages accessibles sans compte. */
  var PUBLIC = {
    'index.html': 1, '': 1, '/': 1,
    'blog.html': 1,
    'login.html': 1, 'signup.html': 1, 'bienvenue.html': 1,
    'premium.html': 1, 'premium-success.html': 1,
    /* livret-a1.html est une page de VENTE (2026-08-07). Elle etait tombee
       dans le lot des 416 pages fermees : un visiteur sans compte ne voyait
       ni l'apercu du livret, ni le prix, ni le bouton d'achat — seulement un
       mur d'inscription. On ne vend pas ce qu'on empeche de regarder, et
       premium.html, qui vend elle aussi, etait deja publique.
       Le TELECHARGEMENT reste protege : il se joue cote serveur (licence ou
       jeton verifie par le worker), pas sur cette porte-ci. */
    'livret-a1.html': 1, 'livret-a2.html': 1,
    /* La boutique (2026-12-02, demande de Stella) : vitrine des livrets PDF, publique pour la meme raison. */
    'boutique.html': 1,
    /* Ouvertes aux visiteurs le 2026-08-07, sur decision de Stella.
       Ce sont les deux meilleures portes d'entree du site : on cherche
       « comment ecrire son prenom en coreen » ou un mot precis bien avant
       de chercher une methode. Les fermer revenait a cacher ce qui donne
       envie d'entrer. Elles ne contiennent aucune progression personnelle :
       le parcours, lui, reste derriere la porte. */
    'dictionnaire.html': 1, 'hangeul.html': 1,
    /* Porte d'entree construite le 2026-08-07. « ecrire son prenom en
       coreen » est LA requete du debutant absolu, et le site n'y
       apparaissait nulle part alors que parlonscoreen et seonsaengnim
       l'occupent. Une page fermee sur cette requete n'aurait servi a
       rien : elle existe precisement pour accueillir des inconnus. */
    'prenom-coreen.html': 1,
    /* Deuxieme porte, construite le 2026-08-12, sur le meme principe :
       « age coreen » / « calculer son age coreen » est une requete que des
       gens tapent sans rien connaitre au coreen — souvent apres un drama.
       L'outil repond a la question ET apprend a la dire en coreen, ce qui
       ramene vers le parcours. La fermer la viderait de son unique raison
       d'exister : accueillir des inconnus. */
    'age-coreen.html': 1,
    'nombres-coreen.html': 1,
    'heure-coreen.html': 1,
    'prix-coreen.html': 1,
    'date-coreen.html': 1,
    /* Extraits des 42 histoires (2026-12-01) : pages publiques generees par _gen_extraits.py, pour etre trouvees. */
    'histoire1-extrait.html': 1, 'histoire2-extrait.html': 1, 'histoire3-extrait.html': 1, 'histoire4-extrait.html': 1, 'histoire5-extrait.html': 1, 'histoire6-extrait.html': 1, 'histoire7-extrait.html': 1, 'histoire8-extrait.html': 1, 'histoire9-extrait.html': 1, 'histoire10-extrait.html': 1, 'histoire11-extrait.html': 1, 'histoire12-extrait.html': 1, 'histoire13-extrait.html': 1, 'histoire14-extrait.html': 1, 'histoire15-extrait.html': 1, 'histoire16-extrait.html': 1, 'histoire17-extrait.html': 1, 'histoire18-extrait.html': 1, 'histoire19-extrait.html': 1, 'histoire20-extrait.html': 1, 'histoire21-extrait.html': 1, 'histoire22-extrait.html': 1, 'histoire23-extrait.html': 1, 'histoire24-extrait.html': 1, 'histoire25-extrait.html': 1, 'histoire26-extrait.html': 1, 'histoire27-extrait.html': 1, 'histoire28-extrait.html': 1, 'histoire29-extrait.html': 1, 'histoire30-extrait.html': 1, 'histoire31-extrait.html': 1, 'histoire32-extrait.html': 1, 'histoire33-extrait.html': 1, 'histoire34-extrait.html': 1, 'histoire35-extrait.html': 1, 'histoire36-extrait.html': 1, 'histoire37-extrait.html': 1, 'histoire38-extrait.html': 1, 'histoire39-extrait.html': 1, 'histoire40-extrait.html': 1, 'histoire41-extrait.html': 1, 'histoire42-extrait.html': 1, 'histoires-extraits.html': 1,

    /* Le vocabulaire par theme et son index (2026-11-03). Meme raison
       que la grammaire et les conjugaisons : tout le vocabulaire thematique
       tenait sur vocabulaire.html, fermee et en noindex, donc invisible sur
       « vocabulaire coreen restaurant » ou « les couleurs en coreen ».
       vocabulaire.html reste fermee : c'est l'outil de revision des inscrits,
       avec sa maitrise par mot. */
    'vocabulaire-coreen.html': 1,
    'vocabulaire-marche.html': 1,
    'vocabulaire-cafe.html': 1,
    'vocabulaire-metro.html': 1,
    'vocabulaire-couleurs.html': 1,
    'vocabulaire-famille.html': 1,
    'vocabulaire-fete.html': 1,
    'vocabulaire-konbini.html': 1,
    'vocabulaire-maison.html': 1,
    'vocabulaire-medecin.html': 1,
    'vocabulaire-noraebang.html': 1,
    'vocabulaire-restaurant.html': 1,
    'vocabulaire-shopping.html': 1,
    'vocabulaire-temps.html': 1,

    /* Les 53 regles de grammaire et leur index (2026-10-29). Meme
       raison que les conjugaisons : elles repondent a « -(으)면 coreen »
       ou « particule 은 는 », requetes ou le site etait invisible, toute
       sa grammaire tenant jusqu'ici sur une seule page fermee.
       grammaire.html, elle, reste derriere la porte : c'est l'outil de
       revision des inscrits, avec leur progression. */
    'grammaire-a-eo-bwateoyo.html': 1,
    'grammaire-a-eodo-deorado.html': 1,
    'grammaire-a-eoseo-vs-eunikka.html': 1,
    'grammaire-an.html': 1,
    'grammaire-at-eotdeoni.html': 1,
    'grammaire-at-eoteoyo.html': 1,
    'grammaire-ayo-eoyo.html': 1,
    'grammaire-boda-deo-jeil.html': 1,
    'grammaire-coreen.html': 1,
    'grammaire-da.html': 1,
    'grammaire-daganeun.html': 1,
    'grammaire-dago-hada.html': 1,
    'grammaire-deoragoyo-et-deondeyo.html': 1,
    'grammaire-e-dalryeo-itda.html': 1,
    'grammaire-e-vs-eseo.html': 1,
    'grammaire-eu-geot-gatda.html': 1,
    'grammaire-eu-geoyeyo.html': 1,
    'grammaire-eu-neun-tate.html': 1,
    'grammaire-eu-riga-eopda.html': 1,
    'grammaire-eu-su-iteoyo-eopeoyo.html': 1,
    'grammaire-eu-tenikka.html': 1,
    'grammaire-eugeyo-euraeyo.html': 1,
    'grammaire-eujido-moreuda.html': 1,
    'grammaire-eukka-bwa.html': 1,
    'grammaire-eul-reul.html': 1,
    'grammaire-eumyeon.html': 1,
    'grammaire-eun-neun.html': 1,
    'grammaire-eun-neunkeonyeong.html': 1,
    'grammaire-eureo-vs-gi-wihaeseo.html': 1,
    'grammaire-euroseo-et-eurosseo.html': 1,
    'grammaire-euseyo.html': 1,
    'grammaire-gae-myeong-jan.html': 1,
    'grammaire-gi-eum.html': 1,
    'grammaire-gi-maryeonida-neun-beopida.html': 1,
    'grammaire-gi-ttaemune.html': 1,
    'grammaire-gilrae.html': 1,
    'grammaire-go-iteoyo.html': 1,
    'grammaire-go-malda.html': 1,
    'grammaire-go-naseo.html': 1,
    'grammaire-go-sipeoyo.html': 1,
    'grammaire-goja-hada.html': 1,
    'grammaire-i-ga.html': 1,
    'grammaire-i-hi-ri-gi.html': 1,
    'grammaire-ieyo-yeyo.html': 1,
    'grammaire-iteoyo-eopeoyo.html': 1,
    'grammaire-iyamalro.html': 1,
    'grammaire-man-do-buteo-kkaji.html': 1,
    'grammaire-mwo-nugu-eodi-eonje.html': 1,
    'grammaire-na-boda.html': 1,
    'grammaire-neun-gime.html': 1,
    'grammaire-neun-tonge.html': 1,
    'grammaire-neunde-eude.html': 1,
    'grammaire-neunde.html': 1,
    'grammaire-neurago.html': 1,

    /* Les 40 fiches de conjugaison et leur index (2026-10-28). Ce sont
       des pages d'acquisition : elles repondent a « conjugaison [verbe]
       coreen », requete que le site ne touchait pas du tout. Les fermer
       reviendrait a les ecrire pour personne. */
    'conjugaison-alda.html': 1,
    'conjugaison-apeuda.html': 1,
    'conjugaison-baeuda.html': 1,
    'conjugaison-bappeuda.html': 1,
    'conjugaison-batda.html': 1,
    'conjugaison-boda.html': 1,
    'conjugaison-bureuda.html': 1,
    'conjugaison-chupda.html': 1,
    'conjugaison-coreen.html': 1,
    'conjugaison-deopda.html': 1,
    'conjugaison-deutda.html': 1,
    'conjugaison-eopda.html': 1,
    'conjugaison-eoryeopda.html': 1,
    'conjugaison-gada.html': 1,
    'conjugaison-gareuchida.html': 1,
    'conjugaison-gidarida.html': 1,
    'conjugaison-gongbuhada.html': 1,
    'conjugaison-hada.html': 1,
    'conjugaison-ikda.html': 1,
    'conjugaison-ilhada.html': 1,
    'conjugaison-ipda.html': 1,
    'conjugaison-itda.html': 1,
    'conjugaison-jada.html': 1,
    'conjugaison-joahada.html': 1,
    'conjugaison-johda.html': 1,
    'conjugaison-juda.html': 1,
    'conjugaison-keuda.html': 1,
    'conjugaison-malhada.html': 1,
    'conjugaison-mandeulda.html': 1,
    'conjugaison-mannada.html': 1,
    'conjugaison-masida.html': 1,
    'conjugaison-meokda.html': 1,
    'conjugaison-moreuda.html': 1,
    'conjugaison-natda.html': 1,
    'conjugaison-oda.html': 1,
    'conjugaison-sada.html': 1,
    'conjugaison-salda.html': 1,
    'conjugaison-sseuda.html': 1,
    'conjugaison-swipda.html': 1,
    'conjugaison-tada.html': 1,
    'conjugaison-yeppeuda.html': 1,
    /* Ouvertes le 2026-08-12. ressources.html est la vitrine des fiches :
       la garder fermee revenait a cacher le catalogue a ceux qui pourraient
       l'acheter. Les cinq fiches Hangeul, elles, sont entierement gratuites
       (voir PDF_LIBRES dans le worker) : ce sont des portes d'entree, pas
       des avantages. Les 30 autres restent verrouillees cote serveur, cette
       liste ne change rien pour elles. */
    'ressources.html': 1,
    'hangeul-chart.html': 1, 'hangeul-mnemo.html': 1, 'hangeul-exercices.html': 1,
    'prononc-hangeul.html': 1, 'clavier-coreen.html': 1,
    'nombres-coreens.html': 1, 'heure-date-coreen.html': 1,
    'verbes-irreguliers-coreen.html': 1,
    'avis.html': 1, 'a-propos.html': 1, 'aide.html': 1, 'installer.html': 1,
    'mentions-legales.html': 1, 'cgv.html': 1, 'confidentialite.html': 1,
    '404.html': 1, 'reset.html': 1
  };

  var here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

  /* Les 61 articles commencent tous par « blog- » : publics par nature. */
  if (PUBLIC[here] || here.indexOf('blog-') === 0) return;

  function account() {
    try {
      var u = JSON.parse(localStorage.getItem('ks_user') || 'null');
      return (u && u.guest !== true) ? u : null;
    } catch (e) { return null; }
  }

  if (account()) return;

  /* ESSAI LIBRE DE 24 HEURES (décision de Stella, 2026-12-30).
     La première visite sur une page protégée démarre un compte à rebours
     de 24 h dans ce navigateur. Pendant ce temps, tout s'ouvre et un petit
     bandeau propose de créer un compte ou de s'abonner à la newsletter.
     Une fois le délai écoulé, la porte ci-dessous se ferme comme avant.
     Rideau côté navigateur, comme le reste : vider le stockage du
     navigateur relance un essai, et c'est assumé. */
  var NL_EP = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter';
  var RE_MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  var TRIAL_MS = 24 * 3600 * 1000;
  var trialStarted = 0;
  try {
    trialStarted = parseInt(localStorage.getItem('ks_trial_start') || '0', 10) || 0;
    if (!trialStarted) { trialStarted = Date.now(); localStorage.setItem('ks_trial_start', String(trialStarted)); }
  } catch (e) { trialStarted = 0; }
  var trialLeft = trialStarted ? TRIAL_MS - (Date.now() - trialStarted) : 0;
  if (trialLeft > 0) { trialBanner(trialLeft); return; }

  /* Formulaire newsletter partagé (bandeau d'essai et porte fermée). La
     personne reçoit un e-mail et doit cliquer « Oui, je m'abonne ». */
  function nlBox(dark) {
    var box = document.createElement('div');
    var txt = dark ? 'rgba(199,210,227,.85)' : 'rgba(199,210,227,.85)';
    box.innerHTML =
      '<form novalidate style="display:flex;gap:8px;margin:0">' +
        '<input type="email" required autocomplete="email" placeholder="Ton e-mail" aria-label="Ton e-mail pour la newsletter" ' +
          'style="flex:1;min-width:0;padding:11px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font-size:14px;font-family:inherit">' +
        '<button type="submit" style="padding:11px 16px;border-radius:10px;border:none;background:#C9A96E;color:#3a2c12;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit">Je m\'abonne</button>' +
      '</form>' +
      '<p style="margin:7px 0 0;font-size:11.5px;line-height:1.5;color:' + txt + '">En saisissant ton e-mail, tu demandes à recevoir la newsletter de Korean Stories (environ trois par semaine). Tu confirmes ensuite par un clic dans un e-mail. R&eacute;serv&eacute; aux personnes de 15 ans ou plus. ' +
        '<a href="confidentialite.html" style="color:#C9A96E">Donn&eacute;es personnelles</a>.</p>' +
      '<p role="status" style="margin:6px 0 0;font-size:12.5px;line-height:1.5;color:#E0C48A"></p>';
    var form = box.querySelector('form'), input = box.querySelector('input'), btn = box.querySelector('button'), msg = box.querySelector('[role=status]');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (input.value || '').trim();
      if (!RE_MAIL.test(email)) { msg.textContent = 'E-mail invalide.'; input.focus(); return; }
      if (window.KSMinor && KSMinor.publicBlocked && KSMinor.publicBlocked()) { msg.textContent = KSMinor.message(); return; }
      btn.disabled = true; msg.textContent = '';
      try { var l = JSON.parse(localStorage.getItem('ks_newsletter') || '[]'); if (l.indexOf(email) < 0) l.push(email); localStorage.setItem('ks_newsletter', JSON.stringify(l)); } catch (x) {}
      fetch(NL_EP, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, action: 'subscribe' }) })
        .then(function (r) { if (!r.ok) throw 0; return r.json(); })
        .then(function (d) {
          if (!d || !d.success) throw 0;
          form.style.display = 'none';
          msg.textContent = 'Presque fini ! Ouvre l\'e-mail que nous venons de t\'envoyer et clique sur « Oui, je m\'abonne ». Pense à regarder dans les indésirables.';
        })
        .catch(function () { btn.disabled = false; msg.textContent = 'Réessaie dans un instant.'; });
    });
    return box;
  }

  /* Bandeau discret pendant l'essai : temps restant, création de compte, newsletter. */
  function trialBanner(left) {
    try { if (sessionStorage.getItem('ks_trial_banner_hidden')) return; } catch (e) {}
    function show() {
      if (document.getElementById('ks-trial-banner')) return;
      var h = Math.max(1, Math.ceil(left / 3600000));
      var b = document.createElement('div');
      b.id = 'ks-trial-banner';
      b.setAttribute('role', 'region');
      b.setAttribute('aria-label', 'Essai libre');
      b.style.cssText = 'position:fixed;left:12px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:9300;width:340px;max-width:calc(100vw - 24px);' +
        'background:#0F1B2D;color:#fff;border-radius:16px;padding:14px 16px 14px;box-shadow:0 12px 36px rgba(0,0,0,.3);' +
        "font-family:'Inter',system-ui,sans-serif;font-size:13px;line-height:1.5;border:1px solid rgba(255,255,255,.1)";
      var page = (location.pathname.split('/').pop() || '').toLowerCase();
      var enActivite = /^(lecon|exercice|jeu|quiz|flash|pro[0-9]|histoire|anecdote|chanson|conseil|vocabulaire|revision|topik)/.test(page);
      if (enActivite) {
        /* Pendant une activité : une seule ligne, pour ne pas masquer « Suivant ». */
        b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:9300;max-width:420px;' +
          'background:#0F1B2D;color:#fff;border-radius:12px;padding:8px 40px 8px 14px;box-shadow:0 8px 24px rgba(0,0,0,.28);' +
          "font-family:'Inter',system-ui,sans-serif;font-size:13px;line-height:1.4;border:1px solid rgba(255,255,255,.1)";
        b.innerHTML = '<button type="button" aria-label="Fermer" style="position:absolute;top:2px;right:4px;background:none;border:none;color:rgba(255,255,255,.7);font-size:20px;cursor:pointer;line-height:1;padding:8px">&times;</button>' +
          '<span>Essai libre : ' + h + '&nbsp;h. </span><a href="signup.html' + nextParam() + '" style="color:#E0C48A;font-weight:700;white-space:nowrap">Créer mon compte</a>';
        document.body.appendChild(b);
        b.querySelector('button').addEventListener('click', function () {
          try { sessionStorage.setItem('ks_trial_banner_hidden', '1'); } catch (e) {}
          b.remove();
        });
        return;
      }
      b.innerHTML =
        '<button type="button" aria-label="Fermer" style="position:absolute;top:6px;right:8px;background:none;border:none;color:rgba(255,255,255,.7);font-size:20px;cursor:pointer;line-height:1;padding:6px">&times;</button>' +
        '<div style="font-weight:700;font-size:14px;margin-bottom:3px;padding-right:22px">Essai libre : il te reste ' + h + '&nbsp;h</div>' +
        '<div style="color:rgba(199,210,227,.9);margin-bottom:10px">Cr&eacute;e ton compte gratuit pour garder ta progression et ta s&eacute;rie sur tous tes appareils.</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><a href="signup.html' + nextParam() + '" style="flex:1;text-align:center;padding:10px 12px;border-radius:10px;background:linear-gradient(135deg,#e0c48a,#C9A96E);color:#3a2c12;font-weight:700;text-decoration:none;white-space:nowrap">Cr&eacute;er mon compte</a>' +
        '<button type="button" id="ksTrialNl" style="padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:none;color:#fff;font-weight:600;cursor:pointer;font-family:inherit">Newsletter</button></div>' +
        '<div id="ksTrialNlBox" style="display:none;margin-top:10px"></div>';
      document.body.appendChild(b);
      b.querySelector('button[aria-label=Fermer]').addEventListener('click', function () {
        try { sessionStorage.setItem('ks_trial_banner_hidden', '1'); } catch (e) {}
        b.remove();
      });
      b.querySelector('#ksTrialNl').addEventListener('click', function () {
        var holder = b.querySelector('#ksTrialNlBox');
        if (!holder.firstChild) holder.appendChild(nlBox());
        holder.style.display = holder.style.display === 'none' ? 'block' : 'none';
        var i = holder.querySelector('input'); if (i && holder.style.display === 'block') i.focus();
      });
    }
    /* Laisse la priorité au bandeau cookies et à l'invitation d'installation tant qu'ils sont ouverts (même emplacement sur mobile). */
    function attendre(n) {
      if ((document.querySelector('.ks-ck-wrap') || document.querySelector('.ks-inst-banner')) && n < 40) { setTimeout(function () { attendre(n + 1); }, 1500); return; }
      show();
    }
    function go() { setTimeout(function () { attendre(0); }, 6500); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }

  /* Masquer tout de suite : sinon la lecon s'affiche une fraction de
     seconde avant la porte, ce qui la rend inutile ET donne un a-coup. */
  var hide = document.createElement('style');
  hide.id = 'ks-gate-hide';
  hide.textContent = 'body{visibility:hidden!important}';
  (document.head || document.documentElement).appendChild(hide);

  /* Ou renvoyer la personne apres inscription. */
  function nextParam() {
    try { return '?next=' + encodeURIComponent(location.pathname + location.search); }
    catch (e) { return ''; }
  }

  function build() {
    if (document.getElementById('ks-acct-gate')) return;

    var ov = document.createElement('div');
    ov.id = 'ks-acct-gate';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-labelledby', 'ksAcctTitle');
    ov.style.cssText =
      'position:fixed;inset:0;z-index:2147483000;background:#0F1B2D;visibility:visible;' +
      'display:flex;align-items:center;justify-content:center;padding:24px;overflow-y:auto;' +
      "font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif";

    ov.innerHTML =
      '<div style="width:100%;max-width:390px;text-align:center;color:#fff">' +
        '<div style="font-family:Georgia,\'Playfair Display\',serif;font-size:25px;margin-bottom:26px">' +
          'Korean <span style="color:#C9A96E;font-style:italic">Stories</span></div>' +
        '<div style="width:56px;height:56px;border-radius:16px;background:rgba(201,169,110,.14);' +
          'border:1px solid rgba(201,169,110,.3);display:flex;align-items:center;justify-content:center;margin:0 auto 18px">' +
          '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#C9A96E" stroke-width="1.8" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>' +
        '<h2 id="ksAcctTitle" style="font-family:Georgia,\'Playfair Display\',serif;font-size:22px;font-weight:700;margin:0 0 10px;line-height:1.25">' +
          (trialStarted ? 'Ton essai de 24&nbsp;heures est termin&eacute;' : 'Cr&eacute;e ton compte pour continuer') + '</h2>' +
        '<p style="font-size:14.5px;line-height:1.6;color:rgba(199,210,227,.9);margin:0 auto 22px;max-width:33ch">' +
          'L\'apprentissage est gratuit, mais il demande un compte : c\'est ce qui garde ta progression, ' +
          'ta s&eacute;rie et tes mots enregistr&eacute;s d\'un appareil &agrave; l\'autre.</p>' +
        '<a href="signup.html' + nextParam() + '" style="display:block;width:100%;padding:14px;border-radius:13px;' +
          'background:linear-gradient(135deg,#e0c48a,#C9A96E);color:#3a2c12;font-weight:700;font-size:15px;' +
          'text-decoration:none;box-sizing:border-box;margin-bottom:10px">Cr&eacute;er mon compte gratuit</a>' +
        '<a href="login.html' + nextParam() + '" style="display:block;width:100%;padding:13px;border-radius:13px;' +
          'border:1.5px solid rgba(255,255,255,.18);color:#fff;font-size:14.5px;text-decoration:none;' +
          'box-sizing:border-box;margin-bottom:18px">J\'ai d&eacute;j&agrave; un compte</a>' +
        '<div style="font-size:12.5px;color:rgba(199,210,227,.65);line-height:1.6">' +
          'Gratuit, sans carte bancaire. &middot; ' +
          '<a href="index.html" style="color:rgba(199,210,227,.8)">Retour &agrave; l\'accueil</a><br>' +
          'Le <a href="blog.html" style="color:#C9A96E">blog</a> reste en acc&egrave;s libre.' +
        '</div>' +
        '<div id="ksGateNl" style="margin-top:20px;padding-top:18px;border-top:1px solid rgba(255,255,255,.12);text-align:left">' +
          '<div style="font-weight:700;font-size:14px;margin-bottom:8px;text-align:center">Pas encore pr&ecirc;t&middot;e ? Re&ccedil;ois la newsletter</div>' +
        '</div>' +
      '</div>';
    var gateNl = ov.querySelector('#ksGateNl'); if (gateNl) gateNl.appendChild(nlBox());

    document.documentElement.appendChild(ov);
    var first = ov.querySelector('a');
    if (first) { try { first.focus(); } catch (e) {} }

    /* Piege a focus : la porte ne doit pas pouvoir etre contournee au clavier. */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = ov.querySelectorAll('a[href]');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', build);
  } else {
    build();
  }
})();
