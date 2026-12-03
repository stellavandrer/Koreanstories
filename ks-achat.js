/* ═══════════════════════════════════════════════════════════════════
   ks-achat.js — Achat rattaché au compte, sans clé à recopier.
   ──────────────────────────────────────────────────────────────────
   Demande de Stella (2026-12-03) : « ce n'est pas trop chiant de
   toujours avoir une clé ? ». Désormais :

   1. ACHETER. Un clic sur un lien de paiement Stripe passe par ici.
      - pas connecté          → on propose de créer un compte (gratuit)
                                ou de se connecter, puis on revient ;
      - e-mail pas vérifié    → on le dit, avec un bouton pour renvoyer
                                le lien de vérification ;
      - connecté et vérifié   → on part chez Stripe avec l'identifiant du
                                compte (client_reference_id) : le worker
                                lie l'achat au compte dès le paiement.
      Un garde-fou de la page (cases CGV non cochées) qui a déjà bloqué
      le clic est respecté : on ne fait rien dans ce cas.

   2. RECONNAÎTRE. Sur chaque page qui charge ce fichier, un compte
      connecté demande au worker ce qu'il possède (GET /me), au plus une
      fois par heure et par appareil, et tout de suite au retour d'un
      paiement. Le Premium s'allume alors tout seul, sur tous les
      appareils. La clé reste stockée en coulisse pour les pages qui s'en
      servent encore pour télécharger ; personne n'a à la voir.

   Pourquoi exiger l'e-mail vérifié : le worker retrouve aussi les achats
   par adresse, et Firebase laisse créer un compte avec n'importe quelle
   adresse. Sans vérification, s'inscrire avec l'adresse d'un client
   suffirait à récupérer ce qu'il a payé.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.KSAchat) return;

  var WORKER = 'https://ks-premium.delicate-voice-1d19.workers.dev';
  var V = '10.14.1';
  var SDK = [
    'https://www.gstatic.com/firebasejs/' + V + '/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/' + V + '/firebase-auth-compat.js',
    'https://www.gstatic.com/firebasejs/' + V + '/firebase-firestore-compat.js'
  ];
  var CHECK_KEY = 'ks_me_check';
  var UNE_HEURE = 3600e3;

  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ── Firebase à la demande ───────────────────────────────────────── */
  var _fb = null;
  function load(src) {
    return new Promise(function (res) {
      var s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = s.onerror = function () { res(); };
      document.head.appendChild(s);
    });
  }
  function firebasePret() {
    if (_fb) return _fb;
    _fb = new Promise(function (resolve) {
      function attendre(n) {
        if (window.firebase && firebase.apps && firebase.apps.length && firebase.auth) return resolve(true);
        if (n <= 0) return resolve(false);
        setTimeout(function () { attendre(n - 1); }, 100);
      }
      if (window.firebase && firebase.auth) return attendre(60);
      // Le SDK est déjà en cours de chargement (ks-boot-sync.js) : on l'attend
      // au lieu de le charger une deuxième fois.
      if (document.querySelector('script[src*="firebase-app-compat"]')) return attendre(100);
      var chaine = Promise.resolve();
      SDK.forEach(function (u) { chaine = chaine.then(function () { return load(u); }); });
      chaine.then(function () {
        if (!(window.firebase && firebase.apps && firebase.apps.length)) return load('ks-sync.js');
      }).then(function () { attendre(60); });
    });
    return _fb;
  }
  function utilisateur() {
    return firebasePret().then(function (ok) {
      if (!ok) return null;
      return new Promise(function (resolve) {
        var fini = false;
        var stop = firebase.auth().onAuthStateChanged(function (u) {
          if (fini) return; fini = true;
          try { stop(); } catch (e) {}
          resolve(u || null);
        });
        setTimeout(function () { if (!fini) { fini = true; resolve(null); } }, 6000);
      });
    });
  }

  /* ── Fenêtre d'explication ───────────────────────────────────────── */
  function css() {
    if (document.getElementById('ksa-css')) return;
    var s = document.createElement('style'); s.id = 'ksa-css';
    s.textContent =
      '.ksa-o{position:fixed;inset:0;z-index:9900;background:rgba(8,14,24,.6);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.ksa-c{background:#fff;color:#0F1B2D;max-width:420px;width:100%;border-radius:18px;padding:26px 22px 22px;box-shadow:0 20px 60px rgba(8,14,24,.35);font-family:inherit;position:relative}' +
      '.ksa-k{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#7E6130;font-weight:800;margin:0 0 6px}' +
      '.ksa-h{font-family:"Playfair Display",Georgia,serif;font-size:22px;line-height:1.25;margin:0 0 10px;color:#0F1B2D}' +
      '.ksa-p{font-size:14.5px;line-height:1.6;margin:0 0 16px;color:#33404F}' +
      '.ksa-b{display:block;text-align:center;border-radius:12px;padding:13px 14px;font-weight:800;font-size:14.5px;text-decoration:none;border:0;width:100%;cursor:pointer;margin-top:8px;font-family:inherit}' +
      '.ksa-b1{background:#0F1B2D;color:#fff}.ksa-b2{background:#F5F0E6;color:#0F1B2D}' +
      '.ksa-x{position:absolute;top:10px;right:10px;width:34px;height:34px;border:0;border-radius:50%;background:#F5F0E6;color:#0F1B2D;font-size:18px;cursor:pointer}' +
      '.ksa-m{font-size:13px;margin:10px 0 0;color:#4E5968;min-height:1em}' +
      '[data-theme="dark"] .ksa-c{background:#141E2B;color:#EDF2FA}[data-theme="dark"] .ksa-h{color:#EDF2FA}' +
      '[data-theme="dark"] .ksa-p,[data-theme="dark"] .ksa-m{color:#B4C0CF}[data-theme="dark"] .ksa-k{color:#D5BA8A}' +
      '[data-theme="dark"] .ksa-b1{background:#C9A96E;color:#0F1B2D}[data-theme="dark"] .ksa-b2,[data-theme="dark"] .ksa-x{background:#1B2738;color:#EDF2FA}';
    document.head.appendChild(s);
  }
  function fenetre(html) {
    css();
    fermer();
    var o = document.createElement('div');
    o.className = 'ksa-o'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    o.innerHTML = '<div class="ksa-c"><button class="ksa-x" aria-label="Fermer">×</button>' + html + '</div>';
    o.addEventListener('click', function (e) { if (e.target === o || e.target.classList.contains('ksa-x')) fermer(); });
    document.addEventListener('keydown', echap);
    document.body.appendChild(o);
    var b = o.querySelector('.ksa-b'); if (b) b.focus();
    return o;
  }
  function echap(e) { if (e.key === 'Escape') fermer(); }
  function fermer() {
    var o = document.querySelector('.ksa-o'); if (o) o.remove();
    document.removeEventListener('keydown', echap);
  }

  function retour() { return encodeURIComponent(location.pathname.replace(/^\//, '') + location.search); }

  function demanderCompte() {
    fenetre(
      '<p class="ksa-k">Avant le paiement</p>' +
      '<h2 class="ksa-h">Ton achat se range dans ton compte</h2>' +
      '<p class="ksa-p">Crée ton compte gratuit (une minute) ou connecte-toi : ton achat y sera rattaché, et tu le retrouveras sur tous tes appareils, <strong>sans aucun code à recopier</strong>.</p>' +
      '<a class="ksa-b ksa-b1" href="signup.html?next=' + retour() + '">Créer mon compte gratuit</a>' +
      '<a class="ksa-b ksa-b2" href="login.html?next=' + retour() + '">J\'ai déjà un compte</a>'
    );
  }

  function demanderVerification(u) {
    var o = fenetre(
      '<p class="ksa-k">Une dernière étape</p>' +
      '<h2 class="ksa-h">Confirme ton adresse e-mail</h2>' +
      '<p class="ksa-p">On t\'a envoyé un lien à <strong>' + String(u.email || '').replace(/[<>&"]/g, '') + '</strong>. Clique dessus, puis reviens ici : ton achat sera rattaché à ton compte en toute sécurité.</p>' +
      '<button class="ksa-b ksa-b1" type="button" data-a="ok">C\'est fait, je continue</button>' +
      '<button class="ksa-b ksa-b2" type="button" data-a="renvoi">Renvoyer le lien</button>' +
      '<p class="ksa-m" role="status"></p>'
    );
    var m = o.querySelector('.ksa-m');
    o.querySelector('[data-a="renvoi"]').addEventListener('click', function () {
      u.sendEmailVerification().then(function () { m.textContent = 'Lien renvoyé. Pense à regarder dans les indésirables.'; })
        .catch(function () { m.textContent = 'Trop d\'envois d\'affilée : réessaie dans quelques minutes.'; });
    });
    o.querySelector('[data-a="ok"]').addEventListener('click', function () {
      m.textContent = 'Vérification…';
      u.reload().then(function () {
        var cur = firebase.auth().currentUser;
        if (cur && cur.emailVerified) { fermer(); if (_enAttente) partir(cur, _enAttente); }
        else m.textContent = 'Ton adresse n\'est pas encore confirmée. Clique sur le lien reçu par e-mail, puis réessaie.';
      }).catch(function () { m.textContent = 'Vérification impossible pour le moment, réessaie.'; });
    });
  }

  var _enAttente = null;
  function partir(u, href) {
    var url;
    try { url = new URL(href); } catch (e) { location.href = href; return; }
    url.searchParams.set('client_reference_id', u.uid);
    if (u.email) url.searchParams.set('prefilled_email', u.email);
    lsSet(CHECK_KEY, '0'); // au retour, on revérifie tout de suite
    location.href = url.toString();
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href^="https://buy.stripe.com"]');
    if (!a || e.defaultPrevented) return;          // garde-fou de la page déjà déclenché
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    var href = a.href;
    _enAttente = href;
    a.setAttribute('aria-busy', 'true');
    utilisateur().then(function (u) {
      a.removeAttribute('aria-busy');
      if (!u) return demanderCompte();
      if (!u.emailVerified) {
        return u.reload().then(function () {
          var cur = firebase.auth().currentUser;
          if (cur && cur.emailVerified) partir(cur, href); else demanderVerification(cur || u);
        }).catch(function () { demanderVerification(u); });
      }
      partir(u, href);
    });
  });

  /* ── Reconnaissance automatique de ce que le compte possède ──────── */
  function appliquer(d) {
    if (!d || !d.success) return;
    if (d.key) lsSet('ks_premium_key', d.key);
    if (d.premium) {
      if (window.KSPremium && KSPremium.setPremium) KSPremium.setPremium(true, d.key);
      else { lsSet('ks_premium', '1'); document.documentElement.classList.add('ks-premium'); }
    }
    lsSet('ks_owned_booklets', JSON.stringify(d.booklets || []));
    try { document.dispatchEvent(new CustomEvent('ks-achats', { detail: d })); } catch (e) {}
  }

  function verifier(force) {
    if (!ls('ks_user') && !force) return Promise.resolve(null);
    var dernier = parseInt(ls(CHECK_KEY) || '0', 10);
    if (!force && Date.now() - dernier < UNE_HEURE) return Promise.resolve(null);
    return utilisateur().then(function (u) {
      if (!u) return null;
      return u.getIdToken().then(function (t) {
        return fetch(WORKER + '/me', { headers: { 'X-Firebase-Token': t } });
      }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d && d.success) { lsSet(CHECK_KEY, String(Date.now())); appliquer(d); } return d; })
        .catch(function () { return null; });
    });
  }

  window.KSAchat = { verifier: verifier, utilisateur: utilisateur };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { verifier(false); });
  else verifier(false);
})();
