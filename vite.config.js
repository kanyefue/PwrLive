import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import ec from './api/ec.js';
import weather from './api/weather.js';
import geo from './api/geo.js';

// Runs the Vercel functions in /api inside `npm run dev` and `npm run preview`,
// so local development gets live data exactly like the deployed site.
const ROUTES = { '/api/ec': ec, '/api/weather': weather, '/api/geo': geo };
function localApi() {
  const middleware = async (req, res, next) => {
    const u = new URL(req.url, 'http://localhost');
    const handler = ROUTES[u.pathname];
    if (!handler) return next();
    req.query = Object.fromEntries(u.searchParams);
    const out = {
      setHeader: (k, v) => res.setHeader(k, v),
      status(c) { res.statusCode = c; return out; },
      json(o) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); },
      send(b) { res.end(b); },
    };
    try { await handler(req, out); } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: String(e) })); }
  };
  return { name: 'local-api', configureServer: s => { s.middlewares.use(middleware); }, configurePreviewServer: s => { s.middlewares.use(middleware); } };
}

export default defineConfig({ plugins: [react(), localApi()], build: { chunkSizeWarningLimit: 1500 } });
