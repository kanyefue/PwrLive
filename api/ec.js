// Proxy for api.energy-charts.info (Fraunhofer ISE, CC BY 4.0). Runs as a Vercel serverless function and,
// through vite.config.js, inside `npm run dev` / `npm run preview`. It avoids browser CORS issues, caches
// responses (in memory + Vercel CDN) and logs upstream errors, because the public API allows only
// ~2 requests per minute per endpoint.
const TTL = { public_power: 300, price: 900, cbpf: 300, frequency: 30 };
const cache = new Map();

export default async function handler(req, res) {
  const { path, ...query } = req.query;
  const ttl = TTL[path];
  if (!ttl) return res.status(400).json({ error: 'unsupported path' });
  const url = new URL(`https://api.energy-charts.info/${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
  const key = url.toString(), hit = cache.get(key);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (hit && Date.now() - hit.at < ttl * 1000) {
    res.setHeader('Cache-Control', `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 4}`);
    return res.status(200).send(hit.body);
  }
  try {
    // fail fast: without a timeout a silent upstream keeps the function (and every queued request) waiting
    const r = await fetch(url, { headers: { 'User-Agent': 'pwrlive (+https://github.com/kanyefue/PwrLive)', Accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
    const body = await r.text();
    if (r.ok) {
      cache.set(key, { at: Date.now(), body });
      if (cache.size > 500) cache.delete(cache.keys().next().value);
      res.setHeader('Cache-Control', `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 4}`);
      return res.status(200).send(body);
    }
    console.warn(`[api/ec] ${r.status} ${key} ${body.slice(0, 160)}`);
    if (hit) return res.status(200).send(hit.body); // serve stale data rather than nothing
    if (r.headers.get('retry-after')) res.setHeader('Retry-After', r.headers.get('retry-after'));
    let detail = body.slice(0, 200); try { detail = JSON.parse(body).detail ?? detail; } catch { /* plain text */ }
    return res.status(r.status).json({ error: `upstream ${r.status}`, detail: typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 200) });
  } catch (e) {
    const timeout = e.name === 'TimeoutError' || e.name === 'AbortError';
    console.warn(`[api/ec] ${timeout ? 'timeout' : 'unreachable'} ${key}: ${e.message}`);
    if (hit) return res.status(200).send(hit.body);
    return res.status(timeout ? 504 : 502).json({ error: timeout ? 'upstream timeout' : 'upstream unreachable' });
  }
}