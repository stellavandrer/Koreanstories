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
        body: JSON.stringify({ from: env.RESEND_FROM || 'Korean Stories <contact@koreanstories.fr>', to: row.email, subject: s.acts ? `Ta semaine de coréen : ${s.acts} activité${s.acts > 1 ? 's' : ''}` : 'Ta semaine de coréen', html, text: mailTexte(row.prenom, s, lien),
          headers: { 'List-Unsubscribe': `<${lien}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } })
      });
      if (!res.ok) console.log('echec envoi', res.status);
      // on remet les chiffres à zéro : la semaine suivante repart de ce que le navigateur renverra
      await env.DB.prepare("UPDATE recap SET stats='{}' WHERE id=?1").bind(row.id).run();
    }
  }
};

/* Gabarit du récapitulatif : même charte que les e-mails du worker Premium
   (marine, or, crème ; tableaux + styles en ligne ; mode sombre ; préheader). */
function mail(prenom, s, lien) {
  const C = { navy: '#0F1B2D', gold: '#B8924E', goldText: '#7E6130', cream: '#F5F0E6', soft: '#FBF8F2', line: '#E6DFD1', text: '#1A2433', muted: '#4E5968', faint: '#66707E' };
  const F = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const SERIF = "Georgia,'Times New Roman',serif";
  const bonjour = prenom ? `Bonjour ${esc(prenom)},` : 'Bonjour,';
  const rien = !s.acts && !s.min && !s.xp;
  const pre = rien ? 'Cinq minutes suffisent pour reprendre le fil.' : `${s.acts || 0} activité${s.acts > 1 ? 's' : ''}, ${s.min || 0} min et ${s.xp || 0} XP cette semaine.`;
  const tuile = (n, l) => `<td class="tile" width="25%" style="padding:16px 6px;text-align:center;background:${C.soft};border:1px solid ${C.line};border-radius:12px"><div class="t" style="font-family:${SERIF};font-size:28px;line-height:1;font-weight:700;color:${C.navy}">${esc(n || 0)}</div><div class="t2" style="margin-top:6px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${C.muted};font-weight:700">${esc(l)}</div></td>`;
  const gap = '<td width="8" style="font-size:0">&nbsp;</td>';
  const stats = rien
    ? `<p class="t" style="margin:0;font-size:16px;line-height:1.7;color:${C.text}">Pas d'activité cette semaine, et ce n'est pas grave. Cinq minutes suffisent pour reprendre le fil : une histoire courte, une leçon, ou une partie de jeu.</p>`
    : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr>${tuile(s.acts, 'activités')}${gap}${tuile(s.min, 'minutes')}${gap}${tuile(s.xp, 'XP')}${gap}${tuile(s.streak, 'jours de série')}</tr></table>`;
  const suite = s.next ? `<tr><td class="px" style="padding:22px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-left:3px solid ${C.gold}"><tr><td class="soft" style="background:${C.soft};padding:14px 18px"><p class="gold" style="margin:0 0 4px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:${C.goldText};font-weight:800">Prochaine étape</p><p class="t" style="margin:0;font-size:16px;font-weight:700;color:${C.navy}">${esc(s.next)}</p></td></tr></table></td></tr>` : '';
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>Ta semaine de coréen</title>
<style>
@media (max-width:620px){.px{padding-left:20px!important;padding-right:20px!important}.tile div:first-child{font-size:22px!important}}
@media (prefers-color-scheme:dark){body,.bg{background:#11161F!important}.card{background:#1A2130!important}.soft,.tile{background:#222B3B!important;border-color:#2E3A4F!important}.t{color:#F1ECE2!important}.t2{color:#B9C2CF!important}.gold{color:#D9B97A!important}.btn{background:#C9A96E!important}.btna{color:#0F1B2D!important}}
</style></head>
<body class="bg" style="margin:0;padding:0;background:${C.cream};font-family:${F}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(pre)}${'&#8199;&#847;'.repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" style="background:${C.cream}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" class="card" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:18px;overflow:hidden">
<tr><td style="background:${C.navy};padding:18px 36px"><span style="font-size:15px;font-weight:800;color:#FFFFFF">Korean </span><span style="font-family:${SERIF};font-size:16px;font-style:italic;font-weight:700;color:#C9A96E">Stories</span><span style="float:right;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#D5BA8A;font-weight:700;line-height:22px">Ta semaine</span></td></tr>
<tr><td class="px" style="padding:34px 36px 0"><p lang="ko" class="gold" style="margin:0 0 6px;font-family:${SERIF};font-size:15px;color:${C.goldText}">이번 주 · cette semaine</p><h1 class="t" style="margin:0 0 10px;font-family:${SERIF};font-size:28px;line-height:1.2;color:${C.navy}">${rien ? 'On reprend quand tu veux' : 'Ta semaine de coréen'}</h1><p class="t" style="margin:0;font-size:16px;line-height:1.6;color:${C.text}">${bonjour}</p></td></tr>
<tr><td class="px" style="padding:22px 36px 0">${stats}</td></tr>
${suite}
<tr><td class="px" align="left" style="padding:28px 36px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td class="btn" style="background:${C.navy};border-radius:999px"><a class="btna" href="https://koreanstories.fr/app.html" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none">Reprendre mon parcours →</a></td></tr></table></td></tr>
<tr><td class="px" style="padding:34px 36px 0"><div style="border-top:1px solid ${C.line};font-size:0;line-height:0">&nbsp;</div></td></tr>
<tr><td class="px" align="center" style="padding:20px 36px 30px"><p class="t2" style="margin:0;font-size:11.5px;line-height:1.7;color:${C.faint}">Tu reçois ce message parce que tu as activé le récapitulatif hebdomadaire dans tes réglages.<br/><a href="${lien}" class="t2" style="color:${C.faint};text-decoration:underline">Me désinscrire en un clic</a>, c'est immédiat.</p></td></tr>
</table></td></tr></table></body></html>`;
}

/* Version texte brut, envoyée avec la version HTML (meilleure délivrabilité). */
function mailTexte(prenom, s, lien) {
  const l = [prenom ? `Bonjour ${prenom},` : 'Bonjour,', ''];
  if (!s.acts && !s.min && !s.xp) l.push("Pas d'activité cette semaine, et ce n'est pas grave : cinq minutes suffisent pour reprendre le fil.");
  else l.push(`Ta semaine : ${s.acts || 0} activités, ${s.min || 0} minutes, ${s.xp || 0} XP, ${s.streak || 0} jours de série.`);
  if (s.next) l.push('', `Prochaine étape : ${s.next}`);
  l.push('', 'Reprendre mon parcours : https://koreanstories.fr/app.html', '', `Me désinscrire : ${lien}`);
  return l.join('\n');
}
