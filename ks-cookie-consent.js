/* ═══════════════════════════════════════════════════════
   ks-cookie-consent.js : bandeau de consentement (RGPD, ePrivacy, CNIL).
   ───────────────────────────────────────────────────────
   Principes :
   • Refuser est aussi simple et aussi visible qu'accepter (mêmes boutons).
   • Aucun traceur n'est chargé avant ton accord. Le seul traceur
     facultatif du site est la mesure d'audience (Cloudflare Web Analytics),
     désactivée par défaut.
   • Le choix est mémorisé 6 mois, puis le site le redemande (recommandation
     de la CNIL). Il se modifie à tout moment : KSCookieConsent.open(),
     bouton « Gérer mes cookies » de la page cookies.html.
   • Les éléments strictement nécessaires (progression et préférences sur
     l'appareil, connexion) n'ont pas besoin de consentement : ils sont
     listés dans cookies.html.

   Stockage : localStorage.ks_cookie_consent = { necessary, audience, date }
   API : window.KSCookieConsent = { get(), hasAudience(), hasFunctional(), open() }
   Événement : « ks-cookie-consent-changed » (document) à chaque changement.
   ═══════════════════════════════════════════════════════ */
(function(){
  'use strict';
  var KEY = 'ks_cookie_consent';

  var SIX_MOIS = 183 * 24 * 3600 * 1000;

  function read(){
    var d = null;
    try{ d = JSON.parse(localStorage.getItem(KEY) || 'null'); }catch(e){ return null; }
    if (!d || typeof d !== 'object') return null;
    /* Ancien format (catégorie « fonctionnels ») : on redemande avec les nouvelles catégories. */
    if (typeof d.audience === 'undefined') return null;
    var t0 = Date.parse(d.date || '');
    if (!t0 || (Date.now() - t0) > SIX_MOIS) return null;   /* choix expiré : on redemande */
    return d;
  }
  function write(audience){
    var data = { necessary: true, audience: !!audience, date: new Date().toISOString() };
    try{ localStorage.setItem(KEY, JSON.stringify(data)); }catch(e){}
    return data;
  }
  function hasAudience(){ var d = read(); return !!(d && d.audience); }
  /* Conservé pour compatibilité : plus aucune fonction du site ne dépend d'un traceur tiers « fonctionnel ». */
  function hasFunctional(){ return false; }

  function injectCSS(){
    if (document.getElementById('ks-cookie-css')) return;
    var s = document.createElement('style');
    s.id = 'ks-cookie-css';
    s.textContent = [
      '.ks-ck-wrap{position:fixed;left:0;right:0;bottom:0;z-index:9999;',
        'display:flex;justify-content:center;padding:14px;pointer-events:none;',
        'animation:ksCkIn .35s ease both}',
      '@keyframes ksCkIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}',
      '.ks-ck{pointer-events:auto;max-width:560px;width:100%;background:var(--surf,#fff);',
        'border:1.5px solid var(--bd,#DAE3F2);border-radius:18px;',
        'box-shadow:0 12px 40px rgba(15,30,80,.18);padding:18px 20px;',
        'font-family:Inter,system-ui,sans-serif;color:var(--t,#0D1823);',
        /* Le bandeau pose son propre fond (surface claire) : il doit donc poser
           aussi ses jetons de texte, sinon une page sans design.css lui transmet
           ceux de son fond sombre et le bandeau devient illisible. */
        '--t:#0D1823;--t2:#475E78;--tx-muted:#475E78;--t3:#465E79;--gray:#465E79;',
        '--tx:#0D1823;--text:#0D1823;--text2:#475E78;--text3:#465E79;',
        '--gold-text:#71582B;--green-text:#126A32;--red-text:#B91010;--amber-text:#7F5205;',
        '--purple-text:#6235E5;--teal-text:#09675F;--blue-text:#0953CD;--pink-text:#B80A28}',
      '[data-theme=dark] .ks-ck{',
        '--t:#EDF2FA;--t2:#94A2B4;--tx-muted:#94A2B4;--t3:#8FA5BE;--gray:#8FA5BE;',
        '--tx:#EDF2FA;--text:#EDF2FA;--text2:#94A2B4;--text3:#8599B0;',
        '--gold-text:#D5BA8A;--green-text:#22c55e;--red-text:#F36E6E;--amber-text:#f59e0b;',
        '--purple-text:#a78bfa;--teal-text:#22B0A3;--blue-text:#6CA1F8;--pink-text:#F7748A}',
      '.ks-ck-title{font-weight:800;font-size:14.5px;margin-bottom:6px;display:flex;align-items:center;gap:8px}',
      '.ks-ck-title svg{width:16px;height:16px;stroke:var(--gold,#C9A96E);fill:none;stroke-width:2;flex-shrink:0}',
      '.ks-ck-txt{font-size:12.5px;line-height:1.55;color:var(--t2,#475E78);margin-bottom:12px}',
      '.ks-ck-txt a{color:var(--gold-text,#71582B);font-weight:700;text-decoration:none}',
      '.ks-ck-txt a:hover{text-decoration:underline}',
      '.ks-ck-btns{display:flex;gap:8px;flex-wrap:wrap}',
      '.ks-ck-btn{flex:1;min-width:120px;padding:10px 14px;border-radius:100px;font-size:13px;font-weight:700;',
        'cursor:pointer;border:1.5px solid var(--bd2,#C7D2E3);background:var(--surf,#fff);',
        'color:var(--t,#0D1823);font-family:inherit;transition:filter .15s}',
      '.ks-ck-btn:hover{filter:brightness(.97)}',
      '.ks-ck-btn.primary{background:linear-gradient(135deg,var(--gold,#C9A96E),#D4A55A);',
        'color:#0D1823;border-color:transparent}',
      '.ks-ck-link{background:none;border:none;color:var(--t3,#465E79);font-size:12px;font-weight:700;',
        'cursor:pointer;text-decoration:underline;padding:6px 4px;font-family:inherit;flex:0 0 auto}',
      '.ks-ck-detail{display:none;margin-top:12px;padding-top:12px;border-top:1px solid var(--bd,#DAE3F2)}',
      '.ks-ck-detail.show{display:block}',
      '.ks-ck-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;',
        'padding:8px 0}',
      '.ks-ck-row + .ks-ck-row{border-top:1px dashed var(--bd,#DAE3F2)}',
      '.ks-ck-row-t{font-size:12.5px;font-weight:700;margin-bottom:2px}',
      '.ks-ck-row-s{font-size:11.5px;color:var(--t2,#475E78);line-height:1.5}',
      '.ks-ck-sw{flex-shrink:0;width:38px;height:22px;border-radius:100px;position:relative;',
        'cursor:pointer;transition:background .18s;margin-top:2px}',
      '.ks-ck-sw::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;',
        'border-radius:50%;background:#fff;transition:transform .18s;box-shadow:0 1px 3px rgba(0,0,0,.25)}',
      '.ks-ck-sw.off{background:var(--bd2,#C7D2E3);cursor:not-allowed}',
      '.ks-ck-sw.on{background:var(--gold,#C9A96E)}',
      '.ks-ck-sw.on::after{transform:translateX(16px)}',
      '.ks-ck-sw2{position:relative;flex-shrink:0;display:inline-block}',
      '.ks-ck-sw2 input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer}',
      '.ks-ck-sw2 .ks-ck-sw{background:var(--bd2,#C7D2E3)}',
      '.ks-ck-sw2 input:checked + .ks-ck-sw{background:var(--gold,#C9A96E)}',
      '.ks-ck-sw2 input:checked + .ks-ck-sw::after{transform:translateX(16px)}',
      '.ks-ck-sw2 input:focus-visible + .ks-ck-sw{outline:3px solid var(--gold-text,#71582B);outline-offset:2px}',
      '.ks-ck-btn:focus-visible,.ks-ck-link:focus-visible{outline:3px solid var(--gold-text,#71582B);outline-offset:2px}',
      '[data-theme="dark"] .ks-ck{background:var(--surf,#141e30)}',
      '@media(max-width:420px){.ks-ck-wrap{padding:8px}.ks-ck{padding:12px 14px;border-radius:16px}',
        '.ks-ck-title{font-size:13.5px;margin-bottom:4px}.ks-ck-txt{font-size:12px;line-height:1.45;margin-bottom:8px}',
        '.ks-ck-btns{flex-wrap:wrap;gap:6px}.ks-ck-btn{flex:1 1 40%;min-width:0;padding:9px 6px;font-size:12.5px}',
        '.ks-ck-link{order:3;flex:1 1 100%;text-align:center;padding:2px;font-size:11.5px}}'
    ].join('');
    document.head.appendChild(s);
  }

  var wrapEl = null;

  function render(){
    injectCSS();
    if (wrapEl) wrapEl.remove();
    var cur = read();
    wrapEl = document.createElement('div');
    wrapEl.className = 'ks-ck-wrap';
    wrapEl.innerHTML =
      '<div class="ks-ck" role="dialog" aria-labelledby="ksCkT" aria-describedby="ksCkD">' +
        '<div class="ks-ck-title" id="ksCkT"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M9 15.5h.01"/></svg>Ton choix sur les cookies</div>' +
        '<div class="ks-ck-txt" id="ksCkD">Korean Stories n\'a <strong>aucune publicité</strong> et ne te suit pas. Une seule chose demande ton accord : la <strong>mesure d\'audience anonyme</strong>, sans cookie ni profil. Elle reste désactivée tant que tu ne dis pas oui. <a href="cookies.html">En savoir plus</a></div>' +
        '<div class="ks-ck-detail" id="ksCkDetail">' +
          '<div class="ks-ck-row"><div><div class="ks-ck-row-t" id="ksCkN">Nécessaires</div><div class="ks-ck-row-s">Ta progression et tes préférences sur cet appareil, la connexion à ton compte. Toujours actifs : ils font marcher le service.</div></div><span class="ks-ck-sw on" aria-hidden="true"></span></div>' +
          '<div class="ks-ck-row"><div><div class="ks-ck-row-t" id="ksCkA">Mesure d\'audience anonyme</div><div class="ks-ck-row-s">Cloudflare Web Analytics compte les pages vues pour améliorer les leçons. Refusée par défaut.</div></div><label class="ks-ck-sw2"><input type="checkbox" id="ksCkAud" aria-labelledby="ksCkA"' + (cur && cur.audience ? ' checked' : '') + '><span class="ks-ck-sw" aria-hidden="true"></span></label></div>' +
          '<button type="button" class="ks-ck-btn" id="ksCkSave" style="width:100%;margin-top:10px">Enregistrer mes choix</button>' +
        '</div>' +
        '<div class="ks-ck-btns" style="margin-top:12px" id="ksCkMainBtns">' +
          '<button type="button" class="ks-ck-link" id="ksCkMore" aria-expanded="false" aria-controls="ksCkDetail">Personnaliser</button>' +
          '<button type="button" class="ks-ck-btn" id="ksCkRefuse">Tout refuser</button>' +
          '<button type="button" class="ks-ck-btn" id="ksCkAccept">Tout accepter</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrapEl);

    var more = wrapEl.querySelector('#ksCkMore');
    more.addEventListener('click', function(){
      var d = wrapEl.querySelector('#ksCkDetail');
      var open = d.classList.toggle('show');
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    wrapEl.querySelector('#ksCkAccept').addEventListener('click', function(){ close(write(true)); });
    wrapEl.querySelector('#ksCkRefuse').addEventListener('click', function(){ close(write(false)); });
    wrapEl.querySelector('#ksCkSave').addEventListener('click', function(){
      close(write(wrapEl.querySelector('#ksCkAud').checked));
    });
    wrapEl.addEventListener('keydown', function(e){ if (e.key === 'Escape') { /* fermer sans choisir : le bandeau reviendra */ wrapEl.remove(); wrapEl = null; } });

    function close(){
      var w = wrapEl;
      if (w) { w.style.animation = 'ksCkIn .25s ease reverse both'; setTimeout(function(){ w.remove(); if (wrapEl === w) wrapEl = null; }, 240); }
      document.dispatchEvent(new CustomEvent('ks-cookie-consent-changed'));
    }
  }

  function open(){ render(); }

  function init(){
    if (!read()) render();
  }

  window.KSCookieConsent = { get: read, hasAudience: hasAudience, hasFunctional: hasFunctional, open: open };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
