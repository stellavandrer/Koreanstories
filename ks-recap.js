/* Récapitulatif hebdomadaire par e-mail : côté navigateur.
   Inactif tant que KS_RECAP_URL est vide (adresse du Worker « ks-recap », à renseigner à l'activation).
   Rien n'est envoyé sans consentement explicite (interrupteur dans Réglages, clé ks_recap_opt = 'yes').
   Chiffres envoyés : activités terminées, minutes, XP et série de la semaine. Jamais d'historique détaillé. */
(function () {
  var KS_RECAP_URL = '';   // ex. 'https://ks-recap.<compte>.workers.dev' (voir recap-worker/LISEZ-MOI.md)
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function user() { try { return JSON.parse(ls('ks_user') || 'null'); } catch (e) { return null; } }
  function jours7() { var o = [], d = new Date(); for (var i = 0; i < 7; i++) { o.push(new Date(d.getTime() - i * 864e5).toISOString().slice(0, 10)); } return o; }
  function stats() {
    var j = jours7(), xp = 0, sec = 0, acts = 0, i, k, v, t0 = Date.now() - 7 * 864e5;
    for (i = 0; i < j.length; i++) { xp += parseInt(ls('ks_xp_day_' + j[i]) || '0', 10) || 0; sec += parseInt(ls('ks_study_' + j[i]) || '0', 10) || 0; }
    try { for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (k && k.indexOf('ks_done_at_') === 0) { v = parseInt(localStorage.getItem(k), 10) || 0; if (v < 1e11) v *= 1000; if (v >= t0) acts++; } } } catch (e) {}
    return { xp: xp, min: Math.round(sec / 60), acts: acts, streak: parseInt(ls('ks_streak') || '0', 10) || 0 };
  }
  function post(path, body) { return fetch(KS_RECAP_URL + path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }); }
  var api = {
    disponible: function () { return !!KS_RECAP_URL; },
    actif: function () { return ls('ks_recap_opt') === 'yes'; },
    activer: function () {
      var u = user(); if (!KS_RECAP_URL || !u || !u.email) return Promise.reject(new Error('compte'));
      return post('/recap/subscribe', { email: u.email, prenom: u.name || u.prenom || '', stats: stats() }).then(function (d) {
        if (!d || !d.ok) throw new Error('recap'); set('ks_recap_opt', 'yes'); set('ks_recap_token', d.token); set('ks_recap_sent', new Date().toISOString().slice(0, 10)); return true; });
    },
    desactiver: function () {
      var t = ls('ks_recap_token'); set('ks_recap_opt', 'no');
      if (KS_RECAP_URL && t) { return fetch(KS_RECAP_URL + '/recap/unsubscribe?t=' + encodeURIComponent(t)).catch(function () {}); }
      return Promise.resolve();
    }
  };
  window.ksRecap = api;
  // mise à jour quotidienne des chiffres, seulement avec consentement
  if (KS_RECAP_URL && api.actif() && ls('ks_recap_token') && ls('ks_recap_sent') !== new Date().toISOString().slice(0, 10)) {
    post('/recap/stats', { token: ls('ks_recap_token'), stats: stats() }).then(function () { set('ks_recap_sent', new Date().toISOString().slice(0, 10)); }).catch(function () {});
  }
})();
