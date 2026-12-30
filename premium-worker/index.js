// Korean Stories — Premium License Worker
// Routes:
//   POST /webhook  — reçoit les événements Stripe
//   GET  /verify?key=XXX — vérifie une clé de licence depuis l'app
//   GET  /pdf?file=XXX (en-tête X-License-Key) — téléchargement sécurisé
//        d'une fiche PDF Premium, stockée dans KV (clé "pdf:<nom>"), jamais
//        exposée en fichier statique public. Entitlement par fichier : une
//        licence 'booklet-a1' (achat unique du Livret A1, 5€, hors Premium)
//        ne peut télécharger QUE file=livret-a1 (voir canAccessFile).
//   GET  /pdf-preview?file=XXX (en-tête X-License-Key) — renvoie le fragment
//        HTML (le contenu réel) d'une page pdf/<nom>.html, stocké dans KV
//        (clé "pdfpage:<nom>"). Les 35 pages pdf/*.html sont désormais des
//        coquilles vides côté statique : ks-pdf-content.js injecte ce
//        fragment dans le DOM seulement après vérification de la licence
//        (avant, tout le texte était visible en clair via "Voir le code
//        source" malgré l'overlay visuel — cf. audit du 2026-07-10).
//   POST /admin-upload-pdf?file=XXX&token=... — upload initial (une fois) d'un
//        PDF vers KV, protégé par ADMIN_UPLOAD_TOKEN. Voir
//        premium-worker/admin-upload-pdfs.html (outil local, pas d'CLI requis).
//   POST /admin-upload-pdfpage?file=XXX&token=... — même chose pour les
//        fragments HTML des pages pdf/*.html (texte brut au lieu de binaire).
//   POST /newsletter — inscription/désinscription newsletter (Resend Contacts)
//   GET  /newsletter/unsubscribe?email=… — lien de désinscription en un clic (depuis l'e-mail)
//   GET  /newsletter/test-send?theme=culture|histoire|actu&token=... — déclenchement
//        manuel d'une édition (test, ou renvoi si un Cron a raté son horaire).
//        Nécessite la variable NEWSLETTER_TEST_TOKEN (voir plus bas).
//
// Cron Triggers (à configurer dans Cloudflare → Worker ks-premium → Triggers) :
//   Chaque expression déclenche scheduled() ; on distingue via controller.cron.
//   Exemple : mar 9h  → '0 9 * * 2' (Culture)
//             jeu 9h  → '0 9 * * 4' (Histoire)
//             sam 9h  → '0 9 * * 6' (Actu & tendances)
//
// Variables d'environnement à configurer dans Cloudflare (jamais dans le code) :
//   STRIPE_SECRET_KEY       sk_live_...
//   STRIPE_WEBHOOK_SECRET   whsec_...
//   RESEND_API_KEY          re_...
//   NEWSLETTER_TEST_TOKEN   une chaîne aléatoire au choix (protège /newsletter/test-send)
//   ADMIN_UPLOAD_TOKEN      une chaîne aléatoire au choix (protège /admin-upload-pdf) —
//                           à supprimer de Cloudflare une fois les 31 PDF envoyés,
//                           l'endpoint devient alors inutilisable (KV write refusé).
// KV binding : KS_LICENSES

const PRICE_MONTHLY  = 'price_1TlkvnPab8Hr1KXaK2D5ZSvn';
const PRICE_LIFETIME = 'price_1TlkwTPab8Hr1KXaM5WwjXWX';
// Achat unique du Livret A1 (5€, hors abonnement Premium). Gardé ici pour
// référence uniquement (jamais lu par le code) : la détection réelle dans
// handleCheckout() se fait via session.metadata.product === 'livret-a1',
// une métadonnée posée sur ce Payment Link — pas via cet identifiant.
// ⚠️ Cette métadonnée DOIT être présente sur le Payment Link. Sans elle,
// handleCheckout() se rabat sur le montant payé (filet ajouté le 2026-08-06)
// et journalise un avertissement : le comportement reste correct, mais la
// configuration Stripe est alors à réparer.
const PAYMENT_LINK_BOOKLET_A1 = 'plink_1Ttj9fPab8Hr1KXarL7fCXzB'; // https://buy.stripe.com/fZu14p8NF1gZfT178ce7m02
const PRICE_BOOKLET_A1        = 'price_1Ttj8pPab8Hr1KXau35oN3EK'; // le tarif 5€ derrière ce Payment Link

// Livret A2 (2026-08-13). Meme modele : 5 EUR, paiement unique, hors abonnement.
// Le PRIX sert de filet quand la metadonnee manque — les deux livrets coutent
// 5 EUR, donc le montant seul ne permet plus de les distinguer depuis qu'ils
// sont deux. La metadonnee `product` reste le chemin normal.
const PRODUCT_BOOKLET_A2      = 'prod_V3zsxjIyTYyx6c';
const PRICE_BOOKLET_A2        = 'price_1U3rtBPab8Hr1KXa0NTRd2JM';

// Tous les envois déclenchés via /newsletter/test-send partent vers cette
// adresse (jamais vers la vraie liste de contacts) — c'est un destinataire
// de test, pas un secret, donc pas besoin de variable d'environnement.
// Destinataire des envois de test : variable d'environnement Cloudflare NEWSLETTER_TEST_RECIPIENT
// (jamais une adresse personnelle dans ce dépôt public). Repli : la boîte de contact du site.
function testRecipient(env) { return (env && env.NEWSLETTER_TEST_RECIPIENT) || 'contact@koreanstories.fr'; }

/* ═══════════════════════════════════════════════════════════════════════════
   ⚠️  À REMPLIR DANS L'ÉDITEUR CLOUDFLARE — JAMAIS ICI, JAMAIS SUR GITHUB.

   Identifiant du Livret A1 sur le Drive de Stella : la portion de son lien de
   partage située entre /d/ et /view (33 caractères).

   Pourquoi cette ligne existe alors qu'une variable d'environnement serait
   plus propre : le panneau « Variables and Secrets » de Cloudflare a son
   propre bouton de validation, distinct du déploiement du code. Trois
   tentatives le 2026-08-07 n'ont rien enregistré — la route racine répondait
   « AUCUNE VARIABLE COMMENCANT PAR DRIVE ». Une ligne visible en haut du
   fichier qu'on colle de toute façon est plus sûre qu'un panneau qu'on oublie
   de valider.

   Ce dépôt est PUBLIC sur GitHub : la valeur doit rester vide ici. Elle ne se
   saisit que dans l'éditeur Cloudflare, dont le contenu n'est pas public.
   La variable d'environnement reste prioritaire si elle finit par exister.

   ⚠️ À RE-SAISIR APRÈS CHAQUE COPIER-COLLER DEPUIS LE DÉPÔT. Pour vérifier,
   ouvrir la racine du worker : elle indique si l'identifiant est en place.
   ═══════════════════════════════════════════════════════════════════════════ */
const DRIVE_LIVRET_A1 = '';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return corsResponse('', 204);
    }

    if (request.method === 'GET' && url.pathname === '/verify') {
      return handleVerify(request, env);
    }

    // Téléchargement d'une fiche PDF Premium : la vérification de licence se
    // fait ICI, côté serveur, avant de renvoyer le PDF (stocké dans KV, jamais
    // exposé en fichier statique public). Remplace l'ancien système où les
    // PDF étaient dans /pdf/ sur GitHub Pages, accessibles par URL directe
    // sans aucun contrôle (cf. audit sécurité du 2026-07-09).
    if (request.method === 'GET' && url.pathname === '/pdf') {
      return handlePdfDownload(request, env);
    }

    // Contenu (fragment HTML) d'une page de prévisualisation pdf/<nom>.html —
    // même vérification de licence que /pdf, cf. commentaire en tête de fichier.
    if (request.method === 'GET' && url.pathname === '/pdf-preview') {
      return handlePdfPreview(request, env);
    }

    // Lie une clé de licence au compte connecté. Après ça, le jeton
    // d'identité suffit pour télécharger, sur n'importe quel appareil.
    if ((request.method === 'GET' || request.method === 'POST') && url.pathname === '/fiche-offerte') {
      return handleFicheOfferte(request, env);
    }
    if (request.method === 'POST' && url.pathname === '/link-license') {
      return handleLinkLicense(request, env);
    }
    // État Premium du compte connecté (achat rattaché au compte, sans clé).
    if (request.method === 'GET' && url.pathname === '/me') {
      return handleMe(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/admin-upload-pdf') {
      return handleAdminUploadPdf(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/admin-upload-pdfpage') {
      return handleAdminUploadPdfPage(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/webhook') {
      return handleWebhook(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/newsletter') {
      return handleNewsletter(request, env);
    }

    // Demande d'itinéraire (voyage.html) : deux e-mails, aucun paiement ici.
    if (request.method === 'POST' && url.pathname === '/voyage-request') { return handleVoyageRequest(request, env); }

    // Alerte e-mail quand quelqu'un depose un avis (avis.html).
    if (request.method === 'POST' && url.pathname === '/review-notify') {
      return handleReviewNotify(request, env);
    }

    // Conformité : rétractation en ligne et accord parental (voir bloc dédié plus bas).
    if (request.method === 'POST' && url.pathname === '/retractation') { return handleRetractation(request, env); }
    if (request.method === 'POST' && url.pathname === '/parental/request') { return handleParentalRequest(request, env, url); }
    if (request.method === 'GET'  && url.pathname === '/parental') { return handleParentalPage(url, env); }
    if (request.method === 'POST' && url.pathname === '/parental/decide') { return handleParentalDecide(request, env); }
    if (request.method === 'GET'  && url.pathname === '/parental/status') { return handleParentalStatus(url, env); }

    if (request.method === 'GET' && url.pathname === '/newsletter/confirm') {
      return handleNewsletterConfirm(request, env);
    }
    if ((request.method === 'GET' || request.method === 'POST') && url.pathname === '/newsletter/unsubscribe') {
      return handleNewsletterUnsubscribeLink(request, env);
    }

    // Déclenchement manuel d'une édition (test, ou renvoi si un Cron a raté
    // son horaire) — la route standard Cloudflare /cdn-cgi/handler/scheduled
    // ne fonctionne qu'en local (wrangler dev), pas sur un Worker déployé via
    // le dashboard, d'où cette route maison protégée par un jeton.
    if (request.method === 'GET' && url.pathname === '/newsletter/test-send') {
      const theme = url.searchParams.get('theme');
      const token = url.searchParams.get('token');
      if (!env.NEWSLETTER_TEST_TOKEN || token !== env.NEWSLETTER_TEST_TOKEN) return new Response('Forbidden', { status: 403 });
      if (!NEWSLETTER_CONTENT[theme]) return json({ success: false, message: 'Thème inconnu (culture/histoire/actu)' }, 400);
      /* &date=AAAA-MM-JJ : force l'édition programmée de ce jour-là, pour
         relire à l'avance un numéro de la quinzaine sans attendre sa date. */
      const dateForcee = url.searchParams.get('date');
      await sendNewsletterEdition(theme, env, testRecipient(env), dateForcee);
      return json({ success: true, message: `Édition ${theme}${dateForcee ? ' du ' + dateForcee : ''} envoyée en test à ${testRecipient(env)}.` });
    }

    // Offre de décembre : test à soi-même, puis envoi unique à tous les inscrits.
    // /promo/send exige &confirm=OUI et ne part qu'une fois (verrou KV).
    // Calendrier de l'Avent 2026.
    if ((request.method === 'GET' && url.pathname === '/avent') || (request.method === 'POST' && url.pathname === '/avent/inscription')) {
      return handleAvent(request, env, url);
    }
    if ((request.method === 'GET' || request.method === 'POST') && url.pathname === '/avent/stop') { return handleAventStop(url, env); }
    if (request.method === 'GET' && url.pathname === '/avent/test-send') {
      const token = url.searchParams.get('token');
      if (!env.NEWSLETTER_TEST_TOKEN || token !== env.NEWSLETTER_TEST_TOKEN) return new Response('Forbidden', { status: 403 });
      const n = Math.max(1, Math.min(24, parseInt(url.searchParams.get('jour') || '1', 10) || 1));
      const tous = AVENT_JOURS.filter(x => x.j <= n).map(x => Object.assign({}, x, { cadeau: aventCadeauPublic(x.cadeau), image: `https://koreanstories.fr/img/email/nb/histoire${x.j}.jpg` }));
      const rattrapage = url.searchParams.get('rattrapage') === '1';
      const jours = rattrapage ? tous : tous.slice(-1);
      const to = testRecipient(env);
      const nl = url.searchParams.get('nl') === '1';
      await sendEmail(to, aventSujet(jours, rattrapage), aventEmail({ jours, prenom: 'Léa', stopUrl: 'https://koreanstories.fr/calendrier.html', unsubUrl: 'https://koreanstories.fr/', rattrapage, newsletter: nl }), env);
      return json({ success: true, message: `Calendrier (jour ${n}${rattrapage ? ', rattrapage' : ''}) envoyé en test à ${to}.` });
    }

    if ((request.method === 'GET' && url.pathname === '/matin') || (request.method === 'POST' && url.pathname === '/matin/inscription')) { return handleMatin(request, env); }
    if ((request.method === 'GET' || request.method === 'POST') && url.pathname === '/matin/stop') { return handleMatinStop(url, env); }
    // E-mail du matin : test à soi-même uniquement (jamais vers la liste).
    if (request.method === 'GET' && url.pathname === '/matin/test-send') {
      const token = url.searchParams.get('token');
      if (!env.NEWSLETTER_TEST_TOKEN || token !== env.NEWSLETTER_TEST_TOKEN) return new Response('Forbidden', { status: 403 });
      const n = Math.max(1, Math.min(MATIN_JOURS.length, parseInt(url.searchParams.get('jour') || '1', 10) || 1));
      const to = testRecipient(env);
      await sendEmail(to, MATIN_JOURS[n - 1].objet, matinHtml(n - 1, 'https://koreanstories.fr/', await matinSeoul()), env);
      return json({ success: true, message: `E-mail du matin (jour ${n}) envoyé en test à ${to}.` });
    }

    // Invitation à laisser un avis : test à soi-même, puis envoi unique à tous les inscrits.
    // /avis-invite/send exige &confirm=OUI et ne part qu'une fois (verrou KV).
    if (request.method === 'GET' && (url.pathname === '/avis-invite/test-send' || url.pathname === '/avis-invite/send')) {
      const token = url.searchParams.get('token');
      if (!env.NEWSLETTER_TEST_TOKEN || token !== env.NEWSLETTER_TEST_TOKEN) return new Response('Forbidden', { status: 403 });
      if (url.pathname === '/avis-invite/test-send') {
        const to = testRecipient(env);
        const u = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(to);
        await sendEmail(to, AVIS_SUJET, avisInviteEmail({}, u), env);
        return json({ success: true, message: 'Invitation avis envoyée en test à ' + to + '.' });
      }
      if (url.searchParams.get('confirm') !== 'OUI') return json({ success: false, message: 'Ajoute &confirm=OUI pour envoyer à tous les inscrits.' }, 400);
      const r = await sendAvisInviteATous(env);
      if (r.deja) return json({ success: false, message: 'Déjà envoyé.' }, 409);
      return json({ success: true, message: `Invitation envoyée : ${r.ok} réussis, ${r.ko} échecs.` });
    }

    if (request.method === 'GET' && (url.pathname === '/promo/test-send' || url.pathname === '/promo/send')) {
      const token = url.searchParams.get('token');
      if (!env.NEWSLETTER_TEST_TOKEN || token !== env.NEWSLETTER_TEST_TOKEN) return new Response('Forbidden', { status: 403 });
      if (url.pathname === '/promo/test-send') {
        const to = testRecipient(env);
        const u = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(to);
        await sendEmail(to, PROMO_SUJET, promoDecembreEmail({}, u), env);
        return json({ success: true, message: 'Offre de décembre envoyée en test à ' + to + '.' });
      }
      if (url.searchParams.get('confirm') !== 'OUI') return json({ success: false, message: 'Ajoute &confirm=OUI pour envoyer à tous les inscrits.' }, 400);
      if (!promoActive()) return json({ success: false, message: 'L\'offre est terminée.' }, 400);
      if (await env.KS_LICENSES.get('promo:decembre2026:envoye')) return json({ success: false, message: 'Déjà envoyé.' }, 409);
      await env.KS_LICENSES.put('promo:decembre2026:envoye', new Date().toISOString());
      const contacts = await listActiveContacts(env);
      let ok = 0, ko = 0;
      for (const c of contacts) {
        const u = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(c.email);
        try {
          await sendEmail(c.email, PROMO_SUJET, promoDecembreEmail(c, u), env, {
            'List-Unsubscribe': `<${u}>, <mailto:contact@koreanstories.fr?subject=Desinscription>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
          });
          ok++;
        } catch (e) { ko++; }
        await new Promise(r => setTimeout(r, 150));
      }
      return json({ success: true, message: `Offre envoyée : ${ok} réussis, ${ko} échecs.` });
    }

    // Déclenchement manuel des e-mails licence/résiliation (normalement
    // envoyés par les webhooks Stripe) — mêmes garde-fous que /newsletter/test-send.
    if (request.method === 'GET' && url.pathname === '/test-send') {
      const type = url.searchParams.get('type');
      const token = url.searchParams.get('token');
      if (!env.NEWSLETTER_TEST_TOKEN || token !== env.NEWSLETTER_TEST_TOKEN) return new Response('Forbidden', { status: 403 });
      if (type === 'license') {
        await sendLicenseEmail(testRecipient(env), 'TEST-DEMO-0000-KSFR', env, url.searchParams.get('compte') === '1');
      } else if (type === 'cancellation') {
        await sendCancellationEmail(testRecipient(env), env, Math.floor(Date.now() / 1000) + 15 * 24 * 3600);
      } else if (type === 'trial-ended') {
        await sendCancellationEmail(testRecipient(env), env, null, true);
      } else {
        return json({ success: false, message: 'Type inconnu (license/cancellation/trial-ended)' }, 400);
      }
      return json({ success: true, message: `E-mail ${type} envoyé en test à ${testRecipient(env)}.` });
    }

    // Marqueur de version, lisible sans aucune authentification.
    // Ce worker se déploie à la main (copier-coller dans l'éditeur Cloudflare) :
    // sans repère, impossible de savoir de l'extérieur si un changement est
    // réellement en ligne. Le 2026-08-07, j'ai conclu à tort qu'un déploiement
    // avait pris en me fiant à un en-tête introduit par le commit PRÉCÉDENT —
    // une heure perdue à chercher au mauvais endroit.
    // À incrémenter à CHAQUE modification de ce fichier.
    // « drive » indique si la variable DRIVE_LIVRET_A1 atteint bien le worker :
    // c'est la seule façon de le vérifier sans licence valide.
    // On liste UNIQUEMENT les variables dont le nom commence par « DRIVE »,
    // et seulement leur nom + la longueur de leur valeur. Jamais la valeur :
    // l'identifiant Drive est justement ce qui protège le livret.
    // Ce filtre étroit évite aussi de publier la liste des autres variables
    // (Stripe, Resend…), qui n'a rien à faire sur une route publique.
    // Il répond à trois questions d'un coup, là où un simple booléen laissait
    // deviner : nom mal orthographié, casse différente, ou valeur vide.
    const drive = Object.keys(env || {})
      .filter(k => /^drive/i.test(k))
      .map(k => k + '(' + String(env[k] == null ? '' : env[k]).length + ')')
      .join(', ');
    let memo = '';
    try { memo = (await env.KS_LICENSES.get('config:drive-livret-a1')) || ''; } catch (e) {}
    const idRetenu = (env.DRIVE_LIVRET_A1 || DRIVE_LIVRET_A1 || memo || '');

    return new Response(
      /* A INCREMENTER A CHAQUE MODIFICATION DU WORKER — sans quoi on ne peut
         pas savoir de l'exterieur si un collage dans Cloudflare a bien eu
         lieu, et on finit par supposer au lieu de verifier. */
      'Korean Stories Premium API, v2026-12-30.6 (double confirmation newsletter, e-mail du matin, annonce 31/12)\n' +
      'constante en haut du fichier : ' +
        (DRIVE_LIVRET_A1 ? DRIVE_LIVRET_A1.length + ' caracteres' : 'vide') + '\n' +
      'variable d environnement     : ' + (drive || 'aucune') + '\n' +
      'memorise dans KV             : ' +
        (memo ? memo.length + ' caracteres' : 'rien encore') + '\n' +
      'identifiant retenu           : ' +
        (idRetenu ? idRetenu.length + ' caracteres, le livret sortira depuis Drive'
                  : 'AUCUN, le livret sortira depuis KV (ancienne version)'),
      { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },

  // ── Cron Triggers : envoi hebdomadaire de la newsletter par thème ──────────
  // Cloudflare exécute scheduled() à chaque Cron Trigger configuré dans le
  // dashboard (Worker → Triggers). controller.cron indique QUELLE expression
  // a déclenché l'appel, ce qui permet de faire correspondre un jour à un thème.
  async scheduled(controller, env, ctx) {
    /* N'IMPORTE quel Cron Trigger déclenche l'envoi — c'est le verrou de
       fréquence (et non l'expression cron) qui garantit un seul e-mail par
       semaine. Comparer `controller.cron` à une expression écrite en dur avait
       un défaut vicieux : changer le jour dans Cloudflare sans toucher au code
       arrêtait tous les envois, en silence. Le jour d'envoi se règle donc
       uniquement dans Cloudflare → Triggers, et des déclencheurs oubliés ne
       peuvent plus produire qu'un décalage de jour, jamais un doublon. */
    /* Le calendrier de l'Avent a son propre déclencheur quotidien : il ne
       doit surtout pas lancer la newsletter (elle partirait un jour de trop). */
    if (controller.cron === AVENT.cron) { ctx.waitUntil(sendMatinAnnonce(env)); ctx.waitUntil(sendAventDuJour(env)); return; }
    /* Envoi programmé UNE FOIS de l'invitation aux avis (21/12/2026, 9h UTC = 10h à Paris). */
    if (controller.cron === MATIN.cron) { ctx.waitUntil(sendMatinDuJour(env)); return; }
    if (controller.cron === '0 9 21 12 *') { ctx.waitUntil(sendAvisInviteATous(env)); return; }
    ctx.waitUntil(sendNewsletterDuJour(controller.cron, env));
  }
};

// ── Mapping expression cron → thème de newsletter ─────────────────────────────
/* Trois envois par semaine, un thème par jour — cadence d'origine, rétablie le
   2026-08-28 (décision de Stella). Le passage à un envoi unique n'a jamais été
   déployé : les Cron Triggers du mardi, du jeudi et du samedi sont restés en
   place dans Cloudflare, donc il n'y a rien à défaire là-bas.

   Ce qui a été GARDÉ de l'épisode hebdomadaire, parce que ces défauts
   existaient déjà avant :
   — l'histoire de la semaine avançait de 3 en 3 sur une liste de 12 ; comme 3
     divise 12, seules 4 histoires sur 12 pouvaient sortir. Pas de 1 désormais.
   — la grille de mots croisés était décalée par thème (0/1/2) à partir du
     compteur de semaine : la grille du jeudi revenait donc le mardi suivant.
     Elle suit maintenant un numéro d'ENVOI continu, une grille par e-mail.
   — les 8 éditions datées d'août 2026 sont dans le fonds permanent, la même
     illustration ne peut plus apparaître deux fois dans un e-mail, et les
     en-têtes de désinscription en un clic sont posés.

   Ce qui reste stable du mardi au samedi : l'histoire de la semaine, le trio
   d'articles et le bloc de promotion — c'est voulu, ils sont hebdomadaires. */
const THEME_ROTATION = ['culture', 'histoire', 'actu'];

/* Trois envois par semaine, un thème par jour. Réglage attendu dans
   Cloudflare → Triggers : ces trois expressions, et elles seules. */
const CRON_THEME = {
  '0 9 * * 2': 'culture',   // mardi 9h UTC
  '0 9 * * 4': 'histoire',  // jeudi 9h UTC
  '0 9 * * 6': 'actu'       // samedi 9h UTC
};

/* Rang du jour dans la semaine. Sert à fabriquer un numéro d'envoi continu
   (semaine × 3 + rang) : c'est lui qui fait défiler les grilles de mots
   croisés une par envoi, sans jamais en répéter une. */
const ENVOIS_PAR_SEMAINE = 3;
const RANG_SEMAINE = { culture: 0, histoire: 1, actu: 2 };

// ── Vérification d'une clé depuis l'app ──────────────────────────────────────
async function handleVerify(request, env) {
  const url = new URL(request.url);
  const key = (url.searchParams.get('key') || '').trim().toUpperCase();

  if (!key) return json({ success: false, message: 'Clé manquante' }, 400);

  const data = await env.KS_LICENSES.get(key, { type: 'json' });

  if (!data) return json({ success: false, message: 'Clé invalide' });

  if (licenceInactive(data)) {
    return json({ success: false, message: 'Abonnement expiré ou annulé' });
  }

  return json({ success: true, type: data.type, email: data.email });
}

// ══════════════════════════════════════════════════════════════════════════════
// LIAISON COMPTE ↔ LICENCE (2026-08-06)
// ──────────────────────────────────────────────────────────────────────────────
// Demande de Stella : « télécharger le PDF sans code, juste en détectant que le
// compte est premium ». Elle-même n'avait plus sa clé, et le problème est
// général : la clé est une chaîne à conserver, perdue au moindre changement
// d'appareil ou vidage de navigateur, alors que le compte, lui, suit la personne.
//
// ⚠️ CE QU'ON NE FAIT PAS, ET POURQUOI.
// Lire l'e-mail du compte connecté et servir le fichier serait une faille :
// Firebase laisse créer un compte avec N'IMPORTE QUELLE adresse sans jamais
// prouver qu'on la possède (signup.html n'envoyait aucune vérification avant
// aujourd'hui). N'importe qui aurait pu s'inscrire avec l'adresse d'un client
// et télécharger ce que ce client a payé.
//
// CE QU'ON FAIT : la clé sert UNE FOIS, pour lier la licence au compte.
//   1. connecté + clé valide -> POST /link-license  =>  KV: uid:<uid> = clé
//   2. ensuite, le jeton d'identité suffit : /pdf le vérifie, lit uid:<uid>,
//      retrouve la licence. Plus jamais de clé, sur aucun appareil.
// Repli par e-mail (email:<email>) UNIQUEMENT si email_verified est vrai —
// là, Firebase a réellement prouvé la possession de l'adresse.
//
// La vérification du jeton est faite ici, à la main : signature RS256 contrôlée
// contre les clés publiques de Google, puis aud / iss / exp. Pas de dépendance,
// pas de SDK Admin (indisponible dans un Worker).
// ══════════════════════════════════════════════════════════════════════════════

const FIREBASE_PROJECT_ID = 'korean-stories-68377';
const FIREBASE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

// Cache mémoire des clés publiques Google (elles tournent toutes les quelques
// heures). Un Worker peut être recyclé à tout moment : ce cache est un confort,
// pas une garantie — d'où le rechargement dès qu'un `kid` est inconnu.
let _jwkCache = null;
let _jwkFetchedAt = 0;

async function getGoogleKeys(force) {
  const age = Date.now() - _jwkFetchedAt;
  if (!force && _jwkCache && age < 3600e3) return _jwkCache;
  const r = await fetch(FIREBASE_JWK_URL);
  if (!r.ok) throw new Error('JWK indisponible');
  const set = await r.json();
  _jwkCache = {};
  for (const k of (set.keys || [])) _jwkCache[k.kid] = k;
  _jwkFetchedAt = Date.now();
  return _jwkCache;
}

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Vérifie un jeton d'identité Firebase.
 * Renvoie { uid, email, emailVerified } si tout est bon, sinon null.
 * Ne renvoie JAMAIS d'exception au appelant : un jeton douteux vaut null.
 */
async function verifyFirebaseToken(idToken) {
  try {
    if (!idToken || typeof idToken !== 'string') return null;
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;

    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    if (header.alg !== 'RS256' || !header.kid) return null;

    // Clé inconnue = rotation récente côté Google : on recharge une fois.
    let keys = await getGoogleKeys(false);
    let jwk = keys[header.kid];
    if (!jwk) {
      keys = await getGoogleKeys(true);
      jwk = keys[header.kid];
    }
    if (!jwk) return null;

    const pub = await crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signed = new TextEncoder().encode(parts[0] + '.' + parts[1]);
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', pub, b64urlToBytes(parts[2]), signed
    );
    if (!ok) return null;

    const p = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
    const now = Math.floor(Date.now() / 1000);

    // Sans ces contrôles, une signature valide suffirait — y compris celle d'un
    // jeton emis pour un AUTRE projet Firebase, ou expire depuis des mois.
    if (p.aud !== FIREBASE_PROJECT_ID) return null;
    if (p.iss !== 'https://securetoken.google.com/' + FIREBASE_PROJECT_ID) return null;
    if (!p.sub) return null;
    if (typeof p.exp !== 'number' || p.exp <= now) return null;
    if (typeof p.iat === 'number' && p.iat > now + 300) return null; // horloge folle

    return {
      uid: String(p.sub),
      email: p.email ? String(p.email).toLowerCase() : null,
      emailVerified: p.email_verified === true
    };
  } catch (e) {
    return null;
  }
}

/**
 * Retrouve la licence d'un compte connecté, sans qu'il ait à saisir de clé.
 * Renvoie { key, data } ou null.
 */
async function licenseForAccount(user, env) {
  if (!user) return null;

  // 1. Liaison explicite, posée quand la personne a saisi sa clé une fois.
  let key = await env.KS_LICENSES.get('uid:' + user.uid);

  // 2. Repli par e-mail — seulement si Firebase a VÉRIFIÉ l'adresse.
  //    Sans ce garde-fou, s'inscrire avec l'adresse d'un client suffirait
  //    à récupérer ses achats.
  if (!key && user.email && user.emailVerified) {
    key = await env.KS_LICENSES.get('email:' + user.email);
    // On mémorise la liaison pour ne plus dépendre de l'adresse ensuite.
    if (key) await env.KS_LICENSES.put('uid:' + user.uid, key);
  }
  if (!key) return null;

  const data = await env.KS_LICENSES.get(key, { type: 'json' });
  if (!data) return null;
  if (licenceInactive(data)) return null;
  return { key, data };
}

// ── Lier une clé de licence au compte connecté (une seule fois par personne) ───
async function handleLinkLicense(request, env) {
  if (await rateLimited(request, env, 'link', 20, 3600)) {
    return json({ success: false, message: 'Trop de tentatives, réessaie plus tard.' }, 429);
  }
  const user = await verifyFirebaseToken(request.headers.get('X-Firebase-Token') || '');
  if (!user) return json({ success: false, message: 'Session invalide, reconnecte-toi.' }, 401);

  let body = {};
  try { body = await request.json(); } catch (e) {}
  const key = String(body.key || '').trim().toUpperCase();
  if (!key) return json({ success: false, message: 'Clé manquante.' }, 400);

  const data = await env.KS_LICENSES.get(key, { type: 'json' });
  if (!data) return json({ success: false, message: 'Clé invalide.' }, 403);
  if (licenceInactive(data)) {
    return json({ success: false, message: 'Abonnement expiré ou annulé.' }, 403);
  }

  await env.KS_LICENSES.put('uid:' + user.uid, key);
  return json({ success: true, type: data.type });
}

/* ══════════════════════════════════════════════════════════════════════════
   ACHAT RATTACHÉ AU COMPTE (2026-12-03)
   Demande de Stella : « ce n'est pas trop chiant de toujours avoir une clé ? ».
   Le site n'envoie plus vers Stripe qu'un compte connecté à l'e-mail VÉRIFIÉ,
   et ajoute son identifiant au lien de paiement (client_reference_id). Stripe
   le renvoie dans la session : on lie la licence au compte dès le paiement.
   La clé existe toujours en coulisse (support, anciens clients), mais plus
   personne n'a à la recopier.

   ⚠️ client_reference_id vient d'une URL : n'importe qui peut y mettre
   l'identifiant de quelqu'un d'autre. Au pire il lui OFFRE un achat. Le seul
   vrai risque serait d'ÉCRASER une liaison existante par une licence moindre
   (un livret à 5 € à la place d'un accès à vie) : on ne remplace donc une
   liaison active que par une licence de rang supérieur. */
const RANG_LICENCE = { booklet: 1, 'booklet-a1': 1, monthly: 2, lifetime: 3 };

async function lierCompteAchat(session, key, env) {
  const uid = String(session.client_reference_id || '');
  if (!/^[A-Za-z0-9]{10,64}$/.test(uid)) return false;
  try {
    const actuelle = await env.KS_LICENSES.get('uid:' + uid);
    if (actuelle && actuelle !== key) {
      const a = await env.KS_LICENSES.get(actuelle, { type: 'json' });
      const b = await env.KS_LICENSES.get(key, { type: 'json' });
      if (a && !licenceInactive(a) && (RANG_LICENCE[a.type] || 0) >= (RANG_LICENCE[b && b.type] || 0)) {
        console.log('[KS] liaison compte conservée (licence de rang égal ou supérieur déjà liée)');
        return true;
      }
    }
    await env.KS_LICENSES.put('uid:' + uid, key);
    return true;
  } catch (e) { console.log('[KS] liaison compte impossible :', String(e)); return false; }
}

// GET /me : ce que le compte connecté possède. Renvoie aussi la clé, qui est
// SA clé (le jeton prouve qui il est) : les pages existantes s'en servent
// encore pour télécharger, sans que la personne la voie jamais.
async function handleMe(request, env) {
  // Pas de limiteur ici : il écrit dans KV à chaque appel (quota gratuit de
  // 1 000 écritures par jour). Le jeton vérifié suffit, et le site ne
  // rappelle /me qu'une fois par heure et par appareil.
  const user = await verifyFirebaseToken(request.headers.get('X-Firebase-Token') || '');
  if (!user) return json({ success: false, message: 'Session invalide.' }, 401);
  const lic = await licenseForAccount(user, env);
  if (!lic) return json({ success: true, premium: false, booklets: [] });
  const t = lic.data.type;
  return json({
    success: true,
    premium: t === 'monthly' || t === 'lifetime',
    type: t,
    booklets: (t === 'monthly' || t === 'lifetime') ? ['a1', 'a2'] : bookletsOf(lic.data),
    key: lic.key
  });
}

// ── Entitlement par fichier ────────────────────────────────────────────────────
// monthly (actif) et lifetime donnent accès à toutes les fiches. Une licence
// 'booklet-a1' (achat unique du Livret A1 seul, hors Premium) ne donne accès
// QU'à ce livret — sans ce garde-fou, une clé à 5€ pourrait télécharger les
// 35+ autres fiches Premium via /pdf?file=<autre-fiche>.
/* Quels livrets une licence ouvre.
   Les cles emises avant le 2026-08-13 portent type:'booklet-a1' et aucun
   champ `booklets` : on les lit comme ['a1']. Sans cette compatibilite, les
   acheteurs du Livret A1 perdraient leur acces du jour au lendemain. */
function bookletsOf(license) {
  if (Array.isArray(license.booklets)) return license.booklets;
  if (license.type === 'booklet-a1') return ['a1'];
  return [];
}

/* ── FICHE OFFERTE À LA FIN DU MODULE HANGEUL (2026-08-16) ──────────────────
   Décision de Stella : offrir une vraie fiche Premium, définitivement, à qui
   termine le Hangeul. Un cadeau qu'on emporte, pas un badge de plus — le site
   en compte déjà six systèmes.

   Pool limité au niveau A1 : quelqu'un qui vient d'apprendre l'alphabet ne
   ferait rien de « Littérature B2 » ou « Coréen des affaires ». Un cadeau
   inutilisable n'est pas un cadeau. Le critère est le niveau déclaré dans le
   catalogue (ressources.html), pas un choix au doigt mouillé.

   ⚠️ CE QUE CE GARDE-FOU FAIT, ET CE QU'IL NE FAIT PAS.
   Il vérifie une identité RÉELLE (jeton Firebase signé, adresse vérifiée) et
   n'accorde QU'UN cadeau par compte, définitivement. Il ne vérifie PAS que le
   Hangeul est réellement terminé : cette condition est évaluée côté navigateur.
   Le worker n'a aucun accès à Firestore, où vit la progression — lui en donner
   un imposerait une clé de service privée sur le chemin critique des
   téléchargements, pour protéger un cadeau à 0 €. Disproportionné : quelqu'un
   de déterminé peut de toute façon créer un autre compte. L'exigence d'adresse
   vérifiée est ce qui rend l'opération pénible à répéter.
   Si un jour ça devient un vrai problème, la bonne réponse est de lire la
   progression, pas de durcir ici. */
const FICHES_OFFERTES = {
  'vocab-a1': 1, 'expressions-a1': 1, 'grammaire-a1': 1, 'exister-avoir': 1,
  'conjugaison-a1': 1, 'corps-a1': 1, 'topik1-prep': 1
};

async function cadeauDe(user, env) {
  if (!user || !user.uid) return null;
  try { return (await env.KS_LICENSES.get('cadeau:' + user.uid)) || null; }
  catch (e) { return null; }
}

// ── Consulter / réclamer la fiche offerte ────────────────────────────────────
async function handleFicheOfferte(request, env) {
  const user = await verifyFirebaseToken(request.headers.get('X-Firebase-Token') || '');
  if (!user) return json({ success: false, message: 'Session invalide, reconnecte-toi.' }, 401);

  const deja = await cadeauDe(user, env);

  if (request.method === 'GET') {
    return json({ success: true, fiche: deja, choix: Object.keys(FICHES_OFFERTES) });
  }

  if (await rateLimited(request, env, 'cadeau', 10, 3600)) {
    return json({ success: false, message: 'Trop de tentatives, réessaie plus tard.' }, 429);
  }
  /* Une adresse non vérifiée ne prouve rien : c'est le seul vrai coût à payer
     pour recommencer avec un autre compte. Même raison que dans
     licenseForAccount. */
  if (!user.emailVerified) {
    return json({ success: false, message:
      "Confirme d'abord ton adresse e-mail : on t'a envoyé un lien à l'inscription." }, 403);
  }
  if (deja) {
    return json({ success: false, dejaChoisie: deja, message:
      'Tu as déjà choisi ta fiche offerte. Elle reste à toi pour toujours.' }, 409);
  }

  let body = {};
  try { body = await request.json(); } catch (e) {}
  const file = String(body.file || '').trim();
  if (!FICHES_OFFERTES[file]) {
    return json({ success: false, message: 'Cette fiche ne fait pas partie du choix.' }, 400);
  }

  await env.KS_LICENSES.put('cadeau:' + user.uid, file);
  return json({ success: true, fiche: file });
}

function canAccessFile(license, file) {
  /* Un cadeau n'ouvre QUE la fiche choisie — jamais les 29 autres, jamais les
     livrets. Même principe que les licences 'booklet'. */
  if (license.type === 'cadeau') {
    return Array.isArray(license.fiches) && license.fiches.indexOf(file) !== -1;
  }
  if (String(license.type || '').indexOf('booklet') === 0) {
    const m = /^livret-(a1|a2)$/.exec(file);
    return !!m && bookletsOf(license).indexOf(m[1]) !== -1;
  }
  return true;
}

// ── Téléchargement sécurisé d'une fiche PDF Premium ───────────────────────────
// Les 35 fiches PDF (+ le Livret A1) sont stockées dans KV (clé "pdf:<nom>",
// valeur = octets bruts du PDF), jamais comme fichier statique public sur
// GitHub Pages. Upload initial : script upload-pdfs.sh (voir premium-worker/README
// ou PASSAGE-LIVE.md) à lancer une fois avec wrangler après déploiement.
async function handlePdfDownload(request, env) {
  const url = new URL(request.url);
  const file = (url.searchParams.get('file') || '').trim();
  const key = (request.headers.get('X-License-Key') || url.searchParams.get('key') || '').trim().toUpperCase();
  const token = (request.headers.get('X-Firebase-Token') || '').trim();

  // Liste blanche stricte du nom de fichier (lettres/chiffres/tirets) pour
  // empêcher toute tentative de path traversal ou d'injection de clé KV.
  if (!/^[a-z0-9-]{1,60}$/.test(file)) {
    return corsResponse('Fichier invalide', 400);
  }
  if (!key && !token) return corsResponse('Clé manquante', 401);

  if (await rateLimited(request, env, 'pdf', 40, 3600)) {
    return corsResponse('Trop de requêtes, réessaie dans un moment.', 429);
  }

  // Deux façons de prouver son droit (2026-08-06) :
  //   - le jeton d'identité du compte connecté, si une licence lui est liée —
  //     c'est le chemin normal, la personne n'a aucune clé à saisir ;
  //   - la clé de licence, qui reste indispensable la toute première fois
  //     (et pour qui achète le livret seul sans jamais créer de compte).
  let data = null;
  let user = null;
  if (token) {
    user = await verifyFirebaseToken(token);
    const found = await licenseForAccount(user, env);
    if (found) data = found.data;
  }
  if (!data && key) {
    data = await env.KS_LICENSES.get(key, { type: 'json' });
    if (!data) return corsResponse('Clé invalide', 403);
    if (licenceInactive(data)) {
      return corsResponse('Abonnement expiré ou annulé', 403);
    }
  }
  /* Pas de licence ? Reste le cadeau de fin de Hangeul. Vérifié ici et pas
     ailleurs : c'est le seul endroit qui décide si les octets partent. */
  if (!data && user) {
    const offerte = await cadeauDe(user, env);
    if (offerte && offerte === file) data = { type: 'cadeau', fiches: [offerte] };
  }
  /* Fiche offerte par une case ouverte du calendrier de l'Avent. */
  if (!data && user && user.emailVerified && aventFicheOuverte(file)) {
    data = { type: 'cadeau', fiches: [file] };
  }
  if (!data) {
    return corsResponse(
      'Aucune licence rattachée à ce compte. Saisis ta clé une seule fois : ' +
      'elle sera ensuite liée à ton compte définitivement.', 403);
  }
  if (!canAccessFile(data, file)) return corsResponse('Cette clé ne donne pas accès à cette fiche', 403);

  // Le fichier lui-même peut vivre à trois endroits, essayés dans cet ordre
  // (2026-08-07). Chacun se retire du chemin tout seul s'il n'est pas
  // configuré, donc un maillon absent ne bloque jamais un acheteur :
  //   1. Google Drive, pour le Livret A1 en 300 dpi (49 Mo). Le PDF est trop
  //      lourd pour KV (plafond 25 Mio) et Stella a écarté R2, qui demandait
  //      d'enregistrer une carte chez Cloudflare pour un seul fichier ;
  //   2. R2, si un jour le binding est ajouté ;
  //   3. KV, où vivent les 35 fiches — quelques centaines de Ko chacune.
  const fromDrive = await servePdfFromDrive(env, request, file);
  if (fromDrive) return fromDrive;

  const fromR2 = await servePdfFromR2(env, request, file);
  if (fromR2) return fromR2;

  const pdfBytes = await env.KS_LICENSES.get('pdf:' + file, { type: 'arrayBuffer' });
  if (!pdfBytes) return corsResponse('Fiche introuvable', 404);

  return new Response(pdfBytes, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="' + file + '.pdf"',
      'Content-Length': String(pdfBytes.byteLength),
      'Cache-Control': 'private, no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
      'Access-Control-Expose-Headers': CORS_EXPOSE_HEADERS
    }
  });
}

// ── Lecture d'un PDF hébergé sur le Google Drive de Stella ────────────────────
// Renvoie une Response prête à servir, ou null si le fichier n'est pas déclaré
// ou si Drive ne répond pas comme attendu — l'appelant retombe alors sur R2
// puis KV, et personne n'est bloqué.
//
// Pourquoi ce détour plutôt qu'un lien Drive sur la page : un partage « toute
// personne disposant du lien » est PUBLIC. Mis dans le HTML, il rendrait
// gratuit un livret vendu 5 €, et n'importe quel acheteur pourrait le
// rediffuser. Ici l'URL Drive ne quitte jamais le worker : le navigateur ne
// voit qu'une réponse de koreanstories.fr, délivrée après vérification de la
// licence.
//
// ⚠️ L'identifiant du fichier vit dans une VARIABLE Cloudflare
// (DRIVE_LIVRET_A1), jamais dans ce fichier : ce dépôt est public sur GitHub,
// l'écrire ici reviendrait à publier le lien qu'on cherche à protéger.
async function servePdfFromDrive(env, request, file) {
  if (file !== 'livret-a1' && file !== 'livret-a2') return null;
  const A2 = file === 'livret-a2';

  // Trois sources, et surtout : la valeur SE MÉMORISE TOUTE SEULE.
  //
  // Historique de la journée du 2026-08-07 : le panneau « Variables and
  // Secrets » de Cloudflare n'enregistrait rien (trois tentatives), puis la
  // constante en haut du fichier a marché — jusqu'au copier-coller suivant
  // depuis le dépôt, qui l'a effacée et a silencieusement fait retomber les
  // acheteurs sur l'ancien fichier de 24 Mo.
  //
  // Demander de la vigilance à chaque déploiement manuel n'est pas une
  // solution : dès qu'un identifiant est vu, on le range dans KV, qui survit
  // aux déploiements. Il suffit donc de le saisir UNE fois, jamais deux.
  const MEMO = A2 ? 'config:drive-livret-a2' : 'config:drive-livret-a1';
  let id = (A2 ? env.DRIVE_LIVRET_A2 : (env.DRIVE_LIVRET_A1 || DRIVE_LIVRET_A1)) || '';

  if (id) {
    // Écriture seulement si la valeur a changé : inutile de solliciter KV
    // à chaque téléchargement.
    try {
      if (await env.KS_LICENSES.get(MEMO) !== id) {
        await env.KS_LICENSES.put(MEMO, id);
      }
    } catch (e) { /* la mémorisation est un confort, jamais un prérequis */ }
  } else {
    try { id = (await env.KS_LICENSES.get(MEMO)) || ''; } catch (e) {}
  }

  // Ce cas-ci était le seul à sortir sans rien écrire — or c'est le plus
  // probable en pratique : une variable ajoutée dans Cloudflare ne prend effet
  // qu'après un Deploy, et le repli sur KV est silencieux par conception.
  // Résultat vécu le 2026-08-07 : l'acheteur recevait l'ancien fichier et
  // aucun log n'expliquait pourquoi. Le diagnostic doit être lisible.
  if (!id) {
    if (file === 'livret-a1') {
      console.warn('[KS] DRIVE_LIVRET_A1 absente de l\'environnement : le livret ' +
        'est servi depuis KV (ancienne version). Vérifier le nom exact de la ' +
        'variable dans Cloudflare, puis REDÉPLOYER le worker, une variable ' +
        'ajoutée après le dernier déploiement ne s\'applique pas.');
    }
    return null;
  }

  // On répercute la plage demandée : un téléchargement de 49 Mo coupé en 4G
  // reprend là où il s'est arrêté au lieu de tout recommencer.
  const amontHeaders = {};
  const range = request.headers.get('Range');
  if (range) amontHeaders['Range'] = range;

  let amont;
  try {
    amont = await fetch(
      'https://drive.usercontent.google.com/download?export=download&id=' +
      encodeURIComponent(id),
      { headers: amontHeaders, cf: { cacheTtl: 0 } });
  } catch (e) {
    console.warn('[KS] Drive injoignable, repli sur KV : ' + e.message);
    return null;
  }

  if (amont.status !== 200 && amont.status !== 206) {
    console.warn('[KS] Drive a repondu ' + amont.status + ', repli sur KV.');
    return null;
  }

  // Au-delà d'environ 100 Mo, Drive n'envoie pas le fichier mais une page
  // d'avertissement antivirus en HTML. Servir ça sous le nom livret-a1.pdf
  // donnerait un PDF corrompu à un acheteur, sans le moindre message d'erreur.
  const typeAmont = amont.headers.get('Content-Type') || '';
  if (/text\/html/i.test(typeAmont)) {
    console.warn('[KS] Drive a renvoye une page HTML (fichier trop lourd, ' +
      'ou partage non public). Repli sur KV.');
    return null;
  }

  // On ne recopie PAS les en-têtes de Drive : ils portent son propre nom de
  // fichier et des métadonnées Google qui n'ont rien à faire chez nous.
  const headers = {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="' + file + '.pdf"',
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
    'Access-Control-Expose-Headers': CORS_EXPOSE_HEADERS
  };
  const len = amont.headers.get('Content-Length');
  if (len) headers['Content-Length'] = len;
  const cr = amont.headers.get('Content-Range');
  if (cr) headers['Content-Range'] = cr;

  return new Response(amont.body, { status: amont.status, headers: headers });
}

// ── Lecture d'un PDF stocké dans R2 ───────────────────────────────────────────
// Renvoie une Response prête à servir, ou null si R2 n'est pas branché ou si le
// fichier n'y est pas — l'appelant retombe alors sur KV.
//
// À la différence de KV, R2 sait répondre à une requête Range : un
// téléchargement de 53 Mo interrompu en 4G peut reprendre où il s'est arrêté
// au lieu de tout recommencer. Le corps est un flux, jamais chargé en mémoire :
// un Worker plafonne à 128 Mo et bufferiser le livret entier passerait tout
// près de la limite.
async function servePdfFromR2(env, request, file) {
  if (!env.KS_FILES) return null;

  const key = 'pdf/' + file + '.pdf';
  const head = await env.KS_FILES.head(key);
  if (!head) return null;

  const headers = {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="' + file + '.pdf"',
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
    'ETag': head.httpEtag,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
    'Access-Control-Expose-Headers': CORS_EXPOSE_HEADERS
  };

  const wantsRange = request.headers.get('Range');
  const obj = wantsRange
    ? await env.KS_FILES.get(key, { range: request.headers })
    : await env.KS_FILES.get(key);

  // R2 renvoie null quand la plage demandée dépasse le fichier. Le client a
  // besoin de connaître la taille réelle pour redemander correctement.
  if (!obj) {
    headers['Content-Range'] = 'bytes */' + head.size;
    return new Response('Plage demandée invalide', { status: 416, headers: headers });
  }

  if (wantsRange && obj.range) {
    const start = obj.range.offset || 0;
    const length = (obj.range.length != null) ? obj.range.length : (head.size - start);
    headers['Content-Range'] = 'bytes ' + start + '-' + (start + length - 1) + '/' + head.size;
    headers['Content-Length'] = String(length);
    return new Response(obj.body, { status: 206, headers: headers });
  }

  headers['Content-Length'] = String(head.size);
  return new Response(obj.body, { status: 200, headers: headers });
}

// ── Contenu sécurisé d'une page de prévisualisation pdf/<nom>.html ────────────
// Les 35 pages pdf/*.html ne contiennent plus le texte des fiches en clair :
// leur div .wrap est vide (id="pdf-content", data-file="<nom>") et
// ks-pdf-content.js va chercher ce fragment ICI, après vérification de
// licence, avant de l'injecter dans le DOM. Remplace l'ancien ks-pdf-gate.js
// (overlay purement visuel, contournable via "Voir le code source").
/* ── Fiches ouvertes a tout le monde (2026-08-12) ──────────────────────────
   Decision de Stella, deleguee : ces cinq-la enseignent a LIRE le coreen.
   Elles ne sont achetees par personne — on n'achete pas un abonnement pour
   un tableau d'alphabet — mais ce sont exactement les documents qu'un
   debutant cherche sur Google (« alphabet coreen a imprimer »), qu'il
   partage et qu'il garde. Les laisser derriere la licence ne rapportait
   rien et coutait la seule chose qui manque au site : des visiteurs.

   La profondeur reste payante : vocabulaire et grammaire par niveau,
   TOPIK, argot, business — 30 fiches.

   ⚠️ Cette liste doit rester identique a PDF_LIBRES dans
   pdf/ks-pdf-content.js, sinon la page demande une cle que le worker ne
   reclame plus (ou l'inverse). */
const PDF_LIBRES = {
  'hangeul-chart': 1, 'hangeul-mnemo': 1, 'hangeul-exercices': 1,
  'prononc-hangeul': 1, 'clavier-coreen': 1
};

async function handlePdfPreview(request, env) {
  const url = new URL(request.url);
  const file = (url.searchParams.get('file') || '').trim();
  const key = (request.headers.get('X-License-Key') || url.searchParams.get('key') || '').trim().toUpperCase();

  if (!/^[a-z0-9-]{1,60}$/.test(file)) {
    return corsResponse('Fichier invalide', 400);
  }
  const libre = !!PDF_LIBRES[file];
  if (!key && !libre) return corsResponse('Clé manquante', 401);

  if (await rateLimited(request, env, 'pdfpreview', 60, 3600)) {
    return corsResponse('Trop de requêtes, réessaie dans un moment.', 429);
  }

  if (libre) {
    const libreHtml = await env.KS_LICENSES.get('pdfpage:' + file, { type: 'text' });
    if (!libreHtml) return corsResponse('Page introuvable', 404);
    return new Response(libreHtml, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        /* Publique : on laisse le cache travailler, contrairement au
           'private, no-store' des fiches sous licence. */
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS
      }
    });
  }

  const data = await env.KS_LICENSES.get(key, { type: 'json' });
  if (!data) return corsResponse('Clé invalide', 403);
  if (licenceInactive(data)) {
    return corsResponse('Abonnement expiré ou annulé', 403);
  }
  if (!canAccessFile(data, file)) return corsResponse('Cette clé ne donne pas accès à cette fiche', 403);

  const html = await env.KS_LICENSES.get('pdfpage:' + file, { type: 'text' });
  if (!html) return corsResponse('Page introuvable', 404);

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS
    }
  });
}

// ── Upload initial des PDF vers KV (à usage unique) ───────────────────────────
// Protégé par ADMIN_UPLOAD_TOKEN (variable Cloudflare, jamais dans le code).
// Utilisé une seule fois via premium-worker/admin-upload-pdfs.html (outil
// local, aucun CLI requis) pour envoyer les 31 PDF existants dans KV.
// Une fois l'upload terminé, supprime ADMIN_UPLOAD_TOKEN de Cloudflare pour
// désactiver définitivement cette route.
async function handleAdminUploadPdf(request, env) {
  const url = new URL(request.url);
  const file = (url.searchParams.get('file') || '').trim();
  const token = url.searchParams.get('token') || request.headers.get('X-Admin-Token') || '';

  // Anti brute-force du token, même si l'endpoint est déjà protégé par secret.
  // Plafond au-dessus de 31 (le nombre de fiches à envoyer en une fois).
  if (await rateLimited(request, env, 'admin-upload', 60, 3600)) {
    return corsResponse('Trop de requêtes.', 429);
  }
  if (!env.ADMIN_UPLOAD_TOKEN || token !== env.ADMIN_UPLOAD_TOKEN) {
    return corsResponse('Forbidden', 403);
  }
  if (!/^[a-z0-9-]{1,60}$/.test(file)) {
    return corsResponse('Nom de fichier invalide', 400);
  }

  // ?store=r2 pour les gros fichiers (le Livret A1 fait 53 Mo, KV plafonne à
  // 25 Mo par valeur). On passe request.body directement à R2 : le corps
  // traverse le Worker en flux, sans jamais être assemblé en mémoire.
  // arrayBuffer() sur 53 Mo, lui, frôlerait le plafond de 128 Mo.
  if ((url.searchParams.get('store') || '') === 'r2') {
    if (!env.KS_FILES) {
      return corsResponse(
        'R2 n\'est pas branché sur ce worker. Ajoute le binding KS_FILES ' +
        '(Cloudflare → Workers → ks-premium → Settings → Bindings → R2 bucket) ' +
        'puis redéploie.', 500);
    }
    if (!request.body) return corsResponse('Fichier vide', 400);

    await env.KS_FILES.put('pdf/' + file + '.pdf', request.body, {
      httpMetadata: { contentType: 'application/pdf' }
    });
    const saved = await env.KS_FILES.head('pdf/' + file + '.pdf');
    return json({ success: true, file: file, store: 'r2', bytes: saved ? saved.size : null });
  }

  const bytes = await request.arrayBuffer();
  if (!bytes || bytes.byteLength === 0) return corsResponse('Fichier vide', 400);

  // KV refuse au-delà de 25 Mo, mais avec une erreur peu parlante. Autant le
  // dire clairement et pointer vers la bonne solution.
  if (bytes.byteLength > 25 * 1024 * 1024) {
    return corsResponse(
      'Ce fichier fait ' + Math.round(bytes.byteLength / 1024 / 1024) + ' Mo : ' +
      'KV plafonne à 25 Mo par valeur. Relance l\'envoi avec store=r2.', 413);
  }

  await env.KS_LICENSES.put('pdf:' + file, bytes);
  return json({ success: true, file: file, store: 'kv', bytes: bytes.byteLength });
}

// ── Upload initial des fragments HTML des pages pdf/*.html (à usage unique) ───
// Même principe et même jeton que handleAdminUploadPdf, mais stocke du texte
// (le contenu de la div .wrap extraite de chaque page) au lieu d'un binaire.
async function handleAdminUploadPdfPage(request, env) {
  const url = new URL(request.url);
  const file = (url.searchParams.get('file') || '').trim();
  const token = url.searchParams.get('token') || request.headers.get('X-Admin-Token') || '';

  if (await rateLimited(request, env, 'admin-upload', 60, 3600)) {
    return corsResponse('Trop de requêtes.', 429);
  }
  if (!env.ADMIN_UPLOAD_TOKEN || token !== env.ADMIN_UPLOAD_TOKEN) {
    return corsResponse('Forbidden', 403);
  }
  if (!/^[a-z0-9-]{1,60}$/.test(file)) {
    return corsResponse('Nom de fichier invalide', 400);
  }

  const html = await request.text();
  if (!html) return corsResponse('Contenu vide', 400);

  await env.KS_LICENSES.put('pdfpage:' + file, html);
  return json({ success: true, file: file, bytes: html.length });
}

// ── Newsletter : inscription / désinscription via Resend Contacts ────────────
// Base de contacts réelle (dashboard resend.com/audience, export CSV inclus) —
// remplace l'ancien flux FormSubmit (e-mail simple, sans base consultable).
// ── Limite de débit par IP (anti-inscription en masse) ───────────────────────
// Compteur stocké dans KV avec expiration : au-delà de `max` requêtes dans la
// fenêtre, on refuse (429). Note : KV est à cohérence éventuelle (propagation
// ~qq s entre edges), donc un attaquant très déterminé réparti sur plusieurs
// régions peut contourner à la marge — mais ça stoppe les scripts simples et
// les abus accidentels, ce qui est proportionné à l'enjeu (endpoint newsletter).
async function rateLimited(request, env, bucket, max, windowSec) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const key = 'rl:' + bucket + ':' + ip;
    const cur = parseInt(await env.KS_LICENSES.get(key) || '0', 10) || 0;
    if (cur >= max) return true;
    await env.KS_LICENSES.put(key, String(cur + 1), { expirationTtl: windowSec });
    return false;
  } catch (e) {
    // En cas d'erreur KV, on ne bloque pas un utilisateur légitime.
    return false;
  }
}

// ── Alerte e-mail : nouvel avis depose sur avis.html ──────────────────────────
// Sans ca, un avis arrive silencieusement dans Firestore en status "pending" et
// personne n'est prevenu — il faut penser a ouvrir la console Firebase. Cet
// endpoint ne fait qu'envoyer une notification : il n'ecrit rien, ne lit rien,
// et ne sert pas a publier l'avis (la moderation reste manuelle).
// Le contenu recu vient du public : il est tronque et echappe avant d'entrer
// dans le HTML de l'e-mail.
async function handleReviewNotify(request, env) {
  if (await rateLimited(request, env, 'review', 5, 3600)) {
    return corsResponse(JSON.stringify({ ok: false, error: 'rate_limited' }), 429);
  }
  let body = {};
  try { body = await request.json(); } catch (e) {}

  const esc = (v) => String(v == null ? '' : v)
    .replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));

  const name    = esc(body.name).slice(0, 40) || '(sans prenom)';
  const rating  = Math.max(1, Math.min(5, parseInt(body.rating, 10) || 0));
  const comment = esc(body.comment).slice(0, 500);
  const isPublic = body.public === true;

  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
  const html =
    '<div style="font-family:system-ui,sans-serif;max-width:520px">' +
      '<h2 style="font-family:Georgia,serif">Nouvel avis sur Korean Stories</h2>' +
      '<p style="font-size:20px;letter-spacing:2px;color:#C9A96E;margin:0 0 4px">' + stars + '</p>' +
      '<p style="margin:0 0 14px;color:#475E78"><strong>' + name + '</strong> : ' +
        (isPublic ? 'souhaite que son avis soit <strong>public</strong>' : 'avis <strong>prive</strong>, a ne pas publier') + '</p>' +
      (comment ? '<blockquote style="margin:0;padding:12px 16px;background:#F5F7FF;border-left:3px solid #C9A96E;white-space:pre-wrap">' + comment + '</blockquote>' : '<p><em>Aucun commentaire ecrit.</em></p>') +
      '<p style="font-size:13px;color:#8FA5BE;margin-top:20px">' +
        'Il est enregistre en <strong>pending</strong> : il ne s\'affichera sur avis.html que ' +
        'si tu passes son champ <code>status</code> a <code>approved</code> dans la console ' +
        'Firebase (Firestore → collection <code>reviews</code>).</p>' +
    '</div>';

  try {
    await sendEmail(env.REVIEW_NOTIFY_TO || 'contact@koreanstories.fr',
                    'Nouvel avis (' + rating + '/5) sur Korean Stories', html, env);
  } catch (e) {
    console.log('[KS] review-notify send error', e);
  }
  // On repond toujours OK : l'avis est deja enregistre cote Firestore, un echec
  // d'e-mail ne doit jamais faire croire a la visiteuse que son avis est perdu.
  return corsResponse(JSON.stringify({ ok: true }), 200);
}

// ── Demande d'itinéraire Corée (voyage.html) ─────────────────────────────────
// Envoie la demande à contact@ et une confirmation à la personne. Rien n'est
// stocké. La confirmation ne recopie AUCUN texte libre : sinon n'importe qui
// pourrait faire écrire ce qu'il veut à un inconnu depuis notre adresse.
const VOYAGE_PRIX = { 'Essentiel': 15, 'Complet': 30, 'Sérénité': 50 };

const VOYAGE_LINKS = {
  plink_1UmfxePab8Hr1KXakuoBhlnb: 'Essentiel',
  plink_1UmfzCPab8Hr1KXalH3rv62x: 'Complet',
  plink_1Umg08Pab8Hr1KXaQxtdUems: 'Sérénité',
  plink_1Umg1MPab8Hr1KXahx9HRqfx: 'Semaine supplémentaire',
};

// Prévient contact@ qu'un itinéraire vient d'être payé. Aucune licence créée.
async function handleVoyagePaiement(session, email, env) {
  const formule = VOYAGE_LINKS[session.payment_link];
  const montant = ((session.amount_total || 0) / 100).toFixed(2).replace('.', ',');
  const ref = String(session.custom_fields?.[0]?.text?.value || 'non indiquée').slice(0, 60);
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  await sendEmail('contact@koreanstories.fr',
    `Itinéraire payé : ${formule}, ${montant} € (${ref.replace(/[\r\n]+/g, ' ')})`,
    `<p>Un paiement vient d'arriver.</p><p>Formule : <strong>${esc(formule)}</strong><br>Montant : ${montant} €<br>Référence : ${esc(ref)}<br>E-mail : ${esc(email)}</p>`,
    env, { 'Reply-To': email });
}

async function handleVoyageRequest(request, env) {
  const repondre = (o, status) => corsResponse(JSON.stringify(o), status);
  let b = {};
  try { b = await request.json(); } catch (e) {}
  const brut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const esc = (v) => String(v).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));

  if (brut(b.website, 200)) return repondre({ ok: true, ref: 'VOY-0' }, 200); // robot
  const email = brut(b.email, 120).toLowerCase();
  const prenom = brut(b.prenom, 30).replace(/[^\p{L} '\-]/gu, '');
  const formule = brut(b.formule, 20);
  const d1 = brut(b.depart_date, 10), d2 = brut(b.retour_date, 10);
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!prenom || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/.test(email) || !Object.hasOwn(VOYAGE_PRIX, formule)
      || !date.test(d1) || !date.test(d2) || d2 < d1) {
    return repondre({ ok: false, error: 'invalid' }, 400);
  }
  if (await rateLimited(request, env, 'voyage', 4, 3600)) return repondre({ ok: false, error: 'rate_limited' }, 429);

  const jours = Math.round((Date.parse(d2) - Date.parse(d1)) / 86400000) + 1;
  const prix = VOYAGE_PRIX[formule] + (jours > 14 ? Math.ceil((jours - 14) / 7) * 5 : 0);
  const ref = 'VOY-' + Date.now().toString(36).toUpperCase();
  const champs = [
    ['Référence', ref], ['Prénom', prenom], ['Email', email], ['Formule', formule + ' (' + prix + ' €)'],
    ['Départ', d1], ['Retour', d2 + (b.flex ? ' (dates flexibles)' : '')], ['Durée', jours + ' jours'],
    ['Voyageurs', b.voyageurs], ['Ville de départ', b.depart], ['Budget', b.budget],
    ['Première fois en Corée', b.premiere], ['Niveau de coréen', b.niveau], ['Hébergement réservé', b.hebergement],
    ['Envies', b.envies], ['Villes', b.villes], ['Rythme', b.rythme], ['Lieux précis', b.lieux],
    ['Contraintes', b.contraintes], ['Autre', b.autre]
  ];
  const lignes = champs.map(([k, v]) => '<p style="margin:0 0 6px"><strong>' + k + ' :</strong> ' +
    (esc(brut(v, 1500)) || 'non précisé').replace(/\n/g, '<br>') + '</p>').join('');

  const envoi = await sendEmail('contact@koreanstories.fr', 'Demande itinéraire Corée : ' + prenom + ' (' + formule + ')',
    '<div style="font-family:system-ui,sans-serif">' + lignes + '</div>', env, { 'Reply-To': email });
  if (!envoi || !envoi.id) return repondre({ ok: false, error: 'send_failed' }, 502);

  try {
    await sendEmail(email, 'Ta demande d’itinéraire est bien arrivée (' + ref + ')',
      '<div style="font-family:system-ui,sans-serif;max-width:520px;line-height:1.7">' +
      '<p>Bonjour ' + esc(prenom) + ',</p>' +
      '<p>Ta demande d’itinéraire en Corée est bien arrivée : formule <strong>' + formule + '</strong> (' + prix + ' €), ' +
      jours + ' jours, référence ' + ref + '.</p>' +
      '<p>Je te réponds sous 48h ouvrées. Il n’y a rien à payer pour l’instant.</p>' +
      '<p>Korean Stories</p></div>', env);
  } catch (e) { console.log('[KS] voyage confirmation error', e); }
  return repondre({ ok: true, ref }, 200);
}

async function handleNewsletter(request, env) {
  // Max 6 opérations (inscription/désinscription) par IP par heure.
  if (await rateLimited(request, env, 'newsletter', 6, 3600)) {
    return json({ success: false, message: 'Trop de tentatives, réessaie dans un moment.' }, 429);
  }

  let body;
  try { body = await request.json(); } catch { return json({ success: false, message: 'Requête invalide' }, 400); }

  const email = (body.email || '').trim().toLowerCase();
  // Prénom facultatif (utilisé pour personnaliser le salut dans les e-mails) —
  // tronqué et nettoyé, jamais bloquant si absent ou mal formé.
  const firstName = (body.firstName || '').trim().slice(0, 40).replace(/[<>]/g, '') || null;
  const unsubscribe = body.action === 'unsubscribe';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ success: false, message: 'E-mail invalide' }, 400);
  }

  if (unsubscribe) {
    const ok = await resendUnsubscribe(email, env);
    if (!ok) return json({ success: false, message: 'Erreur serveur' }, 502);
    await sendNewsletterGoodbyeEmail(email, env);
    return json({ success: true });
  }

  /* Double confirmation (décision de Stella, 2026-12-30) : on ne peut pas
     savoir à qui appartient l'adresse saisie. On envoie un e-mail avec un
     lien « Oui, je m'abonne » ; l'abonnement n'existe qu'après ce clic.
     Un seul e-mail de confirmation par adresse et par 10 minutes, pour ne
     pas servir à harceler quelqu'un en saisissant son adresse en boucle. */
  const verrou = 'nlconf:' + email;
  if (!(await env.KS_LICENSES.get(verrou))) {
    await env.KS_LICENSES.put(verrou, '1', { expirationTtl: 600 });
    try { await sendNewsletterConfirmEmail(email, env, firstName); }
    catch (e) { console.log('[KS] confirmation newsletter échec', String(e)); return json({ success: false, message: 'Erreur serveur' }, 502); }
  }
  return json({ success: true, pending: true });
}

async function newsletterConfirmUrl(email, env, firstName) {
  const sig = await aventSignature('nlconfirm:' + email, env);
  return 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/confirm?e=' + encodeURIComponent(email) +
    (firstName ? '&n=' + encodeURIComponent(firstName) : '') + '&s=' + sig;
}

async function sendNewsletterConfirmEmail(email, env, firstName = null) {
  const url = await newsletterConfirmUrl(email, env, firstName);
  const inner =
    eOpen({ kr: '확인', krFr: 'Confirmation', title: `${firstName ? escHtml(firstName) + ', c' : 'C'}onfirme ton abonnement.`, lead: 'Un dernier clic, et tu reçois la newsletter Korean Stories.' }) +
    ePara('Quelqu\'un (sans doute toi) a saisi cette adresse sur koreanstories.fr pour recevoir la newsletter : des histoires, un mot à retenir et des conseils, environ trois fois par semaine.') +
    eButton('Oui, je m\'abonne', url, { top: 24 }) +
    ePara('Ce n\'est pas toi ? Ignore simplement cet e-mail : sans ton clic, rien ne sera envoyé, et aucune autre relance ne suivra.', { size: 13.5, top: 22 }) +
    eHelp();
  const html = emailShell({ title: 'Confirme ton abonnement', preheader: 'Un clic pour confirmer ton abonnement à la newsletter.', label: 'Newsletter', inner,
    reason: 'Tu reçois ce message parce que cette adresse a été saisie sur koreanstories.fr. Sans confirmation de ta part, elle ne sera pas inscrite.' });
  await sendEmail(email, 'Confirme ton abonnement à la newsletter Korean Stories', html, env);
}

async function handleNewsletterConfirm(request, env) {
  const u = new URL(request.url);
  const email = (u.searchParams.get('e') || '').trim().toLowerCase();
  const firstName = (u.searchParams.get('n') || '').trim().slice(0, 40).replace(/[<>&"']/g, '') || null;
  const sig = u.searchParams.get('s') || '';
  const page = (title, msg, status = 200) => new Response(
    `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>${title} · Korean Stories</title>
     <meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"></head>
     <body style="font-family:sans-serif;max-width:480px;margin:80px auto;padding:0 24px;text-align:center;color:#0F1B2D">
       <h2>${title}</h2><p>${msg}</p>
       <p style="margin-top:24px"><a href="https://koreanstories.fr" style="color:#71582B;font-weight:bold">Retour à Korean Stories</a></p>
     </body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || sig !== await aventSignature('nlconfirm:' + email, env)) {
    return page('Lien invalide', 'Ce lien de confirmation n\'est pas valide. Tu peux t\'inscrire à nouveau depuis le site.', 400);
  }
  const ok = await resendSubscribe(email, env, firstName);
  if (!ok) return page('Erreur', 'Une erreur est survenue, réessaie plus tard ou écris-nous à contact@koreanstories.fr.', 502);
  if (!(await env.KS_LICENSES.get('nlwelcome:' + email))) {
    await env.KS_LICENSES.put('nlwelcome:' + email, '1', { expirationTtl: 60 * 60 * 24 * 30 });
    try { await sendNewsletterWelcomeEmail(email, env, firstName); } catch (e) {}
  }
  return page('Abonnement confirmé', 'Merci ! L\'adresse <strong>' + email.replace(/[<>&"']/g, '') + '</strong> recevra la newsletter Korean Stories.');
}

// ── Lien de désinscription en un clic (ouvert depuis l'e-mail, GET simple) ───
async function handleNewsletterUnsubscribeLink(request, env) {
  const url = new URL(request.url);
  const email = (url.searchParams.get('email') || '').trim().toLowerCase();
  /* Appel automatique du client mail (List-Unsubscribe-Post) : on désinscrit
     sans rien renvoyer d'autre qu'un 200, et sans e-mail d'adieu — personne
     n'a cliqué pour lire une page, et un envoi supplémentaire à quelqu'un qui
     vient de se désabonner est exactement ce qu'il ne faut pas faire. */
  const unClic = request.method === 'POST';
  if (unClic) {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return new Response('Bad Request', { status: 400 });
    const fait = await resendUnsubscribe(email, env);
    console.log('[KS] désinscription un-clic', email, fait ? 'OK' : 'ECHEC');
    return new Response('OK', { status: fait ? 200 : 500 });
  }
  const page = (title, msg) => new Response(
    `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>${title} · Korean Stories</title>
     <meta name="viewport" content="width=device-width,initial-scale=1"></head>
     <body style="font-family:sans-serif;max-width:480px;margin:80px auto;padding:0 24px;text-align:center;color:#0F1B2D">
       <h2>${title}</h2><p>${msg}</p>
       <p style="margin-top:24px"><a href="https://koreanstories.fr" style="color:#B8924E;font-weight:bold">← Retour à Korean Stories</a></p>
     </body></html>`,
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return page('E-mail invalide', "Le lien utilisé n'est pas valide.");
  }
  const ok = await resendUnsubscribe(email, env);
  if (!ok) return page('Erreur', "Une erreur est survenue, réessaie plus tard ou écris-nous à contact@koreanstories.fr.");
  await sendNewsletterGoodbyeEmail(email, env);
  return page('Désinscription confirmée', `L'adresse <strong>${email}</strong> ne recevra plus la newsletter Korean Stories.`);
}

// ── Resend Contacts : inscrire / désinscrire (partagé POST JSON + lien e-mail) ──
async function resendUnsubscribe(email, env) {
  const headers = { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  const res = await fetch(`https://api.resend.com/contacts/${encodeURIComponent(email)}`, {
    method: 'PATCH', headers, body: JSON.stringify({ unsubscribed: true })
  });
  // 404 = le contact n'existait pas → rien à désinscrire, on considère que c'est OK.
  if (!res.ok && res.status !== 404) {
    console.log('[KS] newsletter unsubscribe error', res.status, await res.text());
    return false;
  }
  return true;
}

async function resendSubscribe(email, env, firstName = null) {
  const headers = { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  const payload = { email, unsubscribed: false };
  if (firstName) payload.first_name = firstName;
  let res = await fetch('https://api.resend.com/contacts', {
    method: 'POST', headers, body: JSON.stringify(payload)
  });
  if (!res.ok) {
    console.log('[KS] newsletter create response', res.status, await res.text());
    const { email: _omit, ...patchPayload } = payload;
    res = await fetch(`https://api.resend.com/contacts/${encodeURIComponent(email)}`, {
      method: 'PATCH', headers, body: JSON.stringify(patchPayload)
    });
    if (!res.ok) {
      console.log('[KS] newsletter reactivate error', res.status, await res.text());
      return false;
    }
  }
  return true;
}

// ── Réception des webhooks Stripe ─────────────────────────────────────────────
async function handleWebhook(request, env) {
  const body = await request.text();
  const sig  = request.headers.get('stripe-signature');

  let event;
  try {
    event = await verifyStripeWebhook(body, sig, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  switch (event.type) {
    case 'checkout.session.completed':
      await handleCheckout(event.data.object, env);
      break;
    case 'invoice.payment_succeeded':
      await handleRenewal(event.data.object, env);
      break;
    case 'customer.subscription.updated':
      await handleSubscriptionUpdated(event, env);            // résiliation programmée → email immédiat
      break;
    case 'customer.subscription.deleted':
      await handleCancellation(event.data.object, env, true);  // fin de période → désactivation (+ email si pas déjà envoyé)
      break;
    case 'invoice.payment_failed':
      await handleCancellation(event.data.object, env, false); // échec paiement → pas d'email
      break;
  }

  return new Response('OK', { status: 200 });
}

// ── Nouveau paiement (abonnement, à vie, ou Livret A1 seul) ───────────────────
async function handleCheckout(session, env) {
  const email = session.customer_email || session.customer_details?.email;
  console.log('[KS] checkout email:', email, '| mode:', session.mode);
  if (!email) { console.log('[KS] no email found, aborting'); return; }

  // Paiement d'un itinéraire de voyage : ce n'est PAS un achat Premium.
  // Sans ce retour, 15 € donnerait un livret et 30 ou 50 € l'accès à vie.
  // NE PAS RETIRER ; tout nouveau lien de voyage doit être ajouté ici.
  if (VOYAGE_LINKS[session.payment_link]) {
    return handleVoyagePaiement(session, email, env);
  }

  // Achat du Livret A1 seul (Payment Link distinct, 5€, hors abonnement) :
  // reconnu via la métadonnée `product=livret-a1` posée sur le Payment Link
  // Stripe (Stripe la reporte automatiquement sur la Checkout Session).
  const meta = session.metadata?.product;
  const bookletByMeta = meta === 'livret-a1' || meta === 'livret-a2';

  // ⚠️ FILET DE SÉCURITÉ — NE PAS RETIRER.
  // Si cette métadonnée manque sur le Payment Link (oubli de configuration,
  // lien recréé, duplication), l'achat du livret retombe silencieusement dans
  // la branche `mode === 'payment'` ci-dessous, c'est-à-dire l'ACCÈS À VIE :
  // 79€ de produit livrés pour 5€, sans aucune alerte. On recoupe donc avec
  // le montant réellement payé.
  //
  // Seuil : les deux seuls paiements en mode 'payment' sont l'accès à vie
  // (79€) et le livret (5€). 30€ les sépare largement. En cas d'erreur, le
  // sens de l'échec compte : sous-attribuer se rattrape d'un message, alors
  // qu'un accès à vie donné par erreur est irrécupérable.
  //
  // ⚠️ Si le prix de l'accès à vie passe un jour SOUS 30€ (promotion, offre
  // de lancement), il faut baisser ce seuil, sinon les acheteurs à vie ne
  // recevront que le livret.
  const LIFETIME_MIN_CENTS = 3000;
  const cents = typeof session.amount_total === 'number' ? session.amount_total : null;
  const bookletByAmount = session.mode === 'payment'
                       && cents !== null
                       && cents < LIFETIME_MIN_CENTS;

  if (bookletByMeta || bookletByAmount) {
    /* QUEL livret ? Depuis qu'ils sont deux au meme prix, le montant ne les
       distingue plus. Ordre : metadonnee (chemin normal) -> identifiant de
       tarif lu sur la session -> A1 par defaut, en le criant dans les logs.
       Se tromper de livret est silencieux pour nous et payant pour l'acheteur :
       il regle 5 EUR et recoit le mauvais fichier. */
    let niveau = bookletByMeta ? meta.slice(-2) : null;

    /* Pas de metadonnee : on lit le TARIF de la session. Ce n'est pas un
       pis-aller, c'est le chemin normal pour un lien cree depuis le
       Dashboard — Stripe n'y expose aucun champ « metadata » pour les
       Payment Links, il n'existe que par l'API. L'identifiant de tarif, lui,
       est toujours la et ne ment pas. */
    if (!niveau) niveau = await bookletNiveauDepuisStripe(session, env);

    /* Ni metadonnee, ni tarif reconnu : la on est vraiment dans le noir.
       On sert l'A1 et on le crie, parce qu'un acheteur qui recoit le mauvais
       livret ne s'en plaindra peut-etre jamais — il se dira qu'il s'est
       trompe de bouton. */
    if (!niveau) {
      niveau = 'a1';
      console.warn('[KS] Livret NON identifie : ni metadonnee `product`, ni ' +
        'tarif connu (montant ' + cents + ' centimes). A1 servi par defaut. ' +
        'Verifier que le tarif du Payment Link est bien ' + PRICE_BOOKLET_A1 +
        ' ou ' + PRICE_BOOKLET_A2 + '.');
    }
    return handleBookletCheckout(session, email, env, niveau);
  }

  const isLifetime = session.mode === 'payment';
  // 'paid' = déjà prélevé à l'instant du checkout (achat à vie, ou abonnement
  // sans période d'essai). 'no_payment_required' = essai gratuit démarré sans
  // moyen de paiement — encore rien facturé. Sert à adapter l'email si ça
  // se termine sans qu'aucun prélèvement n'ait jamais eu lieu (cf handleCancellation).
  const charged = session.payment_status === 'paid';

  // Clé existante ? On la réactive
  const existingKey = await env.KS_LICENSES.get(`email:${email}`);
  if (existingKey) {
    const data = await env.KS_LICENSES.get(existingKey, { type: 'json' });
    if (data) {
      data.status = 'active';
      data.everCharged = data.everCharged || charged;
      if (isLifetime) data.type = 'lifetime';
      else if (data.type === 'booklet-a1') data.type = 'monthly'; // upgrade : avait juste le livret, prend un abonnement
      await env.KS_LICENSES.put(existingKey, JSON.stringify(data));
      if (session.customer) await env.KS_LICENSES.put('cust:' + session.customer, existingKey);
      const lie = await lierCompteAchat(session, existingKey, env);
      await sendLicenseEmail(email, existingKey, env, lie);
      return;
    }
  }

  // Nouvelle clé
  const key = generateKey();
  await env.KS_LICENSES.put(key, JSON.stringify({
    email,
    type: isLifetime ? 'lifetime' : 'monthly',
    status: 'active',
    everCharged: charged,
    createdAt: new Date().toISOString(),
    stripeCustomerId: session.customer || null
  }));
  await env.KS_LICENSES.put(`email:${email}`, key);
  // Index inverse client → clé (permet de retrouver la licence à la résiliation,
  // car l'événement subscription.deleted ne contient pas l'e-mail).
  if (session.customer) await env.KS_LICENSES.put('cust:' + session.customer, key);
  const lie = await lierCompteAchat(session, key, env);
  await sendLicenseEmail(email, key, env, lie);
}

// ── Achat unique du Livret A1 (hors Premium) ──────────────────────────────────
// Une licence 'booklet-a1' ne donne accès qu'au Livret A1 (cf. canAccessFile) —
// jamais aux 35 autres fiches Premium. Si la personne a déjà une licence
// monthly/lifetime, elle a déjà accès au livret : on ne crée rien de plus et on
// le lui rappelle, plutôt que d'écraser sa licence existante par un downgrade.
/* Repli quand la metadonnee manque : on demande a Stripe les lignes de la
   session et on reconnait le tarif. Un appel reseau de plus, mais seulement
   dans ce cas anormal — et il evite de livrer le mauvais livret. */
async function bookletNiveauDepuisStripe(session, env) {
  try {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + session.id + '/line_items?limit=5', {
      headers: { 'Authorization': 'Bearer ' + env.STRIPE_SECRET_KEY }
    });
    if (!r.ok) return null;
    const d = await r.json();
    for (const li of (d.data || [])) {
      const price = li.price?.id;
      if (price === PRICE_BOOKLET_A2) return 'a2';
      if (price === PRICE_BOOKLET_A1) return 'a1';
    }
  } catch (e) { console.log('[KS] lecture des line_items impossible :', String(e)); }
  return null;
}

async function handleBookletCheckout(session, email, env, niveau) {
  const existingKey = await env.KS_LICENSES.get(`email:${email}`);
  if (existingKey) {
    const data = await env.KS_LICENSES.get(existingKey, { type: 'json' });
    if (data) {
      if (data.type === 'monthly' || data.type === 'lifetime') {
        await lierCompteAchat(session, existingKey, env);
        await sendBookletAlreadyPremiumEmail(email, env, niveau);
        return;
      }
      /* Deja une cle livret. Deux cas tres differents :
         — rachat du MEME livret : idempotent, on renvoie la cle.
         — achat d'un AUTRE livret : il faut l'AJOUTER, sinon l'acheteur paie
           5 EUR et recoit sa cle precedente, qui n'ouvre pas ce qu'il vient
           d'acheter. C'est le cas le plus probable : quelqu'un qui a fini l'A1
           est exactement la personne qui achete l'A2. */
      const deja = bookletsOf(data);
      if (deja.indexOf(niveau) === -1) deja.push(niveau);
      data.booklets = deja;
      data.type = 'booklet';           // le niveau vit dans `booklets`
      data.status = 'active';
      await env.KS_LICENSES.put(existingKey, JSON.stringify(data));
      if (session.customer) await env.KS_LICENSES.put('cust:' + session.customer, existingKey);
      const lie = await lierCompteAchat(session, existingKey, env);
      await sendBookletEmail(email, existingKey, env, niveau, lie);
      return;
    }
  }

  const key = generateKey();
  await env.KS_LICENSES.put(key, JSON.stringify({
    email,
    type: 'booklet',
    booklets: [niveau],
    status: 'active',
    everCharged: true,
    createdAt: new Date().toISOString(),
    stripeCustomerId: session.customer || null
  }));
  await env.KS_LICENSES.put(`email:${email}`, key);
  if (session.customer) await env.KS_LICENSES.put('cust:' + session.customer, key);
  const lie = await lierCompteAchat(session, key, env);
  await sendBookletEmail(email, key, env, niveau, lie);
}

// ── Renouvellement mensuel ────────────────────────────────────────────────────
async function handleRenewal(invoice, env) {
  const email = invoice.customer_email;
  if (!email) return;

  const key = await env.KS_LICENSES.get(`email:${email}`);
  if (!key) return;

  const data = await env.KS_LICENSES.get(key, { type: 'json' });
  if (data && data.type === 'monthly') {
    data.status = 'active';
    data.everCharged = true;
    await env.KS_LICENSES.put(key, JSON.stringify(data));
  }
}

// ── Annulation / échec ────────────────────────────────────────────────────────
async function handleCancellation(obj, env, notify) {
  // obj = subscription (subscription.deleted) ou invoice (payment_failed).
  // On retrouve la clé via l'index client (l'e-mail n'est pas dans subscription.deleted),
  // avec repli sur l'e-mail si présent (ex. invoice.payment_failed).
  const key = await findLicenseKey(obj, env);
  if (!key) { console.log('[KS] résiliation : licence introuvable pour', obj.customer || obj.customer_email); return; }

  const data = await env.KS_LICENSES.get(key, { type: 'json' });
  if (data && data.type === 'monthly') {
    data.status = 'cancelled';
    console.log('[KS] licence résiliée :', key);
    if (notify && data.email && !data.cancelEmailSent) await sendCancellationEmail(data.email, env, null, !data.everCharged);
    await env.KS_LICENSES.put(key, JSON.stringify(data));
  }
}

// ── Résiliation programmée (à la fin de période) → confirmation immédiate ────────
async function handleSubscriptionUpdated(event, env) {
  const sub = event.data.object;
  console.log('[KS] sub.updated | cancel_at_period_end:', sub.cancel_at_period_end, '| cust:', sub.customer);

  const key = await findLicenseKey(sub, env);
  if (!key) { console.log('[KS] sub.updated : licence introuvable pour', sub.customer); return; }
  const data = await env.KS_LICENSES.get(key, { type: 'json' });
  if (!data) { console.log('[KS] sub.updated : données licence absentes', key); return; }

  if (sub.cancel_at_period_end === true) {
    // Résiliation programmée. L'accès reste ACTIF jusqu'à la fin de période.
    // Garde anti-doublon : on n'envoie l'e-mail qu'une fois.
    if (!data.cancelEmailSent && data.email) {
      await sendCancellationEmail(data.email, env, sub.current_period_end || sub.cancel_at, !data.everCharged);
      data.cancelEmailSent = true;
      await env.KS_LICENSES.put(key, JSON.stringify(data));
      console.log('[KS] résiliation programmée → e-mail envoyé à', data.email);
    } else {
      console.log('[KS] résiliation déjà notifiée, e-mail non renvoyé');
    }
  } else if (data.cancelEmailSent) {
    // Réabonnement / réactivation : on réarme pour une future résiliation.
    data.cancelEmailSent = false;
    await env.KS_LICENSES.put(key, JSON.stringify(data));
    console.log('[KS] abonnement réactivé → garde e-mail réarmée');
  }
}

// ── Envoi générique d'un e-mail via Resend ────────────────────────────────────
// Domaine koreanstories.fr vérifié dans Resend → envoi depuis l'adresse du
// site. Surchargeable via la variable RESEND_FROM dans Cloudflare si besoin.
async function sendEmail(to, subject, html, env, extraHeaders = null) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: env.RESEND_FROM || 'Korean Stories <contact@koreanstories.fr>',
      to, subject, html, text: emailText(html),
      ...(extraHeaders ? { headers: extraHeaders } : {})
    })
  });
  const resJson = await res.json();
  console.log('[KS] Resend send:', to, '|', subject, '|', JSON.stringify(resJson));
  return resJson;
}

// ── Système d'e-mails (refonte du 2026-12-03) ────────────────────────────────
// Un seul langage visuel pour TOUS les e-mails : fond crème, carte blanche,
// en-tête éditorial (logotype à gauche, rubrique à droite), titres en serif,
// un seul bouton principal. Tout en tables et en styles en ligne (Outlook,
// Gmail, Apple Mail) ; la feuille <style> n'apporte que des bonus : version
// téléphone et thème sombre (Apple Mail, iOS, Outlook.com les appliquent ;
// Gmail l'ignore et retombe proprement sur le thème clair).
// Couleurs de texte choisies pour un contraste d'au moins 4,5:1 sur blanc.
const EC = {
  navy: '#0F1B2D', gold: '#B8924E', goldL: '#C9A96E', goldText: '#7E6130',
  cream: '#F5F0E6', paper: '#FFFFFF', soft: '#FBF8F2', line: '#E6DFD1',
  text: '#1A2433', muted: '#4E5968', faint: '#66707E'
};
const EFONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const ESERIF = "Georgia,'Times New Roman',serif";
const EMONO = "'SFMono-Regular',Menlo,Consolas,'Courier New',monospace";

const EMAIL_CSS = `
body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
table{border-collapse:collapse}
img{border:0;outline:none;text-decoration:none}
@media (max-width:620px){
  .px{padding-left:22px!important;padding-right:22px!important}
  .h1{font-size:26px!important;line-height:1.2!important}
  .btn{width:100%!important}
  .btn a{display:block!important}
  .key{font-size:18px!important;letter-spacing:1px!important}
  .hide-m{display:none!important}
  .big{font-size:68px!important}
  .colw{display:block!important;width:100%!important;padding:22px 0 0!important}
  .colt{display:block!important;width:auto!important;padding:14px 22px 20px!important}
  .col{display:block!important;width:100%!important;padding:0 0 10px!important}
  .fullm{width:100%!important;max-width:100%!important}
}
@media (prefers-color-scheme:dark){
  .bg{background:#0B121C!important}
  .card,.mast{background:#141E2B!important;border-color:#26364B!important}
  .t{color:#EDF2FA!important}
  .t2{color:#B4C0CF!important}
  .soft{background:#1B2738!important;border-color:#2C3D53!important}
  .logo-k{color:#EDF2FA!important}
  .rule{border-color:#2C3D53!important}
  .gold{color:#D5BA8A!important}
  .btn-p td,.btn-p{background:#C9A96E!important}
  .btn-p a{color:#0F1B2D!important}
  /* Blocs de la newsletter écrits en couleurs en ligne : on les rattrape par
     leur valeur (Apple Mail et iOS, les seuls à lire cette requête). */
  .card [style*="color:#0F1B2D"],.card [style*="color:#1A2433"]{color:#EDF2FA!important}
  .card [style*="color:#4E5968"],.card [style*="color:#66707E"]{color:#B4C0CF!important}
  .card [style*="background:#FBF8F2"],.card [style*="background:#FFFFFF"],.card [style*="background:#fff"],.card [style*="background:#FBF2E3"],.card [style*="background:#F5F7FF"],.card [style*="background:#EEF2FB"]{background:#1B2738!important}
  .btn-p a[style*="color"]{color:#0F1B2D!important}
}`;

/* Texte d'aperçu : ce que la messagerie affiche sous l'objet. Le remplissage
   invisible qui suit empêche Gmail d'y coller le début du corps de l'e-mail. */
function preheaderHtml(t) {
  return `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${EC.cream}">${t}${'&#8199;&#65279;&#847; '.repeat(70)}</div>`;
}

function emailMasthead(label) {
  return `
        <tr><td class="mast px" style="background:${EC.paper};padding:24px 36px 18px;border-bottom:1px solid ${EC.line}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="vertical-align:middle"><a href="https://koreanstories.fr" style="text-decoration:none"><span class="logo-k" style="font-family:${EFONT};font-size:20px;font-weight:800;color:${EC.navy};letter-spacing:-.01em">Korean </span><span class="gold" style="font-family:${ESERIF};font-size:22px;font-style:italic;font-weight:700;color:${EC.gold}">Stories</span></a></td>
            ${label ? `<td align="right" class="t2" style="vertical-align:middle;font-family:${EFONT};font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:${EC.faint}">${label}</td>` : ''}
          </tr></table>
        </td></tr>`;
}

/* Enveloppe commune. `reason` : la phrase qui explique pourquoi on reçoit
   l'e-mail (obligatoire en pratique pour la délivrabilité et la confiance). */
function emailShell({ title = '', preheader = '', label = '', inner = '', unsubUrl = null, reason = '' }) {
  return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${title}</title><style>${EMAIL_CSS}</style></head>
<body class="bg" style="margin:0;padding:0;background:${EC.cream}">
  ${preheaderHtml(preheader)}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" style="background:${EC.cream}">
    <tr><td align="center" style="padding:28px 12px 36px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:600px;background:${EC.paper};border:1px solid ${EC.line};border-radius:18px;overflow:hidden;font-family:${EFONT}">
        ${emailMasthead(label)}
        ${inner}
        ${emailFooter(unsubUrl, reason)}
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// ── Briques ──────────────────────────────────────────────────────────────────
/* Ouverture d'un e-mail transactionnel : un mot coréen en petit (le fil rouge
   de la marque), un titre en serif, une phrase qui dit l'essentiel. */
function eOpen({ kr = '', krFr = '', title = '', lead = '' }) {
  return `
        <tr><td class="px" style="padding:36px 36px 6px">
          ${kr ? `<p style="margin:0 0 14px;font-family:${EFONT};font-size:12px;letter-spacing:.06em;color:${EC.goldText}" class="gold"><span lang="ko" style="font-size:15px;letter-spacing:.12em">${kr}</span>${krFr ? `&nbsp;&nbsp;·&nbsp;&nbsp;<span style="text-transform:uppercase;letter-spacing:.14em;font-size:10.5px;font-weight:700">${krFr}</span>` : ''}</p>` : ''}
          <h1 class="h1 t" style="margin:0 0 14px;font-family:${ESERIF};font-size:30px;line-height:1.18;font-weight:700;color:${EC.navy}">${title}</h1>
          ${lead ? `<p class="t2" style="margin:0;font-size:16px;line-height:1.65;color:${EC.muted}">${lead}</p>` : ''}
        </td></tr>`;
}

function ePara(html, { size = 15, color = EC.text, top = 18 } = {}) {
  return `
        <tr><td class="px t" style="padding:${top}px 36px 0;font-size:${size}px;line-height:1.7;color:${color}">${html}</td></tr>`;
}

/* La clé : un « ticket » à bord pointillé, en chiffres à chasse fixe pour
   qu'on distingue un 0 d'un O, et sur une seule ligne (nowrap). */
function eKey(label, key, note = '') {
  return `
        <tr><td class="px" style="padding:26px 36px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1.5px dashed ${EC.goldL};border-radius:14px">
            <tr><td style="padding:18px 20px;text-align:center">
              <p class="gold" style="margin:0 0 8px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.goldText}">${label}</p>
              <p class="key t" style="margin:0;font-family:${EMONO};font-size:22px;font-weight:700;letter-spacing:2px;color:${EC.navy};white-space:nowrap">${key}</p>
              ${note ? `<p class="t2" style="margin:10px 0 0;font-size:12.5px;color:${EC.faint}">${note}</p>` : ''}
            </td></tr>
          </table>
        </td></tr>`;
}

/* Bouton « blindé » : le lien remplit toute la cellule, donc toute la zone
   est cliquable, même dans Outlook. */
function eButton(label, url, { top = 26, align = 'center' } = {}) {
  return `
        <tr><td class="px" align="${align}" style="padding:${top}px 36px 0">
          <table role="presentation" cellpadding="0" cellspacing="0" class="btn btn-p" style="background:${EC.navy};border-radius:12px">
            <tr><td style="border-radius:12px;background:${EC.navy}" class="btn-p">
              <a href="${url}" style="display:inline-block;padding:15px 30px;font-family:${EFONT};font-size:15.5px;font-weight:700;color:#FFFFFF;text-decoration:none;text-align:center">${label}</a>
            </td></tr>
          </table>
        </td></tr>`;
}

function eLinkLine(html, top = 14) {
  return `
        <tr><td class="px t2" align="center" style="padding:${top}px 36px 0;font-size:13.5px;line-height:1.6;color:${EC.muted}">${html}</td></tr>`;
}

/* Étapes numérotées : pastilles rondes plutôt qu'une liste <ol>, dont le
   rendu varie d'une messagerie à l'autre. */
function eSteps(title, steps) {
  const rows = steps.map((s, i) => `
              <tr>
                <td valign="top" width="38" style="width:38px;padding:0 0 12px">
                  <table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" style="width:26px;height:26px;border-radius:13px;background:${EC.navy};color:${EC.goldL};font-size:12.5px;font-weight:800;font-family:${EFONT}">${i + 1}</td></tr></table>
                </td>
                <td valign="top" class="t" style="padding:3px 0 12px;font-size:14.5px;line-height:1.6;color:${EC.text}">${s}</td>
              </tr>`).join('');
  return `
        <tr><td class="px" style="padding:30px 36px 0">
          <p class="t2" style="margin:0 0 14px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.faint}">${title}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}
          </table>
        </td></tr>`;
}

/* Récapitulatif façon reçu : libellé à gauche, valeur à droite. */
function eRows(title, rows) {
  const tr = rows.map(([k, v], i) => `
              <tr>
                <td class="t2 rule" style="padding:11px 0;font-size:13.5px;color:${EC.muted};${i ? `border-top:1px solid ${EC.line};` : ''}">${k}</td>
                <td class="t rule" align="right" style="padding:11px 0;font-size:13.5px;font-weight:700;color:${EC.text};${i ? `border-top:1px solid ${EC.line};` : ''}">${v}</td>
              </tr>`).join('');
  return `
        <tr><td class="px" style="padding:28px 36px 0">
          <p class="t2" style="margin:0 0 6px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.faint}">${title}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid ${EC.navy}" class="rule">${tr}
          </table>
        </td></tr>`;
}

/* Encadré secondaire (conseil, renvoi vers le site). */
function eAside({ kicker = '', title = '', text = '', cta = '', url = '' }) {
  return `
        <tr><td class="px" style="padding:28px 36px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1px solid ${EC.line};border-radius:14px">
            <tr><td style="padding:18px 20px 20px">
              ${kicker ? `<p class="gold" style="margin:0 0 6px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.goldText}">${kicker}</p>` : ''}
              ${title ? `<p class="t" style="margin:0 0 6px;font-size:16px;font-weight:700;color:${EC.navy};line-height:1.4">${title}</p>` : ''}
              ${text ? `<p class="t2" style="margin:0 ${cta ? '0 12px' : '0'};font-size:14px;line-height:1.6;color:${EC.muted}">${text}</p>` : ''}
              ${cta ? `<a href="${url}" class="gold" style="font-size:14px;font-weight:700;color:${EC.goldText};text-decoration:none">${cta} →</a>` : ''}
            </td></tr>
          </table>
        </td></tr>`;
}

function eHelp(vous = false) {
  return `
        <tr><td class="px t2" style="padding:30px 36px 0;font-size:14px;line-height:1.65;color:${EC.muted}">${vous
    ? 'Une question ? Répondez simplement à cet e-mail : une vraie personne vous lit et vous répond.'
    : 'Une question, un souci ? Réponds simplement à cet e-mail : une vraie personne te lit et te répond.'}</td></tr>`;
}

// ── Version texte ────────────────────────────────────────────────────────────
/* Chaque e-mail part aussi en texte brut. Les filtres anti-spam se méfient
   des e-mails « HTML seul », et certaines personnes lisent en texte. */
function emailText(html) {
  let s = String(html)
    .replace(/<head[\s\S]*?<\/head>/i, '')
    .replace(/<div style="display:none[\s\S]*?<\/div>/i, '')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, u, t) => {
      const txt = t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (!txt) return '';
      return u.startsWith('mailto:') ? txt : `${txt} (${u})`;
    })
    .replace(/<(br|\/p|\/h1|\/h2|\/h3|\/tr|\/li|\/div)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#8199;|&#65279;|&#847;|&zwnj;/g, '')
    .replace(/&rsquo;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&middot;/g, '·');
  return s.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ── Vivier d'articles de blog mis en avant dans les newsletters ──────────────
// Trois articles par numéro, choisis par rotation à partir de l'index du numéro :
// chaque envoi en met trois nouveaux en avant sans qu'on ait à les saisir un par un.
const NEWSLETTER_BLOG = [
  { url: 'blog-andong-village-hahoe.html', titre: 'Andong : le village de Hahoe, ses masques et son soju', desc: 'Le village UNESCO de Hahoe toujours habité, les masques 하회탈 du Trésor national 121, le soju distillé…' },
  { url: 'blog-chimaek-culture-poulet-frit.html', titre: '치맥 : comment la Corée a inventé le rituel poulet-bière', desc: 'Pas un plat traditionnel : né après-guerre, démocratisé par la crise de 1997, popularisé…' },
  { url: 'blog-nunchi-sens-social-coreen.html', titre: '눈치 : le sens social que les Coréens disent intraduisible', desc: '눈치가 빠르다, 눈치가 없다, 눈치를 보다 : le nunchi expliqué sans les clichés, étymologie, usages réels, et ses…' },
  { url: 'blog-discours-indirect-coreen.html', titre: '-다고, -냐고, -자고, -라고 : le discours indirect coréen', desc: '온대요, 오냬요, 오래요, 먹재요 : les formes contractées ne sont pas des raccourcis fautifs. Les 4 types, et ce…' },
  { url: 'blog-noraebang-karaoke-coreen.html', titre: '노래방 : à l\'intérieur du karaoké coréen, tambourine et 18번', desc: 'Né à Busan en 1991, le noraebang a perdu 25% de ses salles en 7 ans face au coin-노래방. Tarifs,…' },
  { url: 'blog-pyeonuijeom-convenience-store-coree.html', titre: '편의점 : comment le convenience store a conquis la Corée', desc: 'Plus de 55 000 편의점 pour 52 millions d\'habitants, la densité la plus forte au monde. Histoire de…' },
  { url: 'blog-mariage-coreen-moderne.html', titre: 'Le mariage coréen moderne : 웨딩홀, 폐백 et 축의금', desc: 'Cérémonie de 20 minutes en wedding hall, rituel du 폐백 en hanbok, enveloppe de 축의금 à l\'entrée :…' },
  { url: 'blog-connecteurs-grammaticaux-coreens.html', titre: '-아서 vs -니까 vs -는데 : le piège du « parce que » coréen', desc: 'Le français traduit les trois par « parce que », mais aucun n\'est interchangeable. La règle qui les…' },
  { url: 'blog-bunsik-street-food-coreenne.html', titre: '분식 : dans les coulisses de la street food coréenne', desc: '분식 veut dire « nourriture à base de farine », née d\'une campagne anti-pénurie de riz des années…' },
  { url: 'blog-fan-death-superstitions-coreennes.html', titre: 'Le « fan death » : pourquoi certains Coréens craignent le ventilateur la nuit', desc: '선풍기 사망설 : la croyance selon laquelle dormir avec un ventilateur allumé serait mortel. Son histoire,…' },
  { url: 'blog-jjimjilbang-coulisses-sauna-coreen.html', titre: 'Dans les coulisses du jjimjilbang : le vrai métier du 때밀이', desc: '때밀이, la moufle « serviette italienne » inventée à Busan, et ce qui distingue vraiment la zone nue de…' },
  { url: 'blog-onomatopees-coreennes.html', titre: '의성어·의태어 : les mots coréens que le français n\'a pas', desc: '반짝반짝, 두근두근, 살금살금... une classe entière de mots qui miment sons et états, et pourquoi ils envahissent…' },
  { url: 'blog-pcbang-culture-gaming-coree.html', titre: 'PC방 : à l\'intérieur des cybercafés qui ont forgé l\'e-sport coréen', desc: 'Nés dans la crise de 1997, boostés par StarCraft : leur nombre a chuté de 23 500 à moins de 7 000…' },
  { url: 'blog-classificateurs-numeriques-coreens.html', titre: 'Pourquoi on ne dit jamais juste « trois pommes » en coréen', desc: '개, 명, 마리, 권... les classificateurs numériques coréens expliqués simplement, avec l\'ordre des mots et…' },
  { url: 'blog-gyeongju-guide-voyage.html', titre: 'Gyeongju : l\'ancienne capitale de Silla, le « musée sans toit » de Corée', desc: 'Bulguksa, Seokguram, les tumulus royaux, l\'étang de Donggung Wolji illuminé la nuit : le guide de la…' },
  { url: 'blog-service-militaire-coree-armee.html', titre: 'Le service militaire en Corée (군대) : pourquoi même les stars s\'engagent', desc: '18 à 21 mois obligatoires pour tous les hommes coréens de 18 à 28 ans, la loi spéciale qui n\'a…' },
  { url: 'blog-konglish-mots-anglais-coreens.html', titre: 'Le konglish : ces mots anglais qui n\'existent qu\'en coréen', desc: '서비스, 원피스, 핸드폰, 화이팅... pourquoi tant de mots d\'apparence anglaise ont un sens totalement différent en…' },
  { url: 'blog-soju-hoesik-culture-coreenne.html', titre: 'Soju et hoesik : la culture de l\'alcool en entreprise coréenne', desc: 'Deux mains pour servir, jamais se resservir soi-même, le rituel du 2차 : la culture du soju et du…' },
  { url: 'blog-endroits-secrets-coree.html', titre: '6 endroits secrets et magnifiques en Corée, loin des foules', desc: 'Jeongdongjin, Anbandegi, Damyang, Suncheonman, Buseoksa, Somaemuldo : 6 lieux réels que les guides…' },
  { url: 'blog-recette-jjajangmyeon.html', titre: 'La vraie recette du jjajangmyeon maison', desc: 'La technique du chunjang frit qui fait toute la différence entre un jjajangmyeon amer et un…' },
  { url: 'blog-jeju-guide.html', titre: 'Jeju-do : l\'île à voir au moins une fois', desc: 'Le Hallasan, les haenyeo au patrimoine UNESCO et le dialecte unique de l\'île, le guide de la…' },
  { url: 'blog-hebergement-voyage-coree.html', titre: 'Où loger en Corée : hôtels, hanok, motels, et les bonnes applications', desc: 'Hôtel, guesthouse, hanok, motel ou jjimjilbang : les vraies options d\'hébergement, leurs prix, et…' },
  { url: 'blog-recette-bulgogi.html', titre: 'La vraie recette du bulgogi maison', desc: 'Le vrai ratio de la marinade, la bonne coupe de bœuf, et le piège du kiwi laissé trop longtemps qui…' },
  { url: 'blog-busan-guide.html', titre: 'Un week-end à Busan, la deuxième ville de Corée', desc: 'Haeundae, le marché Jagalchi et les restaurants de sashimi, le guide pour un week-end réussi loin…' },
  { url: 'blog-kbeauty-routine.html', titre: 'La routine K-Beauty en 10 étapes, décryptée', desc: 'D\'où vient cette obsession pour la peau, ce que contient vraiment la routine, et faut-il tout faire…' },
  { url: 'blog-erreurs-debutant-coreen.html', titre: '5 erreurs classiques de débutant en coréen', desc: '은/는 confondu avec 이/가, banmal mélangé au jondaenmal... les erreurs les plus fréquentes, et comment…' },
  { url: 'blog-recette-naengmyeon.html', titre: 'La vraie recette du naengmyeon maison', desc: 'Version bouillon (물냉면) et version sauce (비빔냉면), avec le bon temps de cuisson des nouilles.' },
  { url: 'blog-recette-chikin.html', titre: 'La vraie recette du chikin ultra-croustillant', desc: 'Pourquoi le frire deux fois, la bonne température d\'huile, et le geste oublié avant la seconde friture.' },
  { url: 'blog-recette-samgyetang.html', titre: 'La vraie recette du samgyetang maison', desc: 'Comment farcir et ficeler le poulet pour qu\'il garde sa forme, et quand ajouter le ginseng frais.' },
  { url: 'blog-recette-samgyeopsal.html', titre: 'La vraie recette du samgyeopsal grillé', desc: 'La bonne température de poêle, pourquoi ne jamais mariner la viande, et comment la déguster en ssam.' }
];

// ── Pied de page commun à tous les e-mails ────────────────────────────────────
// Réseaux + mentions + raison de l'envoi + désinscription. Le même bloc partout :
// un e-mail transactionnel doit être aussi en règle qu'une newsletter.
function emailFooter(unsubUrl = null, reason = '') {
  const l = (url, txt) => `<a href="${url}" class="t2" style="color:${EC.faint};text-decoration:underline">${txt}</a>`;
  const r = (url, txt) => `<a href="${url}" class="t" style="display:inline-block;margin:0 9px;color:${EC.navy};font-size:12.5px;font-weight:700;text-decoration:none">${txt}</a>`;
  const pourquoi = reason || (unsubUrl ? 'Tu reçois cet e-mail parce que tu t\'es inscrit·e à la newsletter Korean Stories.' : '');
  return `
        <tr><td class="px" style="padding:36px 36px 0"><div class="rule" style="border-top:1px solid ${EC.line};font-size:0;line-height:0">&nbsp;</div></td></tr>
        <tr><td class="px" align="center" style="padding:22px 36px 0">
          <p style="margin:0 0 12px"><span class="logo-k" style="font-family:${EFONT};font-size:14px;font-weight:800;color:${EC.navy}">Korean </span><span class="gold" style="font-family:${ESERIF};font-size:15px;font-style:italic;font-weight:700;color:${EC.gold}">Stories</span><br/><span class="t2" style="font-size:12px;color:${EC.faint}">Apprendre le coréen à travers de vraies histoires</span></p>
          ${r('https://www.instagram.com/koreanstories.fr/', 'Instagram')}${r('https://www.tiktok.com/@koreanstories.fr', 'TikTok')}${r('https://discord.gg/jSQy3xW4CH', 'Discord')}
        </td></tr>
        <tr><td class="px" align="center" style="padding:16px 36px 30px">
          <p class="t2" style="margin:0;font-size:11.5px;color:${EC.faint};line-height:2">
            ${l('https://koreanstories.fr', 'koreanstories.fr')} &nbsp;·&nbsp; ${l('https://koreanstories.fr/mentions-legales.html', 'Mentions légales')} &nbsp;·&nbsp; ${l('https://koreanstories.fr/confidentialite.html', 'Confidentialité')} &nbsp;·&nbsp; ${l('https://koreanstories.fr/cgv.html', 'CGV')}
          </p>
          ${pourquoi ? `<p class="t2" style="margin:12px 0 0;font-size:11.5px;color:${EC.faint};line-height:1.7">${pourquoi}${unsubUrl ? `<br/>${l(unsubUrl, 'Se désabonner en un clic')}, c'est immédiat et sans question.` : ''}</p>` : ''}
        </td></tr>`;
}

// ── Mots croisés coréens ──────────────────────────────────────────────────────
// Grilles ÉCRITES À LA MAIN puis validées case par case à partir du vocabulaire
// A1 de flash1.html : aucun coréen inventé. Volontairement pas de générateur au
// moment de l'envoi — une grille fausse partirait à tous les abonnés d'un coup,
// sans que personne ne la voie passer.
const MOTS_CROISES = [
  { titre: 'Famille, lieux & métiers', rows: 2, cols: 6, mots: [
    { kr: '여동생', r: 0, c: 1, d: 'H', fr: 'petite sœur' },
    { kr: '여기',  r: 0, c: 1, d: 'V', fr: 'ici' },
    { kr: '저기',  r: 1, c: 0, d: 'H', fr: 'là-bas' },
    { kr: '생선',  r: 0, c: 3, d: 'V', fr: 'poisson' },
    { kr: '선생님', r: 1, c: 3, d: 'H', fr: 'professeur' } ] },
  { titre: 'Les verbes du quotidien', rows: 4, cols: 5, mots: [
    { kr: '주세요', r: 3, c: 0, d: 'H', fr: 's’il vous plaît / donnez-moi' },
    { kr: '있어요', r: 1, c: 2, d: 'V', fr: 'il y a / j’ai' },
    { kr: '있다',  r: 1, c: 2, d: 'H', fr: 'être / avoir (forme du dictionnaire)' },
    { kr: '오빠',  r: 0, c: 3, d: 'H', fr: 'grand frère (quand on est une fille)' },
    { kr: '오다',  r: 0, c: 3, d: 'V', fr: 'venir' } ] },
  { titre: 'Savoir, dormir, famille', rows: 4, cols: 5, mots: [
    { kr: '알아요', r: 2, c: 1, d: 'H', fr: 'je sais / je comprends' },
    { kr: '아니요', r: 0, c: 3, d: 'V', fr: 'non' },
    { kr: '아빠',  r: 0, c: 3, d: 'H', fr: 'papa' },
    { kr: '알다',  r: 2, c: 1, d: 'V', fr: 'savoir (forme du dictionnaire)' },
    { kr: '자다',  r: 3, c: 0, d: 'H', fr: 'dormir' } ] },
  /* Grilles 4 a 6 (2026-08-12). Construites par recherche automatique sur le
     vocabulaire REELLEMENT enseigne (intersection audio/manifest.json x
     ks-krdict.json), puis validees case par case : chaque mot croise au moins
     un autre, et aucune suite de syllabes involontaire ne se forme. */
  { titre: 'Mois & moments', rows: 4, cols: 3, mots: [
    { kr: '오십',   r: 0, c: 0, d: 'H', fr: 'cinquante' },
    { kr: '십일월', r: 0, c: 1, d: 'V', fr: 'novembre' },
    { kr: '일월',   r: 1, c: 1, d: 'H', fr: 'janvier' },
    { kr: '오월',   r: 2, c: 0, d: 'H', fr: 'mai' },
    { kr: '오후',   r: 2, c: 0, d: 'V', fr: 'l’après-midi' } ] },
  { titre: 'On s’invite', rows: 4, cols: 3, mots: [
    { kr: '횟집',   r: 0, c: 1, d: 'H', fr: 'restaurant de poisson cru' },
    { kr: '집들이', r: 0, c: 2, d: 'V', fr: 'pendaison de crémaillère' },
    { kr: '나이',   r: 2, c: 1, d: 'H', fr: 'l’âge' },
    { kr: '나물',   r: 2, c: 1, d: 'V', fr: 'légumes assaisonnés (banchan)' },
    { kr: '스물',   r: 3, c: 0, d: 'H', fr: 'vingt' } ] },
  { titre: 'Jeju, octobre et un panier-repas', rows: 4, cols: 4, mots: [
    { kr: '이제',   r: 0, c: 0, d: 'V', fr: 'maintenant' },
    { kr: '제주도', r: 1, c: 0, d: 'H', fr: 'l’île de Jeju' },
    { kr: '도시락', r: 1, c: 2, d: 'V', fr: 'le panier-repas' },
    { kr: '시월',   r: 2, c: 2, d: 'H', fr: 'octobre' },
    { kr: '연락',   r: 3, c: 1, d: 'H', fr: 'prendre contact' } ] },

  /* ── 12 grilles ajoutées le 27/08/2026 ─────────────────────────────────────
     Bâties par un générateur à partir du seul vocabulaire déjà enseigné :
     noyau curé de ks-dictionary.js ∩ mots narrés dans audio/manifest.json.
     Aucun mot n'a été saisi à la main, définitions comprises. Sans le filtre
     « narré sur le site », le noyau remontait « molécule » et « télescope ».
     Le cycle passe de 6 à 18 semaines. */
  { titre: 'Parler, manger, recommencer', rows: 2, cols: 4, mots: [
    { kr: '말하다', r: 0, c: 0, d: 'H', fr: 'parler' },
    { kr: '하늘', r: 0, c: 1, d: 'V', fr: 'ciel' },
    { kr: '다음', r: 0, c: 2, d: 'V', fr: 'suivant / après' },
    { kr: '음식', r: 1, c: 2, d: 'H', fr: 'nourriture / plat' },
    { kr: '회식', r: 0, c: 3, d: 'V', fr: 'dîner d’entreprise' } ] },
  { titre: 'Demain, dimanche, et du travail', rows: 3, cols: 4, mots: [
    { kr: '내일', r: 0, c: 0, d: 'H', fr: 'demain' },
    { kr: '내리다', r: 0, c: 0, d: 'V', fr: 'descendre / tomber' },
    { kr: '일요일', r: 0, c: 1, d: 'V', fr: 'dimanche' },
    { kr: '요리', r: 1, c: 1, d: 'H', fr: 'cuisine / plat' },
    { kr: '일하다', r: 2, c: 1, d: 'H', fr: 'travailler' } ] },
  { titre: 'Une chaise, un médecin, un bruit', rows: 2, cols: 3, mots: [
    { kr: '의자', r: 0, c: 0, d: 'H', fr: 'chaise' },
    { kr: '의사', r: 0, c: 0, d: 'V', fr: 'médecin' },
    { kr: '자유', r: 0, c: 1, d: 'V', fr: 'liberté' },
    { kr: '유리', r: 1, c: 1, d: 'H', fr: 'verre' },
    { kr: '소리', r: 0, c: 2, d: 'V', fr: 'son / bruit' } ] },
  { titre: 'Les mots qui relient les phrases', rows: 3, cols: 3, mots: [
    { kr: '또한', r: 0, c: 0, d: 'H', fr: 'de plus / aussi' },
    { kr: '한국어', r: 0, c: 1, d: 'V', fr: 'coréen' },
    { kr: '어떤', r: 2, c: 1, d: 'H', fr: 'quel, quel genre de' },
    { kr: '결국', r: 1, c: 0, d: 'H', fr: 'finalement, au bout du compte' },
    { kr: '결과', r: 1, c: 0, d: 'V', fr: 'résultat' } ] },
  { titre: 'Aujourd’hui, ces jours-ci, mardi', rows: 3, cols: 4, mots: [
    { kr: '화요일', r: 0, c: 0, d: 'H', fr: 'mardi' },
    { kr: '일하다', r: 0, c: 2, d: 'V', fr: 'travailler' },
    { kr: '요즘', r: 0, c: 1, d: 'V', fr: 'ces jours-ci' },
    { kr: '하늘', r: 1, c: 2, d: 'H', fr: 'ciel' },
    { kr: '오늘', r: 0, c: 3, d: 'V', fr: 'aujourd’hui' } ] },
  { titre: 'Le temps, le marché, encore une fois', rows: 2, cols: 4, mots: [
    { kr: '계시다', r: 0, c: 0, d: 'H', fr: 'être / rester' },
    { kr: '계약', r: 0, c: 0, d: 'V', fr: 'contrat' },
    { kr: '시간', r: 0, c: 1, d: 'V', fr: 'temps / heure' },
    { kr: '다시', r: 0, c: 2, d: 'V', fr: 'encore une fois, à nouveau' },
    { kr: '시장', r: 1, c: 2, d: 'H', fr: 'marché / maire' } ] },
  { titre: 'À droite, à gauche, et un concombre', rows: 3, cols: 3, mots: [
    { kr: '먹다', r: 0, c: 0, d: 'H', fr: 'manger' },
    { kr: '다른', r: 0, c: 1, d: 'V', fr: 'autre, différent' },
    { kr: '오른쪽', r: 1, c: 0, d: 'H', fr: 'droite' },
    { kr: '왼쪽', r: 0, c: 2, d: 'V', fr: 'gauche' },
    { kr: '오이', r: 1, c: 0, d: 'V', fr: 'concombre' } ] },
  { titre: 'Le corps, et ce qui est proche', rows: 3, cols: 3, mots: [
    { kr: '게다가', r: 0, c: 0, d: 'H', fr: 'de plus, en outre' },
    { kr: '다리', r: 0, c: 1, d: 'V', fr: 'pont / jambe' },
    { kr: '가깝다', r: 0, c: 2, d: 'V', fr: 'être proche' },
    { kr: '말하다', r: 2, c: 0, d: 'H', fr: 'parler' },
    { kr: '허리', r: 1, c: 0, d: 'H', fr: 'taille / reins' } ] },
  { titre: 'Séoul, deux nouilles et un frigo', rows: 4, cols: 3, mots: [
    { kr: '따라서', r: 0, c: 0, d: 'H', fr: 'par conséquent, donc' },
    { kr: '서울', r: 0, c: 2, d: 'V', fr: 'Séoul' },
    { kr: '라면', r: 0, c: 1, d: 'V', fr: 'ramyeon' },
    { kr: '냉면', r: 1, c: 0, d: 'H', fr: 'naengmyeon' },
    { kr: '냉장고', r: 1, c: 0, d: 'V', fr: 'réfrigérateur' } ] },
  { titre: 'Beaucoup, loin, et une tante', rows: 2, cols: 4, mots: [
    { kr: '많이', r: 0, c: 0, d: 'H', fr: 'beaucoup' },
    { kr: '이모', r: 0, c: 1, d: 'V', fr: 'tante' },
    { kr: '많다', r: 0, c: 0, d: 'V', fr: 'être nombreux / beaucoup' },
    { kr: '모르다', r: 1, c: 1, d: 'H', fr: 'ne pas savoir' },
    { kr: '멀다', r: 0, c: 3, d: 'V', fr: 'être loin' } ] },
  { titre: 'Quatre jours et une tomate', rows: 5, cols: 4, mots: [
    { kr: '월요일', r: 0, c: 0, d: 'H', fr: 'lundi' },
    { kr: '일요일', r: 0, c: 2, d: 'V', fr: 'dimanche' },
    { kr: '토요일', r: 2, c: 0, d: 'H', fr: 'samedi' },
    { kr: '수요일', r: 1, c: 1, d: 'H', fr: 'mercredi' },
    { kr: '토마토', r: 2, c: 0, d: 'V', fr: 'tomate' } ] },
  { titre: 'Bleu, jaune, et un appartement', rows: 3, cols: 4, mots: [
    { kr: '알아', r: 0, c: 0, d: 'H', fr: 'je sais' },
    { kr: '아파트', r: 0, c: 1, d: 'V', fr: 'appartement' },
    { kr: '파란색', r: 1, c: 1, d: 'H', fr: 'bleu' },
    { kr: '색깔', r: 1, c: 3, d: 'V', fr: 'couleur' },
    { kr: '노란색', r: 0, c: 2, d: 'V', fr: 'jaune' } ] }
];

/* Decalage de grille par theme. Sans lui, les trois editions d'une meme
   semaine tomberaient sur la MEME grille : chaque theme a bien son compteur
   dans KV, mais les trois ont demarre ensemble et avancent au meme rythme.
   Avec 6 grilles et ces decalages, la semaine offre toujours 3 grilles
   differentes, et un theme ne revoit la sienne qu'au bout de 6 semaines. */
/* Une grille par envoi, dans l'ordre, pilotée par le compteur hebdomadaire
   global. Un décalage par thème existait du temps des trois envois par semaine ;
   avec un seul envoi il faisait revenir la même grille deux semaines sur trois. */
function motsCroisesBlock(idx) {
  const L = MOTS_CROISES.length;
  const pos = ((idx % L) + L) % L;
  const g = MOTS_CROISES[pos];
  const occ = {}, nums = {}; let n = 0;
  const defs = { H: [], V: [] };
  g.mots.forEach(m => {
    for (let i = 0; i < m.kr.length; i++) {
      const rr = m.d === 'H' ? m.r : m.r + i, cc = m.d === 'H' ? m.c + i : m.c;
      occ[rr + ',' + cc] = true;
    }
  });
  /* Numerotation dans l'ordre de lecture (gauche a droite, haut en bas), comme
     dans une vraie grille — et non dans l'ordre ou les mots sont declares. */
  const departs = {};
  g.mots.forEach(m => { departs[m.r + ',' + m.c] = true; });
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      if (departs[r + ',' + c]) nums[r + ',' + c] = ++n;
    }
  }
  g.mots.forEach(m => defs[m.d].push({ n: nums[m.r + ',' + m.c], fr: m.fr, len: m.kr.length }));
  defs.H.sort((a, b) => a.n - b.n); defs.V.sort((a, b) => a.n - b.n);

  let rows = '';
  for (let r = 0; r < g.rows; r++) {
    let tds = '';
    for (let c = 0; c < g.cols; c++) {
      const k = r + ',' + c;
      tds += occ[k]
        ? `<td width="36" height="36" style="width:36px;height:36px;border:1px solid #0F1B2D;background:#FFFFFF;vertical-align:top;padding:2px 0 0 3px;font-size:9px;line-height:1;color:#B8924E;font-weight:800">${nums[k] || '&nbsp;'}</td>`
        : `<td width="36" height="36" style="width:36px;height:36px;border:0;background:transparent;font-size:0;line-height:0">&nbsp;</td>`;
    }
    rows += `<tr>${tds}</tr>`;
  }
  const liste = (arr, titre) => arr.length
    ? `<p style="margin:0 0 5px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#0F1B2D">${titre}</p>` +
      arr.map(d => `<p style="margin:0 0 4px;font-size:13px;line-height:1.5;color:#4E5968"><strong style="color:#0F1B2D">${d.n}.</strong> ${d.fr} <span style="color:#66707E">· ${d.len} syllabes</span></p>`).join('')
    : '';
  /* La solution ne paraît PAS dans le même numéro : elle arrive dans le
     suivant. C'est ce qui donne une raison d'attendre le prochain e-mail —
     et ça empêche l'œil de la lire avant d'avoir cherché.
     Le numéro précédent de CE thème est idx-1 (chaque thème a son propre
     compteur dans KV), donc sa grille est MOTS_CROISES[(idx-1) % longueur]. */
  const precedente = idx > 0 ? MOTS_CROISES[((pos - 1) % L + L) % L] : null;
  const rappelSolution = precedente ? `
        <tr><td style="padding:12px 32px 0">
          <p style="margin:0;font-size:12px;line-height:1.7;color:#66707E">
            <strong style="color:#4E5968">Solution du numéro précédent</strong> · ${precedente.titre} :
            ${ordreDeLecture(precedente).map(m => `<strong style="color:#4E5968">${m.kr}</strong> <span style="color:#66707E">${m.fr}</span>`).join(' &nbsp;· &nbsp;')}
          </p>
        </td></tr>` : '';

  return `
        <tr><td style="padding:26px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td style="background:#FBF2E3;border:1px solid #E0CBA0;border-radius:14px;padding:22px 22px 18px">
              <p style="margin:0 0 3px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#8B6B3D;font-weight:800">Le jeu du numéro</p>
              <p style="margin:0 0 16px;font-size:18px;font-weight:800;color:#0F1B2D">Mots croisés, ${g.titre}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px">${rows}</table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="50%" valign="top" style="padding-right:10px">${liste(defs.H, 'Horizontalement')}</td>
                  <td width="50%" valign="top" style="padding-left:10px">${liste(defs.V, 'Verticalement')}</td>
                </tr>
              </table>
              <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#8B6B3D">La solution paraîtra dans le prochain numéro, à toi de chercher d’ici là.</p>
            </td></tr>
          </table>
        </td></tr>${rappelSolution}`;
}

/* Mots d'une grille, dans l'ordre de lecture (haut-gauche vers bas-droite) —
   le même ordre que la numérotation affichée dans la grille. */
function ordreDeLecture(g) {
  return g.mots.slice().sort((a, b) => (a.r - b.r) || (a.c - b.c));
}

// ── Trois articles de blog ────────────────────────────────────────────────────
// Pas d'images : celles du blog sont hébergées sur Wikimedia, qui bloque au bout
// de quelques requêtes — un e-mail parti à toute la liste ferait bien plus que
// quelques requêtes. Cartes texte : robustes, légères, et lisibles partout.
function blogTrioBlock(idx) {
  const trio = [];
  for (let i = 0; i < 3; i++) trio.push(NEWSLETTER_BLOG[(idx * 3 + i) % NEWSLETTER_BLOG.length]);
  /* Sommaire numéroté plutôt que trois cartes encadrées : l'e-mail contient
     déjà quatre blocs à bordure (mot à retenir, mots croisés, inscription,
     Livret). Une liste légère à gros numéros dorés tranche avec eux et se
     parcourt plus vite qu'une pile de cadres identiques. */
  const lignes = trio.map((a, i) => `
              <tr>
                <td valign="top" width="46" style="width:46px;padding:14px 0 14px 0">
                  <span style="font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:700;color:#E0CBA0;line-height:1">${String(i + 1).padStart(2, '0')}</span>
                </td>
                <td valign="top" style="padding:14px 0 14px 0;border-bottom:1px solid #EDE6D8">
                  <a href="https://koreanstories.fr/${a.url}" style="text-decoration:none">
                    <span style="display:block;font-size:15.5px;font-weight:700;color:#0F1B2D;line-height:1.4">${a.titre}</span>
                    <span style="display:block;font-size:12.5px;color:#4E5968;line-height:1.55;margin-top:5px">${a.desc}</span>
                    <span style="display:block;font-size:12px;font-weight:700;color:#B8924E;margin-top:7px">Lire l’article →</span>
                  </a>
                </td>
              </tr>`).join('');
  return `
        <tr><td style="padding:30px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:14px;overflow:hidden;margin-bottom:18px">
            <tr><td><img src="https://koreanstories.fr/img/email/books.jpg" width="536" alt="" style="display:block;width:100%;max-width:536px;height:auto"/></td></tr>
          </table>
          <p style="margin:0 0 3px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#66707E;font-weight:800">À lire aussi sur le blog</p>
          <p style="margin:0 0 6px;font-size:18px;font-weight:800;color:#0F1B2D">Trois articles pour aller plus loin</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
            <tr><td colspan="2" style="border-top:1px solid #EDE6D8;font-size:0;line-height:0">&nbsp;</td></tr>
            ${lignes}
          </table>
        </td></tr>`;
}

// ── La minute langue ─────────────────────────────────────────────────────────
// Aucune chaîne coréenne inédite ici : on reprend le « mot à retenir » d'une
// AUTRE édition du fonds, illustré. Ces phrases ont déjà été écrites et
// relues ; les recombiner évite d'inventer du coréen semaine après semaine,
// ce qui est le meilleur moyen d'y glisser une faute.
const LANGUE_IMAGES = ['numbers', 'clock', 'colors', 'directions', 'food',
                       'places', 'travel', 'study', 'music', 'meeting',
                       'newspaper', 'exam', 'tips', 'certificate'];

function tousLesMots() {
  const out = [];
  for (const theme of Object.keys(NEWSLETTER_CONTENT)) {
    for (const ed of NEWSLETTER_CONTENT[theme]) {
      const m = ed.html.match(/<p style="font-size:13px;color:#4E5968">([\s\S]*?)<\/p>\s*$/);
      if (m) out.push({ texte: m[1].replace(/^Petit mot du jour\s*:\s*/i, ''), sujet: ed.title });
    }
  }
  return out;
}

function minuteLangueBlock(idx, motCourant) {
  const mots = tousLesMots().filter(m => m.texte !== motCourant);
  if (!mots.length) return '';
  // Pas de 1, pour la même raison que l'histoire de la semaine.
  const mot = mots[(idx + 2) % mots.length];
  const img = LANGUE_IMAGES[idx % LANGUE_IMAGES.length];
  return `
        <tr><td style="padding:30px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF8F2;border:1px solid #EDE6D8;border-radius:16px;overflow:hidden">
            <tr><td><img src="https://koreanstories.fr/img/email/${img}.jpg" width="536" alt="" style="display:block;width:100%;max-width:536px;height:auto"/></td></tr>
            <tr><td style="padding:20px 24px 22px">
              <p style="margin:0 0 6px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#B8924E;font-weight:800">La minute langue</p>
              <p style="margin:0 0 10px;font-size:15px;line-height:1.7;color:#0D1823">${mot.texte}</p>
              <a href="https://koreanstories.fr/dictionnaire.html" style="font-size:13px;font-weight:700;color:#B8924E;text-decoration:none">Chercher un mot dans le dictionnaire →</a>
            </td></tr>
          </table>
        </td></tr>`;
}

// ── L'histoire de la semaine ─────────────────────────────────────────────────
// Titres et couvertures réels, relevés dans les pages du site — rien d'inventé.
const NEWSLETTER_HISTOIRES = [
  { n: 2,  titre: '시장에서 : Au marché',            sous: 'Marchander, compter, repartir avec trop de melons.' },
  { n: 4,  titre: '카페에서 : Au café',              sous: 'Commander sans paniquer quand la file avance.' },
  { n: 8,  titre: '노래방에서 : Au noraebang',        sous: 'Le karaoké coréen, tambourine comprise.' },
  { n: 13, titre: 'Un week-end à Hongdae',           sous: 'Le quartier étudiant de Séoul, un samedi soir.' },
  { n: 14, titre: "À l'aéroport d'Incheon",          sous: 'Les premières phrases qu\'on prononce en arrivant.' },
  { n: 27, titre: 'Chuseok en famille',              sous: 'La plus grande fête coréenne, vue de l\'intérieur.' },
  { n: 28, titre: 'Emma et le jimjilbang',           sous: 'Premier sauna coréen, premières maladresses.' },
  { n: 29, titre: 'Une journée à Gyeongbokgung',     sous: 'Le grand palais de Séoul, en hanbok.' },
  { n: 32, titre: 'Au café avec Mina',               sous: 'Une conversation ordinaire, et tout ce qu\'elle contient.' },
  { n: 35, titre: 'Le kimbap de Joon',               sous: 'Une recette de famille et le vocabulaire qui va avec.' },
  { n: 38, titre: 'Soirée au bord du Han',           sous: 'Poulet frit, canettes et couchers de soleil.' },
  { n: 39, titre: 'Le kimchi de grand-mère',         sous: 'Le gimjang, ce grand rituel d\'automne.' }
];

function histoireSemaineBlock(idx, imageHero = null) {
  /* Un pas de 1 : le compteur avance à chaque envoi, les 12 histoires défilent
     donc toutes. Un pas de 3 (hérité des trois envois hebdomadaires) ne visitait
     que 4 histoires sur 12, puisque 3 divise 12.
     `imageHero` : la couverture d'une histoire sert parfois d'image d'en-tête à
     l'édition. Sans ce garde-fou, la même illustration apparaît deux fois dans
     le même e-mail — on décale alors d'une histoire. */
  const L = NEWSLETTER_HISTOIRES.length;
  let pos = (idx + 1) % L;
  const img = n => `https://koreanstories.fr/img/email/nb/histoire${n}.jpg`;
  if (imageHero && img(NEWSLETTER_HISTOIRES[pos].n) === imageHero) pos = (pos + 1) % L;
  const h = NEWSLETTER_HISTOIRES[pos];
  return `
        <tr><td style="padding:30px 32px 0">
          <p style="margin:0 0 3px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#66707E;font-weight:800">L'histoire de la semaine</p>
          <p style="margin:0 0 12px;font-size:18px;font-weight:800;color:#0F1B2D">Lis du vrai coréen, à ton niveau</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF;border:1.5px solid #EDE6D8;border-radius:16px;overflow:hidden">
            <tr><td><img src="https://koreanstories.fr/img/email/nb/histoire${h.n}.jpg" width="536" alt="${h.titre}" style="display:block;width:100%;max-width:536px;height:auto"/></td></tr>
            <tr><td style="padding:18px 22px 22px">
              <p style="margin:0 0 5px;font-size:17px;font-weight:800;color:#0F1B2D;line-height:1.35">${h.titre}</p>
              <p style="margin:0 0 15px;font-size:13.5px;color:#4E5968;line-height:1.6">${h.sous}</p>
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr><td style="background:#0F1B2D;border-radius:999px">
                  <a href="https://koreanstories.fr/histoire${h.n}.html" style="display:inline-block;padding:12px 26px;font-size:13.5px;font-weight:800;color:#FFFFFF;text-decoration:none">Lire l'histoire →</a>
                </td></tr>
              </table>
            </td></tr>
          </table>
        </td></tr>`;
}

// ── Bloc « rejoindre Korean Stories » ─────────────────────────────────────────
function rejoindreBlock() {
  return `
        <tr><td style="padding:28px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0F1B2D;border-radius:16px;overflow:hidden">
            <tr><td><img src="https://koreanstories.fr/img/email/nb/rejoindre.jpg" width="536" alt="Une case de la BD Korean Stories" style="display:block;width:100%;max-width:536px;height:auto;border:0"/></td></tr>
            <tr><td style="padding:22px 24px 24px;text-align:center">
              <p style="margin:0 0 8px;font-size:19px;font-weight:800;color:#FFFFFF;line-height:1.35">Le parcours complet est gratuit,<br/>du tout premier mot au niveau B2</p>
              <p style="margin:0 0 18px;font-size:13.5px;color:#C9D2DE;line-height:1.6">250 activités, 42 histoires illustrées, un dictionnaire de 45 000 mots. Sans publicité, et sans carte bancaire.</p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto">
                <tr><td style="background:#C9A96E;border-radius:999px">
                  <a href="https://koreanstories.fr/signup.html" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:800;color:#0F1B2D;text-decoration:none">Créer mon compte gratuit</a>
                </td></tr>
              </table>
            </td></tr>
          </table>
        </td></tr>`;
}

// ── Bloc Livret A1 ────────────────────────────────────────────────────────────
function livretBlock() {
  return `
        <tr><td style="padding:16px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF;border:1.5px solid #E0CBA0;border-radius:16px;overflow:hidden">
            <tr>
              <td width="170" valign="middle" style="padding:0"><img src="https://koreanstories.fr/img/email/livret.jpg" width="170" alt="Le Livret A1 tenu à deux mains" style="display:block;width:170px;height:auto;border:0"/></td>
              <td valign="middle" style="padding:18px 20px">
                <p style="margin:0 0 4px;font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#8B6B3D;font-weight:800">Loin des écrans</p>
                <p style="margin:0 0 6px;font-size:17px;font-weight:800;color:#0F1B2D;line-height:1.3">Le Livret A1, 280 pages</p>
                <p style="margin:0 0 14px;font-size:13px;color:#4E5968;line-height:1.55">Tout le niveau A1 à imprimer : les leçons, les exercices à remplir au crayon, et tous les corrigés. <strong>5 €</strong> une fois, ou compris dans le Premium.</p>
                <a href="https://koreanstories.fr/livret-a1.html" style="display:inline-block;background:#0F1B2D;color:#FFFFFF;font-size:13px;font-weight:700;padding:10px 20px;border-radius:999px;text-decoration:none">Voir l’intérieur →</a>
              </td>
            </tr>
          </table>
        </td></tr>`;
}

// ══════════════════════════════════════════════════════════════════════════
// OFFRE DE DÉCEMBRE 2026 (décision de Stella, 2026-12-03)
// L'accès à vie passe de 79 € à 59 € jusqu'au 31 décembre. En 2027, il
// disparaît : le Premium sera à 7 €/mois ou 99 €/an. Le « au lieu de 79 € »
// est licite parce que 79 € est le prix réellement pratiqué depuis des mois
// (le prix de référence d'une réduction doit être un prix pratiqué, jamais
// une « valeur » estimée). Tout s'éteint seul le 1er janvier.
// ══════════════════════════════════════════════════════════════════════════
const PROMO_DECEMBRE = { fin: '2026-12-31', prix: 59, avant: 79, url: 'https://koreanstories.fr/premium.html#offre-vie' };
/* Interrupteur : reste à false tant que le lien de paiement à 59 € n'existe
   pas sur premium.html. Sinon la newsletter annoncerait 59 € et la page
   afficherait encore 79 €. */
const PROMO_PRETE = true;
function promoActive(jour) {
  const d = jour || new Date().toISOString().slice(0, 10);
  return PROMO_PRETE && d >= '2026-12-01' && d <= PROMO_DECEMBRE.fin;
}

const AMAZON_LIVRE = {
  titre: 'Le coréen au quotidien', kr: '일상 속 한국어',
  image: 'https://koreanstories.fr/img/email/coreen-au-quotidien.jpg',
  url: 'https://koreanstories.fr/boutique.html#amazon',
  prix: 'Kindle 6,99 € · broché 14,90 € · relié 24,90 €'
};

// Bloc de la newsletter pendant l'offre (remplace « rejoindre » / « livret »).
function promoDecembreBlock() {
  return `
        <tr><td class="px" style="padding:28px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0F1B2D;border-radius:16px;overflow:hidden">
            <tr><td style="padding:24px 24px 26px;text-align:center">
              <p style="margin:0 0 8px;font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#D5BA8A;font-weight:800">Jusqu'au 31 décembre</p>
              <p style="margin:0 0 6px;font-family:${ESERIF};font-size:24px;font-weight:700;color:#FFFFFF;line-height:1.25">L'accès à vie à ${PROMO_DECEMBRE.prix} €</p>
              <p style="margin:0 0 14px;font-size:14px;color:#C9D2DE;line-height:1.5">au lieu de <span style="text-decoration:line-through">${PROMO_DECEMBRE.avant} €</span>, payé une seule fois</p>
              <p style="margin:0 0 18px;font-size:13.5px;color:#C9D2DE;line-height:1.6">Vies illimitées, 30 fiches à imprimer, les livrets A1 et A2, le certificat : pour toujours. En 2027, l'accès à vie disparaît (7 €/mois ou 99 €/an).</p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto">
                <tr><td style="background:#C9A96E;border-radius:999px">
                  <a href="${PROMO_DECEMBRE.url}" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:800;color:#0F1B2D;text-decoration:none">Profiter de l'offre →</a>
                </td></tr>
              </table>
            </td></tr>
          </table>
        </td></tr>`;
}

// Bloc du livre Amazon (newsletter et e-mail spécial).
function amazonBlock() {
  return `
        <tr><td class="px" style="padding:16px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:#FBF8F2;border:1px solid #E6DFD1;border-radius:16px;overflow:hidden">
            <tr>
              <td width="130" valign="middle" style="padding:16px 0 16px 16px"><img src="${AMAZON_LIVRE.image}" width="114" alt="Couverture du livre Le coréen au quotidien" style="display:block;width:114px;height:auto;border:0;border-radius:4px"/></td>
              <td valign="middle" style="padding:16px 18px">
                <p class="gold" style="margin:0 0 4px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#7E6130;font-weight:800">Nouveau · sur Amazon</p>
                <p class="t" style="margin:0 0 4px;font-size:17px;font-weight:800;color:#0F1B2D;line-height:1.3">${AMAZON_LIVRE.titre}</p>
                <p class="t2" style="margin:0 0 10px;font-size:13px;color:#4E5968;line-height:1.55">140 histoires courtes de la Corée d'aujourd'hui, en coréen avec la traduction en face. Du débutant à l'avancé.</p>
                <p class="t2" style="margin:0 0 12px;font-size:12px;color:#4E5968">${AMAZON_LIVRE.prix}</p>
                <a href="${AMAZON_LIVRE.url}" style="display:inline-block;background:#0F1B2D;color:#FFFFFF;font-size:13px;font-weight:700;padding:10px 18px;border-radius:999px;text-decoration:none;white-space:nowrap">Voir le livre →</a>
              </td>
            </tr>
          </table>
        </td></tr>`;
}

// L'e-mail spécial, envoyé une seule fois aux inscrits de la newsletter.
/* Construit comme une affiche, pas comme un reçu : l'image de la BD, puis le
   prix en très grand sur fond nuit, un vrai mot de coréen à apprendre (on
   reste une école, même pour vendre), le comparatif maintenant / 2027, les
   avantages en tuiles, et un P.S. (la ligne la plus lue d'un e-mail).
   Tous les calculs annoncés sont vrais : 9 × 7 € = 63 € > 59 € ; 99 - 59 = 40. */
function promoDecembreEmail(contact, unsubUrl) {
  const prenom = contact && contact.first_name ? escHtml(contact.first_name) : '';
  const P = PROMO_DECEMBRE;
  const NUIT = '#0F1B2D', OR = '#C9A96E', ORC = '#E3CD9F';

  const affiche = `
        <tr><td style="padding:0;line-height:0"><img src="https://koreanstories.fr/img/email/nb/histoire1.jpg" width="600" alt="Une case de la BD Korean Stories : deux amis marchent dans une rue de Séoul en automne" style="display:block;width:100%;max-width:600px;height:auto;border:0"/></td></tr>
        <tr><td align="center" style="background:${NUIT};padding:34px 28px 36px;text-align:center">
          <p style="margin:0 0 4px;font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:${OR};font-weight:800">Offre de fin d'année</p>
          <p lang="ko" style="margin:0 0 18px;font-family:${ESERIF};font-size:15px;letter-spacing:.3em;color:#8C99AB">연말 선물</p>
          <p class="big" style="margin:0;font-family:${ESERIF};font-size:88px;line-height:1;font-weight:700;color:${ORC};letter-spacing:-.02em">${P.prix}&nbsp;€</p>
          <p style="margin:12px 0 0;font-size:15px;color:#C9D2DE;line-height:1.5">au lieu de <span style="text-decoration:line-through;color:#8C99AB">${P.avant}&nbsp;€</span> &nbsp;·&nbsp; <strong style="color:#FFFFFF">une seule fois, pour toujours</strong></p>
          <table role="presentation" cellpadding="0" cellspacing="0" class="btn" style="margin:26px auto 0">
            <tr><td align="center" style="background:${OR};border-radius:999px">
              <a href="${P.url}" style="display:inline-block;padding:16px 34px;font-family:${EFONT};font-size:16px;font-weight:800;color:${NUIT};text-decoration:none">Devenir membre à vie →</a>
            </td></tr>
          </table>
          <p style="margin:16px 0 0;font-size:12.5px;letter-spacing:.08em;color:#8C99AB">Jusqu'au 31 décembre, minuit</p>
        </td></tr>`;

  const lettre = `
        <tr><td class="px" style="padding:34px 40px 0">
          <p class="t" style="margin:0 0 14px;font-family:${ESERIF};font-size:22px;line-height:1.35;color:${EC.navy};font-weight:700">${prenom ? `${prenom}, ` : ''}c'est la dernière fois que l'accès à vie existe.</p>
          <p class="t2" style="margin:0 0 12px;font-size:15.5px;line-height:1.75;color:${EC.muted}">Le 1er janvier, Korean Stories passe à une formule simple : <strong class="t" style="color:${EC.text}">7&nbsp;€ par mois ou 99&nbsp;€ par an</strong>. L'accès à vie, lui, s'arrête.</p>
          <p class="t2" style="margin:0;font-size:15.5px;line-height:1.75;color:${EC.muted}">Avant ça, un dernier cadeau : tu le prends pour <strong class="t" style="color:${EC.text}">${P.prix}&nbsp;€</strong>, tu paies une fois, et tu n'y penses plus jamais.</p>
        </td></tr>`;

  const motDuJour = `
        <tr><td class="px" style="padding:30px 40px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1px solid ${EC.line};border-radius:16px">
            <tr>
              <td width="150" align="center" valign="middle" class="colw" style="width:150px;padding:22px 0 22px 18px">
                <p lang="ko" class="t" style="margin:0;font-family:${ESERIF};font-size:40px;line-height:1.1;font-weight:700;color:${EC.navy};white-space:nowrap">평생</p>
                <p class="t2" style="margin:6px 0 0;font-size:12px;letter-spacing:.06em;color:${EC.faint}">pyong-sèng</p>
              </td>
              <td valign="middle" class="colt" style="padding:20px 22px">
                <p class="gold" style="margin:0 0 6px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.goldText}">Le mot de l'offre</p>
                <p class="t" style="margin:0 0 8px;font-size:15px;line-height:1.6;color:${EC.text}"><span lang="ko" style="font-weight:700">평생 회원</span>, c'est un <strong>membre à vie</strong>. <span lang="ko">평생</span> veut dire « toute la vie ».</p>
                <p class="t2" style="margin:0;font-size:13.5px;line-height:1.6;color:${EC.muted}">Astuce : tu retrouves <span lang="ko" style="font-weight:700">생</span> (la vie, la naissance) dans <span lang="ko" style="font-weight:700">생일</span>, l'anniversaire, littéralement « le jour de la naissance ».</p>
              </td>
            </tr>
          </table>
        </td></tr>`;

  const carte = (haut, titre, prix, bas, actif) => `
              <td class="col" width="50%" valign="top" style="width:50%;padding:0 ${actif ? '6px 0 0' : '0 0 6px'}">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${actif ? `background:${NUIT};border:2px solid ${OR}` : `background:#FBF8F2;border:1px solid ${EC.line}`};border-radius:16px">
                  <tr><td style="padding:18px 18px 20px">
                    <p style="margin:0 0 6px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${actif ? OR : EC.faint}">${haut}</p>
                    <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:${actif ? '#FFFFFF' : EC.muted}">${titre}</p>
                    <p style="margin:0 0 8px;font-family:${ESERIF};font-size:30px;line-height:1.15;font-weight:700;color:${actif ? ORC : EC.faint}">${prix}</p>
                    <p style="margin:0;font-size:13px;line-height:1.5;color:${actif ? '#C9D2DE' : EC.faint}">${bas}</p>
                  </td></tr>
                </table>
              </td>`;
  const comparatif = `
        <tr><td class="px" style="padding:30px 40px 0">
          <p class="t2" style="margin:0 0 12px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.faint}">Maintenant ou en 2027</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            ${carte('Jusqu\'au 31 décembre', 'Accès à vie', `${P.prix}&nbsp;€`, 'Une seule fois. Tout, pour toujours.', true)}
            ${carte('Dès le 1er janvier', 'Abonnement', '99&nbsp;€/an', 'ou 7 €/mois. L\'accès à vie n\'existe plus.', false)}
          </tr></table>
          <p class="t2" style="margin:14px 0 0;font-size:14px;line-height:1.6;color:${EC.muted};text-align:center">${P.prix}&nbsp;€, c'est <strong class="t" style="color:${EC.text}">moins que 9 mois d'abonnement</strong> en 2027, et 40&nbsp;€ de moins qu'une seule année.</p>
        </td></tr>`;

  const tuile = (chiffre, texte) => `
                <td width="50%" valign="top" style="width:50%;padding:5px">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1px solid ${EC.line};border-radius:14px">
                    <tr><td style="padding:16px 16px 15px">
                      <p class="gold" style="margin:0 0 2px;font-family:${ESERIF};font-size:28px;line-height:1.1;font-weight:700;color:${EC.goldText}">${chiffre}</p>
                      <p class="t" style="margin:0;font-size:13.5px;line-height:1.45;color:${EC.text}">${texte}</p>
                    </td></tr>
                  </table>
                </td>`;
  const avantages = `
        <tr><td class="px" style="padding:30px 35px 0">
          <p class="t2" style="margin:0 0 7px 5px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.faint}">Ce que tu gardes pour toujours</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>${tuile('∞', 'vies : tu révises sans jamais attendre')}${tuile('30', 'fiches PDF à imprimer')}</tr>
            <tr>${tuile('525', 'pages : les livrets A1 et A2 en entier')}${tuile('1', 'certificat de niveau, et toutes les nouveautés')}</tr>
          </table>
          <p class="t2" style="margin:10px 5px 0;font-size:13.5px;line-height:1.6;color:${EC.muted}">Rien à recopier : l'achat se range dans ton compte et te suit sur tous tes appareils.</p>
        </td></tr>`;

  const inner = affiche + lettre + motDuJour + comparatif + avantages +
    eButton(`Devenir membre à vie pour ${P.prix} €`, P.url, { top: 28 }) +
    eLinkLine('Tu préfères essayer d\'abord ? <a href="https://koreanstories.fr/premium.html" class="gold" style="color:' + EC.goldText + ';font-weight:700;text-decoration:none">7 jours gratuits, sans carte</a>.') +
    `<tr><td class="px" style="padding:34px 40px 0"><p class="gold" style="margin:0;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.goldText}">Aussi pour Noël</p></td></tr>` +
    amazonBlock() +
    `<tr><td class="px t2" style="padding:28px 40px 0;font-size:14px;line-height:1.7;color:${EC.muted}"><strong class="t" style="color:${EC.text}">P.S.</strong> Le parcours, du Hangeul au B2, reste gratuit pour tout le monde. Le Premium, c'est ce qui le finance. Et si tu as une question, réponds simplement à cet e-mail : une vraie personne te lit.</td></tr>`;

  return emailShell({
    title: `L'accès à vie à ${P.prix} €`,
    preheader: `${P.prix} € au lieu de ${P.avant} €, une seule fois. Le 1er janvier, l'accès à vie disparaît.`,
    label: 'Offre de décembre', inner, unsubUrl
  });
}
/* ───── Invitation à laisser un avis (envoi unique aux inscrits) ───── */
const AVIS_URL = 'https://koreanstories.fr/avis.html';
const AVIS_SUJET = `Ton avis nous aide à faire évoluer Korean Stories`;
function avisInviteEmail(contact, unsubUrl) {
  const prenom = contact && contact.first_name ? escHtml(contact.first_name) : '';
  const lettre = `
        <tr><td class="px" style="padding:36px 40px 0">
          <p class="t" style="margin:0 0 14px;font-family:${ESERIF};font-size:24px;line-height:1.35;color:${EC.navy};font-weight:700">${prenom ? `${prenom}, ` : ''}ton avis compte pour nous.</p>
          <p class="t2" style="margin:0 0 12px;font-size:15.5px;line-height:1.75;color:${EC.muted}">Korean Stories est un petit projet, fait par une seule personne. Ce que tu y apprécies, ce qui te manque, ce qui t'a bloqué : c'est exactement ce qui nous aide à décider quoi améliorer ensuite.</p>
          <p class="t2" style="margin:0;font-size:15.5px;line-height:1.75;color:${EC.muted}">Si tu as <strong class="t" style="color:${EC.text}">une minute</strong>, laisse-nous un petit mot sur la page des avis. Une note et quelques lignes suffisent. Les bons points comme les critiques sont les bienvenus, on lit tout.</p>
        </td></tr>`;
  const inner = lettre +
    eButton('Laisser mon avis', AVIS_URL, { top: 28 }) +
    eLinkLine('Il faut être connecté pour publier un avis. Pas encore de compte ? <a href="https://koreanstories.fr/signup.html?next=%2Favis.html" class="gold" style="color:' + EC.goldText + ';font-weight:700;text-decoration:none">Crée-le gratuitement</a>.') +
    `<tr><td class="px t2" style="padding:28px 40px 0;font-size:14px;line-height:1.7;color:${EC.muted}"><strong class="t" style="color:${EC.text}">Merci</strong> d'apprendre le coréen avec nous. Tu préfères écrire en privé ? Réponds simplement à cet e-mail : une vraie personne te lit.</td></tr>`;
  return emailShell({
    title: 'Ton avis nous aide',
    preheader: 'Une minute pour nous dire ce que tu penses de Korean Stories.',
    label: 'Ton avis', inner, unsubUrl
  });
}

/* Envoi unique à tous les inscrits actifs (verrou KV : ne part qu'une fois). */
async function sendAvisInviteATous(env) {
  if (await env.KS_LICENSES.get('avis:invite:envoye')) return { deja: true, ok: 0, ko: 0 };
  await env.KS_LICENSES.put('avis:invite:envoye', new Date().toISOString());
  const contacts = await listActiveContacts(env);
  let ok = 0, ko = 0;
  for (const c of contacts) {
    const u = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(c.email);
    try {
      await sendEmail(c.email, AVIS_SUJET, avisInviteEmail(c, u), env, {
        'List-Unsubscribe': `<${u}>, <mailto:contact@koreanstories.fr?subject=Desinscription>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      });
      ok++;
    } catch (e) { ko++; }
    await new Promise(r => setTimeout(r, 150));
  }
  return { deja: false, ok, ko };
}

const PROMO_SUJET = `Fin d'année : l'accès à vie à ${PROMO_DECEMBRE.prix} € au lieu de ${PROMO_DECEMBRE.avant} €, jusqu'au 31 décembre`;

// ══════════════════════════════════════════════════════════════════════════
// CALENDRIER DE L'AVENT 2026 (décision de Stella, 2026-12-03)
// Un mot et une phrase de coréen par jour, avec un petit cadeau. Sur
// INSCRIPTION seulement (depuis calendrier.html, compte à adresse vérifiée) :
// un e-mail par jour à toute la liste ferait fuir et abîmerait la
// délivrabilité. Les cases s'ouvrent à la date de Paris ; la page reste
// ouverte jusqu'au 6 janvier pour qui veut rattraper.
// Lectures : calculées par ks-lecture-fr.js, puis corrigées à la main là où
// il ne gère pas la règle (aspiration par ㅎ, palatalisation, tension).
// ══════════════════════════════════════════════════════════════════════════
const AVENT = {
  debut: '2026-12-01', fin: '2026-12-24', fermeture: '2027-01-06',
  url: 'https://koreanstories.fr/calendrier.html',
  cron: '0 6 * * *',            // 7 h à Paris en hiver
  // La newsletter se tait du 1er au 25 inclus : un seul e-mail par jour.
  pauseNewsletterFin: '2026-12-25',
  // Code Stripe du 24 (premier mois offert) : à créer par Stella dans Stripe.
  // Tant qu'il est vide, la case du 24 offre des vies à la place.
  code24: 'NOEL2026'   // coupon Stripe « Noël : premier mois offert », 100 % une facture, Premium mensuel, 1re commande, jusqu'au 06/01/2027
};

const AVENT_JOURS = [
  { j: 1,  kr: '눈', lec: 'noun', fr: 'la neige', ph: '눈이 와요.', phLec: 'nou-ni wa-yo', phFr: 'Il neige.',
    astuce: '눈 veut aussi dire « l\'œil ». Seul le contexte fait la différence : 눈이 와요, c\'est la neige qui vient, 눈이 예뻐요, ce sont de jolis yeux.', cadeau: { type: 'vies', n: 10 } },
  { j: 2,  kr: '겨울', lec: 'gyo-oul', fr: 'l\'hiver', ph: '겨울이 왔어요.', phLec: 'gyo-ou-ri wa-sso-yo', phFr: 'L\'hiver est arrivé.',
    astuce: 'Les quatre saisons : 봄 (le printemps), 여름 (l\'été), 가을 (l\'automne), 겨울 (l\'hiver).', cadeau: { type: 'fond' } },
  { j: 3,  kr: '춥다', lec: 'tchoup-da', fr: 'faire froid, avoir froid', ph: '오늘 너무 추워요.', phLec: 'o-neul no-mou tchou-wo-yo', phFr: 'Il fait trop froid aujourd\'hui.',
    astuce: '춥다 est un verbe irrégulier en ㅂ : le ㅂ devient 우 devant une voyelle. 춥다 → 추워요, comme 덥다 (faire chaud) → 더워요.', cadeau: { type: 'fiche', file: 'vocab-a2', titre: 'Vocabulaire thématique A2' } },
  { j: 4,  kr: '선물', lec: 'son-moul', fr: 'le cadeau', ph: '선물 고마워요!', phLec: 'son-moul go-ma-wo-yo', phFr: 'Merci pour le cadeau !',
    astuce: 'En Corée, on offre souvent un cadeau à deux mains : c\'est une marque de respect.', cadeau: { type: 'vies', n: 10 } },
  { j: 5,  kr: '캐럴', lec: 'kè-rol', fr: 'le chant de Noël', ph: '캐럴을 들어요.', phLec: 'kè-ro-reul deu-ro-yo', phFr: 'J\'écoute des chants de Noël.',
    astuce: '들어요 vient de 듣다 (écouter), irrégulier en ㄷ : le ㄷ devient ㄹ devant une voyelle.', cadeau: { type: 'vies', n: 10 } },
  { j: 6,  kr: '트리', lec: 'teu-ri', fr: 'le sapin de Noël', ph: '트리를 꾸며요.', phLec: 'teu-ri-reul kkou-myo-yo', phFr: 'On décore le sapin.',
    astuce: '트리 vient de l\'anglais tree. On dit aussi 크리스마스 트리. Le verbe 꾸미다 veut dire décorer.', cadeau: { type: 'fond' } },
  { j: 7,  kr: '장갑', lec: 'djang-gap', fr: 'les gants', ph: '장갑을 꼈어요.', phLec: 'djang-ga-beul kkyo-sso-yo', phFr: 'J\'ai mis mes gants.',
    astuce: 'Le coréen change de verbe selon ce qu\'on met : 입다 pour les vêtements, 신다 pour les chaussures, 쓰다 pour un bonnet, 끼다 pour des gants.', cadeau: { type: 'vies', n: 10 } },
  { j: 8,  kr: '목도리', lec: 'mok-tto-ri', fr: 'l\'écharpe', ph: '목도리를 했어요.', phLec: 'mok-tto-ri-reul hè-sso-yo', phFr: 'J\'ai mis mon écharpe.',
    astuce: '목, c\'est le cou. Après le ㄱ final, le ㄷ se durcit : on entend « mok-tto-ri ».', cadeau: { type: 'vies', n: 10 } },
  { j: 9,  kr: '붕어빵', lec: 'boung-o-ppang', fr: 'le gâteau en forme de poisson', ph: '붕어빵 하나 주세요.', phLec: 'boung-o-ppang ha-na djou-sé-yo', phFr: 'Un bungeoppang, s\'il vous plaît.',
    astuce: '붕어 est un petit poisson d\'eau douce et 빵 veut dire pain. Rassure-toi : dedans, c\'est de la pâte de haricot rouge.', cadeau: { type: 'fiche', file: 'dialogues-a2', titre: 'Dialogues de la vie quotidienne A2' } },
  { j: 10, kr: '호떡', lec: 'ho-ttok', fr: 'la crêpe sucrée fourrée', ph: '호떡이 정말 맛있어요.', phLec: 'ho-tto-gi djong-mal ma-chi-sso-yo', phFr: 'Le hotteok est vraiment bon.',
    astuce: 'Le hotteok se vend dans la rue en hiver, fourré de sucre brun, de cannelle et de graines. Attention, le sirop brûle !', cadeau: { type: 'vies', n: 10 } },
  { j: 11, kr: '따뜻하다', lec: 'tta-tteu-ta-da', fr: 'être chaud, chaleureux', ph: '방이 따뜻해요.', phLec: 'bang-i tta-tteu-tè-yo', phFr: 'La pièce est bien chaude.',
    astuce: 'Le ㅎ fusionne avec la consonne d\'avant : 따뜻하다 se prononce « tta-tteu-ta-da ». On l\'utilise aussi pour une personne chaleureuse.', cadeau: { type: 'vies', n: 10 } },
  { j: 12, kr: '카드', lec: 'ka-deu', fr: 'la carte', ph: '크리스마스 카드를 썼어요.', phLec: 'keu-ri-seu-ma-seu ka-deu-reul sso-sso-yo', phFr: 'J\'ai écrit une carte de Noël.',
    astuce: '썼어요 vient de 쓰다, qui veut dire écrire, mais aussi porter un chapeau ou utiliser. Un mot, trois sens.', cadeau: { type: 'carte' } },
  { j: 13, kr: '케이크', lec: 'ké-i-keu', fr: 'le gâteau', ph: '케이크를 샀어요.', phLec: 'ké-i-keu-reul sa-sso-yo', phFr: 'J\'ai acheté un gâteau.',
    astuce: 'À Noël, les Coréens achètent un gâteau en boulangerie, souvent réservé des semaines à l\'avance.', cadeau: { type: 'vies', n: 10 } },
  { j: 14, kr: '데이트', lec: 'dé-i-teu', fr: 'le rendez-vous amoureux', ph: '크리스마스에 데이트해요.', phLec: 'keu-ri-seu-ma-seu-é dé-i-teu-hè-yo', phFr: 'On sort en amoureux à Noël.',
    astuce: 'En Corée, Noël est surtout une fête de couple. La fête en famille, c\'est plutôt pour le Nouvel An lunaire.', cadeau: { type: 'fond' } },
  { j: 15, kr: '불빛', lec: 'boul-bit', fr: 'la lumière', ph: '거리의 불빛이 예뻐요.', phLec: 'go-ri-é boul-ppi-tchi yé-ppo-yo', phFr: 'Les lumières de la rue sont jolies.',
    astuce: '불 (le feu) + 빛 (la lumière). Devant 이, le ㅊ de 빛 se fait entendre : « boul-ppi-tchi ». La particule 의 se dit souvent « é ».', cadeau: { type: 'vies', n: 10 } },
  { j: 16, kr: '썰매', lec: 'ssol-mè', fr: 'la luge, le traîneau', ph: '썰매를 타요.', phLec: 'ssol-mè-reul ta-yo', phFr: 'On fait de la luge.',
    astuce: '타다 veut dire monter dans un véhicule : 버스를 타요, 썰매를 타요. Et aussi faire du ski : 스키를 타요.', cadeau: { type: 'vies', n: 10 } },
  { j: 17, kr: '눈사람', lec: 'noun-ssa-ram', fr: 'le bonhomme de neige', ph: '눈사람을 만들어요.', phLec: 'noun-ssa-ra-meul man-deu-ro-yo', phFr: 'On fait un bonhomme de neige.',
    astuce: '눈 (la neige) + 사람 (une personne). Les mots composés coréens se lisent souvent comme une petite devinette.', cadeau: { type: 'fiche', file: 'culture-a2', titre: 'Culture coréenne A2' } },
  { j: 18, kr: '핫초코', lec: 'hat-tcho-ko', fr: 'le chocolat chaud', ph: '핫초코 한 잔 주세요.', phLec: 'hat-tcho-ko han djan djou-sé-yo', phFr: 'Un chocolat chaud, s\'il vous plaît.',
    astuce: '잔 sert à compter les tasses et les verres : 한 잔, 두 잔, 세 잔.', cadeau: { type: 'vies', n: 10 } },
  { j: 19, kr: '연말', lec: 'yon-mal', fr: 'la fin d\'année', ph: '연말 잘 보내세요!', phLec: 'yon-mal djal bo-nè-sé-yo', phFr: 'Passe une bonne fin d\'année !',
    astuce: '잘 보내세요 veut dire « passe-le bien ». Ça marche avec tout : 주말 잘 보내세요, bon week-end.', cadeau: { type: 'fiche', file: 'expressions-a1', titre: '50 expressions essentielles A1' } },
  { j: 20, kr: '송년회', lec: 'song-nyon-hwé', fr: 'la fête de fin d\'année', ph: '오늘 송년회가 있어요.', phLec: 'o-neul song-nyon-hwé-ga i-sso-yo', phFr: 'Aujourd\'hui, il y a la fête de fin d\'année.',
    astuce: 'En décembre, les Coréens enchaînent les 송년회 entre collègues ou entre amis, pour dire au revoir à l\'année.', cadeau: { type: 'vies', n: 10 } },
  { j: 21, kr: '가족', lec: 'ga-djok', fr: 'la famille', ph: '가족이랑 같이 있어요.', phLec: 'ga-djo-gi-rang ga-tchi i-sso-yo', phFr: 'Je suis avec ma famille.',
    astuce: '같이 se prononce « ga-tchi » : devant 이, le ㅌ devient ㅊ.', cadeau: { type: 'fond' } },
  { j: 22, kr: '소원', lec: 'so-won', fr: 'le vœu', ph: '소원을 빌어요.', phLec: 'so-wo-neul bi-ro-yo', phFr: 'Je fais un vœu.',
    astuce: '빌다 veut dire souhaiter, prier pour. On dit 소원을 빌다 en soufflant des bougies ou devant la première lune de l\'année.', cadeau: { type: 'vies', n: 15 } },
  { j: 23, kr: '행복', lec: 'hèng-bok', fr: 'le bonheur', ph: '행복하세요!', phLec: 'hèng-bo-ka-sé-yo', phFr: 'Sois heureux, sois heureuse !',
    astuce: '하세요 est la forme polie qui sert à souhaiter. Le ㅎ fusionne avec le ㄱ d\'avant : « hèng-bo-ka-sé-yo ».', cadeau: { type: 'fiche', file: 'politesse-b1', titre: 'Politesse et niveaux de langage B1' } },
  { j: 24, kr: '크리스마스', lec: 'keu-ri-seu-ma-seu', fr: 'Noël', ph: '메리 크리스마스!', phLec: 'mé-ri keu-ri-seu-ma-seu', phFr: 'Joyeux Noël !',
    astuce: 'On dit aussi 즐거운 크리스마스 보내세요 : passe un joyeux Noël. Le 25 décembre est un jour férié en Corée.', cadeau: { type: 'code', n: 25 } }
];

/* Date de Paris (AAAA-MM-JJ). */
function jourParis(d) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d || new Date()); }
  catch (e) { return (d || new Date()).toISOString().slice(0, 10); }
}
/* Numéro de la dernière case ouverte (0 avant le 1er décembre, 24 après le 24,
   -1 une fois le calendrier fermé). */
function aventJourOuvert(jour) {
  const d = jour || jourParis();
  if (d < AVENT.debut) return 0;
  if (d > AVENT.fermeture) return -1;
  if (d > AVENT.fin) return 24;
  return parseInt(d.slice(8, 10), 10);
}
function aventCadeauPublic(c) {
  if (c.type === 'code') return AVENT.code24 ? { type: 'code', code: AVENT.code24, n: c.n } : { type: 'vies', n: c.n };
  return c;
}
function aventJoursOuverts(jour) {
  const n = aventJourOuvert(jour);
  if (n <= 0) return [];
  return AVENT_JOURS.filter(x => x.j <= n).map(x => Object.assign({}, x, { cadeau: aventCadeauPublic(x.cadeau), image: `https://koreanstories.fr/img/email/nb/histoire${x.j}.jpg` }));
}
/* Fiche offerte par une case déjà ouverte : seule porte d'entrée du
   calendrier vers les PDF, vérifiée dans handlePdfDownload. */
function aventFicheOuverte(file) {
  return aventJoursOuverts().some(x => x.cadeau.type === 'fiche' && x.cadeau.file === file);
}

async function aventSignature(uid, env) {
  const secret = env.NEWSLETTER_TEST_TOKEN || env.STRIPE_WEBHOOK_SECRET || 'ks';
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('avent:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(uid));
  return [...new Uint8Array(s)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function aventStopUrl(uid, env) {
  return `https://ks-premium.delicate-voice-1d19.workers.dev/avent/stop?u=${encodeURIComponent(uid)}&s=${await aventSignature(uid, env)}`;
}

// GET /avent : les cases ouvertes (+ l'état d'inscription si connecté).
// POST /avent/inscription {action:'on'|'off'} : compte connecté, adresse vérifiée.
async function handleAvent(request, env, url) {
  const token = request.headers.get('X-Firebase-Token') || '';
  const user = token ? await verifyFirebaseToken(token) : null;
  if (request.method === 'GET') {
    let inscrit = false;
    if (user && user.uid) inscrit = !!(await env.KS_LICENSES.get('avent:inscrit:' + user.uid));
    return json({ success: true, aujourdhui: jourParis(), ouvert: aventJourOuvert(), jours: aventJoursOuverts(), inscrit, connecte: !!user });
  }
  if (!user) return json({ success: false, message: 'Connecte-toi pour t\'inscrire.' }, 401);
  if (!user.emailVerified || !user.email) return json({ success: false, message: 'Confirme d\'abord ton adresse e-mail : on t\'a envoyé un lien à l\'inscription.' }, 403);
  if (await rateLimited(request, env, 'avent', 8, 3600)) return json({ success: false, message: 'Trop de tentatives, réessaie plus tard.' }, 429);
  let body = {};
  try { body = await request.json(); } catch (e) {}
  const cle = 'avent:inscrit:' + user.uid;
  if (body.action === 'off') {
    await env.KS_LICENSES.delete(cle);
    return json({ success: true, inscrit: false });
  }
  if (aventJourOuvert() < 0 || jourParis() > AVENT.fin) return json({ success: false, message: 'Le calendrier est terminé pour cette année.' }, 400);
  const deja = await env.KS_LICENSES.get(cle);
  await env.KS_LICENSES.delete(MATIN_EXCLU + String(user.email).trim().toLowerCase());
  const prenom = String(body.prenom || user.name || '').trim().split(/\s+/)[0].slice(0, 30).replace(/[<>&"]/g, '');
  await env.KS_LICENSES.put(cle, JSON.stringify({ email: user.email, prenom, depuis: jourParis() }));
  if (!deja) {
    // Premier e-mail : les cases déjà ouvertes, pour rattraper.
    try {
      const jours = aventJoursOuverts();
      if (jours.length) await sendEmail(user.email, aventSujet(jours, true), aventEmail({ jours, prenom, stopUrl: await aventStopUrl(user.uid, env), rattrapage: true }), env);
    } catch (e) { console.log('[KS] avent bienvenue', e && e.message); }
  }
  return json({ success: true, inscrit: true });
}

async function handleAventStop(url, env) {
  const uid = url.searchParams.get('u') || '';
  const s = url.searchParams.get('s') || '';
  const page = (titre, texte) => new Response(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titre}</title></head><body style="margin:0;background:#F5F0E6;font-family:-apple-system,Segoe UI,sans-serif;color:#1A2433;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center"><div style="max-width:420px"><p style="font-family:Georgia,serif;font-size:26px;font-weight:700;margin:0 0 10px">${titre}</p><p style="font-size:16px;line-height:1.6;color:#4E5968;margin:0 0 20px">${texte}</p><a href="https://koreanstories.fr/calendrier.html" style="color:#7E6130;font-weight:700">Revenir au calendrier</a></div></body></html>`, { status: 200, headers: { 'Content-Type': 'text/html; charset=UTF-8' } });
  if (!uid || s !== await aventSignature(uid, env)) return page('Lien invalide', 'Ce lien de désinscription ne fonctionne pas. Tu peux te désinscrire depuis la page du calendrier.');
  await env.KS_LICENSES.delete('avent:inscrit:' + uid);
  return page('C\'est noté', 'Tu ne recevras plus le calendrier de l\'Avent par e-mail. Les cases restent ouvertes sur le site.');
}

/* Envoi quotidien (cron AVENT.cron). Verrou par jour : un second
   déclenchement le même jour ne renvoie rien.
   Destinataires (décision de Stella, 3 décembre : « un e-mail par jour ») :
   tous les abonnés à la newsletter, qui se tait pendant ce temps, plus les
   inscrits au calendrier depuis la page. Une adresse ne reçoit qu'un e-mail.
   Le premier envoi aux abonnés newsletter rattrape les cases déjà passées. */
async function sendAventDuJour(env) {
  const d = jourParis();
  if (d < AVENT.debut || d > AVENT.fin) return;
  const verrou = 'avent:envoye:' + d;
  if (await env.KS_LICENSES.get(verrou)) return;
  await env.KS_LICENSES.put(verrou, new Date().toISOString(), { expirationTtl: 60 * 60 * 24 * 40 });
  const jours = aventJoursOuverts(d);
  const aujourdhui = jours[jours.length - 1];
  const dejaEnvoye = new Set();
  let ok = 0, ko = 0;
  const envoyer = async (email, sujet, html, unsub) => {
    try {
      await sendEmail(email, sujet, html, env, { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
      ok++;
    } catch (e) { ko++; console.log('[KS] avent échec', email, String(e)); }
    await new Promise(r => setTimeout(r, 150));
  };

  // 1. Les inscrits au calendrier (ils ont eu leur rattrapage à l'inscription).
  let cursor = undefined;
  do {
    const page = await env.KS_LICENSES.list({ prefix: 'avent:inscrit:', cursor });
    for (const k of page.keys) {
      const uid = k.name.slice('avent:inscrit:'.length);
      let c = null;
      try { c = JSON.parse(await env.KS_LICENSES.get(k.name)); } catch (e) {}
      if (!c || !c.email) continue;
      const cle = c.email.trim().toLowerCase();
      if (dejaEnvoye.has(cle)) continue;
      dejaEnvoye.add(cle);
      if (c.depuis === d) continue; // inscrit aujourd'hui : il a déjà reçu le rattrapage
      const stopUrl = await aventStopUrl(uid, env);
      await envoyer(c.email, aventSujet([aujourdhui], false), aventEmail({ jours: [aujourdhui], prenom: c.prenom, stopUrl }), stopUrl);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);

  // 2. Tous les abonnés à la newsletter.
  const premier = !(await env.KS_LICENSES.get('avent:nl_premier_envoi'));
  if (premier) await env.KS_LICENSES.put('avent:nl_premier_envoi', d, { expirationTtl: 60 * 60 * 24 * 60 });
  const contacts = await listActiveContacts(env);
  for (const contact of contacts) {
    const cle = contact.email.trim().toLowerCase();
    if (dejaEnvoye.has(cle)) continue;
    dejaEnvoye.add(cle);
    const unsubUrl = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(contact.email);
    const lot = premier ? jours : [aujourdhui];
    await envoyer(contact.email, aventSujet(lot, premier), aventEmail({ jours: lot, prenom: contact.first_name || '', unsubUrl, rattrapage: premier, newsletter: true }), unsubUrl);
  }
  console.log('[KS] avent', d, ok, 'envoyés', ko, 'échecs', premier ? '(premier envoi aux abonnés : rattrapage)' : '');
}

function aventSujet(jours, rattrapage) {
  const x = jours[jours.length - 1];
  if (rattrapage && jours.length > 1) return `Ton calendrier de l'Avent : ${jours.length} cases t'attendent`;
  return `Jour ${x.j} · ${x.kr}, ${x.fr}`;
}

function aventCadeauTexte(c) {
  if (c.type === 'vies') return { titre: `${c.n} vies en cadeau`, texte: 'Elles s\'ajoutent à ton compteur, même s\'il est déjà plein.', cta: 'Récupérer mes vies' };
  if (c.type === 'fiche') return { titre: `La fiche « ${c.titre} »`, texte: 'Une fiche PDF du Premium, offerte : à télécharger et à imprimer.', cta: 'Télécharger la fiche' };
  if (c.type === 'fond') return { titre: 'Un fond d\'écran', texte: 'Le mot du jour en grand, pour ton téléphone.', cta: 'Créer mon fond d\'écran' };
  if (c.type === 'carte') return { titre: 'Ta carte de vœux en coréen', texte: 'Avec le prénom de ton choix écrit en hangeul, à envoyer ou à imprimer.', cta: 'Créer ma carte' };
  if (c.type === 'code') return { titre: 'Le cadeau de Noël', texte: `Ton premier mois de Premium offert avec le code ${escHtml(c.code)}, jusqu'au 6 janvier.`, cta: 'Ouvrir mon cadeau' };
  return { titre: 'Un cadeau', texte: '', cta: 'Ouvrir la case' };
}

function aventCaseHtml(x, grand) {
  const c = aventCadeauTexte(x.cadeau);
  const lien = `${AVENT.url}#jour-${x.j}`;
  if (!grand) {
    return `
        <tr><td class="px" style="padding:12px 40px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1px solid ${EC.line};border-radius:14px">
            <tr>
              <td width="58" align="center" valign="middle" style="width:58px;padding:14px 0 14px 14px"><p class="gold" style="margin:0;font-family:${ESERIF};font-size:26px;font-weight:700;color:${EC.goldText}">${x.j}</p></td>
              <td valign="middle" style="padding:14px 16px">
                <p class="t" style="margin:0 0 2px;font-size:15px;color:${EC.text}"><span lang="ko" style="font-weight:700;font-size:17px">${x.kr}</span> &nbsp;<span class="t2" style="color:${EC.faint}">${x.lec}</span> &nbsp;·&nbsp; ${x.fr}</p>
                <p class="t2" style="margin:0;font-size:13px;color:${EC.muted}">${c.titre} &nbsp;<a href="${lien}" class="gold" style="color:${EC.goldText};font-weight:700;text-decoration:none">Ouvrir →</a></p>
              </td>
            </tr>
          </table>
        </td></tr>`;
  }
  return `
        <tr><td style="padding:0;line-height:0"><img src="${x.image}" width="600" alt="Une case de la BD Korean Stories, en noir et blanc" style="display:block;width:100%;max-width:600px;height:auto;border:0"/></td></tr>
        <tr><td align="center" style="background:#0F1B2D;padding:30px 28px 34px;text-align:center">
          <p style="margin:0 0 14px;font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:#C9A96E;font-weight:800">Jour ${x.j} sur 24</p>
          <p lang="ko" class="big" style="margin:0;font-family:${ESERIF};font-size:84px;line-height:1.05;font-weight:700;color:#FFFFFF;white-space:nowrap">${x.kr}</p>
          <p style="margin:12px 0 0;font-size:16px;letter-spacing:.06em;color:#E3CD9F">${x.lec}</p>
          <p style="margin:6px 0 0;font-size:15px;color:#C9D2DE">${x.fr}</p>
        </td></tr>
        <tr><td class="px" style="padding:30px 40px 0">
          <p class="t2" style="margin:0 0 10px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.faint}">La phrase du jour</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-left:3px solid ${EC.goldL}"><tr><td style="padding:2px 0 2px 18px">
            <p lang="ko" class="t" style="margin:0 0 6px;font-family:${ESERIF};font-size:26px;line-height:1.3;font-weight:700;color:${EC.navy}">${x.ph}</p>
            <p class="gold" style="margin:0 0 4px;font-size:14px;letter-spacing:.04em;color:${EC.goldText}">${x.phLec}</p>
            <p class="t2" style="margin:0;font-size:15px;color:${EC.muted}">${x.phFr}</p>
          </td></tr></table>
          <p class="t2" style="margin:14px 0 0;font-size:13.5px;line-height:1.6;color:${EC.muted}">Écoute-la sur la page du calendrier, puis répète-la à voix haute.</p>
        </td></tr>
        <tr><td class="px" style="padding:24px 40px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1px solid ${EC.line};border-radius:14px"><tr><td style="padding:16px 18px">
            <p class="gold" style="margin:0 0 6px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${EC.goldText}">L'astuce</p>
            <p class="t" style="margin:0;font-size:14.5px;line-height:1.65;color:${EC.text}">${x.astuce}</p>
          </td></tr></table>
        </td></tr>
        <tr><td class="px" style="padding:24px 40px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0F1B2D;border:2px solid #C9A96E;border-radius:16px"><tr><td align="center" style="padding:22px 22px 24px;text-align:center">
            <p style="margin:0 0 6px;font-size:10.5px;letter-spacing:.2em;text-transform:uppercase;color:#C9A96E;font-weight:800">Le cadeau du jour</p>
            <p style="margin:0 0 6px;font-family:${ESERIF};font-size:22px;font-weight:700;color:#FFFFFF;line-height:1.3">${c.titre}</p>
            <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#C9D2DE">${c.texte}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" class="btn" style="margin:0 auto"><tr><td align="center" style="background:#C9A96E;border-radius:999px">
              <a href="${lien}" style="display:inline-block;padding:14px 30px;font-family:${EFONT};font-size:15px;font-weight:800;color:#0F1B2D;text-decoration:none">${c.cta} →</a>
            </td></tr></table>
          </td></tr></table>
        </td></tr>`;
}

function aventEmail({ jours, prenom = '', stopUrl = null, unsubUrl = null, rattrapage = false, newsletter = false }) {
  const auj = jours[jours.length - 1];
  const avant = jours.slice(0, -1);
  const p = prenom ? escHtml(prenom) : '';
  const intro = !rattrapage ? '' : newsletter
    ? `<tr><td class="px" style="padding:30px 40px 0"><p class="t" style="margin:0 0 10px;font-family:${ESERIF};font-size:22px;line-height:1.35;font-weight:700;color:${EC.navy}">${p ? p + ', en' : 'En'} décembre, la newsletter devient un calendrier de l'Avent</p><p class="t2" style="margin:0;font-size:15px;line-height:1.7;color:${EC.muted}">Jusqu'au 24, tu reçois chaque matin une case : un mot et une phrase de coréen, une astuce et un petit cadeau. Un seul e-mail par jour, et la newsletter reprend le 26 décembre.${avant.length ? ` Le calendrier a commencé le 1er : voici d'abord les cases déjà ouvertes.` : ''}</p></td></tr>`
    : `<tr><td class="px" style="padding:30px 40px 0"><p class="t" style="margin:0 0 10px;font-family:${ESERIF};font-size:22px;line-height:1.35;font-weight:700;color:${EC.navy}">${p ? p + ', bienvenue' : 'Bienvenue'} dans le calendrier de l'Avent !</p><p class="t2" style="margin:0;font-size:15px;line-height:1.7;color:${EC.muted}">Chaque matin jusqu'au 24 décembre, un mot et une phrase de coréen, et un petit cadeau.${avant.length ? ` Tu arrives au jour ${auj.j} : voici d'abord les cases que tu as manquées.` : ''}</p></td></tr>`;
  const manquees = avant.length ? avant.map(x => aventCaseHtml(x, false)).join('') : '';
  const inner = (rattrapage ? intro + manquees + `<tr><td style="padding:30px 0 0"></td></tr>` : '') +
    aventCaseHtml(auj, true) +
    eLinkLine(`<a href="${AVENT.url}" class="gold" style="color:${EC.goldText};font-weight:700;text-decoration:none">Voir tout le calendrier</a>`, 22) +
    (promoActive(jourParis()) ? promoDecembreBlock() : '') +
    aventSuiteBlock(auj.j) +
    (newsletter ? '' : `<tr><td class="px t2" align="center" style="padding:10px 40px 0;font-size:12.5px;line-height:1.6;color:${EC.faint}">Tu reçois cet e-mail parce que tu t'es inscrit·e au calendrier de l'Avent. <a href="${stopUrl}" class="t2" style="color:${EC.faint};text-decoration:underline">Ne plus le recevoir</a>.</td></tr>`);
  return emailShell({
    title: `Calendrier de l'Avent · jour ${auj.j}`,
    preheader: `${auj.kr} (${auj.lec}) : ${auj.fr}. Et un cadeau : ${aventCadeauTexte(auj.cadeau).titre.toLowerCase()}.`,
    label: `Calendrier de l'Avent · ${auj.j}/24`, inner,
    unsubUrl: newsletter ? unsubUrl : null,
    reason: newsletter ? 'Tu reçois cet e-mail parce que tu es inscrit·e à la newsletter Korean Stories. En décembre, elle laisse la place au calendrier de l\'Avent, puis reprend le 26.' : ''
  });
}

/* Sous la case du jour (demande de Stella, 3 décembre) : une histoire
   illustrée et deux articles du blog, qui tournent avec le numéro du jour.
   Vignette à gauche, texte à droite ; les deux colonnes s'empilent sur mobile. */
function aventSuiteBlock(j) {
  const L = NEWSLETTER_HISTOIRES.length;
  let h = NEWSLETTER_HISTOIRES[j % L];
  if (h.n === j) h = NEWSLETTER_HISTOIRES[(j + 1) % L]; // pas deux fois la même case de BD
  const articles = [0, 1].map(i => NEWSLETTER_BLOG[(j * 2 + i) % NEWSLETTER_BLOG.length]);
  const titre = (k, t) => `<p class="t2" style="margin:0 0 3px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:${EC.faint};font-weight:800">${k}</p><p class="t" style="margin:0 0 12px;font-family:${ESERIF};font-size:20px;font-weight:700;color:${EC.navy};line-height:1.3">${t}</p>`;
  const art = articles.map(a => `
            <tr><td style="padding:12px 0;border-top:1px solid ${EC.line}">
              <a href="https://koreanstories.fr/${a.url}" style="text-decoration:none">
                <span class="t" style="display:block;font-size:15px;font-weight:700;color:${EC.navy};line-height:1.4">${a.titre}</span>
                <span class="gold" style="display:block;font-size:12.5px;font-weight:700;color:${EC.goldText};margin-top:5px">Lire l'article →</span>
              </a>
            </td></tr>`).join('');
  return `
        <tr><td class="px" style="padding:34px 40px 0">
          ${titre('Les histoires illustrées', 'Lis du vrai coréen, case par case')}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1px solid ${EC.line};border-radius:14px;overflow:hidden">
            <tr>
              <td class="col" width="180" valign="top" style="width:180px;padding:0!important;line-height:0"><a href="https://koreanstories.fr/histoire${h.n}.html"><img src="https://koreanstories.fr/img/email/nb/histoire${h.n}.jpg" width="180" alt="${h.titre}" class="fullm" style="display:block;width:100%;max-width:180px;height:auto;border:0"/></a></td>
              <td class="colt" valign="middle" style="padding:16px 18px">
                <p class="t" style="margin:0 0 5px;font-size:16px;font-weight:700;color:${EC.navy};line-height:1.35">${h.titre}</p>
                <p class="t2" style="margin:0 0 12px;font-size:13.5px;color:${EC.muted};line-height:1.55">${h.sous}</p>
                <p style="margin:0;font-size:13.5px;line-height:1.9"><a href="https://koreanstories.fr/histoire${h.n}.html" class="gold" style="color:${EC.goldText};font-weight:800;text-decoration:none">Lire l'histoire →</a><br/><a href="https://koreanstories.fr/histoires.html" class="t2" style="color:${EC.muted};font-weight:700;text-decoration:none">Toutes les histoires →</a></p>
              </td>
            </tr>
          </table>
        </td></tr>
        <tr><td class="px" style="padding:30px 40px 0">
          ${titre('Sur le blog', 'Deux articles pour aller plus loin')}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${art}
            <tr><td style="padding:12px 0 0;border-top:1px solid ${EC.line}"><a href="https://koreanstories.fr/blog.html" class="t2" style="font-size:13.5px;color:${EC.muted};font-weight:700;text-decoration:none">Tout le blog →</a></td></tr>
          </table>
        </td></tr>`;
}

/* Bloc d'invitation, glissé dans la newsletter du 1er au 23 décembre. */
function aventInviteBlock() {
  return `
        <tr><td class="px" style="padding:28px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0F1B2D;border-radius:16px">
            <tr><td align="center" style="padding:24px 24px 26px;text-align:center">
              <p style="margin:0 0 8px;font-size:10.5px;letter-spacing:.18em;text-transform:uppercase;color:#C9A96E;font-weight:800">Calendrier de l'Avent</p>
              <p style="margin:0 0 8px;font-family:${ESERIF};font-size:23px;font-weight:700;color:#FFFFFF;line-height:1.3">Un mot de coréen par jour, et un cadeau</p>
              <p style="margin:0 0 18px;font-size:13.5px;color:#C9D2DE;line-height:1.6">Jusqu'au 24 décembre : un mot, une phrase à écouter, une astuce, et chaque jour une surprise (vies, fiches PDF, fond d'écran, carte de vœux).</p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto"><tr><td style="background:#C9A96E;border-radius:999px">
                <a href="${AVENT.url}" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:800;color:#0F1B2D;text-decoration:none">Ouvrir le calendrier →</a>
              </td></tr></table>
            </td></tr>
          </table>
        </td></tr>`;
}

// ── Gabarit des numéros de newsletter ─────────────────────────────────────────
// Distinct des e-mails transactionnels à dessein : une clé de licence ou une
// résiliation ne doit surtout pas embarquer des mots croisés et une promo.
// Même enveloppe (emailShell) pour que tout Korean Stories se reconnaisse.
function newsletterLayout({ preheader = '', title = '', kicker = '', hero = null, bodyHtml = '', noteHtml = '', related = null, idx = 0, envoi = null, theme = '', unsubUrl = null, dateLabel = '', jour = null }) {
  /* Deux horloges, et il faut les distinguer.
     `idx` = rang de l'édition dans SON thème, donc de fait le NUMÉRO DE
     SEMAINE : il pilote ce qui reste stable du mardi au samedi (histoire de
     la semaine, trio d'articles, bloc de promotion).
     `envoi` = numéro d'envoi continu (semaine × 3 + rang du jour), qui ne sert
     qu'aux mots croisés : une grille par envoi, dans l'ordre. */
  const nEnvoi = (envoi === null || envoi === undefined) ? idx : envoi;
  const meta = THEME_META[theme] || { label: 'Korean Stories', bg: EC.navy, color: '#FFFFFF' };

  // Héros : l'illustration du sujet en pleine largeur, puis un bandeau de
  // couleur PLEINE (les dégradés ne passent pas dans Outlook et une partie de
  // Gmail) avec le mot coréen du jour.
  const heroBlock = hero ? (hero.image ? `
        <tr><td style="padding:0;line-height:0"><img src="${hero.image}" width="600" alt="${hero.sub || ''}" style="display:block;width:100%;max-width:600px;height:auto;border:0"/></td></tr>
        <tr><td style="background:${meta.bg};padding:16px 24px;text-align:center">
          <span lang="ko" style="font-family:${ESERIF};font-size:24px;color:${meta.color};font-weight:700">${hero.word}</span>
          ${hero.sub ? `<span style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:${meta.color};margin-left:12px;font-weight:700">${hero.sub}</span>` : ''}
        </td></tr>` : `
        <tr><td style="background:${meta.bg};padding:46px 24px;text-align:center">
          <div lang="ko" style="font-family:${ESERIF};font-size:${hero.fontSize}px;line-height:1.15;color:${meta.color};font-weight:700">${hero.word}</div>
          ${hero.sub ? `<div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:${meta.color};margin-top:12px;font-weight:700">${hero.sub}</div>` : ''}
        </td></tr>`) : '';

  // Sommaire : ce qu'on trouve plus bas, pour donner envie de descendre.
  const sommaire = `
        <tr><td class="px" style="padding:22px 36px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border:1px solid ${EC.line};border-radius:12px">
            <tr><td style="padding:12px 16px">
              <p class="t2" style="margin:0;font-size:12.5px;line-height:1.7;color:${EC.muted}"><strong class="t" style="color:${EC.navy};text-transform:uppercase;letter-spacing:.12em;font-size:10.5px">Dans ce numéro</strong>&nbsp;&nbsp;${[hero && hero.sub ? hero.sub : 'Le sujet du jour', 'Le mot à retenir', 'L\'histoire de la semaine', 'La minute langue', 'Trois articles', 'Les mots croisés'].join(' &nbsp;·&nbsp; ')}</p>
            </td></tr>
          </table>
        </td></tr>`;

  const noteBlock = noteHtml ? `
        <tr><td class="px" style="padding:22px 36px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${EC.soft};border-left:3px solid ${EC.goldL};border-radius:0 12px 12px 0">
            <tr><td style="padding:16px 18px">
              <p class="gold" style="margin:0 0 4px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:${EC.goldText};font-weight:800">Le mot à retenir</p>
              <div class="t" style="font-size:14.5px;line-height:1.65;color:${EC.text}">${noteHtml}</div>
            </td></tr>
          </table>
        </td></tr>` : '';

  const relatedBlock = related ? eButton(related.cta + ' →', related.url, { top: 24 }) +
    (related.label ? eLinkLine(related.label, 10) : '') : '';

  const inner = `
        ${heroBlock}
        ${sommaire}
        <tr><td class="px" style="padding:26px 36px 0">
          ${kicker ? `<p class="gold" style="font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:${EC.goldText};font-weight:800;margin:0 0 12px">${kicker}</p>` : ''}
          <div class="t" style="font-size:15.5px;line-height:1.75;color:${EC.text}">${bodyHtml}</div>
        </td></tr>
        ${noteBlock}
        ${relatedBlock}
        ${histoireSemaineBlock(idx, hero && hero.image ? hero.image : null)}
        ${minuteLangueBlock(idx, noteHtml)}
        ${blogTrioBlock(idx)}
        ${motsCroisesBlock(nEnvoi)}
        ${/* Un seul bloc de promotion par envoi, en alternance ; en décembre 2026, l'offre à vie (et le livre Amazon un numéro sur deux). */ promoActive(jour) ? ((jour || jourParis()) <= '2026-12-23' ? aventInviteBlock() : '') + promoDecembreBlock() + (nEnvoi % 2 ? amazonBlock() : '') : (idx % 2 === 0 ? rejoindreBlock() : livretBlock())}`;

  const label = `${meta.label}${dateLabel ? ' · ' + dateLabel : ''}`;
  return emailShell({ title, preheader, label, inner, unsubUrl });
}

// ── E-mail de la clé Premium ─────────────────────────────────────────────────
/* La clé voyage dans le FRAGMENT de l'adresse (#cle=…) : un fragment n'est
   jamais envoyé au serveur ni aux statistiques, il reste dans le navigateur.
   La page le lit, pré-remplit le champ et l'efface aussitôt de la barre. */
async function sendLicenseEmail(email, key, env, surCompte = false) {
  const perks = eRows('Ce que ton Premium débloque', [
    ['Les vies', 'illimitées'],
    ['Les fiches PDF', '30 fiches à imprimer'],
    ['Les livrets A1 et A2', 'inclus'],
    ['Le certificat de niveau', 'inclus']
  ]);
  const portail = ePara('Abonnement mensuel : tu peux le gérer ou le résilier à tout moment depuis le <a href="https://billing.stripe.com/p/login/5kQbJ35BtcZH36f1NSe7m00" style="color:' + EC.goldText + ';font-weight:700">portail client sécurisé</a>, en deux clics.', { size: 13.5, color: EC.muted, top: 18 });
  let inner, pre;
  if (surCompte) {
    // Chemin normal depuis le 2026-12-03 : rien à recopier, tout est sur le compte.
    inner =
      eOpen({ kr: '환영해요', krFr: 'Bienvenue', title: 'Ton Premium est actif.', lead: 'Merci de soutenir Korean Stories : c\'est grâce à toi que le parcours reste gratuit pour tout le monde. <strong>Il n\'y a rien à faire</strong> : le Premium est déjà activé sur ton compte, sur tous tes appareils.' }) +
      eButton('Ouvrir Korean Stories', 'https://koreanstories.fr/app.html') +
      eLinkLine('Connecte-toi avec ce compte, où que tu sois : le Premium te suit.') +
      perks + portail +
      ePara('Référence de ta commande, utile seulement si tu nous écris : <span style="font-family:Menlo,Consolas,monospace;white-space:nowrap">' + key + '</span>', { size: 12, color: EC.faint, top: 16 }) +
      eHelp();
    pre = 'Rien à faire : ton Premium est déjà actif sur ton compte.';
  } else {
    const lien = 'https://koreanstories.fr/premium-success.html#cle=' + encodeURIComponent(key);
    inner =
      eOpen({ kr: '환영해요', krFr: 'Bienvenue', title: 'Ton Premium est prêt.', lead: 'Merci de soutenir Korean Stories : c\'est grâce à toi que le parcours reste gratuit pour tout le monde. Un clic pour l\'activer sur ton compte.' }) +
      eButton('Activer mon Premium', lien) +
      eLinkLine('Connecte-toi si on te le demande : le Premium se rattache à ton compte, une fois pour toutes.') +
      perks + portail +
      ePara('Ta clé, au cas où : <span style="font-family:Menlo,Consolas,monospace;white-space:nowrap">' + key + '</span>', { size: 12, color: EC.faint, top: 16 }) +
      eHelp();
    pre = 'Un clic pour activer ton Premium sur ton compte.';
  }
  const html = emailShell({ title: surCompte ? 'Ton Premium est actif' : 'Ton Premium est prêt', preheader: pre, label: 'Premium', inner, reason: 'Tu reçois cet e-mail suite à ton achat sur koreanstories.fr.' });
  await sendEmail(email, surCompte ? 'Ton Premium Korean Stories est actif' : 'Active ton Premium Korean Stories', html, env);
}

// ── E-mail de la clé Livret (achat unique, hors Premium) ─────────────────────
const LIVRETS = {
  a1: { nom: 'Livret A1', pages: 280, url: 'https://koreanstories.fr/livret-a1.html', sous: 'Du hangeul à tes premières conversations' },
  a2: { nom: 'Livret A2', pages: 245, url: 'https://koreanstories.fr/livret-a2.html', sous: 'Nuancer, promettre, supposer, comparer, raconter' }
};

async function sendBookletEmail(email, key, env, niveau, surCompte = false) {
  const L = LIVRETS[niveau === 'a2' ? 'a2' : 'a1'];
  const commande = eRows('Ta commande', [
    ['Produit', `${L.nom}, PDF de ${L.pages} pages`],
    ['Prix', '5 €'],
    ['Livraison', 'téléchargement immédiat']
  ]);
  const inner =
    eOpen({ kr: '준비 완료', krFr: 'C\'est prêt', title: `Ton ${L.nom} est prêt.`, lead: surCompte
      ? `Merci pour ton achat ! Tes ${L.pages} pages sont rattachées à ton compte : connecte-toi, et tu peux le télécharger quand tu veux, sur n'importe quel appareil.`
      : `Merci pour ton achat ! Tes ${L.pages} pages t'attendent : un clic pour télécharger le PDF.` }) +
    eButton(`Télécharger mon ${L.nom}`, surCompte ? L.url : L.url + '#cle=' + encodeURIComponent(key)) +
    eLinkLine(surCompte ? 'Connecte-toi si on te le demande : aucun code à recopier.' : 'Le bouton ouvre la page du livret, prête à télécharger.') +
    commande +
    eAside({ kicker: 'Avec ton livret', title: 'L\'audio de chaque mot est sur le site', text: 'Le livret suit le parcours en ligne, gratuit : chaque leçon y a son audio, ses exercices et ses jeux.', cta: 'Ouvrir le parcours', url: 'https://koreanstories.fr/cours.html' }) +
    ePara('Ce livret est réservé à ton usage personnel : merci de ne pas le partager ni le publier en ligne.', { size: 13, color: EC.faint, top: 22 }) +
    ePara((surCompte ? 'Référence de ta commande, utile seulement si tu nous écris' : 'Ta clé, au cas où') + ' : <span style="font-family:Menlo,Consolas,monospace;white-space:nowrap">' + key + '</span>', { size: 12, color: EC.faint, top: 10 }) +
    eHelp();
  const html = emailShell({ title: `Ton ${L.nom} est prêt`, preheader: surCompte ? 'Ton livret est rattaché à ton compte : rien à recopier.' : `Un clic pour télécharger. ${L.sous}.`, label: L.nom, inner, reason: 'Tu reçois cet e-mail suite à ton achat sur koreanstories.fr.' });
  await sendEmail(email, `Ton ${L.nom} est prêt`, html, env);
}

// ── Livret acheté alors que la personne a déjà le Premium ────────────────────
/* Son abonnement ou accès à vie inclut déjà les livrets. Rien n'est remboursé
   automatiquement : on le dit franchement et on propose de rembourser. */
async function sendBookletAlreadyPremiumEmail(email, env, niveau = 'a1') {
  const L = LIVRETS[niveau === 'a2' ? 'a2' : 'a1'];
  const inner =
    eOpen({ kr: '이미 있어요', krFr: 'Déjà à toi', title: `Ton ${L.nom} était déjà inclus.`, lead: `Ton compte a le Premium, qui comprend <strong>tous les livrets</strong>. Tu n'avais donc pas besoin de l'acheter.` }) +
    eButton(`Télécharger mon ${L.nom}`, L.url) +
    eLinkLine('Connecte-toi à ton compte : le livret se télécharge directement.') +
    eAside({ kicker: 'Remboursement', title: 'Tu veux récupérer tes 5 € ?', text: 'Réponds simplement à cet e-mail en le demandant : on te rembourse sur le même moyen de paiement, sans question.' }) +
    eHelp();
  const html = emailShell({ title: `Ton ${L.nom} était déjà inclus`, preheader: 'Ton Premium comprend déjà tous les livrets. On peut te rembourser.', label: L.nom, inner, reason: 'Tu reçois cet e-mail suite à ton achat sur koreanstories.fr.' });
  await sendEmail(email, `Ton ${L.nom} est déjà inclus dans ton Premium`, html, env);
}

// ── Date au format français (sans dépendre de l'ICU du runtime) ──────────────────
function frDate(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const mois = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  return d.getUTCDate() + ' ' + mois[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}

// ── Résiliation / fin d'essai ────────────────────────────────────────────────
// trialOnly = true : l'essai gratuit s'est terminé sans qu'aucun prélèvement
// n'ait jamais eu lieu (pas de moyen de paiement enregistré) : on évite de
// parler de « résiliation » ou de remercier pour un soutien qui n'a pas eu lieu.
async function sendCancellationEmail(email, env, endTs, trialOnly = false) {
  const gratuit = eAside({ kicker: 'Rien ne change pour apprendre', title: 'Le parcours reste gratuit', text: 'Les leçons, les 42 histoires, le dictionnaire et les jeux restent ouverts. Ta progression est gardée.', cta: 'Reprendre où j\'en étais', url: 'https://koreanstories.fr/cours.html' });
  if (trialOnly) {
    const inner =
      eOpen({ kr: '또 만나요', krFr: 'À bientôt', title: 'Ton essai Premium est terminé.', lead: 'Aucun moyen de paiement n\'était enregistré : <strong>rien n\'a été prélevé</strong>, et rien ne le sera.' }) +
      gratuit +
      ePara('Envie de retrouver les vies illimitées, les fiches PDF et le certificat ? Le Premium t\'attend quand tu veux, sur la <a href="https://koreanstories.fr/premium.html" style="color:' + EC.goldText + ';font-weight:700">page Premium</a>.', { size: 14, color: EC.muted, top: 22 }) +
      eHelp();
    const html = emailShell({ title: 'Essai terminé', preheader: 'Rien n\'a été prélevé. Le parcours reste gratuit.', label: 'Premium', inner, reason: 'Tu reçois cet e-mail parce que tu as essayé le Premium Korean Stories.' });
    await sendEmail(email, 'Ton essai gratuit Korean Stories Premium est terminé', html, env);
    return;
  }
  const endStr = frDate(endTs);
  const inner =
    eOpen({ kr: '조심히 가요', krFr: 'Prends soin de toi', title: 'Ta résiliation est confirmée.', lead: 'Merci d\'avoir soutenu Korean Stories. Aucun nouveau prélèvement ne sera fait.' }) +
    eRows('En résumé', [
      ['Abonnement', 'Premium mensuel'],
      ['Statut', 'résilié'],
      ['Premium actif jusqu\'au', endStr || 'la fin de la période payée'],
      ['Prochain prélèvement', 'aucun']
    ]) +
    gratuit +
    ePara('Tu changes d\'avis ? Tu peux te réabonner à tout moment depuis la <a href="https://koreanstories.fr/premium.html" style="color:' + EC.goldText + ';font-weight:700">page Premium</a>.', { size: 14, color: EC.muted, top: 22 }) +
    eHelp();
  const html = emailShell({ title: 'Résiliation confirmée', preheader: endStr ? `Ton Premium reste actif jusqu'au ${endStr}. Aucun nouveau prélèvement.` : 'Aucun nouveau prélèvement ne sera fait.', label: 'Premium', inner, reason: 'Tu reçois cet e-mail parce que ton abonnement Premium a été résilié.' });
  await sendEmail(email, 'Ta résiliation Korean Stories est confirmée', html, env);
}

// ── Newsletter : bienvenue / désinscription ──────────────────────────────────
async function sendNewsletterWelcomeEmail(email, env, firstName = null) {
  const unsubUrl = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(email);
  const inner =
    eOpen({ kr: '환영해요', krFr: 'Bienvenue', title: `Bienvenue${firstName ? ', ' + escHtml(firstName) : ''} !`, lead: 'Trois fois par semaine, un sujet sur la Corée, un mot à retenir et de quoi pratiquer. Cinq minutes de lecture, pas plus.' }) +
    eRows('Ton programme', [
      ['Le mardi', 'Culture'],
      ['Le jeudi', 'Histoire'],
      ['Le samedi', 'Tendances']
    ]) +
    ePara('Dans chaque numéro : <strong>une histoire à lire en coréen</strong>, <strong>la minute langue</strong>, trois articles du blog et <strong>une grille de mots croisés</strong>, dont la solution arrive dans le numéro suivant.', { size: 15, top: 24 }) +
    eButton('Commencer le parcours gratuit', 'https://koreanstories.fr/cours.html') +
    eHelp();
  const html = emailShell({ title: 'Bienvenue', preheader: 'Ton premier numéro arrive mardi, jeudi ou samedi.', label: 'Newsletter', inner, unsubUrl });
  await sendEmail(email, 'Bienvenue dans la newsletter Korean Stories', html, env);
}

async function sendNewsletterGoodbyeEmail(email, env) {
  const inner =
    eOpen({ kr: '안녕', krFr: 'Au revoir', title: 'C\'est noté.', lead: 'Tu ne recevras plus la newsletter Korean Stories. Ton compte et ta progression, eux, ne bougent pas.' }) +
    ePara('Tu changes d\'avis ? Tu peux te réinscrire à tout moment depuis tes <a href="https://koreanstories.fr/reglages.html" style="color:' + EC.goldText + ';font-weight:700">Réglages</a>.', { size: 14.5, color: EC.muted, top: 20 }) +
    eHelp();
  const html = emailShell({ title: 'Désinscription confirmée', preheader: 'Tu ne recevras plus la newsletter.', label: 'Newsletter', inner, reason: 'Tu reçois ce dernier e-mail pour confirmer ta désinscription.' });
  await sendEmail(email, 'Désinscription confirmée', html, env);
}

// ── Contenu des 3 séries de newsletter ────────────────────────────────────────
// Chaque thème a sa propre liste d'éditions. On tourne dans l'ordre (KV garde
// l'index) puis on recommence au début — ajouter de nouvelles éditions ici à
// tout moment (pas besoin de toucher au reste du code).
//
// Deux règles pour le champ `related.image` :
//  1. toujours pointer vers img/email/*.jpg, JAMAIS vers le .webp du site.
//     Outlook sur Windows n'affiche pas le WebP : l'image apparaît cassée.
//     Les JPEG d'e-mail sont des copies en 600 px de large (voir img/email/).
//  2. l'URL doit être absolue : un e-mail n'a pas de page d'origine.
//
// Le champ `date` (AAAA-MM-JJ) programme une édition pour un jour précis ;
// sans lui, l'édition entre dans le fonds permanent qui tourne en boucle.
const NEWSLETTER_CONTENT = {
  culture: [
    { subject: 'Le hanbok, bien plus qu\'un costume', hangeul: '한복', title: 'Le hanbok',
      hook: 'Un hanbok, ce n\'est jamais juste un vêtement : sous Joseon, c\'était presque une carte d\'identité brodée.',
      related: { label: 'Suis Emma en hanbok à Gyeongbokgung, le grand palais de Séoul.', cta: 'Lire l\'histoire', url: 'https://koreanstories.fr/histoire29.html', image: 'https://koreanstories.fr/img/email/nb/histoire29.jpg' }, html:
      `<p>Le <strong>hanbok</strong> (한복) est le vêtement traditionnel coréen, porté aujourd'hui surtout lors des grandes occasions : Seollal (nouvel an lunaire), Chuseok, mariages.</p>
       <p>Il se compose pour les femmes d'un <strong>jeogori</strong> (veste courte) et d'une <strong>chima</strong> (jupe ample et haute), et pour les hommes d'un <strong>jeogori</strong> plus long porté avec un <strong>baji</strong> (pantalon bouffant). Les couleurs et motifs n'étaient pas choisis au hasard sous Joseon : elles indiquaient le rang social, l'âge ou le statut marital.</p>
       <p>Aujourd'hui, de nombreux jeunes Coréens louent un hanbok moderne pour visiter les palais de Séoul (comme Gyeongbokgung), l'entrée y est même gratuite si tu en portes un !</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>한복이 예뻐요</strong> (hanbogi yeoppeoyo) : « le hanbok est joli ».</p>` },
    { subject: 'Le kimchi, un art plus qu\'un plat', hangeul: '김치', title: 'Le kimchi',
      hook: 'Il existe plus d\'une centaine de kimchis différents. Toi, tu en connais combien ?',
      related: { label: 'Sauras-tu reconnaître les plats coréens rien qu\'en image ?', cta: 'Jouer maintenant', url: 'https://koreanstories.fr/jeu5.html', image: null }, html:
      `<p>Le <strong>kimchi</strong> (김치) désigne en réalité toute une famille de légumes fermentés, on en compte plus d'une centaine de variétés selon la région et la saison, le plus connu étant à base de chou chinois (napa) et de piment.</p>
       <p>Sa fabrication (<strong>gimjang</strong>, 김장) était traditionnellement un événement communautaire à l'automne : familles et voisins préparaient ensemble assez de kimchi pour tenir tout l'hiver. Cette tradition est inscrite au patrimoine culturel immatériel de l'UNESCO depuis 2013.</p>
       <p>Le kimchi accompagne quasiment tous les repas coréens, servi comme <strong>banchan</strong> (반찬, accompagnement), jamais seul comme plat principal.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>김치 주세요</strong> (gimchi juseyo) : « du kimchi, s'il vous plaît ».</p>` },
    { subject: 'Chuseok : Noël, Thanksgiving et un road-trip, en un seul week-end', hangeul: '추석', title: 'Chuseok',
      hook: 'Imagine Noël, Thanksgiving et un road-trip familial compressés en un seul week-end. Bienvenue à Chuseok.',
      related: { label: 'Vis un vrai Chuseok à travers l\'histoire d\'une famille coréenne.', cta: 'Lire l\'histoire', url: 'https://koreanstories.fr/histoire27.html', image: 'https://koreanstories.fr/img/email/nb/histoire27.jpg' }, html:
      `<p><strong>Chuseok</strong> (추석), parfois appelé « Thanksgiving coréen », est l'une des deux plus grandes fêtes du pays avec le nouvel an lunaire. Elle a lieu au 15e jour du 8e mois lunaire, généralement en septembre.</p>
       <p>Les familles se rassemblent, souvent après de longs trajets (les embouteillages de Chuseok sont légendaires en Corée), pour honorer les ancêtres lors d'un rite appelé <strong>charye</strong> (차례) et partager un repas de fête.</p>
       <p>Le plat emblématique est le <strong>songpyeon</strong> (송편), un petit gâteau de riz gluant en forme de demi-lune, fourré de sésame, haricots ou châtaignes, cuit à la vapeur sur des aiguilles de pin.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>추석 잘 보내세요</strong> (chuseok jal bonaeseyo) : « passe un bon Chuseok ».</p>` },
    { subject: 'Le nunchi, cet art coréen de « lire » les gens', hangeul: '눈치', title: 'Le nunchi',
      hook: 'Il n\'existe aucun mot français pour ça, et c\'est bien tout le problème.',
      related: { label: 'Retrouve 눈치 (et sa prononciation) dans le dictionnaire coréen-français.', cta: 'Voir le mot', url: 'https://koreanstories.fr/dictionnaire.html?q=%EB%88%88%EC%B9%98', image: null }, html:
      `<p>Le <strong>nunchi</strong> (눈치, littéralement « mesure des yeux ») est une notion centrale de la culture coréenne : la capacité à percevoir rapidement l'humeur et les intentions d'un groupe, pour adapter son comportement en conséquence.</p>
       <p>Avoir « du nunchi » (눈치가 있다), c'est savoir quand parler ou se taire, quand proposer de payer l'addition, quand quitter une réunion. À l'inverse, en manquer (눈치가 없다) est une critique sociale assez sévère.</p>
       <p>Ce sens de l'observation collective est lié à une société où la hiérarchie (âge, statut) structure fortement les interactions et le langage, d'où l'importance du <strong>존댓말</strong> (jondaetmal), le registre poli du coréen.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>눈치가 빠르다</strong> (nunchiga ppareuda) : « avoir du flair social », littéralement « le nunchi est rapide ».</p>` },
    { subject: 'Seollal : la tradition qui peut te rapporter de l\'argent', hangeul: '설날', title: 'Seollal',
      hook: 'Chuseok a une fête sœur : Seollal, le nouvel an lunaire, et elle a ses propres règles (et ses propres avantages).',
      related: { label: 'Découvre les 5 fêtes coréennes incontournables, dont Seollal.', cta: 'Lire l\'anecdote', url: 'https://koreanstories.fr/anecdote13.html', image: null }, html:
      `<p><strong>Seollal</strong> (설날) est le nouvel an lunaire coréen, l'autre grande fête familiale du pays avec Chuseok. Toute la famille se réunit, souvent en hanbok, pour un rituel bien précis.</p>
       <p>Le geste central s'appelle le <strong>sebae</strong> (세배) : les plus jeunes font une révérence profonde devant les aînés, qui leur donnent en retour de l'argent (<strong>세뱃돈</strong>, sebaetdon) accompagné de quelques mots de sagesse (<strong>덕담</strong>, dokdam).</p>
       <p>Le plat obligatoire est le <strong>tteokguk</strong> (떡국), une soupe de gâteaux de riz, et selon la tradition, en manger un bol le jour de Seollal fait symboliquement gagner un an d'âge !</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>새해 복 많이 받으세요</strong> (saehae bok mani badeuseyo) : « bonne année », la formule qu'on utilise précisément à Seollal.</p>` },
    { subject: 'Le jjimjilbang, ou comment les Coréens réinventent la détente', hangeul: '찜질방', title: 'Le jjimjilbang',
      hook: 'Un sauna, une salle de sieste collective et des œufs cuits à la vapeur, ouvert 24h/24, bienvenue au jjimjilbang.',
      related: { label: 'Suis Emma dans son premier jjimjilbang coréen.', cta: 'Lire l\'histoire', url: 'https://koreanstories.fr/histoire28.html', image: 'https://koreanstories.fr/img/email/nb/histoire28.jpg' }, html:
      `<p>Le <strong>jjimjilbang</strong> (찜질방) est un établissement de bains publics et de sauna, immense institution du quotidien coréen. Zones de bains séparées par sexe, mais espaces communs (saunas, salle de repos, restauration) mixtes, ouverts jour et nuit.</p>
       <p>Le détail qui ne trompe pas : la fameuse serviette pliée en forme d'oreilles de mouton (<strong>양머리</strong>, yangmeori) que tout le monde porte sur la tête. On y trouve aussi des saunas à thème (sel, charbon, glace), et deux en-cas incontournables : l'œuf cuit à la vapeur et le <strong>sikhye</strong> (식혜), une boisson sucrée au riz.</p>
       <p>Beaucoup de Coréens y passent la nuit, moins cher qu'un hôtel, et un vrai moment de détente entre amis ou en famille, pas juste un lieu d'hygiène.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>찜질방 가자!</strong> (jjimjilbang gaja !) : « allons au jjimjilbang ! ».</p>` },
    { subject: 'Le soju, une boisson qui suit ses propres règles de politesse', hangeul: '회식', title: 'Le soju & le hoesik',
      hook: 'En Corée, refuser de servir le soju à deux mains à son patron n\'est pas un détail, c\'est une vraie faute de politesse.',
      related: { label: 'L\'histoire complète du soju et des codes du hoesik, sur le blog.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/blog-soju-hoesik-culture-coreenne.html', image: null }, html:
      `<p>Le <strong>soju</strong> (소주) est l'alcool le plus vendu au monde en volume, devant la vodka, et pourtant presque personne n'en boit en dehors de la Corée. Distillé à l'origine à partir de riz, il titre aujourd'hui le plus souvent entre 16 et 20°, bien loin des 45° d'avant les années 1960.</p>
       <p>Il est indissociable du <strong>hoesik</strong> (회식), le repas d'entreprise qui soude l'équipe autant qu'il entretient la hiérarchie, rarement en une seule étape : un dîner (1차), suivi très souvent d'un 2차 dans un bar ou un karaoké. S'y ajoutent des règles précises : on sert le verre du plus âgé à deux mains, et on détourne légèrement la tête pour boire devant un supérieur.</p>
       <p>Autre incontournable des soirées coréennes : le <strong>somaek</strong> (소맥), mélange de soju et de bière, une tradition presque aussi codifiée que le service du soju pur.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>한 잔 받으세요</strong> (han jan badeuseyo) : « acceptez un verre », la phrase-clé de tout hoesik.</p>` },
    { subject: 'Pourquoi tous les hommes coréens disparaissent 18 à 21 mois', hangeul: '군대', title: 'Le service militaire',
      hook: 'Chaque année, des dizaines de milliers de jeunes Coréens interrompent leur vie civile, carrière, études, groupe de K-pop compris.',
      related: { label: 'Durées, grades, et pourquoi même des membres de BTS y sont passés, sur le blog.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/blog-service-militaire-coree-armee.html', image: null }, html:
      `<p>En Corée du Sud, le <strong>service militaire</strong> (군대, gundae) est obligatoire pour presque tous les hommes valides, en général entre 18 et 21 mois selon l'arme choisie, conséquence directe de l'armistice de 1953 avec la Corée du Nord, jamais suivi d'un traité de paix.</p>
       <p>Le sujet dépasse largement l'armée elle-même : plusieurs acteurs et membres de groupes de K-pop ont dû suspendre leur carrière le temps de leur service, un vrai événement médiatique à chaque fois. Il a aussi donné naissance à tout un folklore partagé, les <strong>군대 이야기</strong> (« histoires d'armée ») que tout homme coréen raconte (et enjolive) toute sa vie.</p>
       <p>Expression culte qui en découle : <strong>고무신 거꾸로 신다</strong> (gomusin geokkuro sinda), « porter ses chaussons en caoutchouc à l'envers », désigne une compagne qui rompt unilatéralement pendant le service de son copain.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>말년</strong> (mallyeon), la dernière ligne droite du service, réputée la période la plus détendue.</p>` },

    /* ── Anciennes éditions datées, remises dans le fonds permanent ────────
       Le mécanisme des dates reste disponible (voir sendNewsletterEdition) :
       une édition portant un champ `date` ne part que ce jour-là. Mais depuis
       le passage à un envoi unique le jeudi, une date qui ne tombe pas un jeudi
       ne se déclenche jamais — ces huit numéros étaient devenus injouables.
       Ils tournent désormais comme les autres. */
    { subject: 'En Corée, un bébé né le 31 décembre avait deux ans le lendemain', hangeul: '나이', title: 'L\'âge coréen',
      hook: 'La Corée a officiellement changé de façon de compter les âges en 2023. Officiellement.',
      related: { label: 'Les trois âges coréens, la loi de 2023, et comment calculer le tien, sur le blog.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/blog-age-coreen-explique.html', image: null }, html:
      `<p>Jusqu'à récemment, un Coréen pouvait avoir trois âges en même temps. Le <strong>세는 나이</strong> (l'âge « compté ») : on naît à 1 an, et tout le monde prend une année ensemble le 1er janvier. Le <strong>연 나이</strong> (l'âge « d'année ») : année en cours moins année de naissance. Et le <strong>만 나이</strong>, l'âge international, celui qui change le jour de ton anniversaire.</p>
       <p>D'où l'anomalie la plus citée : un bébé né le 31 décembre naissait à 1 an et passait à 2 ans le lendemain matin. Le 28 juin 2023, une loi a fait du 만 나이 la référence officielle dans tous les documents administratifs et juridiques.</p>
       <p>Sauf que la vie quotidienne ne se réforme pas par décret. L'entrée à l'école, le service militaire, l'achat d'alcool et de tabac suivent toujours l'année de naissance, et dans une conversation, beaucoup de Coréens continuent de donner leur âge « compté ». C'est pour ça qu'on te demandera ton âge très tôt : ce n'est pas de l'indiscrétion, c'est ce qui décide de la façon dont on va te parler.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>몇 살이에요?</strong> (myeot sarieyo) : « quel âge as-tu ? ». La question qui arrive dans les cinq premières minutes.</p>` },

    { subject: 'Pourquoi les Coréens ne s\'appellent presque jamais par leur prénom', hangeul: '오빠', title: 'Oppa, unnie, hyung, noona',
      hook: 'En Corée, l\'âge ne sert pas qu\'à souffler des bougies : il décide du mot par lequel on s\'adresse à quelqu\'un.',
      related: { label: 'Les quatre titres, leurs pièges, et ce qu\'ils disent de la société coréenne, sur le blog.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/blog-oppa-unnie-hyung-noona.html', image: null }, html:
      `<p>En coréen, appeler un aîné par son seul prénom est presque impensable. On utilise un titre, et il dépend de deux choses : ton sexe et celui de la personne. Une femme dit <strong>오빠</strong> à un homme plus âgé et <strong>언니</strong> à une femme plus âgée. Un homme dit <strong>형</strong> à un homme plus âgé et <strong>누나</strong> à une femme plus âgée. Quatre mots pour une seule situation française : « lui, il est plus vieux que moi ».</p>
       <p>À l'origine, ces mots désignent des frères et sœurs, d'où le <strong>동생</strong> (le cadet) en face. Mais ils débordent largement la famille : entre amis, entre voisins, dans un groupe de K-pop. À l'école et au bureau, un autre couple prend le relais, <strong>선배</strong> et <strong>후배</strong>, l'ancien et le nouveau, qui ne dépend plus de l'âge mais de l'année d'arrivée.</p>
       <p>Le piège classique pour les apprenants : une femme appelle aussi son copain ou son mari <strong>오빠</strong>. Le même mot veut dire « grand frère » ou « chéri » selon le contexte. Et c'est exactement pour ça que la question de l'âge tombe si vite dans une première conversation : sans la réponse, personne ne sait comment s'adresser à l'autre.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>언니</strong> (eonni), en Corée, on l'emploie aussi pour s'adresser à une vendeuse ou à une serveuse un peu plus âgée que soi.</p>` }
  ],
  histoire: [
    { subject: 'Le roi qui a inventé un alphabet pour que tout le monde sache lire', hangeul: '세종대왕', title: 'Le roi Sejong le Grand',
      hook: 'Un roi qui invente un alphabet en quelques années pour que TOUT le monde puisse lire, dans l\'Histoire, ça n\'arrive presque jamais.',
      related: { label: 'L\'anecdote complète du Roi Sejong et de l\'invention du Hangeul.', cta: 'Lire l\'anecdote', url: 'https://koreanstories.fr/anecdote1.html', image: null }, html:
      `<p>En 1443, le roi <strong>Sejong</strong> (세종, 1397-1450), quatrième souverain de la dynastie Joseon, fait créer le <strong>hangeul</strong> (한글) : un alphabet pensé pour que le peuple, qui n'avait pas accès aux caractères chinois classiques réservés à l'élite lettrée, puisse enfin lire et écrire facilement.</p>
       <p>Le système est publié en 1446 dans le <em>Hunminjeongeum</em> (훈민정음, « les sons corrects pour l'instruction du peuple »). Les formes des consonnes imitent la position de la bouche et de la langue en les prononçant, un alphabet conçu scientifiquement, chose rarissime dans l'histoire de l'écriture.</p>
       <p>Le 9 octobre, jour du Hangeul (한글날), est aujourd'hui férié en Corée du Sud pour célébrer cette invention.</p>
       <p style="font-size:13px;color:#475E78">Sans Sejong, tu ne lirais pas les leçons de Korean Stories en hangeul aujourd'hui !</p>` },
    { subject: 'Joseon, cinq siècles qui ont façonné la Corée', hangeul: '조선', title: 'La dynastie Joseon',
      hook: 'Cinq siècles. Une seule dynastie. La Corée moderne lui doit (presque) tout, de la langue aux dramas historiques.',
      related: { label: 'Un texte de lecture niveau B2 sur la vie quotidienne sous la dynastie Joseon.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/lect-b2-1.html', image: null }, html:
      `<p>La dynastie <strong>Joseon</strong> (조선, 1392-1897) est la plus longue de l'histoire coréenne : plus de cinq siècles, fondée par le général <strong>Yi Seong-gye</strong>.</p>
       <p>Elle installe le confucianisme comme doctrine d'État, structurant en profondeur la société : respect des aînés, importance de l'éducation et des examens d'État (<strong>gwageo</strong>), hiérarchie stricte entre classes sociales (yangban, roturiers).</p>
       <p>C'est aussi l'âge d'or culturel et scientifique du pays sous Sejong (hangeul, astronomie, imprimerie), et la période où Séoul (alors Hanyang) devient capitale, avec la construction du palais <strong>Gyeongbokgung</strong>, toujours visitable aujourd'hui.</p>
       <p style="font-size:13px;color:#475E78">Beaucoup de dramas historiques coréens (« sageuk », 사극) se déroulent sous Joseon.</p>` },
    { subject: 'Les Trois Royaumes : aux origines de la Corée', hangeul: '삼국시대', title: 'Les Trois Royaumes',
      hook: 'Avant qu\'il n\'y ait « la Corée », il y en avait trois, qui se disputaient la péninsule depuis des siècles.',
      related: { label: 'Découvre toutes nos histoires en coréen : BD, articles et podcasts, du niveau A1 au B2.', cta: 'Explorer', url: 'https://koreanstories.fr/histoires.html', image: null }, html:
      `<p>Avant l'unification, la péninsule coréenne était partagée entre trois royaumes rivaux, du 1er siècle avant J.-C. au 7e siècle : <strong>Goguryeo</strong> (au nord, le plus vaste, jusqu'en Mandchourie), <strong>Baekje</strong> (au sud-ouest, réputé pour son raffinement artistique) et <strong>Silla</strong> (au sud-est).</p>
       <p>C'est Silla qui finit par unifier la péninsule en 668, alliée à la dynastie chinoise Tang, donnant naissance à la période de « Silla unifié ».</p>
       <p>Cette ère a laissé un immense patrimoine : tombes royales de Gyeongju (ancienne capitale de Silla, aujourd'hui classée UNESCO), bouddhisme florissant, et les bases du système d'écriture et d'administration qui influenceront toute la suite de l'histoire coréenne.</p>
       <p style="font-size:13px;color:#475E78">Le nom « Corée » lui-même vient de <strong>Goryeo</strong> (고려), la dynastie qui succède à Silla en 918.</p>` },
    { subject: 'Une frontière tracée sans qu\'un seul Coréen soit consulté', hangeul: '분단', title: 'La division de la Corée',
      hook: 'En 1945, une ligne a été tracée sur une carte sans qu\'aucun Coréen ne soit consulté. 80 ans plus tard, elle est toujours là.',
      related: { label: 'Un texte de lecture niveau B2 sur l\'histoire de la division Nord-Sud.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/lect-b2-4.html', image: null }, html:
      `<p>En 1945, la libération de la Corée de l'occupation japonaise (1910-1945) s'accompagne d'une division du pays au 38e parallèle, entre une zone d'occupation soviétique au nord et américaine au sud, décision prise sans consultation du peuple coréen, dans le contexte de la guerre froide naissante.</p>
       <p>Cette division se durcit avec la fondation de deux États séparés en 1948, puis la <strong>guerre de Corée</strong> (1950-1953), qui fait des millions de victimes et se termine par un armistice, jamais suivi d'un traité de paix formel à ce jour.</p>
       <p>La <strong>zone démilitarisée</strong> (DMZ), l'une des frontières les plus surveillées au monde, sépare toujours aujourd'hui la Corée du Nord et la Corée du Sud.</p>
       <p style="font-size:13px;color:#475E78">Un sujet sensible et encore très présent dans la société sud-coréenne d'aujourd'hui.</p>` },
    { subject: 'Le mythe qui explique pourquoi la Corée existe depuis 4000 ans', hangeul: '단군', title: 'Dangun, le mythe fondateur',
      hook: 'Un ours transformé en femme, un fils du ciel, et un royaume vieux de plus de 4000 ans : voici comment naît la légende de la Corée.',
      related: { label: 'Découvre toutes nos histoires en coréen : BD, articles et podcasts, du niveau A1 au B2.', cta: 'Explorer', url: 'https://koreanstories.fr/histoires.html', image: null }, html:
      `<p>Selon la légende fondatrice de la Corée, <strong>Hwanung</strong> (환웅), fils du roi céleste, descend sur terre. Un ours et un tigre, qui rêvent de devenir humains, lui demandent de l'aide, à condition de survivre 100 jours dans une grotte en ne mangeant que de l'armoise et de l'ail.</p>
       <p>Seul l'ours tient bon : il se transforme en femme, <strong>Ungnyeo</strong> (웅녀), épouse Hwanung, et leur fils <strong>Dangun</strong> (단군) fonde en 2333 av. J.-C. le royaume de <strong>Gojoseon</strong> (고조선), premier royaume coréen de l'histoire.</p>
       <p>Ce mythe, enseigné à tous les écoliers coréens, est célébré chaque 3 octobre lors du <strong>Gaecheonjeol</strong> (개천절, jour de la fondation nationale), un jour férié en Corée du Sud, encore aujourd'hui.</p>
       <p style="font-size:13px;color:#475E78">Les historiens débattent encore des dates exactes de Gojoseon, mais le mythe, lui, reste une pierre fondatrice de l'identité coréenne.</p>` },
    { subject: 'Le jour où toute la Corée a dit non, en même temps', hangeul: '삼일운동', title: 'Le mouvement du 1er mars',
      hook: 'Le 1er mars 1919, des millions de Coréens sont descendus dans la rue au même moment, dans tout le pays, pour dire un seul mot : liberté.',
      related: { label: 'Découvre toutes nos histoires en coréen : BD, articles et podcasts, du niveau A1 au B2.', cta: 'Explorer', url: 'https://koreanstories.fr/histoires.html', image: null }, html:
      `<p>En 1910, la Corée est annexée par le Japon, qui met fin à la dynastie Joseon. Le 1er mars 1919, 33 représentants coréens lisent publiquement à Séoul une <strong>déclaration d'indépendance</strong> (독립선언서), le point de départ d'un mouvement de protestation pacifique sans précédent.</p>
       <p>Des manifestations éclatent dans presque toutes les provinces du pays, réunissant selon les estimations près de deux millions de participants dans les semaines qui suivent, réprimées avec une grande brutalité par les autorités coloniales japonaises.</p>
       <p>Ce mouvement mène directement à la création d'un gouvernement provisoire coréen en exil à Shanghai. <strong>Yu Gwan-sun</strong> (유관순), lycéenne activiste morte en prison après y avoir participé, est aujourd'hui une héroïne nationale étudiée par tous les écoliers.</p>
       <p style="font-size:13px;color:#475E78">Le 1er mars (삼일절, Samiljeol) est un jour férié en Corée du Sud, en mémoire de ce mouvement.</p>` },
    { subject: 'La ville que les Coréens surnomment « le musée sans toit »', hangeul: '경주', title: 'Gyeongju, capitale de Silla',
      hook: 'Pendant près de mille ans, cette ville a été la capitale d\'un royaume entier, aujourd\'hui, on peut encore marcher sur ses vestiges, en pleine rue.',
      related: { label: 'Le guide complet de Gyeongju, l\'ancienne capitale de Silla, sur le blog.', cta: 'Lire le guide', url: 'https://koreanstories.fr/blog-gyeongju-guide-voyage.html', image: null }, html:
      `<p><strong>Gyeongju</strong> (경주) fut la capitale du royaume de <strong>Silla</strong> (신라) pendant près de mille ans, de 57 av. J.-C. jusqu'à sa chute en 935 apr. J.-C. l'un des Trois Royaumes qui se partageaient autrefois la péninsule coréenne.</p>
       <p>Les Coréens la surnomment <strong>지붕 없는 박물관</strong> (jibung eomneun bangmulgwan), « le musée sans toit » : les vestiges archéologiques (temples, tombeaux royaux, observatoire) y sont si nombreux qu'on en croise à ciel ouvert, en pleine ville, sans qu'aucun bâtiment de musée ne les encadre.</p>
       <p>Parmi les incontournables : les temples <strong>Bulguksa</strong> et <strong>Seokguram</strong> (classés UNESCO, entrée gratuite depuis 2023), les tumulus royaux de <strong>Daereungwon</strong>, et le bassin de <strong>Donggung Wolji</strong>, l'un des plus beaux reflets nocturnes du pays, pavillons illuminés doublés dans l'eau.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>지붕 없는 박물관</strong> (jibung eomneun bangmulgwan), le surnom de Gyeongju, « le musée sans toit ».</p>` },

    /* ── Éditions DATÉES (quinzaine du 13 au 29 août 2026) ────────────────── */
    { subject: 'Le jour où la Corée a récupéré son nom', hangeul: '광복절', title: 'Gwangbokjeol, le 15 août coréen',
      hook: 'Le 15 août 1945 à midi, une voix inconnue sort des radios : l\'empereur du Japon annonce la capitulation. Trente-cinq ans de colonisation s\'arrêtent là.',
      related: { label: 'Ce que la libération a déclenché dans les semaines suivantes : la frontière la plus fermée du monde.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/blog-dmz-frontiere-corees.html', image: null }, html:
      `<p>Le <strong>광복절</strong> (gwangbokjeol) est le jour férié le plus chargé de sens du calendrier coréen. Son nom se lit en trois idées : 광 (la lumière), 복 (le retour), 절 (la fête) : « le jour où la lumière est revenue ».</p>
       <p>Ce que la Corée récupère ce jour-là dépasse largement un territoire. Pendant la colonisation japonaise (1910-1945), l'enseignement du coréen est progressivement écarté des écoles, les grands journaux en coréen sont fermés, et les familles sont poussées à adopter un nom japonais. Une société savante travaillait en secret au premier grand dictionnaire de la langue : ses membres sont arrêtés en 1942, le manuscrit disparaît, et ne réapparaît qu'en 1945, dans un entrepôt de la gare de Séoul.</p>
       <p>Détail que peu de gens connaissent : le 15 août porte deux anniversaires. En 1945, la libération ; en 1948, jour pour jour, la proclamation de la République de Corée. C'est aussi l'un des très rares jours fériés célébrés des deux côtés de la frontière, au Nord, il s'appelle « le jour de la libération de la patrie ».</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>태극기</strong> (taegeukgi), le drapeau coréen, que les familles accrochent à leur fenêtre ce jour-là.</p>` },

    { subject: 'Le grand palais de Séoul a été détruit deux fois, et le chantier n\'est pas fini', hangeul: '경복궁', title: 'Gyeongbokgung',
      hook: 'Quand tu visites Gyeongbokgung aujourd\'hui, tu regardes un chantier commencé il y a plus de trente ans, et prévu pour durer encore vingt.',
      related: { label: 'Emma visite le palais royal en hanbok, la BD, avec audio et traduction.', cta: 'Lire la BD', url: 'https://koreanstories.fr/histoire29-bd.html', image: 'https://koreanstories.fr/img/email/nb/histoire29.jpg' }, html:
      `<p><strong>경복궁</strong> (Gyeongbokgung, « le palais du bonheur resplendissant ») sort de terre en 1395, trois ans après la fondation de la dynastie Joseon. C'est le palais principal du royaume : le centre politique du pays.</p>
       <p>Il brûle en 1592, pendant l'invasion japonaise. Et là commence l'anomalie : au lieu d'être relevé, il reste en ruines pendant près de trois siècles. Il faut attendre les années 1860 et la volonté d'un régent, le Daewongun, pour qu'on le reconstruise, un chantier si colossal qu'il vide les caisses de l'État.</p>
       <p>Quarante ans plus tard, la colonisation japonaise le démonte presque entièrement et fait bâtir juste devant l'immense bâtiment du Gouvernement général, qui masque le palais depuis la rue. Ce bâtiment-là n'a été démoli qu'en 1995. Depuis, la Corée reconstruit, pavillon par pavillon, sur plans anciens : la porte principale, <strong>광화문</strong>, a retrouvé son bois et son emplacement d'origine en 2010.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>궁</strong> (gung) : « palais ». Tu le retrouves dans les cinq palais de Séoul : 경복궁, 창덕궁, 창경궁, 덕수궁, 경희궁.</p>` },

    { subject: 'En 1998, des millions de Coréens ont donné leur or à l\'État', hangeul: '기적', title: 'Le miracle du fleuve Han',
      hook: 'Le « miracle du fleuve Han » a un nom de conte de fées. Dans les faits, c\'est l\'histoire d\'un pays qui a vidé ses tiroirs.',
      related: { label: 'Le miracle du Han raconté en coréen, en lecture guidée niveau B1.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/lect-b1-1.html', image: null }, html:
      `<p><strong>한강의 기적</strong> (hangang-ui gijeok), « le miracle du fleuve Han », désigne la transformation économique de la Corée du Sud entre les années 1960 et 1990. Au début des années 1960, le revenu annuel par habitant y était inférieur à cent dollars : un pays sorti de la guerre, sans ressources et sans industrie. Il dépasse aujourd'hui les trente mille dollars.</p>
       <p>Deux dates disent l'ampleur du basculement. En 1996, la Corée du Sud entre à l'OCDE. En 2010, elle devient le premier pays de l'histoire à passer du statut de bénéficiaire de l'aide internationale à celui de pays donateur.</p>
       <p>Et puis il y a 1997. La crise financière asiatique frappe, le pays doit être renfloué par le FMI, et il se passe alors quelque chose de difficile à imaginer ailleurs : une campagne nationale invite les Coréens à donner leur or personnel, alliances, médailles, bagues de bébé, pour rembourser la dette. Plus de trois millions de personnes y participent, et environ 227 tonnes d'or sont collectées.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>기적</strong> (gijeok) : « miracle ». Le même fleuve qu'il y a deux semaines, une tout autre histoire.</p>` }
  ],
  actu: [
    { subject: 'La Hallyu : comment la Corée a conquis le monde', hangeul: '한류', title: 'La vague coréenne',
      hook: 'En 1997, la Corée du Sud était en pleine crise financière. 25 ans plus tard, elle exporte sa culture dans le monde entier. Comment ?',
      related: { label: 'Un vrai article de presse coréen sur la Hallyu, expliqué et traduit.', cta: 'Lire l\'article', url: 'https://koreanstories.fr/presse7.html', image: 'https://koreanstories.fr/img/email/presse7.jpg' }, html:
      `<p>La <strong>Hallyu</strong> (한류, « vague coréenne ») désigne l'essor mondial de la culture populaire sud-coréenne depuis la fin des années 1990 : d'abord les dramas dans le reste de l'Asie, puis la K-pop et le cinéma à l'échelle planétaire (Parasite, Squid Game, BTS, BLACKPINK…).</p>
       <p>Ce succès s'appuie sur un vrai soutien de l'État coréen à ses industries culturelles depuis la crise financière de 1997, où le pays a fait le pari de la « soft power » comme relais de croissance.</p>
       <p>Résultat : la demande pour apprendre le coréen a explosé dans le monde entier ces dernières années, et si tu lis ceci, tu en fais sûrement partie !</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>한류 팬이에요</strong> (hallyu paenieyo) : « je suis fan de la Hallyu ».</p>` },
    { subject: 'Pourquoi les Coréens adorent les cafés à thème', hangeul: '카페', title: 'La culture des cafés',
      hook: 'À Séoul, il existe littéralement un café pour chaque obsession possible. Toi aussi, tu as ta place quelque part.',
      related: { label: 'Retrouve Mina dans un café coréen, en BD, avec audio et traduction.', cta: 'Lire la BD', url: 'https://koreanstories.fr/histoire32-bd.html', image: 'https://koreanstories.fr/img/email/nb/histoire32.jpg' }, html:
      `<p>La Corée du Sud compte l'une des plus fortes densités de cafés au monde, en particulier à Séoul. Mais au-delà du café lui-même, ce sont des lieux de vie : on y étudie, on y travaille, on y retrouve des amis pendant des heures.</p>
       <p>Le pays s'est aussi fait une spécialité des <strong>cafés à thème</strong> : cafés à chats ou à chiens, cafés Lego, cafés dédiés à un groupe de K-pop, cafés robots... Le décor devient souvent aussi important que la boisson, pensé pour être partagé sur les réseaux sociaux.</p>
       <p>C'est aussi le reflet d'une vraie compétition entre commerces : pour se démarquer, les cafés innovent sans cesse sur l'ambiance et le concept plutôt que sur le prix.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>카페에 가요</strong> (kapeae gayo) : « je vais au café ».</p>` },
    { subject: 'Les webtoons, la BD qui se lit sur ton téléphone', hangeul: '웹툰', title: 'Le phénomène webtoon',
      hook: 'Pas de pages à tourner, pas de format fixe : la BD coréenne a réinventé ses propres règles, pensées pour ton téléphone.',
      related: { label: 'Lis un vrai webtoon coréen, en lecture guidée avec vocabulaire expliqué.', cta: 'Lecture guidée', url: 'https://koreanstories.fr/histoire22.html', image: 'https://koreanstories.fr/img/email/nb/histoire22.jpg' }, html:
      `<p>Le <strong>webtoon</strong> (웹툰) est un format de bande dessinée numérique né en Corée dans les années 2000 : lecture verticale, en scrollant sur le téléphone, souvent en couleur et parfois animée, pensé dès le départ pour le mobile plutôt qu'adapté du papier.</p>
       <p>Des plateformes comme Naver Webtoon ou Kakao Webtoon publient des milliers de séries, beaucoup gratuites (avec un système d'épisodes en avance-première payants), couvrant tous les genres : romance, fantasy, thriller, tranche de vie.</p>
       <p>De nombreux dramas et films à succès (comme <em>Sweet Home</em> ou <em>The Uncanny Counter</em>) sont aujourd'hui adaptés de webtoons, un vrai pilier de l'industrie culturelle coréenne.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>웹툰 봐요?</strong> (weptun bwayo?) : « tu lis des webtoons ? ».</p>` },
    { subject: '빨리빨리 : vivre à la vitesse coréenne', hangeul: '빨리빨리', title: 'La culture du « vite, vite »',
      hook: 'La livraison en 30 minutes n\'est pas née par hasard en Corée. Ça a même un nom : 빨리빨리.',
      related: { label: 'Écoute un épisode de podcast sur la culture du ppalli-ppalli, en coréen naturel.', cta: 'Écouter le podcast', url: 'https://koreanstories.fr/podcast5.html', image: null }, html:
      `<p>Impossible de comprendre la Corée moderne sans connaître le <strong>ppalli-ppalli</strong> (빨리빨리, « vite vite ») : cette exigence de rapidité qu'on retrouve dans la livraison ultra-rapide, l'un des internets les plus rapides au monde, ou l'impatience générale dans la vie quotidienne.</p>
       <p>Cette culture a largement porté le développement économique fulgurant du pays depuis les années 1960 (le fameux « miracle sur le fleuve Han »). Mais elle a aussi un revers : un rythme de travail parmi les plus soutenus des pays de l'OCDE, et une pression sociale forte.</p>
       <p>D'où l'intérêt croissant, chez les jeunes générations, pour des concepts plus lents : le « <strong>워라밸</strong> » (work-life balance) ou la « vie lente » (소확행, « petit bonheur certain »).</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>빨리빨리!</strong> (ppalli-ppalli), l'expression que tu entendras partout en Corée.</p>` },
    { subject: 'Ce qu\'il se passe vraiment avant qu\'un groupe de K-pop débute', hangeul: '아이돌', title: 'L\'industrie des idols',
      hook: 'Avant de monter sur scène, un idol de K-pop s\'entraîne en moyenne plusieurs années. Bienvenue dans le système des trainees.',
      related: { label: 'Plonge dans le monde de la K-pop, expliqué en coréen (niveau B1).', cta: 'Lire l\'article', url: 'https://koreanstories.fr/lect-b1-2.html', image: null }, html:
      `<p>Derrière chaque groupe de K-pop se cache un système bien rodé : les grandes agences (SM, YG, JYP, HYBE...) repèrent de jeunes talents via des castings, parfois dans le monde entier, dès l'adolescence, et les signent comme <strong>trainees</strong> (연습생, yeonseupsaeng).</p>
       <p>S'ensuivent des années d'entraînement intensif, chant, danse, langues, parfois à l'étranger, avant qu'une petite fraction seulement ne <strong>débute</strong> (데뷔, debwi). C'est l'agence qui compose le groupe et façonne son concept, pas les membres eux-mêmes.</p>
       <p>Ce système explique les chorégraphies ultra-synchronisées et les univers visuels léchés à chaque comeback, mais il est aussi critiqué pour la pression et la compétition qu'il impose aux trainees.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>데뷔</strong> (debwi, de l'anglais « debut »), le grand jour où un trainee devient enfin officiellement idol.</p>` },
    { subject: 'Ces mots « anglais » que seuls les Coréens comprennent', hangeul: '콩글리시', title: 'Le Konglish',
      hook: 'Si tu commandes un « hand-phone » ou demandes le « service » en Corée, tu parles peut-être déjà un peu konglish sans le savoir.',
      related: { label: 'Le blog explore 20 mots konglish et 2 vagues d\'histoire linguistique, de 하드캐리 à 화이팅.', cta: 'Lire l\'article complet', url: 'https://koreanstories.fr/blog-konglish-mots-anglais-coreens.html', image: null }, html:
      `<p>Le <strong>konglish</strong> (콩글리시, contraction de 한국 « Corée » et « English ») désigne des mots empruntés à l'anglais, mais utilisés en coréen avec un sens différent, ou carrément inventés.</p>
       <p>Exemples : <strong>핸드폰</strong> (haendeu-pon, « hand phone ») pour téléphone portable, <strong>서비스</strong> (seobiseu, « service ») pour un petit cadeau offert par un commerce (pas le service client !), ou <strong>아이쇼핑</strong> (ai-syoping, « eye shopping ») pour le lèche-vitrines.</p>
       <p>Ce ne sont pas des erreurs : c'est une vraie composante créative du coréen parlé moderne, et de quoi surprendre un anglophone la première fois qu'il les entend.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>화이팅!</strong> (hwaiting, de « fighting »), un encouragement, pas une bagarre !</p>` },

    /* ── Éditions DATÉES (quinzaine du 13 au 29 août 2026) ────────────────── */
    { subject: 'La plus grande terrasse de Séoul est gratuite et fait 41 km de long', hangeul: '한강', title: 'Le fleuve Han, l\'été',
      hook: 'À Séoul, l\'été, le rendez-vous du samedi soir n\'est ni un bar ni un restaurant : c\'est une pelouse au bord du fleuve.',
      related: { label: 'Tente, photos et ramyeon de minuit au bord du Han, la BD niveau B1, avec audio.', cta: 'Lire la BD', url: 'https://koreanstories.fr/histoire38-bd.html', image: 'https://koreanstories.fr/img/email/nb/histoire38.jpg' }, html:
      `<p>Le <strong>한강</strong> (hangang) traverse Séoul sur une quarantaine de kilomètres, et la ville a transformé ses deux berges en une douzaine de parcs publics ouverts à tous. L'été, quand la chaleur et l'humidité rendent la journée pénible, tout se déplace au soir : on loue une natte, on s'installe sur l'herbe, et on y reste.</p>
       <p>Deux institutions rendent la chose typiquement coréenne. La première : les supérettes des parcs ont des machines à eau bouillante, faites pour cuire un <strong>라면</strong> sur place, le « ramyeon du Han » est un plat à part entière dans l'imaginaire local. La seconde : la livraison. On commande son poulet frit depuis la pelouse et on donne un repère au livreur (« près du troisième lampadaire »), qui traverse le parc pour venir jusqu'à la couverture.</p>
       <p>Au coucher du soleil, le pont de Banpo se met à cracher de l'eau éclairée sur toute sa longueur, la plus longue fontaine sur pont du monde. C'est gratuit, ça dure une vingtaine de minutes, et ça se regarde assis dans l'herbe.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>한강</strong> (hangang), on l'explique le plus souvent comme « le grand fleuve », 한 valant ici « grand ».</p>` },

    { subject: 'Le mot coréen qui est entré dans le dictionnaire anglais', hangeul: '먹방', title: 'Le mukbang',
      hook: 'Deux syllabes, un mot qui n\'existait pas il y a quinze ans, et qui a fini dans l\'Oxford English Dictionary.',
      related: { label: 'Pourquoi les Coréens filment leurs repas : l\'anecdote complète.', cta: 'Lire l\'anecdote', url: 'https://koreanstories.fr/anecdote17.html', image: null }, html:
      `<p><strong>먹방</strong> (meokbang) est une contraction : 먹는 방송, « l'émission où l'on mange ». Le principe tient en une phrase, quelqu'un se filme en train de manger, face caméra, et des milliers de personnes regardent.</p>
       <p>Le format naît vers 2009-2010 sur les plateformes de streaming coréennes, où les spectateurs peuvent envoyer de l'argent en direct. L'explication la plus souvent avancée est sociale : la Corée compte de plus en plus de foyers d'une seule personne, et le repas, qui est un moment collectif dans la culture coréenne, se retrouve pris seul. Le mukbang remet quelqu'un en face.</p>
       <p>Le mot a voyagé tel quel : « mukbang » est entré dans l'Oxford English Dictionary en 2021, sans traduction. Le format a même créé ses dérivés, le <strong>쿡방</strong> (l'émission où l'on cuisine), et les versions ASMR où le son compte plus que la nourriture.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>방송</strong> (bangsong) : « émission, diffusion ». C'est le 방 que tu retrouves dans 먹방.</p>` },

    { subject: 'En Corée, le meilleur repas chaud à 3 € est vendu dans une supérette', hangeul: '편의점', title: 'Le pyeonuijeom',
      hook: 'Un repas chaud, un colis à récupérer, une carte de transport rechargée et un café : la même boutique, à trois heures du matin.',
      related: { label: 'Mina et Joon à la supérette à 23 h, la BD niveau A1, avec audio et traduction.', cta: 'Lire la BD', url: 'https://koreanstories.fr/histoire5-bd.html', image: 'https://koreanstories.fr/img/email/nb/histoire5.jpg' }, html:
      `<p>Le <strong>편의점</strong> (pyeonuijeom) est la supérette de quartier coréenne, et la Corée du Sud en compte plus de cinquante mille, l'une des densités les plus fortes au monde. Dans certains quartiers de Séoul, tu en croises trois en marchant cinq minutes.</p>
       <p>La différence avec une supérette française tient à ce qu'on peut y faire. On y mange sur place : un <strong>도시락</strong> (plateau-repas complet) passé au micro-ondes, un triangle de riz à l'algue, des nouilles cuites à la machine à eau bouillante, le tout à un comptoir face à la vitrine. Et on y règle sa vie pratique : retirer un colis, recharger sa carte de transport, envoyer un bagage, retirer de l'argent.</p>
       <p>Reste le sport national du lieu : les promotions <strong>1+1</strong> et <strong>2+1</strong>, affichées partout, qui font qu'on ressort systématiquement avec une boisson de plus que prévu. La première supérette 24 h/24 du pays a ouvert à Séoul en 1989 ; il y en a aujourd'hui dans à peu près chaque rue.</p>
       <p style="font-size:13px;color:#475E78">Petit mot du jour : <strong>도시락</strong> (dosirak), le plateau-repas. Celui de la supérette est un vrai repas, pas un dépannage.</p>` }
  ]
};

// ── Palette « héros » par thème (bandeau coloré en haut de la newsletter) ────
const THEME_META = {
  culture:  { label: 'Culture',   bg: '#C9A96E', color: '#1A1208' },
  histoire: { label: 'Histoire',  bg: '#0F1B2D', color: '#D5BA8A' },
  actu:     { label: 'Tendances', bg: '#3E6B63', color: '#F5F8FF' }
};

// ── Envoi hebdomadaire d'une édition (culture / histoire / actu) ─────────────
// testRecipient : si fourni, envoie uniquement à cette adresse (test manuel)
// et n'avance PAS la rotation d'éditions partagée avec les envois réels.
/* Envoi hebdomadaire : choisit le thème à la place du cron.
   Le compteur vit dans KV et n'avance qu'aux envois réels, jamais aux tests. */
async function sendNewsletterDuJour(cron, env) {
  /* Décembre 2026 (décision de Stella, 3 décembre) : un seul e-mail par jour.
     Pendant le calendrier de l'Avent, la case du jour part à TOUS les abonnés
     et la newsletter se tait jusqu'au 25 inclus ; elle reprend le samedi 26. */
  const dParis = jourParis();
  if (dParis >= AVENT.debut && dParis <= AVENT.pauseNewsletterFin) {
    console.log('[KS] newsletter en pause : le calendrier de l\'Avent la remplace (' + dParis + ')');
    return;
  }
  /* Anti-doublon, pas anti-fréquence : 20 heures. Assez pour qu'un même cron
     qui se déclencherait deux fois dans la journée n'envoie qu'une fois ; bien
     trop court pour gêner l'envoi suivant, qui est à 48 heures au plus près
     (mardi → jeudi). */
  const HEURES_MIN = 20;
  const maintenant = new Date();
  const dernier = await env.KS_LICENSES.get('nl_dernier_envoi');
  if (dernier) {
    const ecart = (maintenant - new Date(dernier)) / 3600000;
    if (ecart < HEURES_MIN) {
      console.log(`[KS] envoi ignoré : dernier envoi il y a ${ecart.toFixed(1)} h, minimum ${HEURES_MIN} h`);
      return;
    }
  }

  /* Le jour décide du thème. Si l'expression cron n'est pas reconnue — un
     horaire modifié dans Cloudflare, par exemple — on ne s'arrête pas : on
     retombe sur un compteur tournant. Comparer le cron à une liste fermée
     pour REFUSER d'envoyer avait un défaut vicieux : changer l'horaire coupait
     tous les envois, en silence. */
  let theme = CRON_THEME[cron];
  if (!theme) {
    const n = parseInt(await env.KS_LICENSES.get('nl_rota') || '0', 10) || 0;
    theme = THEME_ROTATION[n % THEME_ROTATION.length];
    await env.KS_LICENSES.put('nl_rota', String(n + 1));
    console.log('[KS] cron non répertorié (' + cron + '), thème pris à la rotation :', theme);
  }
  await env.KS_LICENSES.put('nl_dernier_envoi', maintenant.toISOString());
  return sendNewsletterEdition(theme, env);
}

async function sendNewsletterEdition(theme, env, testRecipient = null, dateForcee = null) {
  const editions = NEWSLETTER_CONTENT[theme];
  if (!editions || !editions.length) { console.log('[KS] aucune édition pour le thème', theme); return; }

  const idxKey = `nl_idx:${theme}`;
  const idx = parseInt(await env.KS_LICENSES.get(idxKey) || '0', 10) || 0;

  /* Deux façons de choisir l'édition du jour :
     — une édition PROGRAMMÉE (champ `date`) prime, et ne part que ce jour-là ;
     — sinon on pioche dans le fonds permanent (les éditions SANS date), qui
       tourne en boucle grâce au compteur KV.
     Les crons Cloudflare tournent en UTC : on compare donc la date en UTC.
     Le compteur avance dans les deux cas — c'est lui qui fait tourner les mots
     croisés et le trio d'articles, et qui garantit que la solution de la grille
     arrive bien dans l'édition SUIVANTE (demande de Stella, 2026-08-12). */
  const aujourdhui = dateForcee || new Date().toISOString().slice(0, 10);
  const fonds = editions.filter(e => !e.date);
  const edition = editions.find(e => e.date === aujourdhui) ||
                  (fonds.length ? fonds[idx % fonds.length] : null);
  if (!edition) { console.log('[KS] aucune édition jouable pour le thème', theme); return; }
  if (!testRecipient) await env.KS_LICENSES.put(idxKey, String(idx + 1));

  const contacts = testRecipient ? [{ email: testRecipient }] : await listActiveContacts(env);
  console.log(`[KS] newsletter ${theme} · ${edition.date ? 'programmée ' + edition.date : 'fonds #' + (idx % fonds.length)} · ${contacts.length} destinataires${testRecipient ? ' (test)' : ''}`);

  // La dernière ligne de chaque édition (mot du jour / anecdote) est mise en
  // avant dans une carte « À retenir » façon fiche de vocabulaire, plutôt que
  // noyée dans le corps du texte.
  const meta = THEME_META[theme] || { label: theme, bg: '#0F1B2D', color: '#FFFFFF' };
  const JOURS = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
  const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const dj = new Date(aujourdhui + 'T12:00:00Z');
  const dateLabel = JOURS[dj.getUTCDay()] + ' ' + dj.getUTCDate() + ' ' + MOIS[dj.getUTCMonth()];
  const heroFontSize = edition.hangeul.length <= 2 ? 56 : edition.hangeul.length === 3 ? 46 : 36;
  const noteMatch = edition.html.match(/<p style="font-size:13px;color:#475E78">([\s\S]*?)<\/p>\s*$/);
  const noteHtml = noteMatch ? noteMatch[1] : '';
  const bodyHtml = noteMatch ? edition.html.slice(0, noteMatch.index).trim() : edition.html;
  // Accroche punchy affichée juste après le salut, avant le corps factuel.
  const hookHtml = edition.hook ? `<p class="t" style="font-size:17px;font-weight:700;color:#0F1B2D;line-height:1.4;margin:0 0 16px">${edition.hook}</p>` : '';

  let sent = 0, failed = 0;
  for (const contact of contacts) {
    const unsubUrl = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(contact.email);
    // Salut personnalisé par contact (prénom Resend s'il existe) — le reste
    // du corps est partagé et calculé une seule fois au-dessus de la boucle.
    const greeting = `<p style="font-weight:700;margin:0 0 10px">Salut${contact.first_name ? ' ' + contact.first_name : ''} !</p>`;
    const html = newsletterLayout({
      idx, envoi: idx * ENVOIS_PAR_SEMAINE + (RANG_SEMAINE[theme] || 0), theme,
      preheader: edition.title,
      title: edition.subject,
      kicker: '',
      hero: { word: edition.hangeul, sub: edition.title, bg: meta.bg, color: meta.color, fontSize: heroFontSize, image: edition.related?.image || null },
      bodyHtml: greeting + hookHtml + bodyHtml,
      noteHtml,
      related: edition.related,
      unsubUrl,
      dateLabel,
      jour: aujourdhui
    });
    try {
      /* Désinscription en un clic (RFC 8058). Gmail et Yahoo affichent alors le
         bouton « Se désabonner » à côté de l'expéditeur, et comptent son usage
         à la place d'un signalement en spam — c'est le levier de délivrabilité
         le moins cher qui existe pour un envoi de masse. Le POST est traité
         sans page ni e-mail d'adieu : le client mail attend juste un 200. */
      await sendEmail(contact.email, edition.subject, html, env, {
        'List-Unsubscribe': `<${unsubUrl}>, <mailto:contact@koreanstories.fr?subject=Desinscription>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      });
      sent++;
    } catch (e) {
      console.log('[KS] échec envoi newsletter à', contact.email, String(e));
      failed++;
    }
    // Petite pause pour rester sous les limites de débit de l'API Resend.
    await new Promise(r => setTimeout(r, 150));
  }
  console.log(`[KS] newsletter ${theme} terminée : ${sent} envoyés, ${failed} échecs`);
}

// ── Liste tous les contacts Resend actifs (non désinscrits), paginée ─────────
async function listActiveContacts(env) {
  const headers = { 'Authorization': `Bearer ${env.RESEND_API_KEY}` };
  let all = [];
  let after = null;
  for (let page = 0; page < 50; page++) { // garde-fou anti-boucle infinie
    const u = new URL('https://api.resend.com/contacts');
    u.searchParams.set('limit', '100');
    if (after) u.searchParams.set('after', after);
    const res = await fetch(u.toString(), { headers });
    if (!res.ok) { console.log('[KS] listActiveContacts error', res.status, await res.text()); break; }
    const data = await res.json();
    const items = data.data || [];
    all = all.concat(items.filter(c => !c.unsubscribed && c.email));
    if (!data.has_more || !items.length) break;
    after = items[items.length - 1].id;
  }
  return all;
}

// ── Retrouver la clé de licence à partir d'un objet Stripe ───────────────────────
// Essaie : index client → e-mail présent dans l'objet → e-mail récupéré via l'API
// Stripe (pour les abonnements créés avant l'index). Recrée l'index au passage.
async function findLicenseKey(obj, env) {
  const customerId = obj.customer || null;
  if (customerId) {
    const k = await env.KS_LICENSES.get('cust:' + customerId);
    if (k) return k;
  }
  let email = obj.customer_email || null;
  if (!email && customerId) email = await emailForCustomer(customerId, env);
  if (!email) return null;
  const key = await env.KS_LICENSES.get('email:' + email);
  if (key && customerId) await env.KS_LICENSES.put('cust:' + customerId, key); // backfill
  return key;
}

// ── E-mail d'un client via l'API Stripe ──────────────────────────────────────────
async function emailForCustomer(customerId, env) {
  try {
    const r = await fetch('https://api.stripe.com/v1/customers/' + customerId, {
      headers: { 'Authorization': 'Bearer ' + env.STRIPE_SECRET_KEY }
    });
    if (!r.ok) { console.log('[KS] Stripe customer fetch', r.status); return null; }
    const c = await r.json();
    return c.email || null;
  } catch (e) { console.log('[KS] emailForCustomer err', String(e)); return null; }
}

// ── Génération de clé lisible ──────────────────────────────────────────────────
// Format XXXX-XXXX-XXXX-XXXX (16 caractères). Alphabet de 32 symboles sans
// caractères ambigus (ni I/O/0/1). Aléa CRYPTOGRAPHIQUE (crypto.getRandomValues,
// pas Math.random) : imprévisible, non reproductible à partir d'un état de PRNG.
// `octet & 31` == `octet % 32` sans biais de modulo, car 32 divise 256.
/* ── Validite d'une licence ───────────────────────────────────────────────────
   Jusqu'ici une licence « monthly » etait valable tant que son statut valait
   'active', et rien d'autre. Aucune date n'etait jamais lue : offrir deux mois
   a quelqu'un obligeait donc a penser soi-meme a lui retirer l'acces, et un
   oubli transformait le geste commercial en acces a vie.

   `expiresAt` (ISO 8601) est facultatif. Absent, rien ne change : les
   abonnements Stripe restent pilotes par `status` exactement comme avant.
   Present, la cle cesse d'ouvrir passe la date, toute seule. */
function licenceExpiree(data) {
  if (!data || !data.expiresAt) return false;
  const t = Date.parse(data.expiresAt);
  return !isNaN(t) && Date.now() > t;
}

/* Un seul point de verite, utilise par les cinq controles de lecture. */
function licenceInactive(data) {
  if (!data) return true;
  if (data.type === 'monthly' && data.status !== 'active') return true;
  return licenceExpiree(data);
}

function generateKey() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let out = '';
  for (let i = 0; i < 16; i++) {
    out += chars[bytes[i] & 31];
    if (i % 4 === 3 && i < 15) out += '-';
  }
  return out;
}

// ── Vérification signature Stripe ─────────────────────────────────────────────
async function verifyStripeWebhook(payload, sigHeader, secret) {
  const parts   = sigHeader.split(',');
  const ts      = parts.find(p => p.startsWith('t=')).slice(2);
  const v1      = parts.find(p => p.startsWith('v1=')).slice(3);
  const signed  = `${ts}.${payload}`;

  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signed));
  const hex = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');

  if (hex !== v1) throw new Error('Bad signature');
  if (Math.abs(Math.floor(Date.now() / 1000) - parseInt(ts)) > 300) throw new Error('Replay');

  return JSON.parse(payload);
}

// ── Helpers ────────────────────────────────────────────────────────────────────
// Une seule source de vérité : cette liste était recopiée à l'identique à
// quatre endroits, et un en-tête ajouté ici mais oublié là-bas se traduit par
// un échec CORS silencieux côté navigateur — impossible à diagnostiquer depuis
// la page. « Range » sert au téléchargement reprenable du Livret A1.
const CORS_ALLOW_HEADERS = 'Content-Type, X-License-Key, X-Firebase-Token, Range';

// En cross-origin, le JS d'une page ne voit QUE les en-têtes listés ici. Sans
// Content-Length, la page de téléchargement ne peut afficher aucune
// progression — juste un bouton figé pendant une minute sur 53 Mo.
const CORS_EXPOSE_HEADERS = 'Content-Length, Content-Range, Accept-Ranges, ETag';

// ═════════════════════════════════════════════════════════════════════════════
// CONFORMITÉ (2026-11-30) : rétractation en ligne et accord parental
// ─────────────────────────────────────────────────────────────────────────────
// • POST /retractation : fonction de rétractation en ligne (article L221-21 du
//   Code de la consommation). Enregistre la demande, prévient l'éditeur, envoie
//   un ACCUSÉ DE RÉCEPTION au consommateur sur support durable (e-mail).
// • Accord parental des moins de 15 ans (loi Informatique et Libertés, art. 45) :
//     POST /parental/request  (jeton Firebase) : écrit au parent
//     GET  /parental?t=…      : page avec deux boutons (le GET ne décide rien :
//                               un anti-virus de messagerie qui « clique » sur
//                               le lien ne doit pas accorder ni refuser à la place du parent)
//     POST /parental/decide   : enregistre la décision
//     GET  /parental/status   : lu par le site pour (dés)activer les fonctions publiques
// • Variable à créer dans Cloudflare : PARENTAL_SECRET (chaîne aléatoire longue,
//   jamais dans le dépôt). Sans elle, les routes parentales répondent 503.
// • Rien n'est stocké de l'adresse du parent : elle sert à envoyer l'e-mail, puis disparaît.
// ═════════════════════════════════════════════════════════════════════════════
const PARENTAL_VALIDITE_JOURS = 14;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const escHtml = (v) => String(v == null ? '' : v)
  .replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function tokenB64(str) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(str)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function tokenUnB64(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
}
function egalConstant(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function signerJetonParental(payload, env) {
  const corps = tokenB64(JSON.stringify(payload));
  return corps + '.' + await hmacHex(env.PARENTAL_SECRET, corps);
}
async function lireJetonParental(token, env) {
  try {
    if (!env.PARENTAL_SECRET || !token) return null;
    const [corps, sig] = String(token).split('.');
    if (!corps || !sig) return null;
    if (!egalConstant(sig, await hmacHex(env.PARENTAL_SECRET, corps))) return null;
    const p = JSON.parse(tokenUnB64(corps));
    if (!p || !p.u || !/^[A-Za-z0-9]{10,64}$/.test(p.u)) return null;
    if (typeof p.exp !== 'number' || p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch (e) { return null; }
}

function pageHtml(titre, corpsHtml) {
  return new Response(
    '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>' + escHtml(titre) + ' · Korean Stories</title>' +
    '<style>body{font-family:system-ui,sans-serif;background:#EEF2FB;color:#0F1B2D;margin:0;padding:24px;line-height:1.6}' +
    'main{max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;box-shadow:0 6px 28px rgba(15,27,45,.12)}' +
    'h1{font-family:Georgia,serif;font-size:1.4rem;margin:0 0 .6rem}button{font:inherit;font-weight:700;border:0;border-radius:12px;padding:.85rem 1.2rem;cursor:pointer;margin:.3rem .3rem .3rem 0}' +
    '.oui{background:#0F1B2D;color:#fff}.non{background:#fff;color:#0F1B2D;border:2px solid #0F1B2D}a{color:#71582B;font-weight:600}</style></head><body><main>' +
    corpsHtml + '</main></body></html>',
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// ── Accord parental : demande ────────────────────────────────────────────────
async function handleParentalRequest(request, env, url) {
  if (!env.PARENTAL_SECRET) return corsResponse(JSON.stringify({ ok: false, error: 'not_configured' }), 503);
  const tok = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const user = await verifyFirebaseToken(tok);
  if (!user) return corsResponse(JSON.stringify({ ok: false, error: 'unauthorized' }), 401);
  if (await rateLimited(request, env, 'parental', 6, 3600)) {
    return corsResponse(JSON.stringify({ ok: false, error: 'rate_limited' }), 429);
  }
  let body = {};
  try { body = await request.json(); } catch (e) {}
  const parentEmail = String(body.parentEmail || '').trim().toLowerCase().slice(0, 120);
  const enfant = escHtml(String(body.childName || '').trim().slice(0, 40)) || 'Un·e apprenant·e';
  if (!RE_EMAIL.test(parentEmail) || parentEmail === user.email) {
    return corsResponse(JSON.stringify({ ok: false, error: 'invalid_email' }), 400);
  }

  const cle = 'parental:' + user.uid;
  let etat = null;
  try { etat = JSON.parse(await env.KS_LICENSES.get(cle) || 'null'); } catch (e) {}
  if (etat && etat.status === 'granted') return corsResponse(JSON.stringify({ ok: true, status: 'granted' }), 200);
  // Pas de nouvelle demande à moins de 10 minutes de la précédente (évite d'écrire en boucle à un parent).
  if (etat && etat.requestedAt && Date.now() - Date.parse(etat.requestedAt) < 10 * 60 * 1000) {
    return corsResponse(JSON.stringify({ ok: true, status: 'pending', already: true }), 200);
  }
  await env.KS_LICENSES.put(cle, JSON.stringify({ status: 'pending', requestedAt: new Date().toISOString() }));

  const exp = Math.floor(Date.now() / 1000) + PARENTAL_VALIDITE_JOURS * 24 * 3600;
  const jeton = await signerJetonParental({ u: user.uid, exp }, env);
  const lien = url.origin + '/parental?t=' + encodeURIComponent(jeton);

  const inner =
    eOpen({ title: 'Votre accord est demandé.', lead: '<strong>' + enfant + '</strong> a créé un compte sur Korean Stories (koreanstories.fr), une plateforme gratuite d\'apprentissage du coréen, en indiquant avoir moins de 15 ans. La loi demande l\'accord d\'un parent ou responsable légal pour certaines fonctions.' }) +
    eRows('Ce qui change selon votre réponse', [
      ['Sans votre accord', 'apprentissage normal'],
      ['Restent désactivés', 'classement public, avis, newsletter'],
      ['Avec votre accord', 'ces fonctions s\'ouvrent']
    ]) +
    eButton('Répondre à la demande', lien) +
    eLinkLine('Le lien ouvre une page où vous choisissez d\'autoriser ou de refuser. Il est valable ' + PARENTAL_VALIDITE_JOURS + ' jours.') +
    ePara('Vous pouvez retirer votre accord à tout moment en nous écrivant, et votre enfant peut supprimer son compte depuis ses réglages. Si vous n\'êtes pas concerné·e, ignorez simplement ce message : rien ne sera activé. Votre adresse e-mail n\'est pas conservée. Données personnelles : <a href="https://koreanstories.fr/confidentialite.html#mineurs" style="color:' + EC.goldText + ';font-weight:700">politique de confidentialité</a>.', { size: 13.5, color: EC.muted, top: 24 }) +
    eHelp(true);
  const html = emailShell({ title: 'Accord parental', preheader: enfant + ' souhaite utiliser Korean Stories : votre accord est demandé.', label: 'Accord parental', inner, reason: 'Vous recevez cet e-mail parce qu\'un compte Korean Stories a indiqué votre adresse comme celle d\'un parent.' });
  try {
    await sendEmail(parentEmail, 'Accord parental demandé pour Korean Stories', html, env);
  } catch (e) {
    console.log('[KS] parental email error', e);
    return corsResponse(JSON.stringify({ ok: false, error: 'email_failed' }), 502);
  }
  return corsResponse(JSON.stringify({ ok: true, status: 'pending' }), 200);
}

// ── Accord parental : page de décision (le GET ne décide rien) ──────────────
async function handleParentalPage(url, env) {
  const t = url.searchParams.get('t') || '';
  const p = await lireJetonParental(t, env);
  if (!p) return pageHtml('Lien invalide', '<h1>Lien invalide ou expiré</h1><p>Ce lien n\'est plus valable. Demandez à votre enfant de relancer la demande depuis son compte, ou écrivez-nous : <a href="mailto:contact@koreanstories.fr">contact@koreanstories.fr</a>.</p>');
  const champ = '<input type="hidden" name="t" value="' + escHtml(t) + '">';
  return pageHtml('Accord parental',
    '<h1>Accord d\'un parent</h1>' +
    '<p>Votre enfant a créé un compte sur Korean Stories et a indiqué avoir moins de 15 ans. Souhaitez-vous autoriser le <strong>classement public</strong>, les <strong>avis publics</strong> et la <strong>newsletter</strong> pour ce compte ?</p>' +
    '<p style="font-size:.9rem">Dans tous les cas, votre enfant peut continuer à apprendre. Vous pourrez changer d\'avis en écrivant à <a href="mailto:contact@koreanstories.fr">contact@koreanstories.fr</a>.</p>' +
    '<form method="POST" action="/parental/decide">' + champ +
    '<button class="oui" name="choix" value="granted" type="submit">J\'autorise</button>' +
    '<button class="non" name="choix" value="refused" type="submit">Je refuse</button></form>');
}

async function handleParentalDecide(request, env) {
  let t = '', choix = '';
  try { const f = await request.formData(); t = String(f.get('t') || ''); choix = String(f.get('choix') || ''); } catch (e) {}
  const p = await lireJetonParental(t, env);
  if (!p || (choix !== 'granted' && choix !== 'refused')) {
    return pageHtml('Lien invalide', '<h1>Lien invalide ou expiré</h1><p>Rien n\'a été enregistré. Écrivez-nous : <a href="mailto:contact@koreanstories.fr">contact@koreanstories.fr</a>.</p>');
  }
  await env.KS_LICENSES.put('parental:' + p.u, JSON.stringify({ status: choix, at: new Date().toISOString() }));
  return pageHtml('Merci',
    choix === 'granted'
      ? '<h1>Merci, c\'est enregistré</h1><p>Le classement public, les avis publics et la newsletter pourront être activés par votre enfant. Vous pouvez retirer cet accord à tout moment : <a href="mailto:contact@koreanstories.fr">contact@koreanstories.fr</a>.</p>'
      : '<h1>C\'est noté</h1><p>Ces fonctions resteront désactivées. Votre enfant peut continuer à apprendre. Pour faire supprimer son compte, il peut le faire depuis ses réglages, ou écrivez-nous : <a href="mailto:contact@koreanstories.fr">contact@koreanstories.fr</a>.</p>');
}

async function handleParentalStatus(url, env) {
  const uid = url.searchParams.get('uid') || '';
  if (!/^[A-Za-z0-9]{10,64}$/.test(uid)) return corsResponse(JSON.stringify({ status: 'none' }), 200);
  let etat = null;
  try { etat = JSON.parse(await env.KS_LICENSES.get('parental:' + uid) || 'null'); } catch (e) {}
  return corsResponse(JSON.stringify({ status: (etat && etat.status) || 'none' }), 200);
}

// ── Rétractation en ligne ────────────────────────────────────────────────────
async function handleRetractation(request, env) {
  if (await rateLimited(request, env, 'retract', 5, 3600)) {
    return corsResponse(JSON.stringify({ ok: false, error: 'rate_limited' }), 429);
  }
  let b = {};
  try { b = await request.json(); } catch (e) {}
  if (b.site) return corsResponse(JSON.stringify({ ok: true, recu: '' }), 200);          // champ piège rempli par un robot

  const nom = String(b.nom || '').trim().slice(0, 80);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 120);
  const offre = String(b.offre || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : '';
  const message = String(b.message || '').trim().slice(0, 800);
  if (!nom || !RE_EMAIL.test(email) || !['Premium mensuel', 'Premium annuel', 'Premium à vie'].includes(offre)) {
    return corsResponse(JSON.stringify({ ok: false, error: 'invalid' }), 400);
  }

  const maintenant = new Date();
  const recu = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(maintenant);
  const limite = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' })
    .format(new Date(maintenant.getTime() + 14 * 24 * 3600 * 1000));

  // Trace durable de la demande (3 ans maximum, comme annoncé dans la politique de confidentialité).
  try {
    await env.KS_LICENSES.put('retract:' + maintenant.toISOString() + ':' + crypto.randomUUID().slice(0, 8),
      JSON.stringify({ nom, email, offre, date, message, recu }), { expirationTtl: 3 * 365 * 24 * 3600 });
  } catch (e) { console.log('[KS] retract kv error', e); }

  // 1. L'éditeur est prévenu (c'est aussi la trace de la date de réception).
  let prevenu = false;
  try {
    await sendEmail(env.RETRACTATION_NOTIFY_TO || 'contact@koreanstories.fr', 'Rétractation reçue : ' + offre,
      '<div style="font-family:system-ui,sans-serif;max-width:540px"><h2>Rétractation reçue le ' + escHtml(recu) + '</h2>' +
      '<p><strong>Nom :</strong> ' + escHtml(nom) + '<br><strong>E-mail de la commande :</strong> ' + escHtml(email) +
      '<br><strong>Offre :</strong> ' + escHtml(offre) + '<br><strong>Date de commande :</strong> ' + escHtml(date || 'non précisée') + '</p>' +
      (message ? '<p><strong>Message :</strong><br>' + escHtml(message) + '</p>' : '') +
      '<p>Rembourser au plus tard le <strong>' + escHtml(limite) + '</strong> (14 jours après réception), avec le même moyen de paiement (Stripe). ' +
      'Pour le mensuel ou l\'annuel avec accès immédiat déjà utilisé : montant proportionnel possible (L221-25). Résilier l\'abonnement dans Stripe.</p></div>',
      env, { 'Reply-To': email });
    prevenu = true;
  } catch (e) { console.log('[KS] retract notify error', e); }

  // 2. Accusé de réception au consommateur, sur support durable, sans délai.
  let ack = false;
  try {
    const r = await sendEmail(email, 'Accusé de réception de ta rétractation',
      '<div style="font-family:system-ui,sans-serif;max-width:540px;color:#0F1B2D;line-height:1.6">' +
      '<h2 style="font-family:Georgia,serif">Nous avons bien reçu ta rétractation</h2>' +
      '<p>Bonjour ' + escHtml(nom) + ',</p>' +
      '<p>Ta demande de rétractation du contrat « <strong>' + escHtml(offre) + '</strong> » a été reçue le <strong>' + escHtml(recu) + '</strong>.</p>' +
      '<p>Nous te remboursons <strong>au plus tard le ' + escHtml(limite) + '</strong> (14 jours après réception de ta décision), avec le même moyen de paiement que celui de ta commande, sans frais.</p>' +
      '<p style="font-size:14px;color:#475E78">Pour l\'abonnement mensuel ou annuel, si tu avais demandé l\'accès immédiat et utilisé le service, un montant proportionnel à la part déjà utilisée peut être retenu (article L221-25 du Code de la consommation). Ton accès Premium prendra fin.</p>' +
      '<p style="font-size:14px;color:#475E78">Tu n\'es pas à l\'origine de cette demande ? Écris-nous vite : contact@koreanstories.fr.</p></div>', env);
    ack = !!(r && r.id);
  } catch (e) { console.log('[KS] retract ack error', e); }

  if (!prevenu && !ack) return corsResponse(JSON.stringify({ ok: false, error: 'mail_failed' }), 502);
  return corsResponse(JSON.stringify({ ok: true, recu, ack }), 200);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS
    }
  });
}

function corsResponse(body, status) {
  return new Response(body, {
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS
    }
  });
}

// ═══ DÉBUT E-MAILS DU MATIN (généré par Korean Stories Fichier/Emails/generer_emails.py, ne pas modifier à la main) ═══
const MATIN_JOURS = [{"objet": "Peux-tu lire ce panneau de Séoul ?", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Peux-tu lire ce panneau de Séoul ?</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Peux-tu lire ce panneau de Séoul ? | Envoi : vendredi 1 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">여행 (yeo-haeng) : le voyage. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Vendredi 1 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n<tr><td class=\"px\" style=\"padding:6px 40px 0;font:11px/1.5 Arial,Helvetica,sans-serif;color:#8A93A0\">Myeongdong, Séoul. Photo : Ken Eckert, CC BY-SA 4.0, via Wikimedia Commons</td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 1 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Et si tu lisais déjà ce panneau de Séoul ?</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Regarde l'enseigne en haut à gauche : tu y vois 김밥. Un indice : ça se mange, c'est roulé, et on en emporte partout. Ta réponse est juste en dessous, avec le mot qui donne envie de partir.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">여행</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">yeo-haeng</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le voyage</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">한국으로 여행 가고 싶어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">han-gu-geu-ro yeo-haeng ga-go si-peo-yo</span><br>J'ai envie de voyager en Corée.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 학생이에요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun hak-saeng-i-e-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Je suis étudiant·e.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">여행</span> » trois fois à voix haute, puis fais une activité du parcours. Tu viens de lire du coréen. C'est le début.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le mot que tu entends dans chaque épisode", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le mot que tu entends dans chaque épisode</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le mot que tu entends dans chaque épisode | Envoi : samedi 2 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">드라마 (deu-ra-ma) : la série (le drama). Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Samedi 2 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 2 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Ce mot, tu l'as déjà entendu dix fois.</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Dans chaque série coréenne, on parle de drames, de secrets et de grandes déclarations. Et si, ce soir, tu comprenais un mot de plus sans regarder les sous-titres ?</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">드라마</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">deu-ra-ma</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la série (le drama)</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">어제 드라마를 봤어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">eo-je deu-ra-ma-reul bwa-sseo-yo</span><br>J'ai regardé une série hier.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">커피 주세요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">keo-pi ju-se-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Un café, s'il vous plaît.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · Squid Game</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오징어 게임</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">o-jing-eo ge-im</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">La série dont tout le monde parle s'appelle, en coréen, « le jeu du calamar » : 오징어 (le calamar) et 게임 (le jeu, un mot venu de l'anglais). Tu peux déjà lire son titre.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">드라마</span> » trois fois à voix haute, puis fais une activité du parcours. Chaque mot compris, c'est un sous-titre en moins.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Dis « j'aime cette chanson » comme sur Séoul", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Dis « j'aime cette chanson » comme sur Séoul</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Dis « j'aime cette chanson » comme sur Séoul | Envoi : dimanche 3 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">노래 (no-rae) : la chanson. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Dimanche 3 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/music.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 3 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Dire « j'aime cette chanson » en coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Tu écoutes peut-être une chanson coréenne en boucle. Aujourd'hui, tu apprends à dire ce que tu ressens, en trois mots, sans traducteur.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">노래</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">no-rae</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la chanson</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">이 노래 좋아요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">i no-rae jo-a-yo</span><br>J'aime cette chanson.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 프랑스 사람이에요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun peu-rang-seu sa-ra-mi-e-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Je suis français·e.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">노래</span> » trois fois à voix haute, puis fais une activité du parcours. Une chanson aimée, c'est de la motivation gratuite.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Atterrir à Séoul sans stress", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Atterrir à Séoul sans stress</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Atterrir à Séoul sans stress | Envoi : lundi 4 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">공항 (gong-hang) : l'aéroport. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Lundi 4 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/jeju.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 4 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le premier mot de ton voyage</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Tout voyage en Corée commence ici. Imagine : tu sors de l'avion et tu sais déjà demander ton chemin. Voilà la phrase qui te sauvera.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">공항</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">gong-hang</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">l'aéroport</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">공항에 어떻게 가요?</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">gong-hang-e eo-tteo-ke ga-yo</span><br>Comment aller à l'aéroport ?</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">물 주세요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">mul ju-se-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">De l'eau, s'il vous plaît.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">공항</span> » trois fois à voix haute, puis fais une activité du parcours. Un voyage commence par un mot appris.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "LA phrase des séries coréennes", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>LA phrase des séries coréennes</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : LA phrase des séries coréennes | Envoi : mardi 5 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">사랑 (sa-rang) : l'amour. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mardi 5 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/friends.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 5 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">La phrase qu'on attend dans chaque série</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Il y a toujours un épisode où quelqu'un la dit enfin. Tu peux la comprendre et la dire toi aussi, avec la bonne prononciation.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">사랑</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">sa-rang</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">l'amour</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">사랑해요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">sa-rang-hae-yo</span><br>Je t'aime.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">감사합니다.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">gam-sa-ham-ni-da</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Merci.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">사랑</span> » trois fois à voix haute, puis fais une activité du parcours. Tu peux déjà dire l'essentiel.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Présente ton artiste préféré en coréen", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Présente ton artiste préféré en coréen</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Présente ton artiste préféré en coréen | Envoi : mercredi 6 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">가수 (ga-su) : le chanteur, la chanteuse. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mercredi 6 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 6 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Parle de ton artiste préféré en coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Tu as sûrement un artiste coréen préféré. Voici comment le dire dans la langue de ses chansons. Une seule phrase à retenir.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">가수</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">ga-su</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le chanteur, la chanteuse</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 이 가수를 좋아해요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">jeo-neun i ga-su-reul jo-a-hae-yo</span><br>J'aime beaucoup ce chanteur (cette chanteuse).</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">이거 얼마예요?</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">i-geo eol-ma-ye-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">C'est combien ?</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · BTS</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">방탄소년단</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">bang-tan-so-nyeon-dan</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Le nom du groupe BTS veut dire en coréen « les garçons pare-balles » : 방탄 (pare-balles) et 소년단 (groupe de garçons). Tu connaissais le sigle, maintenant tu connais le nom complet.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">가수</span> » trois fois à voix haute, puis fais une activité du parcours. Parler de ce qu'on aime, c'est la meilleure façon d'apprendre.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le métro de Séoul, version coréenne", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le métro de Séoul, version coréenne</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le métro de Séoul, version coréenne | Envoi : jeudi 7 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">지하철 (ji-ha-cheol) : le métro. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Jeudi 7 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/directions.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 7 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Tu pourrais prendre le métro de Séoul ?</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Les noms de stations s'affichent en coréen. Apprendre ce seul mot, c'est déjà savoir où aller et où descendre.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">지하철</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">ji-ha-cheol</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le métro</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">지하철역이 어디예요?</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">ji-ha-cheol-yeo-gi eo-di-ye-yo</span><br>Où est la station de métro ?</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">한국어가 재미있어요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">han-gu-geo-ga jae-mi-i-sseo-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Le coréen est amusant.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">지하철</span> » trois fois à voix haute, puis fais une activité du parcours. Un mot utile par jour, et tu es prêt·e.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le mot des rencontres impossibles", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le mot des rencontres impossibles</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le mot des rencontres impossibles | Envoi : vendredi 8 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">운명 (un-myeong) : le destin. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Vendredi 8 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 8 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Pourquoi les héros disent toujours ce mot</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Deux inconnus se croisent sous la pluie, et c'est le destin. Voilà ce que ce mot dit, et comment tu peux l'utiliser.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">운명</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">un-myeong</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le destin</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">이건 운명이에요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">i-geon un-myeong-i-e-yo</span><br>C'est le destin.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">맛있어요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">ma-si-sseo-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">C'est délicieux.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">운명</span> » trois fois à voix haute, puis fais une activité du parcours. Ton destin, c'est peut-être de parler coréen.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Tu es fan ? Dis-le en coréen", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Tu es fan ? Dis-le en coréen</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Tu es fan ? Dis-le en coréen | Envoi : samedi 9 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">팬 (paen) : le fan. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Samedi 9 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 9 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Dis « je suis fan » en coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Un mot qui ressemble à l'anglais, et pourtant il s'écrit tout autrement. Tu le lis en deux secondes, et tu peux l'écrire dès aujourd'hui.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">팬</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">paen</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le fan</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 팬이에요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">jeo-neun paen-i-e-yo</span><br>Je suis fan.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 커피를 좋아해요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun keo-pi-reul jo-a-hae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">J'aime le café.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · BLACKPINK</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">블랙핑크</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">beul-laek-ping-keu</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Le nom du groupe s'écrit en hangeul avec des sons anglais : 블랙 (black) et 핑크 (pink). Un excellent exercice de lecture, sans rien avoir à apprendre.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">팬</span> » trois fois à voix haute, puis fais une activité du parcours. Un mot emprunté, c'est un mot déjà à moitié compris.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Réserve ton hôtel à Séoul, en coréen", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Réserve ton hôtel à Séoul, en coréen</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Réserve ton hôtel à Séoul, en coréen | Envoi : dimanche 10 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">호텔 (ho-tel) : l'hôtel. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Dimanche 10 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/cafe.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 10 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Ta première réservation en coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Écrire « hôtel » en coréen, c'est facile : il se prononce presque comme en français. Et la phrase qui l'accompagne te servira à l'accueil.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">호텔</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">ho-tel</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">l'hôtel</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">호텔을 예약했어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">ho-te-reul ye-yak-hae-sseo-yo</span><br>J'ai réservé un hôtel.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">오늘 날씨가 좋아요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">o-neul nal-ssi-ga jo-a-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Il fait beau aujourd'hui.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">호텔</span> » trois fois à voix haute, puis fais une activité du parcours. Chaque phrase apprise rapproche ton billet d'avion.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Un secret que tous les héros gardent", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Un secret que tous les héros gardent</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Un secret que tous les héros gardent | Envoi : lundi 11 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">비밀 (bi-mil) : le secret. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Lundi 11 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/cafe.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 11 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Un mot, un secret, un épisode de plus</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Sans secret, pas de série. Aujourd'hui, tu apprends le mot qui fait tourner l'intrigue, et la phrase à dire quand on ne veut pas répondre.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">비밀</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">bi-mil</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le secret</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">비밀이에요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">bi-mi-ri-e-yo</span><br>C'est un secret.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">이름이 뭐예요?</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">i-reu-mi mwo-ye-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Comment tu t'appelles ?</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">비밀</span> » trois fois à voix haute, puis fais une activité du parcours. Garde ce mot en tête, il tombera dans ta prochaine série.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Va au concert, et comprends tout", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Va au concert, et comprends tout</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Va au concert, et comprends tout | Envoi : mardi 12 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">콘서트 (kon-seo-teu) : le concert. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mardi 12 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/music.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 12 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Ton premier concert, avec un peu de coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Imagine que tu y es, les lumières s'éteignent et la salle crie. Tu sais dire où tu veux aller et ce que tu veux voir.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">콘서트</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">kon-seo-teu</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le concert</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">콘서트에 가고 싶어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">kon-seo-teu-e ga-go si-peo-yo</span><br>Je veux aller à un concert.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">괜찮아요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">gwaen-cha-na-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Ça va, ce n'est pas grave.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · Psy</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">강남</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">gang-nam</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Le titre mondialement connu de Psy parle d'un quartier de Séoul : 강남. 강 veut dire « fleuve » et 남 « sud », donc « au sud du fleuve ». Ce nom s'entend partout à Séoul.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">콘서트</span> » trois fois à voix haute, puis fais une activité du parcours. Tu apprends déjà pour ce jour-là.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le mot que tous les voyageurs cherchent", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le mot que tous les voyageurs cherchent</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le mot que tous les voyageurs cherchent | Envoi : mercredi 13 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">맛집 (mat-jip) : la bonne adresse (restaurant réputé). Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mercredi 13 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/food.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 13 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le mot des bonnes tables de Séoul</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">À Séoul, on ne cherche pas un restaurant, on cherche un 맛집. Voici le mot qui t'ouvre les meilleures adresses.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">맛집</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">mat-jip</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la bonne adresse (restaurant réputé)</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">여기 맛집이에요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">yeo-gi mat-ji-bi-e-yo</span><br>C'est une très bonne adresse.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">천천히 말해 주세요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">cheon-cheon-hi mal-hae ju-se-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Parlez lentement, s'il vous plaît.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">맛집</span> » trois fois à voix haute, puis fais une activité du parcours. Apprendre, c'est aussi se faire plaisir.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le thème préféré des scénaristes", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le thème préféré des scénaristes</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le thème préféré des scénaristes | Envoi : jeudi 14 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">첫사랑 (cheot-sa-rang) : le premier amour. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Jeudi 14 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/friends.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 14 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le mot qui fait pleurer dans les séries</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Combien de séries tournent autour d'un premier amour retrouvé ? Voici le mot, et la phrase pour le raconter.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">첫사랑</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">cheot-sa-rang</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le premier amour</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">그는 내 첫사랑이에요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">geu-neun nae cheot-sa-rang-i-e-yo</span><br>C'est mon premier amour.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 한국 드라마를 좋아해요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun han-guk deu-ra-ma-reul jo-a-hae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">J'aime les séries coréennes.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">첫사랑</span> » trois fois à voix haute, puis fais une activité du parcours. Chaque mot nouveau, un premier pas.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Un mot, trois lettres, une chorégraphie", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Un mot, trois lettres, une chorégraphie</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Un mot, trois lettres, une chorégraphie | Envoi : vendredi 15 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">춤 (chum) : la danse. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Vendredi 15 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 15 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Danser, en coréen, c'est trois lettres</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Ce mot est court et simple à retenir. Comme une chorégraphie : on répète, et un jour ça vient tout seul.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">춤</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">chum</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la danse</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">춤을 춰요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">chu-meul chwo-yo</span><br>Je danse.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">또 만나요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">tto man-na-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">À bientôt.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · BTS</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">봄날</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">bom-nal</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Le titre d'une chanson de BTS se lit en deux mots : 봄 (le printemps) et 날 (le jour). Ensemble, ils donnent « jour de printemps ». Pas besoin des paroles pour apprendre : le titre suffit déjà.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">춤</span> » trois fois à voix haute, puis fais une activité du parcours. On apprend une langue comme une danse : en répétant.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Au marché de Séoul, tu sais quoi dire ?", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Au marché de Séoul, tu sais quoi dire ?</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Au marché de Séoul, tu sais quoi dire ? | Envoi : samedi 16 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">시장 (si-jang) : le marché. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Samedi 16 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/places.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 16 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le marché de Séoul vu par un·e apprenant·e</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Les marchés de Séoul sont pleins de couleurs, de saveurs et de voix. Avec ce mot, tu comprends où tu vas.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">시장</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">si-jang</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le marché</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">시장에 가요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">si-jang-e ga-yo</span><br>Je vais au marché.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">배고파요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">bae-go-pa-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">J'ai faim.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">시장</span> » trois fois à voix haute, puis fais une activité du parcours. Un mot de plus, une porte de plus ouverte.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "L'épisode qui fait toujours pleurer", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>L'épisode qui fait toujours pleurer</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : L'épisode qui fait toujours pleurer | Envoi : dimanche 17 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">눈물 (nun-mul) : les larmes. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Dimanche 17 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 17 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Ce mot revient dans tous les épisodes tristes</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Mouchoirs en main, tu comprends enfin ce que disent les personnages. Un mot qui s'entend souvent dans les scènes les plus fortes.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">눈물</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">nun-mul</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">les larmes</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">눈물이 나요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">nun-mu-ri na-yo</span><br>Les larmes me viennent.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">화장실이 어디예요?</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">hwa-jang-si-ri eo-di-ye-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Où sont les toilettes ?</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">눈물</span> » trois fois à voix haute, puis fais une activité du parcours. Même les émotions s'apprennent en coréen.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Apprends les paroles de ta chanson préférée", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Apprends les paroles de ta chanson préférée</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Apprends les paroles de ta chanson préférée | Envoi : lundi 18 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">가사 (ga-sa) : les paroles. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Lundi 18 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/noraebang.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 18 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Chanter, c'est apprendre sans s'en rendre compte</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Beaucoup apprennent le coréen grâce aux paroles de leurs chansons préférées. Voici le mot à connaître pour en parler.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">가사</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">ga-sa</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">les paroles</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">가사를 외워요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">ga-sa-reul oe-wo-yo</span><br>Je mémorise les paroles.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">한국어를 공부해요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">han-gu-geo-reul gong-bu-hae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">J'étudie le coréen.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · IU</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">아이유</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">a-i-yu</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Le nom de scène de la chanteuse IU s'écrit en hangeul : 아 (a), 이 (i), 유 (yu). Trois syllabes, trois sons, et tu sais lire un nom d'artiste célèbre.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">가사</span> » trois fois à voix haute, puis fais une activité du parcours. Chanter, c'est de la mémoire musclée.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Comment dire « je prends un taxi »", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Comment dire « je prends un taxi »</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Comment dire « je prends un taxi » | Envoi : mardi 19 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">택시 (taek-si) : le taxi. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mardi 19 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/places.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 19 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Ce mot, tu le connais presque déjà</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Un mot venu de l'anglais, et pourtant il s'écrit en hangeul. Tu le lis en quelques secondes. Un bon moyen de t'entraîner à lire.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">택시</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">taek-si</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le taxi</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">택시를 타요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">taek-si-reul ta-yo</span><br>Je prends un taxi.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 서울에 가요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun seo-u-re ga-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Je vais à Séoul.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">택시</span> » trois fois à voix haute, puis fais une activité du parcours. Lire le hangeul devient facile avec un peu de pratique.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "La promesse la plus romantique", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>La promesse la plus romantique</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : La promesse la plus romantique | Envoi : mercredi 20 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">약속 (yak-sok) : la promesse, le rendez-vous. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mercredi 20 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/cafe.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 20 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Une promesse, et toute l'intrigue change</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Dans les séries, une promesse faite sous la neige peut tout changer. Voici le mot, et comment dire « je te le promets ».</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">약속</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">yak-sok</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la promesse, le rendez-vous</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">약속할게요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">yak-sok-hal-ge-yo</span><br>Je te le promets.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">잘 지내요?</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jal ji-nae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Tu vas bien ?</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">약속</span> » trois fois à voix haute, puis fais une activité du parcours. Fais-toi une promesse : cinq minutes par jour.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le mot que les fans crient pour encourager", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le mot que les fans crient pour encourager</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le mot que les fans crient pour encourager | Envoi : jeudi 21 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">응원 (eung-won) : le soutien, l'encouragement. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Jeudi 21 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 21 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le mot que tu entends dans toutes les salles</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Les fans l'écrivent sur les banderoles et le crient dans les salles. Aujourd'hui, c'est toi qui le dis. À toi-même d'abord.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">응원</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">eung-won</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le soutien, l'encouragement</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">응원해요!</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">eung-won-hae-yo</span><br>Je te soutiens !</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">오늘도 화이팅!</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">o-neul-do hwa-i-ting</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Courage pour aujourd'hui aussi !</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · Son Heung-min</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">손흥민</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">son-heung-min</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Le footballeur coréen s'écrit 손흥민. En coréen, le nom de famille vient en premier : 손 est le nom, 흥민 le prénom. Une bonne astuce pour lire les noms coréens.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">응원</span> » trois fois à voix haute, puis fais une activité du parcours. Et si tu t'applaudissais, toi aussi ?</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Perdu·e à Séoul ? Voici ta phrase", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Perdu·e à Séoul ? Voici ta phrase</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Perdu·e à Séoul ? Voici ta phrase | Envoi : vendredi 22 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">지도 (ji-do) : la carte, le plan. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Vendredi 22 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/sejong.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 22 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Ta phrase magique quand tu es perdu·e</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Impossible de te perdre avec cette phrase en poche : tu demandes la carte, et on t'indique le chemin.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">지도</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">ji-do</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la carte, le plan</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">지도를 보여 주세요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">ji-do-reul bo-yeo ju-se-yo</span><br>Montrez-moi la carte, s'il vous plaît.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">여기가 어디예요?</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">yeo-gi-ga eo-di-ye-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Où est-ce qu'on est ?</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">지도</span> » trois fois à voix haute, puis fais une activité du parcours. Tu es plus prêt·e que tu ne le crois.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "La phrase qui fait fondre dans les séries", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>La phrase qui fait fondre dans les séries</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : La phrase qui fait fondre dans les séries | Envoi : samedi 23 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">보고 싶어요 (bo-go si-peo-yo) : tu me manques, j'ai envie de te voir. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Samedi 23 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 23 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">La phrase la plus douce du coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Un mot, deux sens : « j'ai envie de te voir » et « tu me manques ». Retiens cette phrase, on la dit dans toutes les séries.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">보고 싶어요</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">bo-go si-peo-yo</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">tu me manques, j'ai envie de te voir</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">보고 싶어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">bo-go si-peo-yo</span><br>Tu me manques.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">정말 예뻐요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeong-mal ye-ppeo-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">C'est vraiment joli.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">보고 싶어요</span> » trois fois à voix haute, puis fais une activité du parcours. Certaines phrases se comprennent avant même d'être apprises.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le mot des soirées de concert", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le mot des soirées de concert</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le mot des soirées de concert | Envoi : dimanche 24 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">무대 (mu-dae) : la scène. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Dimanche 24 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/music.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 24 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Sur scène, en coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">On entend ce mot dès qu'on parle d'un concert ou d'une émission. Tu sais maintenant le dire, et exprimer ton enthousiasme.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">무대</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">mu-dae</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la scène</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">무대가 멋있어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">mu-dae-ga meo-si-sseo-yo</span><br>La scène est magnifique.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 노래를 좋아해요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun no-rae-reul jo-a-hae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">J'aime les chansons.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · Kim Yuna</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">김연아</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">gim-yeon-a</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">La patineuse artistique est championne olympique de Vancouver 2010. Son nom s'écrit 김연아 : 김 (Kim) est le nom de famille, le plus répandu en Corée.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">무대</span> » trois fois à voix haute, puis fais une activité du parcours. Chaque mot appris te rapproche de la scène.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "La phrase à connaître avant de partir", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>La phrase à connaître avant de partir</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : La phrase à connaître avant de partir | Envoi : lundi 25 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">사진 (sa-jin) : la photo. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Lundi 25 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/travel.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 25 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">La phrase que tous les voyageurs utilisent</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Devant un palais ou une rue illuminée, tu voudras une photo. Voici comment la demander poliment à un passant.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">사진</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">sa-jin</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">la photo</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">사진 찍어 주세요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">sa-jin jji-geo ju-se-yo</span><br>Pouvez-vous prendre une photo, s'il vous plaît ?</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 영화를 좋아해요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun yeong-hwa-reul jo-a-hae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">J'aime les films.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">사진</span> » trois fois à voix haute, puis fais une activité du parcours. Un beau souvenir commence par une phrase polie.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Ce mot est dans tous les scénarios", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Ce mot est dans tous les scénarios</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Ce mot est dans tous les scénarios | Envoi : mardi 26 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">우연 (u-yeon) : le hasard. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mardi 26 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/places.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 26 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">« Quel hasard ! » en coréen</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Deux personnes qui se croisent par hasard : voilà le point de départ de bien des séries. Voici le mot et la question.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">우연</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">u-yeon</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le hasard</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">우연이에요?</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">u-yeo-ni-e-yo</span><br>C'est un hasard ?</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">오늘도 수고했어요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">o-neul-do su-go-hae-sseo-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Bien joué aujourd'hui.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">우연</span> » trois fois à voix haute, puis fais une activité du parcours. Rien n'est un hasard : tu es là aujourd'hui.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le secret de tous les artistes", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le secret de tous les artistes</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le secret de tous les artistes | Envoi : mercredi 27 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">연습 (yeon-seup) : l'entraînement. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Mercredi 27 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/noraebang.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 27 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le secret de tous ceux qui progressent</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Derrière chaque performance, il y a des heures d'entraînement. Pour le coréen, c'est pareil, mais cinq minutes par jour suffisent pour commencer.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">연습</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">yeon-seup</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">l'entraînement</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">매일 연습해요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">mae-il yeon-seup-hae-yo</span><br>Je m'entraîne tous les jours.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">사진 찍어 주세요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">sa-jin jji-geo ju-se-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Prenez une photo, s'il vous plaît.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · Bong Joon-ho</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">기생충</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">gi-saeng-chung</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Le film « Parasite » du réalisateur Bong Joon-ho s'appelle 기생충 en coréen. Le mot désigne un parasite, comme dans le titre français. Ce film a obtenu l'Oscar du meilleur film en 2020.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">연습</span> » trois fois à voix haute, puis fais une activité du parcours. Petit à petit, tu avances.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Rapporte un souvenir, en coréen", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Rapporte un souvenir, en coréen</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Rapporte un souvenir, en coréen | Envoi : jeudi 28 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">기념품 (gi-nyeom-pum) : le souvenir. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Jeudi 28 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/festival.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 28 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le mot de la dernière boutique</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Avant de repartir, il y a toujours une dernière boutique. Voici le mot et la phrase pour rapporter un souvenir de Corée.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">기념품</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">gi-nyeom-pum</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le souvenir</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">기념품을 사고 싶어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">gi-nyeom-pu-meul sa-go si-peo-yo</span><br>Je voudrais acheter un souvenir.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">이거 주세요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">i-geo ju-se-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Je prends celui-ci, s'il vous plaît.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">기념품</span> » trois fois à voix haute, puis fais une activité du parcours. Ton meilleur souvenir sera de parler coréen.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le mot du dernier épisode", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le mot du dernier épisode</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le mot du dernier épisode | Envoi : vendredi 29 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">행복 (haeng-bok) : le bonheur. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Vendredi 29 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/friends.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 29 · K-drama</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le mot qui termine toutes les séries</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Le dernier épisode se termine presque toujours sur ce mot : le bonheur. Voici comment le dire, et comment il se prononce.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">행복</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">haeng-bok</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le bonheur</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">행복해요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">haeng-bok-hae-yo</span><br>Je suis heureux, heureuse.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 행복해요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun haeng-bok-hae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Je suis heureux·se.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">행복</span> » trois fois à voix haute, puis fais une activité du parcours. Ce que tu apprends aujourd'hui, personne ne te l'enlève.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Ton rêve, en un mot de coréen", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Ton rêve, en un mot de coréen</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Ton rêve, en un mot de coréen | Envoi : samedi 30 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">꿈 (kkum) : le rêve. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Samedi 30 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 30 · K-pop</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Un mot court, un grand rêve</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Beaucoup d'artistes coréens parlent de leur rêve dans leurs chansons. Voici le mot, et la phrase pour dire le tien.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">꿈</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">kkum</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le rêve</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">꿈을 이루고 싶어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">kkum-eul i-ru-go si-peo-yo</span><br>Je veux réaliser mon rêve.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">저는 한국어를 좋아해요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">jeo-neun han-gu-geo-reul jo-a-hae-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">J'aime le coréen.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF2FB\" style=\"background:#EEF2FB;border-radius:14px\"><tr><td style=\"padding:20px 22px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#4A5F8A\">À découvrir · Han Kang</div>\n<div style=\"margin-top:10px;font:400 30px/1.2 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">한강</div><div style=\"font:italic 16px/1.5 Georgia,serif;color:#4A5F8A\">han-gang</div>\n<p style=\"margin:10px 0 0;font:15px/1.65 Georgia,serif;color:#4E5968\">Han Kang, la romancière coréenne, a reçu le prix Nobel de littérature en 2024. Son nom, 한강, est aussi celui du grand fleuve de Séoul. Un mot à connaître, pour la littérature comme pour la ville.</p></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">꿈</span> » trois fois à voix haute, puis fais une activité du parcours. Ton rêve : parler coréen. On avance ensemble.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}, {"objet": "Le mot du Nouvel An coréen", "html": "<!DOCTYPE html>\n<html lang=\"fr\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\"><title>Le mot du Nouvel An coréen</title>\n<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table{border-collapse:collapse}img{border:0;display:block}@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}.big{font-size:60px!important}.btn a{display:block!important}.col{display:block!important;width:100%!important;padding:0 0 14px!important}.book{display:block!important;width:100%!important;text-align:center!important}.bookimg{margin:0 auto 16px!important}}</style></head>\n<body style=\"margin:0;padding:0;background:#FBF8F2;font-family:Georgia,'Times New Roman',serif;color:#0F1B2D\">\n<!-- Objet : Le mot du Nouvel An coréen | Envoi : dimanche 31 janvier 2027, 8h00 (heure de Paris) -->\n<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#FBF8F2\">설날 (seol-lal) : le Nouvel An coréen. Ta pause coréenne de 5 minutes.</div>\n<table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"600\" style=\"max-width:600px;width:100%;background:#FFFFFF;border:1px solid #ECE4D3;border-radius:18px;overflow:hidden\">\n<tr><td class=\"px\" style=\"padding:24px 40px 18px\"><table role=\"presentation\" width=\"100%\"><tr><td style=\"font:700 15px/1 Georgia,serif;color:#0F1B2D\">Korean Stories</td><td align=\"right\" style=\"font:13px/1 Arial,Helvetica,sans-serif;color:#66707E\">Dimanche 31 janvier · 8h00</td></tr></table></td></tr>\n{{SEOUL}}\n<tr><td><img src=\"https://koreanstories.fr/img/email/matin/travel.jpg\" width=\"600\" alt=\"\" style=\"width:100%;height:auto\"></td></tr>\n\n<tr><td class=\"px\" style=\"padding:26px 40px 6px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#7C9A82\">Jour 31 · Voyage</div>\n<h1 class=\"h1\" style=\"margin:14px 0 0;font:400 32px/1.2 Georgia,serif;color:#0F1B2D\">Le Nouvel An coréen approche</h1>\n<p style=\"margin:14px 0 0;font:17px/1.65 Georgia,serif;color:#4E5968\">Le Nouvel An lunaire est l'une des plus grandes fêtes de Corée, et il tombe début février. Voici le mot, et une phrase pour parler de la tradition du jour.</p></td></tr>\n<tr><td class=\"px\" style=\"padding:20px 40px 6px\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#F3F6F1\" style=\"background:#F3F6F1;border:1px solid #DFE8DD;border-radius:14px\"><tr><td align=\"center\" style=\"padding:26px 20px\">\n<div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#66707E\">Le mot du jour</div>\n<div class=\"big\" style=\"margin:12px 0 4px;font:400 66px/1.1 'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">설날</div>\n<div style=\"font:italic 19px/1.4 Georgia,serif;color:#5E7F66\">seol-lal</div>\n<div style=\"margin-top:8px;font:600 20px/1.3 Georgia,serif;color:#0F1B2D\">le Nouvel An coréen</div>\n<div style=\"margin:16px auto 0;max-width:430px;font:16px/1.6 Georgia,serif;color:#4E5968\"><span lang=\"ko\" style=\"font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">설날에 한국 사람들은 떡국을 먹어요.</span><br><span style=\"font-style:italic;color:#66707E;font-size:14px\">seol-la-re han-guk sa-ram-deu-reun tteok-gu-geul meo-geo-yo</span><br>Au Nouvel An coréen, les Coréens mangent de la soupe de galettes de riz.</div>\n</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#EEF3EF\" style=\"background:#EEF3EF;border-radius:16px\"><tr><td align=\"center\" style=\"padding:24px 22px\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#5E7F66\">Essaie de lire cette phrase</div>\n<div lang=\"ko\" style=\"margin-top:14px;font:400 28px/1.4 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\">새해 복 많이 받으세요.</div>\n<div style=\"margin-top:12px;font:15px/1.6 Georgia,serif;color:#4E5968\">Lis-la à voix haute, syllabe par syllabe. Tu as essayé ? Voici la réponse :</div>\n<div style=\"margin-top:8px;font:italic 17px/1.4 Georgia,serif;color:#5E7F66\">sae-hae bok ma-ni ba-deu-se-yo</div>\n<div style=\"margin-top:4px;font:600 18px/1.4 Georgia,serif;color:#0F1B2D\">Bonne année.</div></td></tr></table></td></tr>\n\n<tr><td align=\"center\" class=\"px\" style=\"padding:22px 40px 4px\"><table role=\"presentation\" class=\"btn\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://koreanstories.fr/app.html\" style=\"display:inline-block;padding:16px 34px;font:700 16px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Faire mes 5 minutes</a></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:22px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF8F2\" style=\"background:#FBF8F2;border-left:3px solid #C9A96E\"><tr><td style=\"padding:12px 16px;font:16px/1.6 Georgia,serif;color:#4E5968\"><strong style=\"color:#0F1B2D\">Ton défi :</strong> dis « <span lang=\"ko\" style=\"color:#0F1B2D;font-family:'Noto Sans KR','Apple SD Gothic Neo',sans-serif\">설날</span> » trois fois à voix haute, puis fais une activité du parcours. Souhaite-le en coréen : 새해 복 많이 받으세요.</td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><div style=\"font:600 12px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Demain, une autre porte vers le coréen</div><table role=\"presentation\" width=\"100%\" style=\"margin-top:12px\"><tr><td class=\"col\" width=\"33%\" style=\"padding:0 8px 0 0;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/voyage.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">Voyage</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séoul et voyage</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 4px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kdrama.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-drama</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Séries et émotions</div></td><td class=\"col\" width=\"33%\" style=\"padding:0 0 0 8px;vertical-align:top\"><img src=\"https://koreanstories.fr/img/email/matin/kpop.jpg\" width=\"170\" alt=\"\" style=\"width:100%;height:92px;object-fit:cover;border-radius:10px\"><div style=\"margin-top:8px;font:700 14px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">K-pop</div><div style=\"font:13px/1.4 Arial,Helvetica,sans-serif;color:#66707E\">Chansons et artistes</div></td></tr></table></td></tr>\n<tr><td align=\"center\" class=\"px\" style=\"padding:28px 40px 0\"><div style=\"font:400 26px/1.3 'Noto Sans KR','Apple SD Gothic Neo',sans-serif;color:#0F1B2D\" lang=\"ko\">오늘도 화이팅!</div><div style=\"margin-top:6px;font:italic 16px/1.5 Georgia,serif;color:#66707E\">o-neul-do hwa-i-ting : courage pour aujourd'hui aussi !</div></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:16px\"><tr><td align=\"center\" style=\"padding:28px 24px\">\n<div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#D5BA8A\">Aller plus loin</div>\n<div style=\"margin-top:10px;font:400 24px/1.3 Georgia,serif;color:#FFFFFF\">Ton coréen, sans limite de vies.</div>\n<p style=\"margin:10px 0 0;font:15px/1.6 Georgia,serif;color:#C9D3E0\">Le parcours démarre gratuitement. Avec Premium, tu apprends sans compter tes vies, tu obtiens ton certificat et tu télécharges les fiches PDF.</p>\n<table role=\"presentation\" width=\"100%\" style=\"margin-top:18px\"><tr>\n<td class=\"col\" width=\"50%\" style=\"padding-right:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#FFFFFF;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">7 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#66707E\">par mois</span></a></td>\n<td class=\"col\" width=\"50%\" style=\"padding-left:6px\"><a href=\"https://koreanstories.fr/premium.html\" style=\"display:block;background:#C9A96E;border-radius:14px;padding:14px 8px;text-decoration:none;text-align:center\"><span style=\"display:block;font:700 24px/1.1 Georgia,serif;color:#0F1B2D\">79 €</span><span style=\"display:block;margin-top:4px;font:13px/1.3 Arial,Helvetica,sans-serif;color:#0F1B2D\">par an</span></a></td></tr></table>\n<div style=\"margin-top:14px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#9FB0C6\">Paiement sécurisé par Stripe.</div></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:30px 40px 0\"><table role=\"presentation\" width=\"100%\" bgcolor=\"#FBF2E3\" style=\"background:#FBF2E3;border:1px solid #F0E2C6;border-radius:16px\"><tr><td style=\"padding:24px\"><table role=\"presentation\" width=\"100%\"><tr>\n<td class=\"book\" width=\"150\" style=\"vertical-align:top\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\"><img class=\"bookimg\" src=\"https://koreanstories.fr/img/email/matin/livre.jpg\" width=\"130\" alt=\"Couverture du livre Le coréen au quotidien\" style=\"width:130px;height:auto;border-radius:6px;box-shadow:0 4px 14px rgba(15,27,45,.18)\"></a></td>\n<td class=\"book\" style=\"vertical-align:top;padding-left:6px\"><div style=\"font:600 11px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#9A7B3F\">Le livre</div><div style=\"margin-top:8px;font:700 21px/1.25 Georgia,serif;color:#0F1B2D\">Le coréen au quotidien</div>\n<p style=\"margin:8px 0 0;font:15px/1.6 Georgia,serif;color:#4E5968\">140 histoires courtes bilingues, du niveau débutant au niveau avancé. Le coréen d'un côté, le français en face.</p>\n<table role=\"presentation\" class=\"btn\" style=\"margin-top:14px\"><tr><td bgcolor=\"#0F1B2D\" style=\"background:#0F1B2D;border-radius:999px\"><a href=\"https://www.amazon.fr/dp/B0HTK6XQFJ\" style=\"display:inline-block;padding:13px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none\">Voir sur Amazon</a></td></tr></table>\n<div style=\"margin-top:10px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#66707E\">Kindle, broché ou relié. Vendu et livré par Amazon.</div></td></tr></table></td></tr></table></td></tr>\n<tr><td class=\"px\" style=\"padding:26px 40px 28px\"><div style=\"border-top:1px solid #ECE4D3;padding-top:18px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#66707E;text-align:center\">Tu reçois ce message chaque matin à 8h parce que tu es abonné·e à Korean Stories.<br><a href=\"{{UNSUBSCRIBE}}\" style=\"color:#66707E\">Ne plus recevoir l'e-mail du matin</a> · <a href=\"https://koreanstories.fr/\" style=\"color:#66707E\">koreanstories.fr</a></div></td></tr>\n</table></td></tr></table></body></html>"}];
// ═══ FIN DONNÉES E-MAILS DU MATIN ═══

/* ── E-mail du matin (janvier 2027) ─────────────────────────────────────────
   Un e-mail par jour à 8 h (Paris) : mot du jour, découverte, défi, Premium, livre.
   DÉSACTIVÉ PAR DÉFAUT : rien ne part tant que la variable Cloudflare MATIN_ACTIF
   ne vaut pas '1'. Destinataires : inscrits à « Mon coréen du matin » uniquement. Un verrou KV garantit un seul envoi par jour. */
const MATIN = { debut: '2027-01-01', cron: '0 7 * * *' /* 8 h à Paris en hiver */ };

function matinIndexDuJour(d) {
  const a = Date.parse(MATIN.debut + 'T00:00:00Z'), b = Date.parse(d + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}
/* Heure et météo de Séoul, calculées à l'envoi (une seule fois par envoi).
   Météo : Open-Meteo (gratuit, sans clé). En cas d'échec, seule l'heure s'affiche. */
const MATIN_METEO = { 0: 'ciel dégagé', 1: 'ciel plutôt dégagé', 2: 'quelques nuages', 3: 'ciel couvert', 45: 'brouillard', 48: 'brouillard givrant', 51: 'bruine légère', 53: 'bruine', 55: 'bruine forte', 61: 'pluie légère', 63: 'pluie', 65: 'forte pluie', 66: 'pluie verglaçante', 67: 'pluie verglaçante', 71: 'neige légère', 73: 'neige', 75: 'forte neige', 77: 'grains de neige', 80: 'averses', 81: 'averses', 82: 'fortes averses', 85: 'averses de neige', 86: 'averses de neige', 95: 'orage', 96: 'orage', 99: 'orage' };
async function matinSeoul() {
  const d = new Date();
  const h = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hour12: false }).format(d).replace(':', ' h ');
  let meteo = '';
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=temperature_2m,weather_code&timezone=Asia%2FSeoul');
    if (r.ok) {
      const j = await r.json(); const c = j && j.current;
      if (c && typeof c.temperature_2m === 'number') {
        meteo = ' · ' + Math.round(c.temperature_2m) + ' °C' + (MATIN_METEO[c.weather_code] ? ', ' + MATIN_METEO[c.weather_code] : '');
      }
    }
  } catch (e) { console.log('[KS] matin météo', String(e)); }
  return '<tr><td class="px" style="padding:0 40px 14px"><div style="font:600 13px/1.4 Arial,Helvetica,sans-serif;color:#0F1B2D;background:#F3EEE3;border-radius:999px;padding:9px 16px;text-align:center">Il est ' + h + ' à Séoul' + meteo + '</div></td></tr>';
}
function matinHtml(i, unsubUrl, seoul) { return MATIN_JOURS[i].html.split('{{UNSUBSCRIBE}}').join(unsubUrl).split('{{SEOUL}}').join(seoul || ''); }

const MATIN_PREFIX = 'matin:inscrit:';
const MATIN_EXCLU = 'matin:exclu:';
async function matinSignature(uid, env) { return aventSignature('matin:' + uid, env); }
async function matinMailStopUrl(email, env) {
  const e = String(email).trim().toLowerCase();
  return `https://ks-premium.delicate-voice-1d19.workers.dev/matin/stop?e=${encodeURIComponent(e)}&s=${await aventSignature('matinmail:' + e, env)}`;
}
async function matinStopUrl(uid, env) {
  return `https://ks-premium.delicate-voice-1d19.workers.dev/matin/stop?u=${encodeURIComponent(uid)}&s=${await matinSignature(uid, env)}`;
}

// GET /matin : état d'inscription. POST /matin/inscription {action:'on'|'off'} :
// compte connecté, adresse vérifiée. Aucune adresse n'est utilisée sans cette demande.
async function handleMatin(request, env) {
  const token = request.headers.get('X-Firebase-Token') || '';
  const user = token ? await verifyFirebaseToken(token) : null;
  if (request.method === 'GET') {
    const inscrit = !!(user && user.uid && await env.KS_LICENSES.get(MATIN_PREFIX + user.uid));
    return json({ success: true, inscrit, connecte: !!user, debut: MATIN.debut, nb: MATIN_JOURS.length });
  }
  if (!user) return json({ success: false, message: 'Connecte-toi pour t\'inscrire.' }, 401);
  if (!user.emailVerified || !user.email) return json({ success: false, message: 'Confirme d\'abord ton adresse e-mail : on t\'a envoyé un lien à l\'inscription.' }, 403);
  if (await rateLimited(request, env, 'matin', 8, 3600)) return json({ success: false, message: 'Trop de tentatives, réessaie plus tard.' }, 429);
  let body = {};
  try { body = await request.json(); } catch (e) {}
  const cle = MATIN_PREFIX + user.uid;
  if (body.action === 'off') { await env.KS_LICENSES.delete(cle); await env.KS_LICENSES.put(MATIN_EXCLU + String(user.email).trim().toLowerCase(), new Date().toISOString()); return json({ success: true, inscrit: false }); }
  const deja = await env.KS_LICENSES.get(cle);
  const prenom = String(body.prenom || user.name || '').trim().split(/\s+/)[0].slice(0, 30).replace(/[<>&"]/g, '');
  await env.KS_LICENSES.put(cle, JSON.stringify({ email: user.email, prenom, depuis: jourParis() }));
  if (!deja) {
    try {
      const stop = await matinStopUrl(user.uid, env);
      const debut = jourParis() < MATIN.debut ? 'le 1er janvier à 8 h' : 'demain à 8 h';
      const inner = eOpen({ kr: '아침', krFr: 'le matin', title: 'C\'est noté' + (prenom ? ', ' + escHtml(prenom) : ''), lead: 'Ton premier e-mail « Mon coréen du matin » t\'attend ' + debut + '. Un mot, une phrase, un défi de cinq minutes.' });
      await sendEmail(user.email, 'Bienvenue dans Mon coréen du matin', emailShell({ title: 'Mon coréen du matin', preheader: 'Ton premier e-mail arrive ' + debut + '.', label: 'Mon coréen du matin', inner, unsubUrl: stop, reason: 'tu t\'es inscrit·e à Mon coréen du matin' }), env, { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
    } catch (e) { console.log('[KS] matin bienvenue', e && e.message); }
  }
  return json({ success: true, inscrit: true });
}

async function handleMatinStop(url, env) {
  const uid = url.searchParams.get('u') || '';
  const sg = url.searchParams.get('s') || '';
  const page = (titre, texte) => new Response(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titre}</title></head><body style="font-family:Georgia,serif;background:#FBF8F2;color:#0F1B2D;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0"><div style="max-width:440px;padding:32px;text-align:center"><h1 style="font-weight:400">${titre}</h1><p style="color:#4E5968;line-height:1.6">${texte}</p><p><a href="https://koreanstories.fr/" style="color:#0F1B2D">Retour sur Korean Stories</a></p></div></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const em = (url.searchParams.get('e') || '').trim().toLowerCase();
  if (em) {
    if (sg !== await aventSignature('matinmail:' + em, env)) return page('Lien invalide', 'Ce lien de désinscription ne fonctionne pas. Tu peux te désinscrire depuis la page Mon coréen du matin.');
    await env.KS_LICENSES.put(MATIN_EXCLU + em, new Date().toISOString());
    return page('C\'est noté', 'Tu ne recevras plus Mon coréen du matin. Ta newsletter habituelle n\'est pas touchée. Tu peux te réinscrire quand tu veux depuis le site.');
  }
  if (!uid || sg !== await matinSignature(uid, env)) return page('Lien invalide', 'Ce lien de désinscription ne fonctionne pas. Tu peux te désinscrire depuis la page Mon coréen du matin.');
  await env.KS_LICENSES.delete(MATIN_PREFIX + uid);
  return page('C\'est noté', 'Tu ne recevras plus Mon coréen du matin. Tu peux te réinscrire quand tu veux.');
}

/* Envoi quotidien (cron MATIN.cron). Destinataires : UNIQUEMENT les inscrits à
   « Mon coréen du matin » (décision de Stella). Actif dès que le cron existe ; interrupteur d'arrêt : variable MATIN_ACTIF = '0'. */
async function sendMatinDuJour(env) {
  if (env.MATIN_ACTIF === '0') { console.log('[KS] matin : désactivé'); return; }
  const d = jourParis();
  const i = matinIndexDuJour(d);
  if (i < 0 || i >= MATIN_JOURS.length) return;
  const verrou = 'matin:envoye:' + d;
  if (await env.KS_LICENSES.get(verrou)) return;
  await env.KS_LICENSES.put(verrou, new Date().toISOString(), { expirationTtl: 60 * 60 * 24 * 40 });
  // Destinataires : abonnés à la newsletter (Resend) + inscrits à « Mon coréen du
  // matin » (KV), sans doublon, hors personnes qui ont demandé à ne plus le recevoir.
  const vus = new Set(); const liste = []; let ok = 0, ko = 0, cursor;
  const ajouter = (email) => { const k = String(email || '').trim().toLowerCase(); if (!k || vus.has(k)) return; vus.add(k); liste.push(k); };
  do {
    const page = await env.KS_LICENSES.list({ prefix: MATIN_PREFIX, cursor });
    for (const k of page.keys) { let c = null; try { c = JSON.parse(await env.KS_LICENSES.get(k.name)); } catch (e) {} if (c && c.email) ajouter(c.email); }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  try { for (const c of await listActiveContacts(env)) ajouter(c.email); } catch (e) { console.log('[KS] matin contacts', String(e)); }
  const seoul = await matinSeoul();
  for (const email of liste) {
    if (await env.KS_LICENSES.get(MATIN_EXCLU + email)) continue;
    const stop = await matinMailStopUrl(email, env);
    try { await sendEmail(email, MATIN_JOURS[i].objet, matinHtml(i, stop, seoul), env, { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }); ok++; }
    catch (e) { ko++; console.log('[KS] matin échec', email, String(e)); }
    await new Promise(r => setTimeout(r, 550)); // Resend : 2 envois par seconde
  }
  console.log('[KS] matin', d, ok, 'envoyés', ko, 'échecs');
}

// ═══ ANNONCE DE « MON CORÉEN DU MATIN » (décision de Stella, 2026-12-30)
// Un seul message aux abonnés de la newsletter, le 31/12 à 7 h (cron 0 6),
// avec un lien pour ne pas recevoir l'e-mail du matin. Verrou KV : une seule fois.
const MATIN_ANNONCE_JOUR = '2026-12-31';
const MATIN_ANNONCE_SUJET = 'À partir du 1er janvier : un petit e-mail de coréen chaque matin';

function matinAnnonceHtml(contact, stopUrl, unsubUrl) {
  const prenom = contact && contact.first_name ? escHtml(contact.first_name) : '';
  const inner =
    eOpen({ kr: '좋은 아침', krFr: 'Bonjour (le matin)', title: `${prenom ? prenom + ', e' : 'E'}n janvier, un peu de coréen chaque matin.`, lead: 'Du 1er au 31 janvier 2027, tu recevras « Mon coréen du matin » à 8 h.' }) +
    ePara('Chaque e-mail est court et se lit en une minute : <strong>un mot du jour</strong>, <strong>une phrase facile à lire à voix haute</strong>, <strong>l\'heure et la météo à Séoul</strong>, et de temps en temps une chanson, une célébrité ou un lieu à découvrir.') +
    ePara('Tu reçois ce message parce que tu es abonné·e à la newsletter de Korean Stories. Cet e-mail quotidien est plus fréquent que la newsletter habituelle : si tu préfères ne pas le recevoir, un clic suffit, et tu continues à recevoir la newsletter.') +
    eButton('Je ne veux pas l\'e-mail du matin', stopUrl, { top: 24 }) +
    eLinkLine('Tu peux aussi le gérer sur la page <a href="https://koreanstories.fr/matin.html" style="color:' + EC.goldText + ';font-weight:700;text-decoration:none">Mon coréen du matin</a>.') +
    ePara('À demain matin, ou pas : c\'est toi qui décides. 화이팅 !', { size: 14, top: 24 });
  return emailShell({ title: 'Mon coréen du matin', preheader: 'Un mot, une phrase, l\'heure à Séoul : chaque matin de janvier. Tu peux refuser en un clic.', label: 'Nouveau', inner, unsubUrl });
}

async function sendMatinAnnonce(env) {
  if (env.MATIN_ACTIF === '0') return { off: true };
  if (jourParis() !== MATIN_ANNONCE_JOUR) return { horsDate: true };
  if (await env.KS_LICENSES.get('matin:annonce:envoye')) return { deja: true };
  await env.KS_LICENSES.put('matin:annonce:envoye', new Date().toISOString());
  const contacts = await listActiveContacts(env);
  let ok = 0, ko = 0;
  for (const c of contacts) {
    const email = String(c.email || '').trim().toLowerCase();
    if (!email || await env.KS_LICENSES.get(MATIN_EXCLU + email)) continue;
    const stop = await matinMailStopUrl(email, env);
    const u = 'https://ks-premium.delicate-voice-1d19.workers.dev/newsletter/unsubscribe?email=' + encodeURIComponent(email);
    try {
      await sendEmail(email, MATIN_ANNONCE_SUJET, matinAnnonceHtml(c, stop, u), env, {
        'List-Unsubscribe': `<${u}>, <mailto:contact@koreanstories.fr?subject=Desinscription>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      });
      ok++;
    } catch (e) { ko++; }
    await new Promise(r => setTimeout(r, 550));
  }
  console.log('[KS] annonce matin', ok, 'ok', ko, 'ko');
  return { ok, ko };
}
