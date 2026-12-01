/* Worker Cloudflare : récapitulatif hebdomadaire par e-mail (Korean Stories).
   Principe : AUCUN envoi sans consentement explicite donné dans Réglages.
   - POST /recap/subscribe  {email, prenom, stats}  → enregistre le consentement + les chiffres de la semaine
   - POST /recap/stats      {token, stats}          → met à jour les chiffres (le navigateur les envoie au plus 1 fois par jour)
   - GET|POST /recap/unsubscribe?t=<jeton>          → désinscription en un clic (lien dans chaque e-mail)
   - scheduled (cron, lundi 07:00 UTC)              → envoie le récapitulatif via Resend aux inscrits actifs
   Données stockées (D1) : adresse e-mail, prénom, chiffres de la semaine, date du consentement. Rien d'autre. */
const CORS = { 'Access-Control-Allow-Origin': 'https://koreanstories.fr', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, max) => { v = Math.round(Number(v)); return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0; };

async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
const cleanStats = s => ({ xp: num(s && s.xp, 100000), min: num(s && s.min, 10080), streak: num(s && s.streak, 3650), acts: num(s && s.acts, 1000), next: String((s && s.next) || '').slice(0, 80) });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (url.pathname === '/recap/subscribe' && req.method === 'POST') {
      let d; try { d = JSON.parse(await req.text()); } catch (e) { return json({ ok: false }, 400); }
      const email = String(d.email || '').trim().toLowerCase();
      if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/.test(email)) return json({ ok: false }, 400);
      const prenom = String(d.prenom || '').trim().split(/\s+/)[0].slice(0, 40);
      const id = await hmac(env.RECAP_SECRET, email);
      const s = cleanStats(d.stats);
      await env.DB.prepare('INSERT INTO recap (id, email, prenom, stats, consent_at, updated_at, actif) VALUES (?1,?2,?3,?4,?5,?5,1) ON CONFLICT (id) DO UPDATE SET prenom=?3, stats=?4, updated_at=?5, actif=1')
        .bind(id, email, prenom, JSON.stringify(s), new Date().toISOString()).run();
      return json({ ok: true, token: id });
    }
    if (url.pathname === '/recap/stats' && req.method === 'POST') {
      let d; try { d = JSON.parse(await req.text()); } catch (e) { return json({ ok: false }, 400); }
      if (!/^[a-f0-9]{32}$/.test(String(d.token || ''))) return json({ ok: false }, 400);
      await env.DB.prepare('UPDATE recap SET stats=?2, updated_at=?3 WHERE id=?1 AND actif=1').bind(d.token, JSON.stringify(cleanStats(d.stats)), new Date().toISOString()).run();
      return json({ ok: true });
    }
    if (url.pathname === '/recap/unsubscribe') {
      const t = url.searchParams.get('t') || '';
      if (/^[a-f0-9]{32}$/.test(t)) await env.DB.prepare('DELETE FROM recap WHERE id=?1').bind(t).run();
      return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Désinscription</title><body style="font-family:system-ui;max-width:480px;margin:15vh auto;padding:0 20px;text-align:center"><h1>C\'est fait</h1><p>Tu ne recevras plus le récapitulatif hebdomadaire, et ton adresse a été supprimée de cette liste.</p><p><a href="https://koreanstories.fr/">Retour à Korean Stories</a></p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    return new Response('', { status: 404 });
  },

  async scheduled(event, env) {
    const depuis = new Date(Date.now() - 14 * 864e5).toISOString();
    const r = await env.DB.prepare('SELECT id, email, prenom, stats FROM recap WHERE actif=1 AND updated_at > ?1').bind(depuis).all();
    for (const row of r.results) {
      const s = JSON.parse(row.stats || '{}');
      const lien = `${env.PUBLIC_URL || 'https://ks-recap.workers.dev'}/recap/unsubscribe?t=${row.id}`;
      const html = mail(row.prenom, s, lien);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.RESEND_FROM || 'Korean Stories <contact@koreanstories.fr>', to: row.email, subject: s.acts ? `Ta semaine de coréen : ${s.acts} activité${s.acts > 1 ? 's' : ''}` : 'Ta semaine de coréen', html,
          headers: { 'List-Unsubscribe': `<${lien}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } })
      });
      if (!res.ok) console.log('echec envoi', res.status);
      // on remet les chiffres à zéro : la semaine suivante repart de ce que le navigateur renverra
      await env.DB.prepare("UPDATE recap SET stats='{}' WHERE id=?1").bind(row.id).run();
    }
  }
};

function mail(prenom, s, lien) {
  const bonjour = prenom ? `Bonjour ${esc(prenom)},` : 'Bonjour,';
  const rien = !s.acts && !s.min && !s.xp;
  const ligne = (n, l) => `<td style="padding:14px 10px;text-align:center"><div style="font-size:26px;font-weight:700;color:#1B2A41">${esc(n)}</div><div style="font-size:12px;color:#5B6B7F">${esc(l)}</div></td>`;
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#F5F0E6;font-family:Georgia,serif;color:#1B2A41"><div style="max-width:520px;margin:0 auto;padding:28px 20px">
<p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#71582B;margin:0 0 8px">Korean Stories · ta semaine</p>
<p style="font-size:18px;margin:0 0 16px">${bonjour}</p>
${rien ? '<p style="font-size:16px;line-height:1.6">Pas d\'activité cette semaine, et ce n\'est pas grave : cinq minutes suffisent pour reprendre le fil.</p>' : `<table style="width:100%;border-collapse:collapse;background:#fff;border-radius:12px"><tr>${ligne(s.acts, 'activités')}${ligne(s.min, 'minutes')}${ligne(s.xp, 'XP')}${ligne(s.streak, 'jours de série')}</tr></table>`}
${s.next ? `<p style="font-size:16px;line-height:1.6;margin:20px 0 6px">Prochaine étape : <strong>${esc(s.next)}</strong></p>` : ''}
<p style="margin:22px 0"><a href="https://koreanstories.fr/app.html" style="background:#1B2A41;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-family:system-ui,sans-serif;font-size:15px">Reprendre mon parcours</a></p>
<p style="font-size:12px;color:#5B6B7F;line-height:1.5;font-family:system-ui,sans-serif">Tu reçois ce message parce que tu as activé le récapitulatif hebdomadaire dans tes réglages. <a href="${lien}" style="color:#71582B">Me désinscrire en un clic</a></p>
</div></body></html>`;
}
