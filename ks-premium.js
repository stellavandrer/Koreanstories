/* ═══════════════════════════════════════════════════════════════════
   ks-premium.js — État Premium + déblocage par clé Gumroad (sans backend).
   ──────────────────────────────────────────────────────────────────
   Modèle « par confort / extras » : le Premium débloque des bonus
   (PDF, certificat, podcasts & voix naturelles à venir, accès anticipé,
   badge de soutien). AUCUNE restriction du contenu cœur du parcours.
   Verrou « doux » (flag localStorage, synchronisé Firebase si connecté) :
   acceptable ici car on déverrouille des extras, pas du contenu protégé.

   API : window.KSPremium.isPremium() / .openUpgrade() / .unlock(key)
         / .setPremium(bool) / .verifyKey(key)
   Événement : document 'ks-premium-change' (detail.premium).
   ─────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.KSPremium) return;

  /* ══════════════════════════════════════════════════════════════════════
     VENTES FERMEES — interrupteur unique.

     Mettre a `true` pour rouvrir : les liens Stripe reprennent leur place,
     rien d'autre a toucher. Tant que c'est `false` :
       — tous les boutons d'achat de toutes les pages sont remplaces par une
         annonce de reouverture avec recuperation d'adresse ;
       — le modal Premium n'affiche plus ses deux boutons (il gere deja des
         URL vides) ;
       — un clic sur un lien Stripe qui aurait echappe au remplacement est
         intercepte : on ne peut pas arriver sur une page de paiement.

     CE QUI N'EST PAS TOUCHE, et ne doit pas l'etre : la verification des
     cles, le telechargement des PDF, le portail de gestion d'abonnement. Les
     gens qui ont DEJA paye gardent tout. Fermer la vente n'est pas fermer le
     produit. */
  var VENTES_OUVERTES = false; /* Premium en pause depuis le 2026-12-30 (décision de Stella). Les livrets restent en vente. */
  function estLivret(a) { return /fZu14p8NF1gZfT178ce7m02|14A4gBbZRbVDcGP1NSe7m03/.test((a && a.href) || ''); }

  /* ── CONFIG Stripe + Cloudflare Worker ── */
  var BUY_URL_MONTHLY  = 'https://buy.stripe.com/aFaaEZfc3cZH9uDeAEe7m01';
  var BUY_URL_LIFETIME = 'https://buy.stripe.com/5kQbJ35BtcZH36f1NSe7m00';
  var VERIFY_URL       = 'https://ks-premium.delicate-voice-1d19.workers.dev/verify';
  if (!VENTES_OUVERTES) { BUY_URL_MONTHLY = ''; BUY_URL_LIFETIME = ''; }
  /* Portail client Stripe (gérer / résilier un abonnement mensuel). Vide = masqué. */
  var PORTAL_URL       = 'https://billing.stripe.com/p/login/5kQbJ35BtcZH36f1NSe7m00';

  /* Tarifs 2027 : 7 €/mois ou 79 €/an dès le 1er janvier (date de Paris). */
  var EN_2027 = (function(){ try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()) >= '2027-01-01'; } catch (e) { return new Date() >= new Date('2027-01-01T00:00:00+01:00'); } })();

  var KEY = 'ks_premium', KEY_LIC = 'ks_premium_key';

  function ls(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
  function lsSet(k,v){ try { localStorage.setItem(k,v); } catch(e){} }
  function lsDel(k){ try { localStorage.removeItem(k); } catch(e){} }

  function isPremium(){ return ls(KEY) === '1'; }

  function setPremium(on, licenseKey){
    lsSet(KEY, on ? '1' : '0');
    if (on && licenseKey) lsSet(KEY_LIC, licenseKey);
    if (!on) lsDel(KEY_LIC);
    document.documentElement.classList.toggle('ks-premium', !!on);
    syncToCloud(!!on, licenseKey || ls(KEY_LIC));
    try { document.dispatchEvent(new CustomEvent('ks-premium-change', { detail: { premium: !!on } })); } catch(e){}
  }

  /* ── Sync Firestore optionnelle (suit le compte sur tous les appareils) ── */
  function syncToCloud(on, licenseKey){
    try {
      if (window.firebase && firebase.auth && firebase.firestore) {
        var u = firebase.auth().currentUser;
        if (u) firebase.firestore().collection('users').doc(u.uid)
          .set({ premium: on, premiumKey: licenseKey || null, premiumAt: Date.now() }, { merge: true })
          .catch(function(){});
      }
    } catch(e){}
  }
  function pullFromCloud(){
    try {
      if (window.firebase && firebase.auth && firebase.firestore) {
        firebase.auth().onAuthStateChanged(function(u){
          if (!u) return;
          firebase.firestore().collection('users').doc(u.uid).get().then(function(d){
            var data = d.exists ? d.data() : null;
            if (!data || !data.premium) return;

            /* ⚠️ CORRECTIF 2026-08-06. La condition etait :
                 ... && data.premium && !isPremium()
               c'est-a-dire « ne restaure depuis le compte QUE si le
               navigateur ne se croit pas deja Premium ». Un drapeau
               ks_premium a '1' bloquait donc la recuperation de la CLE,
               qui est pourtant la seule chose que le serveur accepte.
               Cas vecu : badge « Premium actif » affiche, telechargement
               du Livret A1 refuse en 403, et aucun moyen d'en sortir —
               le compte contenait la bonne cle, le code refusait de la lire.
               Ca frappe quiconque achete sur un appareil et se connecte sur
               un autre, ou vide les donnees de son navigateur.

               On restaure donc aussi quand la cle locale manque ou differe
               de celle du compte. Pas de boucle : apres la restauration les
               deux sont identiques, la condition devient fausse. */
            var localKey = ls(KEY_LIC);
            if (!isPremium() || (data.premiumKey && data.premiumKey !== localKey)) {
              setPremium(true, data.premiumKey);
            }
          }).catch(function(){});
        });
      }
    } catch(e){}
  }

  /* ── Vérification d’une clé de licence via Cloudflare Worker ── */
  function verifyKey(licenseKey){
    return new Promise(function(resolve){
      licenseKey = (licenseKey || '').trim().toUpperCase();
      if (!licenseKey) return resolve({ ok:false, msg:'Entre ta clé de licence.' });
      fetch(VERIFY_URL + '?key=' + encodeURIComponent(licenseKey))
        .then(function(r){ return r.json(); })
        .then(function(d){
          if (d && d.success) {
            resolve({ ok:true, type: d.type });
          } else {
            resolve({ ok:false, msg: d.message || 'Clé invalide ou abonnement inactif.' });
          }
        })
        .catch(function(){ resolve({ ok:false, msg:'Vérification impossible (réseau). Réessaie dans un instant.' }); });
    });
  }
  /* Une clé 'booklet-a1' (achat unique du Livret A1, hors Premium) ne doit
     jamais débloquer le Premium complet ici — sinon un achat à 5€ donnerait
     accès aux 35 autres fiches. Cette clé se gère uniquement sur la page
     livret-a1.html (téléchargement direct via KSPremium.verifyKey). */
  function unlock(licenseKey){
    return verifyKey(licenseKey).then(function(res){
      if (res.ok && res.type === 'booklet-a1') {
        return { ok:false, msg:'Cette clé donne accès au Livret A1 uniquement, utilise-la sur la page du Livret A1 pour le télécharger.' };
      }
      if (res.ok) setPremium(true, (licenseKey || '').trim());
      return res;
    });
  }

  /* ── Styles (injectés une fois) ── */
  function injectCSS(){
    if (document.getElementById('ks-premium-css')) return;
    var css = [
      '.ksp-overlay{position:fixed;inset:0;z-index:9800;background:rgba(8,14,24,.62);backdrop-filter:blur(3px);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .22s;padding:0}',
      '.ksp-overlay.show{opacity:1}',
      '@media(min-width:560px){.ksp-overlay{align-items:center;padding:20px}}',
      '.ksp-card{background:var(--surf,#fff);width:100%;max-width:440px;border-radius:22px 22px 0 0;box-shadow:0 -8px 40px rgba(8,14,24,.3);transform:translateY(24px);transition:transform .26s cubic-bezier(.3,1,.4,1);max-height:92vh;overflow-y:auto;-webkit-overflow-scrolling:touch}',
      '.ksp-overlay.show .ksp-card{transform:none}',
      '@media(min-width:560px){.ksp-card{border-radius:22px}}',
      '.ksp-head{position:relative;overflow:hidden;background:linear-gradient(160deg,#0F1B2D,#1b2c47);color:#fff;padding:26px 22px 22px;border-radius:22px 22px 0 0;text-align:center}',
      '@media(min-width:560px){.ksp-head{border-radius:22px 22px 0 0}}',
      '.ksp-head::before{content:"";position:absolute;top:-100px;left:50%;transform:translateX(-50%);width:300px;height:300px;background:radial-gradient(circle,rgba(201,169,110,.30),transparent 62%);pointer-events:none}',
      '.ksp-head>*{position:relative}',
      '.ksp-pill{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;letter-spacing:.03em;color:#e8d3a6;background:rgba(201,169,110,.14);border:1px solid rgba(201,169,110,.3);border-radius:100px;padding:4px 11px;margin-bottom:12px}',
      '.ksp-pill .d{width:5px;height:5px;border-radius:50%;background:#C9A96E}',
      '.ksp-crown{width:54px;height:54px;margin:0 auto 12px;border-radius:15px;background:linear-gradient(135deg,#f0dcab,#C9A96E);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 22px rgba(201,169,110,.4)}',
      '.ksp-crown svg{width:27px;height:27px;fill:#3a2c12}',
      '.ksp-h{font-family:"Playfair Display",Georgia,serif;font-size:23px;font-weight:800;margin:0 0 5px;color:#fff}',
      '.ksp-sub{font-size:13px;color:#c7d2e3;line-height:1.5;margin:0}',
      '.ksp-close{position:absolute;top:14px;right:14px;width:34px;height:34px;border:none;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;font-size:19px;line-height:1;display:flex;align-items:center;justify-content:center;z-index:2}',
      '.ksp-body{padding:20px 22px 24px}',
      '.ksp-status{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;color:var(--green-text);background:rgba(22,163,74,.12);border-radius:100px;padding:5px 14px;margin-bottom:4px}',
      '.ksp-status .d{width:7px;height:7px;border-radius:50%;background:#16a34a}',
      '.ksp-perks{list-style:none;margin:0 0 18px;padding:0;display:flex;flex-direction:column;gap:8px}',
      '.ksp-perks li{display:flex;align-items:flex-start;gap:11px;font-size:13.5px;color:var(--t,#0D1823);line-height:1.4;background:var(--surf,#fff);border:1px solid var(--bd,#DAE3F2);border-radius:12px;padding:11px 13px}',
      '.ksp-perks li small{display:inline-block;color:var(--gold-text,#71582B);font-size:10.5px;font-weight:800;background:var(--goldbg,rgba(201,169,110,.14));border-radius:100px;padding:1px 7px;margin-left:4px}',
      '.ksp-tick{flex:0 0 22px;width:22px;height:22px;border-radius:7px;background:var(--goldbg,rgba(201,169,110,.14));display:flex;align-items:center;justify-content:center;margin-top:1px}',
      '.ksp-tick svg{width:12px;height:12px;stroke:var(--gold,#C9A96E);fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}',
      '.ksp-buys{display:flex;flex-direction:column;gap:10px;margin-bottom:18px}',
      '.ksp-buy{display:flex;align-items:center;justify-content:center;gap:8px;border-radius:13px;padding:14px;font-weight:800;font-size:14.5px;text-decoration:none;cursor:pointer;border:none;transition:.15s}',
      '.ksp-buy-main{background:linear-gradient(135deg,#e0c48a,var(--gold,#C9A96E));color:#3a2c12;box-shadow:0 8px 22px rgba(201,169,110,.32)}',
      '.ksp-buy-main:hover{filter:brightness(1.05);transform:translateY(-1px)}',
      '.ksp-buy-alt{background:var(--s2,#F5F7FF);color:var(--t,#0D1823);border:1.5px solid var(--bd,#DAE3F2)}',
      '.ksp-buy-alt:hover{border-color:var(--gold-text,#71582B)}',
      '.ksp-buy small{font-weight:600;opacity:.7}',
      '.ksp-buy[aria-disabled="true"]{opacity:.55;pointer-events:none}',
      '.ksp-or{text-align:center;font-size:11.5px;color:var(--t3,#465E79);text-transform:uppercase;letter-spacing:.08em;margin:0 0 12px}',
      '.ksp-key{display:flex;gap:8px}',
      '.ksp-key input{flex:1;min-width:0;border:1.5px solid var(--bd,#DAE3F2);border-radius:11px;padding:11px 13px;font:inherit;font-size:13.5px;background:var(--surf,#fff);color:var(--t,#0D1823)}',
      '.ksp-key button{flex:0 0 auto;border:none;border-radius:11px;padding:0 16px;background:var(--navy,#0F1B2D);color:#fff;font-weight:700;font-size:13.5px;cursor:pointer}',
      '.ksp-key button:disabled{opacity:.6;cursor:wait}',
      '.ksp-msg{font-size:12.5px;margin-top:9px;text-align:center;line-height:1.45;display:none}',
      '.ksp-msg.show{display:block}',
      '.ksp-msg.err{color:var(--red-text)}',
      '.ksp-msg.ok{color:var(--green-text);font-weight:700}',
      '[data-theme="dark"] .ksp-buy-alt{background:rgba(255,255,255,.06)}',
      '[data-theme="dark"] .ksp-perks li{background:rgba(255,255,255,.04)}'
    ].join('');
    var s = document.createElement('style'); s.id = 'ks-premium-css'; s.textContent = css;
    document.head.appendChild(s);
  }

  var CROWN = '<svg viewBox="0 0 24 24"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7z"/></svg>';
  var TICK = '<span class="ksp-tick"><svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></span>';

  var PERKS = [
    ['Tous les PDF à télécharger', ''],
    ['Ton certificat de progression officiel', ''],
    ['Les podcasts en coréen', 'bientôt'],
    ['Les voix coréennes naturelles', 'bientôt'],
    ['Accès anticipé à chaque nouveauté', ''],
    ['Un badge de soutien sur ton profil', ''],
    ['Tu soutiens une créatrice indépendante, et zéro pub, jamais', '']
  ];

  function closeUpgrade(){
    var o = document.querySelector('.ksp-overlay');
    if (!o) return;
    o.classList.remove('show');
    setTimeout(function(){ if (o.parentNode) o.remove(); }, 240);
  }

  function openUpgrade(){
    injectCSS();
    if (document.querySelector('.ksp-overlay')) return;
    var o = document.createElement('div');
    o.className = 'ksp-overlay';

    var inner;
    if (isPremium()) {
      inner =
        '<div class="ksp-head"><button class="ksp-close" aria-label="Fermer">×</button>' +
          '<div class="ksp-crown">' + CROWN + '</div>' +
          '<h2 class="ksp-h">Tu es Premium</h2>' +
          '<p class="ksp-sub">Merci de soutenir Korean Stories ! Tous les bonus sont débloqués sur ce compte.</p></div>' +
        '<div class="ksp-body" style="text-align:center">' +
          /* ⚠️ Cette pastille disait « Abonnement actif » sur la seule foi de
             localStorage.ks_premium === '1' — sans jamais interroger le
             serveur. Elle affirmait donc un fait qu'elle n'avait pas verifie.
             Consequence vecue le 2026-08-06 : Stella voyait « Abonnement
             actif » alors que sa licence etait un 'monthly' resilie, et ses
             telechargements echouaient sans qu'elle comprenne pourquoi.
             Quand un abonnement s'arrete, le drapeau local, lui, ne bouge
             jamais : la modale aurait menti indefiniment.
             On part donc d'un libelle prudent, et on le remplace par la
             verite des que le serveur a repondu (voir plus bas). */
          '<span class="ksp-status" id="kspStatus"><span class="d"></span> Vérification…</span>' +
          '<div class="ksp-buys" style="margin-top:14px">' +
            '<a class="ksp-buy ksp-buy-main" href="app.html">Continuer l\'apprentissage</a>' +
            (PORTAL_URL ? '<a class="ksp-buy ksp-buy-alt" href="' + PORTAL_URL + '" target="_blank" rel="noopener">Gérer / résilier mon abonnement</a>' : '') +
          '</div></div>';
    } else {
      var perksHtml = PERKS.map(function(p){
        return '<li>' + TICK + '<span>' + p[0] + (p[1] ? ' <small>' + p[1] + '</small>' : '') + '</span></li>';
      }).join('');
      var monthly = BUY_URL_MONTHLY
        ? '<a class="ksp-buy ksp-buy-main" href="premium.html">Premium : ' + (EN_2027 ? '7' : '5') + ' €<small>/mois</small></a>'
        : '<a class="ksp-buy ksp-buy-main" aria-disabled="true">Premium sur inscription <small>(plus de place pour le moment)</small></a>';
      var lifetime = BUY_URL_LIFETIME
        ? (EN_2027 ? '<a class="ksp-buy ksp-buy-alt" href="premium.html">Annuel : 79 €<small> /an</small></a>' : '<a class="ksp-buy ksp-buy-alt" href="premium.html">Accès à vie : 79 €<small> une fois</small></a>')
        : '';
      inner =
        '<div class="ksp-head"><button class="ksp-close" aria-label="Fermer">×</button>' +
          '<span class="ksp-pill"><span class="d"></span> Soutiens le projet</span>' +
          '<div class="ksp-crown">' + CROWN + '</div>' +
          '<h2 class="ksp-h">Passe en Premium</h2>' +
          '<p class="ksp-sub">Le parcours reste 100 % gratuit. Le Premium débloque les bonus et soutient le projet.</p></div>' +
        '<div class="ksp-body">' +
          '<ul class="ksp-perks">' + perksHtml + '</ul>' +
          '<div class="ksp-buys">' + monthly + lifetime + '</div>' +
          '<div class="ksp-or">Déjà acheté ?</div>' +
          '<div class="ksp-key"><input id="kspKey" type="text" placeholder="Colle ta clé de licence" autocomplete="off" spellcheck="false"/><button id="kspUnlock">Débloquer</button></div>' +
          '<div class="ksp-msg" id="kspMsg"></div>' +
        '</div>';
    }
    o.innerHTML = '<div class="ksp-card" role="dialog" aria-modal="true" aria-label="Premium">' + inner + '</div>';
    document.body.appendChild(o);
    setTimeout(function(){ o.classList.add('show'); }, 10);

    o.addEventListener('click', function(e){ if (e.target === o) closeUpgrade(); });
    var cl = o.querySelector('.ksp-close'); if (cl) cl.addEventListener('click', closeUpgrade);
    var cl2 = o.querySelector('#kspClose2'); if (cl2) cl2.addEventListener('click', closeUpgrade);

    /* ── L'état réel de l'abonnement, demandé au serveur ──────────────
       On ne dit plus « Abonnement actif » de confiance. Trois issues :
         • le serveur confirme        -> on l'affiche, et on precise le type
         • le serveur refuse la cle   -> on le DIT, avec quoi faire ensuite
         • pas de reseau / pas de cle -> on reste factuel sur ce qu'on sait
       Le contenu deja debloque n'est jamais retire ici : couper l'acces de
       quelqu'un sur un aller-retour reseau rate serait pire que le mal. */
    var statusEl = o.querySelector('#kspStatus');
    if (statusEl) {
      var storedKey = ls(KEY_LIC);
      if (!storedKey) {
        statusEl.innerHTML = '<span class="d"></span> Bonus débloqués sur cet appareil';
        statusEl.title = 'Aucune clé enregistrée ici : impossible de vérifier ' +
                         'l\'abonnement auprès du serveur.';
      } else {
        verifyKey(storedKey).then(function(res){
          if (!statusEl.isConnected) return;
          if (res.ok) {
            var libelle = res.type === 'lifetime' ? 'Accès à vie actif'
                        : res.type === 'monthly'  ? 'Abonnement actif'
                        : res.type === 'booklet-a1' ? 'Livret A1 débloqué'
                        : 'Accès actif';
            statusEl.innerHTML = '<span class="d"></span> ' + libelle;
          } else {
            statusEl.innerHTML = '<span class="d"></span> ' +
              (res.msg || 'Accès non confirmé');
            statusEl.style.background = 'rgba(220,38,38,.12)';
            statusEl.style.color = '#b91c1c';
            var aide = document.createElement('p');
            aide.style.cssText = 'font-size:12.5px;line-height:1.55;color:#b91c1c;' +
                                 'margin:10px auto 0;max-width:34ch';
            aide.textContent = 'La clé enregistrée sur cet appareil n\'est plus ' +
              'valide. Si tu as renouvelé, colle la nouvelle clé dans ' +
              'Réglages › Premium.';
            statusEl.parentNode.insertBefore(aide, statusEl.nextSibling);
          }
        }).catch(function(){
          if (statusEl.isConnected) {
            statusEl.innerHTML = '<span class="d"></span> Bonus débloqués sur cet appareil';
          }
        });
      }
    }

    var btn = o.querySelector('#kspUnlock'), inp = o.querySelector('#kspKey'), msg = o.querySelector('#kspMsg');
    function showMsg(text, cls){ if (!msg) return; msg.textContent = text; msg.className = 'ksp-msg show ' + cls; }
    function doUnlock(){
      if (!inp || !btn) return;
      btn.disabled = true; btn.textContent = '...'; showMsg('Vérification…', '');
      unlock(inp.value).then(function(res){
        btn.disabled = false; btn.textContent = 'Débloquer';
        if (res.ok) { showMsg('Premium débloqué, merci', 'ok'); setTimeout(openUpgradeRefresh, 900); }
        else showMsg(res.msg || 'Clé invalide.', 'err');
      });
    }
    if (btn) btn.addEventListener('click', doUnlock);
    if (inp) inp.addEventListener('keydown', function(e){ if (e.key === 'Enter') doUnlock(); });
  }
  function openUpgradeRefresh(){ closeUpgrade(); setTimeout(openUpgrade, 250); }

  /* ── API publique ── */

  /* ── Annonce de reouverture, a la place des boutons d'achat ──────────────
     Un bouton mort qui renvoie une erreur Stripe est pire que pas de bouton.
     On remplace, on explique, et on transforme la visite en liste d'attente :
     quelqu'un venu pour acheter est exactement la personne a prevenir en
     premier. La reassurance pour les clients existants est en clair -- sans
     elle, une cliente qui a paye hier croit avoir perdu son acces. */
  function poserAnnonce() {
    if (VENTES_OUVERTES) return;
    if (!document.getElementById('ksv-style')) {
      var st = document.createElement('style');
      st.id = 'ksv-style';
      st.textContent =
        '.ksv{background:var(--surf,#fff);border:1.5px solid var(--goldbd,rgba(184,146,78,.4));' +
          'border-radius:16px;padding:20px 20px 18px;margin:8px 0;text-align:left;' +
          'font-family:inherit;max-width:420px}' +
        '.ksv-k{font-size:10.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;' +
          'color:var(--gold-text,#71582B);margin-bottom:7px}' +
        '.ksv-t{font-size:17px;font-weight:800;color:var(--t,#0D1823);margin-bottom:7px;line-height:1.3}' +
        '.ksv-p{font-size:13.5px;line-height:1.65;color:var(--t2,#475E78);margin:0 0 14px}' +
        '.ksv-f{display:flex;gap:8px}' +
        '.ksv-f input{flex:1;min-width:0;padding:11px 12px;border-radius:10px;font-size:15px;' +
          'font-family:inherit;border:1.5px solid var(--bd,#DAE3F2);background:var(--s2,#F8F9FC);color:var(--t,#0D1823)}' +
        '.ksv-f input:focus{outline:2px solid var(--gold,#B8924E);outline-offset:1px}' +
        '.ksv-f button{background:var(--gold,#B8924E);color:#1a1208;border:0;border-radius:10px;' +
          'padding:11px 16px;font-size:14px;font-weight:800;font-family:inherit;cursor:pointer;white-space:nowrap}' +
        '.ksv-m{font-size:12.5px;margin-top:9px;line-height:1.55;display:none}' +
        '.ksv-m.ok{display:block;color:var(--gold-text,#806238);font-weight:700}' +
        '.ksv-m.ko{display:block;color:#b91c1c}' +
        '.ksv-n{font-size:11.5px;line-height:1.55;color:var(--t3,#465E79);margin-top:11px;' +
          'padding-top:10px;border-top:1px solid var(--bd,#DAE3F2)}';
      document.head.appendChild(st);
    }

    var liens = Array.prototype.filter.call(document.querySelectorAll('a[href^="https://buy.stripe.com"]'), function (a) { return !estLivret(a); });
    var premier = true;
    /* Page Premium : les cartes de prix et la case CGV n'ont plus d'objet quand la vente est en pause. */
    var plans = document.querySelector('.pm-plans');
    if (plans) { plans.style.display = 'none'; var cg = document.querySelector('.pm-cgv'); if (cg) cg.style.display = 'none'; var tr = document.querySelector('.pm-trust'); if (tr) tr.style.display = 'none'; }
    Array.prototype.forEach.call(liens, function (a) {
      var full = premier;
      var d = document.createElement('div');
      d.className = 'ksv';
      /* Une seule annonce complete par page : les suivantes sont abregees,
         sinon on repete trois fois le meme formulaire sur premium.html. */
      d.innerHTML = premier
        ? '<div class="ksv-k">Sur inscription</div>' +
          '<div class="ksv-t">Plus de place pour le moment</div>' +
          '<p class="ksv-p">L\'abonnement Premium est en pause : les inscriptions sont fermées. ' +
          'Laisse ton adresse pour être prévenu·e à la réouverture, avant l\'annonce publique. Le parcours reste gratuit.</p>' +
          '<form class="ksv-f"><input type="email" inputmode="email" autocomplete="email" ' +
          'placeholder="ton@email.fr" aria-label="Ton adresse e-mail" required>' +
          '<button type="submit">Me prévenir</button></form>' +
          '<p class="ksv-m" role="status"></p>' +
          '<p class="ksv-n">Tu reçois la newsletter et l\'annonce de la réouverture. Désinscription en un clic.<br>' +
          '<strong>Tu as déjà le Premium&nbsp;?</strong> Ton accès n\'est pas affecté, rien ne change pour toi.</p>'
        : '<div class="ksv-k">Sur inscription</div>' +
          '<div class="ksv-t">Plus de place pour le moment</div>' +
          '<p class="ksv-p" style="margin:0">Le formulaire ci-dessus te préviendra dès la réouverture.</p>';
      premier = false;
      var f = d.querySelector('form');
      if (f) {
        var i = d.querySelector('input'), m = d.querySelector('.ksv-m'), b = d.querySelector('button');
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var v = (i.value || '').trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { m.className = 'ksv-m ko'; m.textContent = 'Cette adresse ne semble pas valide.'; return; }
          b.disabled = true; b.textContent = '…';
          fetch('https://ks-premium.delicate-voice-1d19.workers.dev/newsletter', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: v, action: 'subscribe' })
          }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
            .then(function (j) { if (!j || !j.success) throw 0;
              f.style.display = 'none'; m.className = 'ksv-m ok'; m.textContent = (j.pending ? 'Presque fini ! Ouvre l\'e-mail que je t\'envoie et clique sur « Oui, je m\'abonne ». ' : '') + 'Tu seras prévenu·e en premier.'; })
            .catch(function () { b.disabled = false; b.textContent = 'Me prévenir';
              m.className = 'ksv-m ko'; m.textContent = 'Une erreur est survenue. Réessaie dans un instant.'; });
        });
      }
      if (plans && plans.contains(a)) {
        if (full) { d.style.cssText += ';margin:14px auto;width:calc(100% - 40px);max-width:520px'; plans.parentNode.insertBefore(d, plans); }
        a.parentNode.removeChild(a);
      } else if (a.parentNode) a.parentNode.replaceChild(d, a);
    });
  }

  /* Filet : un lien d'achat cree APRES ce passage (ou oublie) ne doit jamais
     ouvrir Stripe. On intercepte au clic, quoi qu'il arrive. */
  document.addEventListener('click', function (e) {
    if (VENTES_OUVERTES) return;
    var a = e.target && e.target.closest && e.target.closest('a[href^="https://buy.stripe.com"]');
    if (!a || estLivret(a)) return;
    e.preventDefault();
    poserAnnonce();
  }, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poserAnnonce);
  else poserAnnonce();
  window.addEventListener('load', poserAnnonce);

  window.KSPremium = {
    isPremium: isPremium,
    setPremium: setPremium,
    unlock: unlock,
    verifyKey: verifyKey,
    openUpgrade: openUpgrade,
    closeUpgrade: closeUpgrade,
    portalUrl: PORTAL_URL
  };

  /* init */
  document.documentElement.classList.toggle('ks-premium', isPremium());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pullFromCloud);
  else pullFromCloud();
})();
