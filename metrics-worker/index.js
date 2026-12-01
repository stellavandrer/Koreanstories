/* Worker Cloudflare : compteurs anonymes du parcours Korean Stories (base D1).
   POST /m        {t,k,s}   → ajoute 1 au compteur du jour (type, clé de leçon, étape)
   GET  /report   ?token=…  → totaux par leçon et par étape (réservé à la propriétaire)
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
      await env.DB.prepare('INSERT INTO c (jour, t, k, s, n) VALUES (?1, ?2, ?3, ?4, 1) ON CONFLICT (jour, t, k, s) DO UPDATE SET n = n + 1')
        .bind(jour, d.t, d.k, d.s).run();
      return new Response('', { status: 204, headers: CORS });
    }
    if (url.pathname === '/report' && env.REPORT_TOKEN && url.searchParams.get('token') === env.REPORT_TOKEN) {
      const r = await env.DB.prepare('SELECT k, t, s, SUM(n) AS n FROM c GROUP BY k, t, s ORDER BY k, t, s').all();
      const out = {};
      for (const x of r.results) { ((out[x.k] = out[x.k] || {})[x.t] = out[x.k][x.t] || {})[x.s] = x.n; }
      return new Response(JSON.stringify(out, null, 1), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('', { status: 404 });
  }
};
