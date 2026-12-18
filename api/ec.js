// Proxy for api.energy-charts.info (Fraunhofer ISE, CC BY 4.0). Runs as a Vercel serverless function and,
// through vite.config.js, inside `npm run dev` / `npm run preview`. It avoids browser CORS issues, caches
// responses (in memory + Vercel CDN) and logs upstream errors, because the public API allows only
// ~2 requests per minute per endpoint.
import { entsoe, supports } from '../lib/entsoe.js';

// With an ENTSOE_TOKEN environment variable (Vercel → Settings → Environment Variables),
// generation, prices and flows come from the official ENTSO-E API; otherwise from Energy-Charts.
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
  const token = process.env.ENTSOE_TOKEN;
  if (token && supports(path)) {
    try {
      const body = JSON.stringify(await entsoe(path, query, token));
      cache.set(key, { at: Date.now(), body });
      if (cache.size > 500) cache.delete(cache.keys().next().value);
      res.setHeader('Cache-Control', `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 4}`);
      return res.status(200).send(body);
    } catch (e) {
      if (e.status === 404) return res.status(404).json({ error: 'no data', detail: e.message });
      console.warn(`[api/ec] ENTSO-E ${path} ${JSON.stringify(query)}: ${e.message}`);
      if (hit) return res.status(200).send(hit.body);
      return res.status(e.status === 429 ? 429 : 502).json({ error: 'ENTSO-E unavailable', detail: e.message });
    }
  }
  try {
    // fail within the time limit instead of hanging; try HTTPS first, then plain HTTP
    // (the API has been seen redirecting https -> http, which can stall some clients)
    const headers = { 'User-Agent': 'pwrlive (+https://github.com/kanyefue/PwrLive)', Accept: 'application/json' };
    let r;
    try { r = await fetch(url, { headers, signal: AbortSignal.timeout(12000) }); }
    catch (e1) {
      console.warn(`[api/ec] https failed (${e1.name}), retrying over http: ${key}`);
      r = await fetch(key.replace('https://', 'http://'), { headers, signal: AbortSignal.timeout(12000) });
    }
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