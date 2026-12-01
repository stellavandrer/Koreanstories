/* ks-metrics.js : compteurs anonymes du parcours (où les élèves s'arrêtent).
   - Rien n'est envoyé sans le consentement « mesure d'audience » du bandeau cookies.
   - Aucun identifiant, aucun cookie, aucune adresse enregistrée : seulement
     { type, clé de leçon, numéro d'étape }. Les compteurs s'additionnent côté serveur.
   - Tant que ENDPOINT est vide, ce script ne fait strictement rien.
   À activer : déployer metrics-worker/ (voir son LISEZ-MOI), puis coller son adresse ici. */
(function () {
  'use strict';
  var ENDPOINT = 'https://ks-metrics.delicate-voice-1d19.workers.dev/m';
  function autorise() {
    try { return !!ENDPOINT && window.KSCookieConsent && KSCookieConsent.hasAudience(); } catch (e) { return false; }
  }
  window.ksMetric = function (type, key, step) {
    if (!autorise()) return;
    try {
      var corps = JSON.stringify({ t: String(type).slice(0, 8), k: String(key || '').replace(/[^a-z0-9:_.\-]/gi, '_').slice(0, 60), s: step | 0 });
      if (navigator.sendBeacon) navigator.sendBeacon(ENDPOINT, new Blob([corps], { type: 'text/plain' }));
    } catch (e) {}
  };
  var qs = new URLSearchParams(location.search);
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  var cle = page === 'etapes.html' ? 'etapes:' + (qs.get('l') || '') : page === 'test-unite.html' ? 'test:' + (qs.get('u') || '') : page;
  /* la mesure se fait à l'arrivée sur la page, puis à la fin d'une activité */
  window.addEventListener('load', function () {
    ksMetric('view', cle, 0);
    var f = window.ksFinish;
    if (typeof f === 'function' && !f.__ksm) {
      window.ksFinish = function (o) { try { ksMetric('done', (o && o.key) || cle, 0); } catch (e) {} return f.apply(this, arguments); };
      window.ksFinish.__ksm = true;
    }
  });
})();
