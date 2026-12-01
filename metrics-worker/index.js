/* Worker Cloudflare : compteurs anonymes du parcours Korean Stories.
   POST /m        {t,k,s}   → incrémente le compteur du jour (type, clé de leçon, étape)
   GET  /report   ?token=…  → renvoie les totaux (réservé à la propriétaire du site)
   Aucune adresse IP, aucun identifiant, aucun cookie n'est stocké. */
const TYPES = ['view', 'step', 'done', 'q'];
const CORS = { 'Access-Control-Allow-Origin': 'https://koreanstories.fr', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (url.pathname === '/m' && req.method === 'POST') {
      let d; try { d = JSON.parse(await req.text()); } catch (e) { return new Response('', { status: 400, headers: CORS }); }
      if (!d || !TYPES.includes(d.t) || !/^[a-z0-9:_.\-]{1,60}$/i.test(String(d.k || '')) || !Number.isInteger(d.s) || d.s < 0 || d.s > 60) return new Response('', { status: 400, headers: CORS });
      const jour = new Date().toISOString().slice(0, 10);
      const cle = ['c', jour, d.t, d.k, d.s].join('|');
      const n = parseInt((await env.METRICS.get(cle)) || '0', 10) + 1;   /* approximatif : deux envois simultanés peuvent n'en compter qu'un */
      await env.METRICS.put(cle, String(n), { expirationTtl: 60 * 60 * 24 * 400 });
      return new Response('', { status: 204, headers: CORS });
    }
    if (url.pathname === '/report' && url.searchParams.get('token') === env.REPORT_TOKEN) {
      const out = {}; let cursor;
      do {
        const l = await env.METRICS.list({ prefix: 'c|', cursor });
        for (const k of l.keys) { const [, jour, t, key, s] = k.name.split('|'); const v = parseInt(await env.METRICS.get(k.name), 10) || 0; const a = (out[key] = out[key] || {}); const b = (a[t] = a[t] || {}); b[s] = (b[s] || 0) + v; }
        cursor = l.list_complete ? undefined : l.cursor;
      } while (cursor);
      return new Response(JSON.stringify(out, null, 1), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('', { status: 404 });
  }
};
