/* ks-check.js : « Vérifie ce que tu viens de voir » en bas des leçons-fiches.
   Fabrique 4 questions à partir des exemples DÉJÀ présents dans la page (tableaux coréen / français) :
   rien n'est inventé, les mauvaises réponses viennent de la même leçon. Facultatif : le bouton de fin reste actif.
   Se tester juste après la lecture fixe mieux que relire (rappel actif). Ne fait rien s'il y a moins de 6 exemples. */
(function () {
  'use strict';
  var HAN = /[가-힣]/, LAT = /[A-Za-zÀ-ÿ]{3}/;
  function clean(s) { return (s || '').replace(/\s+/g, ' ').trim(); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  function paires() {
    var out = [], seen = {};
    Array.prototype.forEach.call(document.querySelectorAll('tr'), function (tr) {
      var td = tr.querySelectorAll('td'); if (td.length < 2) return;
      var kr = clean(td[0].textContent), fr = clean(td[td.length - 1].textContent);
      if (!HAN.test(kr) || !LAT.test(fr) || HAN.test(fr.slice(0, 3))) return;
      if (kr.length > 40 || fr.length > 70) return;
      fr = fr.replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (!fr || seen[fr] || seen[kr]) return;
      seen[fr] = seen[kr] = 1; out.push({ kr: kr, fr: fr });
    });
    return out;
  }
  function distracteurs(p, tous, champ) {
    var o = shuffle(tous.filter(function (x) { return x[champ] !== p[champ]; })), r = [], vus = {};
    o.forEach(function (x) { if (!vus[x[champ]] && r.length < 3) { vus[x[champ]] = 1; r.push(x[champ]); } });
    return r;
  }
  function init() {
    var P = paires(); if (P.length < 6) return;
    var qs = [];
    shuffle(P).slice(0, 4).forEach(function (p, i) {
      var vers = i % 2 === 0, d = distracteurs(p, P, vers ? 'fr' : 'kr'); if (d.length < 3) return;
      qs.push(vers ? { c: p.kr, q: 'Que signifie cette expression ?', o: [p.fr].concat(d), a: 0, ko: false }
                   : { c: '', q: 'Comment dit-on « ' + p.fr + ' » ?', o: [p.kr].concat(d), a: 0, ko: true });
    });
    if (qs.length < 3) return;
    var cible = null;
    Array.prototype.forEach.call(document.querySelectorAll('button,a'), function (b) { if (!cible && /Termin/i.test(b.textContent)) cible = b; });
    var ancre = cible ? (cible.closest('.btn-row') || cible) : document.querySelector('.wrap') || document.body;
    var box = document.createElement('section'); box.className = 'e-check'; box.setAttribute('aria-label', 'Vérification');
    box.style.cssText = 'max-width:720px;margin:24px auto';
    var h = '<h3>Vérifie ce que tu viens de voir</h3>', total = qs.length, bons = 0, rep = 0;
    qs.forEach(function (q, qi) {
      var o = shuffle(q.o.map(function (t, k) { return { t: t, ok: k === 0 }; }));
      h += '<div class="e-q">' + (q.c ? '<div class="e-qc" lang="ko">' + esc(q.c) + '</div>' : '') + '<p class="e-qp">' + esc(q.q) + '</p><div class="e-opts">' +
        o.map(function (x) { return '<button type="button" class="e-opt"' + (q.ko ? ' lang="ko"' : '') + ' data-ok="' + (x.ok ? 1 : 0) + '">' + esc(x.t) + '</button>'; }).join('') +
        '</div><p class="e-fb" aria-live="polite"></p></div>';
    });
    h += '<p class="e-fb" id="ksCheckScore" aria-live="polite"></p>';
    box.innerHTML = h;
    if (ancre.parentNode) ancre.parentNode.insertBefore(box, ancre); else document.body.appendChild(box);
    Array.prototype.forEach.call(box.querySelectorAll('.e-q'), function (w) {
      var opts = w.querySelectorAll('.e-opt'), fb = w.querySelector('.e-fb');
      Array.prototype.forEach.call(opts, function (b) { b.addEventListener('click', function () {
        var ok = b.getAttribute('data-ok') === '1';
        Array.prototype.forEach.call(opts, function (o) { o.disabled = true; if (o.getAttribute('data-ok') === '1') o.classList.add('ok'); });
        rep++; if (ok) bons++; else b.classList.add('ko');
        fb.textContent = ok ? 'Bonne réponse.' : 'Pas tout à fait : la bonne réponse est en doré.';
        if (rep === total) document.getElementById('ksCheckScore').textContent = bons + ' sur ' + total + (bons === total ? ' : tout est en place.' : ' : relis les exemples ratés, puis réessaie plus tard.');
      }); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
