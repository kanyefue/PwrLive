import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { BY_NAME, BY_NUM } from './data.js';

export const W = 1000, H = 880, LON0 = -25, LAT0 = 71.5, K = 23.2, CL = 0.616;
export const project = ([lon, lat]) => [(lon - LON0) * CL * K, (LAT0 - lat) * K];

/* Clip every ring to a lon/lat window (Sutherland–Hodgman) so huge shapes like Russia or
   Greenland are cut cleanly at the map edge instead of being squashed into bands. */
const BOX = [-34, 30, 66, 80]; // lon min, lat min, lon max, lat max
let off0 = 0;
function clipRing(ring) {
  off0 = 0;
  const edges = [
    p => p[0] >= BOX[0], p => p[1] >= BOX[1], p => p[0] <= BOX[2], p => p[1] <= BOX[3],
  ];
  const cut = [
    (a, b) => [BOX[0], a[1] + (b[1] - a[1]) * (BOX[0] - a[0]) / (b[0] - a[0])],
    (a, b) => [a[0] + (b[0] - a[0]) * (BOX[1] - a[1]) / (b[1] - a[1]), BOX[1]],
    (a, b) => [BOX[2], a[1] + (b[1] - a[1]) * (BOX[2] - a[0]) / (b[0] - a[0])],
    (a, b) => [a[0] + (b[0] - a[0]) * (BOX[3] - a[1]) / (b[1] - a[1]), BOX[3]],
  ];
  // unwrap longitudes so rings that cross the antimeridian stay continuous (no full-width strips)
  let off = 0;
  let out = ring.map((p, i) => {
    if (i) { const d = p[0] + off - (ring[i - 1][0] + off0); if (d > 180) off -= 360; else if (d < -180) off += 360; }
    off0 = off;
    return [p[0] + off, p[1]];
  });
  for (let e = 0; e < 4 && out.length; e++) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
      const ci = edges[e](cur), pi = edges[e](prev);
      if (ci) { if (!pi) out.push(cut[e](prev, cur)); out.push(cur); }
      else if (pi) out.push(cut[e](prev, cur));
    }
  }
  return out.length >= 3 ? out : null;
}
const ringPath = r => { const c = clipRing(r); return c ? 'M' + c.map(p => project(p).map(v => v.toFixed(1)).join(',')).join('L') + 'Z' : ''; };
function ringInfo(r) {
  const P = r.map(project); let a = 0, x = 0, y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < P.length - 1; i++) {
    const f = P[i][0] * P[i + 1][1] - P[i + 1][0] * P[i][1];
    a += f; x += (P[i][0] + P[i + 1][0]) * f; y += (P[i][1] + P[i + 1][1]) * f;
  }
  for (const [px, py] of P) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  return { area: Math.abs(a / 2), c: [x / (3 * a), y / (3 * a)], box: [x0, y0, x1, y1] };
}

export const SHAPES = feature(world, world.objects.countries).features
  .filter(f => f.geometry && (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
    .some(p => p[0].some(([lo, la]) => lo > -26 && lo < 46 && la > 33 && la < 72)))
  .map(f => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let main = null;
    for (const p of polys) {
      const info = ringInfo(p[0]);
      if (info.c[0] > 0 && info.c[0] < W && info.c[1] > 0 && info.c[1] < H && (!main || info.area > main.area)) main = info;
    }
    return { cc: BY_NUM[f.id] || BY_NAME[(f.properties.name || '').toLowerCase()] || null, name: f.properties.name, d: polys.map(p => p.map(ringPath).join('')).join(''), main };
  });
export const CENTRE = Object.fromEntries(SHAPES.filter(s => s.cc && s.main).map(s => [s.cc, s.main.c]));
export const CBOX = Object.fromEntries(SHAPES.filter(s => s.cc && s.main).map(s => [s.cc, s.main.box]));

