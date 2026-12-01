/* bd-manga.js : ouverture des bulles (traduction française) sur les planches de BD manga.
   Le reste (audio, vocabulaire, progression, bouton FR) est géré par le script de la page, ks.js et ks-bd.js. */
(function () {
  document.querySelectorAll('.bubble-main').forEach(function (b) {
    b.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.kw')) return;      /* un mot surligné ouvre sa fiche, pas la traduction */
      var bub = b.closest('.bubble');
      var open = bub.classList.toggle('open');
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });
})();
