/* ── Système de vies ──────────────────────────────────────────────
   25 vies max, illimité pour les comptes Premium.

   Revu le 2026-11-09 après le retour d'une utilisatrice : « je fais très
   peu d'exercices et de nouveaux cours car on perd très vite les vies ».
   L'ancien réglage (-1 par erreur partout, 1 vie / 4 h) bloquait 4 heures
   au bout de 5 erreurs et 20 heures pour une recharge complète. Pour un
   débutant, 5 erreurs arrivent en deux minutes : le système punissait
   exactement ce qu'on veut encourager, et poussait vers la révision, seule
   activité gratuite.

   Trois changements :
     - une LEÇON ne coûte jamais de vie (c'est là qu'on apprend) ;
     - la régénération passe à 1 vie / 30 min (recharge complète 2 h 30) ;
     - une session de révision redonne une vie (KSLives.gain) ;
     - terminer une activité pour la PREMIÈRE fois redonne une vie
       (KSLives.recompense, appelé par ksFinish dans ks.js). Avancer
       recharge : seule l'erreur coûte.

   Le 2026-11-12, le plafond passe de 5 à 25 vies : avec 5, une mauvaise
   série suffisait encore à fermer la porte. Au-delà de 8, la rangée de
   cœurs ne tient plus dans la barre : l'affichage bascule alors sur un
   cœur unique suivi du compte.
─────────────────────────────────────────────────────────────────── */
(function () {
  var MAX = 25;
  var REGEN_MS = 30 * 60 * 1000;
  var CKEY = 'ks_lives_count';
  var TKEY = 'ks_lives_ts';

  function isPremium() {
    try { return localStorage.getItem('ks_premium') === '1'; } catch (e) { return false; }
  }

  /* localStorage peut lever (navigation privée Safari, quota, etc.) — jamais
     laisser ça remonter et casser le reste du script de la page. */
  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  /* Certaines pages (lecon*.html) définissent déjà .hrt/.lives-row en inline ;
     les autres (exercice/jeu/quiz) n'ont rien — on injecte une fois une règle
     commune pour que le widget flottant soit stylé partout. */
  function ensureStyle() {
    if (document.getElementById('ks-lives-style')) return;
    var st = document.createElement('style');
    st.id = 'ks-lives-style';
    st.textContent = '.hrt{font-size:16px;color:var(--red-text);line-height:1;transition:opacity .3s}' +
      '.hrt.lost{opacity:.25;filter:grayscale(1)}' +
      '[data-theme="dark"] .hrt{color:#f87171}';
    document.head.appendChild(st);
  }

  /* Applique la régénération écoulée depuis le dernier check. */
  function regen() {
    if (isPremium()) return;
    var count = parseInt(safeGet(CKEY), 10);
    if (isNaN(count)) { count = MAX; }
    var ts = parseInt(safeGet(TKEY), 10);
    /* Pas d'horodatage = le compteur etait plein sous l'ancien plafond.
       Quand le plafond monte (5 -> 25), on remet a niveau tout de suite,
       sinon ces comptes resteraient coinces a 5 jusqu'a la prochaine erreur. */
    if (!ts) {
      if (count < MAX) { try { localStorage.setItem(CKEY, String(MAX)); } catch (e) {} }
      return;
    }
    if (count >= MAX) return;
    var gained = Math.floor((Date.now() - ts) / REGEN_MS);
    if (gained > 0) {
      count = Math.min(MAX, count + gained);
      try { localStorage.setItem(CKEY, String(count)); } catch (e) {}
      if (count >= MAX) {
        try { localStorage.removeItem(TKEY); } catch (e) {}
      } else {
        try { localStorage.setItem(TKEY, String(ts + gained * REGEN_MS)); } catch (e) {}
      }
    }
  }

  function get() {
    if (isPremium()) return MAX;
    regen();
    var count = parseInt(safeGet(CKEY), 10);
    return isNaN(count) ? MAX : count;
  }

  function nextRegenMs() {
    if (isPremium()) return 0;
    var count = get();
    if (count >= MAX) return 0;
    var ts = parseInt(safeGet(TKEY), 10);
    if (!ts) return REGEN_MS;
    return Math.max(0, REGEN_MS - (Date.now() - ts));
  }

  function formatDelay(ms) {
    var mins = Math.max(1, Math.ceil(ms / 60000));
    var h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? (h + 'h' + (m < 10 ? '0' : '') + m) : (m + ' min');
  }

  /* Une leçon est un lieu d'apprentissage : s'y tromper est le but de
     l'exercice, pas une faute à sanctionner. Les exercices, jeux et quiz
     gardent un enjeu. */
  function estUneLecon() {
    var f = location.pathname.split('/').pop() || '';
    return /^lecon/i.test(f);
  }

  function canPlay() {
    return isPremium() || get() > 0;
  }

  var HEART_SVG = '<svg viewBox="0 0 24 24" style="width:14px;height:14px;display:inline-block;vertical-align:middle;fill:currentColor;stroke:none"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>';

  function heartsHtml() {
    if (isPremium()) {
      return '<span class="hrt" title="Vies illimitées (Premium)" style="font-weight:700;color:#C9A96E">∞</span>';
    }
    var count = get(), html = '';
    if (MAX > 8) {
      return '<span class="hrt' + (count ? '' : ' lost') + '" title="' + count +
        ' vies sur ' + MAX + '">' + HEART_SVG +
        '<span style="margin-left:4px;font-weight:700;font-size:12.5px;vertical-align:middle">' +
        count + '</span></span>';
    }
    for (var i = 0; i < MAX; i++) {
      html += '<span class="hrt' + (i < count ? '' : ' lost') + '">' + HEART_SVG + '</span>';
    }
    return html;
  }

  /* Injecte un widget sur les pages qui n'ont pas de .lives-row dans leur HTML.
     Priorité : s'insérer dans la barre du haut existante (.bar-r, puis nav.bar)
     pour rester dans le flux — sinon, en dernier recours, un badge flottant. */
  function ensureWidget() {
    if (document.querySelector('.lives-row')) return;
    if (document.getElementById('ksLivesFloat')) return;
    var el = document.createElement('div');
    el.id = 'ksLivesFloat';
    el.className = 'lives-row';
    var host = document.querySelector('nav.bar .bar-r') || document.querySelector('.bar-r');
    if (host) {
      el.style.cssText = 'display:flex;gap:3px;flex-shrink:0';
      host.insertBefore(el, host.firstChild);
      return el;
    }
    var bar = document.querySelector('nav.bar');
    if (bar) {
      el.style.cssText = 'display:flex;gap:3px;flex-shrink:0;margin-left:auto';
      bar.appendChild(el);
      return el;
    }
    el.style.cssText = 'position:fixed;top:10px;right:14px;z-index:9998;display:flex;gap:3px;background:rgba(10,18,32,.85);padding:6px 10px;border-radius:20px;backdrop-filter:blur(4px)';
    document.body.appendChild(el);
  }

  function render() {
    var aide = isPremium()
      ? 'Vies illimitées.'
      : (get() >= MAX
          ? 'Tes vies : chaque erreur en coûte une. Elles reviennent toutes seules, une toutes les 30 minutes.'
          : 'Chaque erreur coûte une vie. Prochaine vie dans ' + formatDelay(nextRegenMs()) + ' (une toutes les 30 minutes).');
    document.querySelectorAll('.lives-row').forEach(function (row) {
      row.innerHTML = heartsHtml();
      row.title = aide;
    });
  }

  function showBlocked() {
    if (document.getElementById('ks-lives-blocked')) return;
    var timeStr = formatDelay(nextRegenMs());
    var ov = document.createElement('div');
    ov.id = 'ks-lives-blocked';
    /* align-items:center coupait la boite aux DEUX bouts des que son contenu
   depassait la hauteur de l'ecran : sur un 375x568, le titre et le lien du
   bas devenaient inatteignables, sans aucun defilement possible.
   flex-start + margin:auto sur la boite centre quand il y a la place et
   laisse defiler quand il n'y en a pas. */
    ov.style.cssText = 'position:fixed;inset:0;z-index:999998;background:rgba(10,18,32,.92);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;-webkit-overflow-scrolling:touch;font-family:"Inter",system-ui,sans-serif;padding:20px;animation:ksLivesIn .3s ease both';
    var style = document.createElement('style');
    style.textContent = '@keyframes ksLivesIn{from{opacity:0}to{opacity:1}}';
    ov.appendChild(style);
    var box = document.createElement('div');
    box.style.cssText = 'max-width:360px;margin:auto;flex:0 0 auto;background:#152030;border:1.5px solid rgba(255,255,255,.08);border-radius:20px;padding:36px 28px;text-align:center;color:#fff;box-shadow:0 24px 64px rgba(0,0,0,.6)';
    box.innerHTML =
      '<div style="margin-bottom:12px" aria-hidden="true"><svg viewBox="0 0 24 24" width="40" height="40" fill="#ef4444" stroke="none" style="opacity:.85"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg></div>' +
      '<div style="font-family:\'Playfair Display\',serif;font-size:20px;font-weight:700;margin-bottom:8px">Plus de vies pour l\'instant</div>' +
      '<div style="font-size:14px;line-height:1.55;color:rgba(247,248,250,.6);margin-bottom:14px">Ta prochaine vie arrive dans <strong style="color:#C9A96E">' + timeStr + '</strong>.</div>' +
      '<div style="font-size:13.5px;line-height:1.55;color:rgba(247,248,250,.55);margin-bottom:22px;padding:12px 14px;background:rgba(255,255,255,.04);border-radius:12px;text-align:left">' +
        '<strong style="color:rgba(247,248,250,.78)">Trois façons de repartir tout de suite :</strong>' +
        '<br>• terminer une activité que tu n\'as jamais faite rend une vie ;' +
        '<br>• une session de révision en rend une aussi ;' +
        '<br>• les leçons, histoires, dictionnaire et grammaire ne coûtent jamais de vie, et une leçon ne t\'en retire pas même si tu te trompes.' +
      '</div>' +
      '<a href="revision.html" style="display:block;width:100%;padding:13px;border-radius:12px;background:#C9A96E;color:#0a1220;font-weight:700;text-decoration:none;margin-bottom:10px;box-sizing:border-box;font-size:14px">Réviser et récupérer une vie →</a>' +
      '<a href="histoires.html" style="display:block;width:100%;padding:12px;border-radius:12px;border:1.5px solid rgba(255,255,255,.14);color:rgba(247,248,250,.8);text-decoration:none;margin-bottom:10px;box-sizing:border-box;font-size:13.5px">Lire une histoire</a>' +
      '<a href="cours.html" style="display:block;width:100%;padding:12px;border-radius:12px;border:1.5px solid rgba(255,255,255,.14);color:rgba(247,248,250,.8);text-decoration:none;margin-bottom:10px;box-sizing:border-box;font-size:13.5px">Suivre une leçon (jamais de vie perdue)</a>' +
      '<a href="app.html" style="display:block;width:100%;padding:11px;border-radius:12px;color:rgba(255,255,255,.55);text-decoration:none;margin-bottom:14px;box-sizing:border-box;font-size:13.5px">Retour au tableau de bord</a>' +
      /* Le Premium passe APRES les voies gratuites et en petit : bloquer
         quelqu'un puis lui vendre la sortie serait un chantage, et le projet
         est positionne en mecenat, pas en abonnement. */
      '<div style="font-size:12px;line-height:1.5;color:rgba(247,248,250,.4);border-top:1px solid rgba(255,255,255,.07);padding-top:13px">Les vies illimitées font partie du soutien au projet. <a href="premium.html" style="color:rgba(201,169,110,.85)">En savoir plus</a></div>';
    ov.appendChild(box);
    document.body.appendChild(ov);
  }

  function lose() {
    if (isPremium()) return MAX;
    if (estUneLecon()) return get();
    var count = get();
    if (count <= 0) { showBlocked(); return 0; }
    count -= 1;
    try {
      localStorage.setItem(CKEY, String(count));
      if (!localStorage.getItem(TKEY)) localStorage.setItem(TKEY, String(Date.now()));
    } catch (e) {}
    render();
    if (count <= 0) showBlocked();
    return count;
  }

  /* Redonne des vies, sans jamais dépasser le maximum. Appelé par la page
     de révision : réviser, c'est ce qu'on veut encourager, donc ça doit
     débloquer le parcours plutôt que rester une impasse. */
  function gain(n) {
    if (isPremium()) return MAX;
    var avant = get();
    var apres = Math.min(MAX, avant + (n || 1));
    if (apres === avant) return avant;
    try {
      localStorage.setItem(CKEY, String(apres));
      if (apres >= MAX) localStorage.removeItem(TKEY);
    } catch (e) {}
    render();
    var bloque = document.getElementById('ks-lives-blocked');
    if (bloque && apres > 0) bloque.remove();
    return apres;
  }

  /* Terminer une activite pour la PREMIERE fois redonne une vie.
     C'est la reponse directe au retour de l'utilisatrice : elle avait cesse
     de faire des exercices et des cours parce qu'ils coutaient des vies sans
     jamais en rendre. Desormais avancer dans le parcours recharge, et seule
     l'erreur coute. ks.js verifie ksIsDone AVANT de marquer la page comme
     faite : refaire une page ne rapporte donc rien. */
  function recompense() {
    if (isPremium()) return MAX;
    var avant = get();
    var apres = gain(1);
    if (apres > avant) signale(apres);
    return apres;
  }

  /* Un gain silencieux n'apprend rien : il faut que la personne VOIE que
     terminer une activite recharge, sinon la regle n'existe pas pour elle. */
  function signale(total) {
    try {
      if (document.getElementById('ks-vie-gagnee')) return;
      var t = document.createElement('div');
      t.id = 'ks-vie-gagnee';
      t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);' +
        'bottom:calc(84px + env(safe-area-inset-bottom));z-index:999999;' +
        'display:flex;align-items:center;gap:8px;padding:11px 18px;border-radius:100px;' +
        'background:#152030;color:#fff;border:1.5px solid rgba(201,169,110,.45);' +
        'box-shadow:0 10px 30px rgba(0,0,0,.35);font:600 13.5px/1 "Inter",system-ui,sans-serif;' +
        'opacity:0;transition:opacity .25s';
      t.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="#ef4444" ' +
        'aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 ' +
        '5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>' +
        '<span>Activité terminée : une vie récupérée' +
        (total >= MAX ? ', tu es au complet.' : ' (' + total + ' sur ' + MAX + ').') + '</span>';
      document.body.appendChild(t);
      requestAnimationFrame(function () { t.style.opacity = '1'; });
      setTimeout(function () {
        t.style.opacity = '0';
        setTimeout(function () { if (t.parentNode) t.remove(); }, 300);
      }, 3600);
    } catch (e) {}
  }

  /* Cadeau (calendrier de l'Avent) : contrairement à gain(), ces vies
     passent AU-DESSUS du plafond. regen() ne touche pas à un compteur au-dessus
     de MAX, et lose() le fait redescendre normalement. */
  function bonus(n) {
    if (isPremium()) return MAX;
    var apres = get() + (n || 0);
    try { localStorage.setItem(CKEY, String(apres)); if (apres >= MAX) localStorage.removeItem(TKEY); } catch (e) {}
    render();
    var bloque = document.getElementById('ks-lives-blocked');
    if (bloque) bloque.remove();
    return apres;
  }

  window.KSLives = { get: get, lose: lose, gain: gain, bonus: bonus, canPlay: canPlay, render: render, isPremium: isPremium, nextRegenMs: nextRegenMs, estUneLecon: estUneLecon, recompense: recompense };

  function init() {
    ensureStyle();
    ensureWidget();
    render();
    /* Toucher le compteur de vies (téléphone) : petite bulle d'explication.
       Les infobulles au survol n'existent pas au toucher. */
    document.addEventListener('click', function (e) {
      var row = e.target.closest && e.target.closest('.lives-row');
      if (!row || !row.title) return;
      var old = document.getElementById('ks-lives-tip'); if (old) old.remove();
      var tip = document.createElement('div');
      tip.id = 'ks-lives-tip';
      tip.setAttribute('role', 'status');
      tip.textContent = row.title;
      tip.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(64px + env(safe-area-inset-top));z-index:9500;max-width:360px;margin:0 auto;' +
        'background:#0F1B2D;color:#fff;border-radius:12px;padding:10px 14px;font:13px/1.45 Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28)';
      document.body.appendChild(tip);
      setTimeout(function () { if (tip.parentNode) tip.remove(); }, 4500);
    });
    if (!canPlay()) showBlocked();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
