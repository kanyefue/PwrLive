// Vercel proxy for Open-Meteo current weather (free for non-commercial use; see open-meteo.com/en/terms).
// Cached 10 minutes at the CDN so all viewers share one request per country.
export default async function handler(req, res) {
  const { lat, lon } = req.query;
  if (!/^[\d.,-]+$/.test(lat || '') || !/^[\d.,-]+$/.test(lon || '')) return res.status(400).json({ error: 'bad coordinates' });
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,cloud_cover,wind_speed_10m,wind_direction_10m,shortwave_radiation&timezone=UTC';
  try {
    const r = await fetch(url);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (r.ok) res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1800');
    res.status(r.status).send(await r.text());
  } catch {
    res.status(502).json({ error: 'upstream unreachable' });
  }
}
