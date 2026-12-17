// Returns the visitor's country from Vercel's edge geolocation header (ISO 3166-1 alpha-2).
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json({ country: req.headers['x-vercel-ip-country'] || null });
}
