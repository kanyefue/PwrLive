import { useSyncExternalStore } from 'react';

export const API = 'https://api.energy-charts.info';

/* code: [display name, ISO numeric (world-atlas id), day-ahead bidding zone or null, Energy-Charts country codes to try] */
export const COUNTRIES = {
  AD: ['Andorra', '020', null], AL: ['Albania', '008', null], AT: ['Austria', '040', 'AT'], BA: ['Bosnia & Herzegovina', '070', null],
  BE: ['Belgium', '056', 'BE'], BG: ['Bulgaria', '100', 'BG'], BY: ['Belarus', '112', null], CH: ['Switzerland', '756', 'CH'],
  CY: ['Cyprus', '196', null], CZ: ['Czechia', '203', 'CZ'], DE: ['Germany', '276', 'DE-LU'], DK: ['Denmark', '208', 'DK1'],
  EE: ['Estonia', '233', 'EE'], ES: ['Spain', '724', 'ES'], FI: ['Finland', '246', 'FI'], FR: ['France', '250', 'FR'],
  GB: ['United Kingdom', '826', null, ['uk', 'gb']], GR: ['Greece', '300', 'GR'], HR: ['Croatia', '191', 'HR'], HU: ['Hungary', '348', 'HU'],
  IE: ['Ireland', '372', 'IE-SEM'], IS: ['Iceland', '352', null], IT: ['Italy', '380', 'IT-North'], LI: ['Liechtenstein', '438', null],
  LT: ['Lithuania', '440', 'LT'], LU: ['Luxembourg', '442', 'DE-LU'], LV: ['Latvia', '428', 'LV'], MC: ['Monaco', '492', null],
  MD: ['Moldova', '498', null], ME: ['Montenegro', '499', 'ME'], MK: ['North Macedonia', '807', 'MK'], MT: ['Malta', '470', null],
  NL: ['Netherlands', '528', 'NL'], NO: ['Norway', '578', 'NO2'], PL: ['Poland', '616', 'PL'], PT: ['Portugal', '620', 'PT'],
  RO: ['Romania', '642', 'RO'], RS: ['Serbia', '688', 'RS'], SE: ['Sweden', '752', 'SE3'], SI: ['Slovenia', '705', 'SI'],
  SK: ['Slovakia', '703', 'SK'], SM: ['San Marino', '674', null], TR: ['Türkiye', '792', null], UA: ['Ukraine', '804', null],
  VA: ['Vatican City', '336', null], XK: ['Kosovo', 'XK', null],
};
const apiCodes = cc => COUNTRIES[cc][3] || [cc.toLowerCase()];
export const BY_NUM = Object.fromEntries(Object.entries(COUNTRIES).map(([k, v]) => [v[1], k]));
export const BY_NAME = { kosovo: 'XK', 'n. cyprus': null };
const ALIAS = { 'czech republic': 'CZ', czechia: 'CZ', 'bosnia and herzegovina': 'BA', 'bosnia-herzegovina': 'BA', 'great britain': 'GB', turkey: 'TR', 'türkiye': 'TR', 'republic of moldova': 'MD' };
export function codeFromName(n) {
  if (/^[A-Z]{2}$/.test(n.trim()) && COUNTRIES[n.trim()]) return n.trim(); // ENTSO-E proxy sends ISO codes
  n = n.toLowerCase().trim();
  if (ALIAS[n]) return ALIAS[n];
  return Object.keys(COUNTRIES).find(k => COUNTRIES[k][0].toLowerCase() === n) || null;
}
export const SYNC = { NO: 'Nordic', SE: 'Nordic', FI: 'Nordic', DK: 'Continental (west) / Nordic (east)', GB: 'Great Britain', IE: 'Ireland', IS: 'Iceland (isolated)', CY: 'Cyprus (isolated)', BY: 'IPS/UPS', }; 

export const CAT = {
  nuc: ['Nuclear', '#e879f9'], ror: ['Run-of-river', '#3aa0f0'], res: ['Hydro reservoir', '#1f63c4'], wind: ['Wind', '#4fd0e8'],
  solar: ['Solar', '#f7c600'], bio: ['Biomass', '#5cbf4a'], geo: ['Geothermal', '#7bd389'], pump: ['Pumped storage', '#7fb0ff'],
  gas: ['Gas', '#ff8a1f'], lig: ['Lignite', '#a0703a'], coal: ['Hard coal', '#6b6f78'], oil: ['Oil', '#c0504d'],
  waste: ['Waste', '#9c8f78'], oth: ['Other', '#8a94a3'],
};
export const GEN = Object.keys(CAT);
export const REN = ['ror', 'res', 'wind', 'solar', 'bio', 'geo'];
const CO2 = { gas: 400, lig: 1100, coal: 850, oil: 700, waste: 330, oth: 300 }; // rough g/kWh, estimate only

function category(n) {
  n = n.toLowerCase();
  if (n.includes('share') || n.includes('residual')) return null;
  if (n.includes('pumped') && n.includes('consumption')) return 'pumpc';
  if (n.includes('pumped')) return 'pump';
  if (n.includes('nuclear')) return 'nuc';
  if (n.includes('river')) return 'ror';
  if (n.includes('reservoir')) return 'res';
  if (n.includes('wind')) return 'wind';
  if (n.includes('solar')) return 'solar';
  if (n.includes('biomass')) return 'bio';
  if (n.includes('geothermal')) return 'geo';
  if (n.includes('load')) return 'load';
  if (n.includes('cross border') || n.includes('trading')) return 'trade';
  if (n.includes('lignite')) return 'lig';
  if (n.includes('coal')) return 'coal';
  if (n.includes('gas')) return 'gas';
  if (n.includes('oil')) return 'oil';
  if (n.includes('waste')) return 'waste';
  if (n.includes('other')) return 'oth';
  return null;
}

/* ---------- formatting ---------- */
export const nf = (v, d = 1) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const hm = t => new Date(t * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- store ---------- */
export const store = { pp: {}, price: {}, cbpf: {}, freq: { pts: [], src: null } };
let version = 0;
const subs = new Set();
const emit = () => { version++; subs.forEach(f => f()); };
export const useStore = () => useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb); }, () => version);

/* ---------- fetching: Vercel proxy first, direct API as fallback; queue per endpoint ---------- */
const queues = {};
function queued(ep, fn) {
  const q = queues[ep] || (queues[ep] = { tokens: 3, last: Date.now(), p: Promise.resolve() });
  const run = q.p.then(async () => {
    q.tokens = Math.min(3, q.tokens + (Date.now() - q.last) / 31000);
    q.last = Date.now();
    if (q.tokens < 1) { await sleep((1 - q.tokens) * 31000); q.tokens = 1; q.last = Date.now(); }
    q.tokens -= 1;
    return fn();
  });
  q.p = run.catch(() => {});
  return run;
}
async function getJSON(path, params) {
  const qs = new URLSearchParams(params).toString();
  let r = null;
  // flows need many upstream requests (two per border), so allow them more time
  try { r = await fetch(`/api/ec?path=${path}&${qs}`, { signal: AbortSignal.timeout(path === 'cbpf' ? 55000 : 28000) }); } catch { /* no proxy or proxy timed out */ }
  if (r && (r.headers.get('content-type') || '').includes('json')) {
    if (r.ok) return r.json();
    if (r.status === 404 || r.status === 422 || r.status === 400) throw new Error('no data for this country');
    if (r.status === 429) throw new Error('rate limit reached, retrying later');
    // 5xx: the server could not reach the API, so try it straight from the browser below
  }
  let d;
  try { d = await fetch(`${API}/${path}?${qs}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) }); }
  catch { throw new Error(r ? `API unreachable (proxy HTTP ${r.status}, direct request blocked)` : 'API unreachable'); }
  if (!d.ok) throw new Error(d.status === 429 ? 'rate limit reached, retrying later' : `HTTP ${d.status}`);
  return d.json();
}

/* ---------- loaders ---------- */
async function tryCodes(cc, fn) {
  let err;
  for (const code of apiCodes(cc)) { try { return await fn(code); } catch (e) { err = e; } }
  throw err;
}
export async function loadPP(cc, force) {
  const cur = store.pp[cc];
  if (cur?.loading || ((cur?.t || cur?.error) && !force)) return;
  store.pp[cc] = { ...(cur || {}), loading: true }; emit();
  try {
    const js = await tryCodes(cc, code => queued('pp', () => getJSON('public_power', { country: code })));
    const c = {};
    for (const p of js.production_types) {
      const k = category(p.name); if (!k) continue;
      c[k] = c[k] ? c[k].map((v, i) => (v == null && p.data[i] == null ? null : (v || 0) + (p.data[i] || 0))) : p.data.slice();
    }
    const ref = c.load || c.gas || Object.values(c)[0] || [];
    if (Math.max(0, ...ref.filter(v => v != null)) > 200) for (const k in c) c[k] = c[k].map(v => (v == null ? null : v / 1000)); // MW -> GW
    if (!js.unix_seconds?.length || !GEN.some(k => c[k]?.some(v => v != null))) throw new Error('no data for this country');
    store.pp[cc] = { t: js.unix_seconds, c, src: 'live' };
  } catch (e) {
    store.pp[cc] = cur?.src === 'live' ? { ...cur, loading: false } : { error: e.message || 'unavailable' };
  }
  emit();
}
export async function loadPrice(cc) {
  const zone = COUNTRIES[cc][2];
  if (!zone) { store.price[cc] = { error: 'no day-ahead market data' }; return; }
  if (store.price[cc]) return;
  store.price[cc] = { loading: true }; emit();
  try {
    const d = new Date(), tm = new Date(d); tm.setDate(d.getDate() + 1);
    const js = await queued('price', () => getJSON('price', { bzn: zone, start: ymd(d), end: ymd(tm) }));
    if (!js.unix_seconds?.length) throw new Error('no data');
    store.price[cc] = { t: js.unix_seconds, p: js.price, src: 'live' };
  } catch (e) { store.price[cc] = { error: e.message }; setTimeout(() => { if (store.price[cc]?.error) { delete store.price[cc]; } }, 120e3); }
  emit();
}
export async function loadFlows(cc, force) {
  const cur = store.cbpf[cc];
  if (cur?.loading || ((cur?.v || cur?.error) && !force)) return;
  store.cbpf[cc] = { ...(cur || {}), loading: true }; emit();
  try {
    const js = await tryCodes(cc, code => queued('cbpf', () => getJSON('cbpf', { country: code })));
    const t = js.unix_seconds, real = js.countries.filter(x => !/sum/i.test(x.name));
    let i = t.length - 1;
    while (i > 0 && real.every(x => x.data[i] == null)) i--;
    const f = Math.max(0, ...real.map(x => Math.abs(x.data[i] || 0))) > 60 ? 1 / 1000 : 1, v = {};
    for (const x of real) { const k = codeFromName(x.name); if (k) v[k] = (v[k] || 0) + (x.data[i] || 0) * f; }
    store.cbpf[cc] = { t: t[i], v, src: 'live' };
  } catch (e) {
    store.cbpf[cc] = cur?.src === 'live' ? { ...cur, loading: false } : { error: e.message || 'unavailable' };
  }
  emit();
}
export const NEIGHBOURS = {
  AT: ['DE', 'CZ', 'HU', 'SI', 'IT', 'CH'], DE: ['DK', 'PL', 'CZ', 'AT', 'CH', 'FR', 'LU', 'BE', 'NL', 'SE', 'NO'], FR: ['BE', 'DE', 'CH', 'IT', 'ES', 'GB'],
  PL: ['DE', 'CZ', 'SK', 'LT', 'SE'], ES: ['FR', 'PT'], IT: ['FR', 'CH', 'AT', 'SI', 'GR'], NL: ['DE', 'BE', 'GB', 'NO', 'DK'], CH: ['DE', 'FR', 'IT', 'AT'],
  BE: ['FR', 'NL', 'DE', 'LU', 'GB'], CZ: ['DE', 'PL', 'SK', 'AT'], NO: ['SE', 'FI', 'DK', 'NL', 'DE', 'GB'], SE: ['NO', 'FI', 'DK', 'DE', 'PL', 'LT'],
  HU: ['AT', 'SK', 'RO', 'RS', 'HR', 'SI'], SK: ['CZ', 'PL', 'HU'], SI: ['AT', 'IT', 'HR', 'HU'], HR: ['SI', 'HU', 'RS', 'BA'],
};

/* frequency (Continental Europe). The API needs a measuring region; we try a few, else simulate */
const REGIONS = [null, 'DE-Freiburg', 'DE-Karlsruhe', 'DE']; // null = the API's default region
let fsim = 50;
export async function loadFreq() {
  const end = Math.floor(Date.now() / 60000) * 60; // minute-rounded so the CDN cache is shared
  for (const region of REGIONS) {
    try {
      const js = await getJSON('frequency', region ? { region, start: end - 1800, end } : { start: end - 1800, end });
      const pts = (js.unix_seconds || []).map((t, i) => [t, js.data[i]]).filter(p => p[1] > 49 && p[1] < 51);
      if (pts.length) { store.freq = { pts, src: 'live' }; emit(); return; }
    } catch { /* try next region */ }
  }
  if (store.freq.src !== 'live') {
    store.freq.src = 'sim';
    if (!store.freq.pts.length) {
      const now = Math.floor(Date.now() / 1000);
      for (let s = now - 1800; s < now; s += 2) { fsim += (50 - fsim) * 0.03 + (Math.random() - .5) * 0.004; store.freq.pts.push([s, fsim]); }
    }
    emit();
  }
}
export function tickSim() {
  if (store.freq.src !== 'sim') return;
  const now = Math.floor(Date.now() / 1000);
  fsim += (50 - fsim) * 0.03 + (Math.random() - .5) * 0.004;
  store.freq.pts = [...store.freq.pts.filter(p => p[0] >= now - 1800), [now, fsim]];
  emit();
}

/* ---------- derived values ---------- */
export function lastIdx(d) {
  const ks = Object.keys(d.c).filter(k => GEN.includes(k));
  let i = d.t.length - 1;
  while (i > 0 && ks.every(k => d.c[k][i] == null)) i--;
  return i;
}
export function snapshot(d, i) {
  const o = {};
  for (const k of GEN) o[k] = Math.max(0, d.c[k]?.[i] ?? 0);
  o.gen = GEN.reduce((a, k) => a + o[k], 0);
  o.pumpc = Math.min(0, d.c.pumpc?.[i] ?? 0);
  o.trade = d.c.trade?.[i] ?? ((d.c.load?.[i] ?? o.gen) - o.gen - o.pumpc);
  o.load = d.c.load?.[i] ?? (o.gen + o.trade + o.pumpc);
  o.ren = REN.reduce((a, k) => a + o[k], 0);
  o.co2 = GEN.reduce((a, k) => a + o[k] * (CO2[k] || 0), 0) / Math.max(o.gen, 0.001);
  return o;
}
export function priceAt(P, ts) {
  if (!P?.t) return null;
  let v = null;
  for (let i = 0; i < P.t.length && P.t[i] <= ts; i++) v = P.p[i];
  return v;
}
export function priceNow(P) {
  if (!P?.t) return null;
  const now = Date.now() / 1000; let v = null;
  P.t.forEach((t, i) => { if (t <= now) v = P.p[i]; });
  return v;
}
export function metricOf(cc, m) {
  if (m === 'price') { const v = priceNow(store.price[cc]); return v == null ? null : v / 10; }
  const d = store.pp[cc]; if (!d?.t) return null;
  const o = snapshot(d, lastIdx(d));
  return m === 'ren' ? (o.ren / o.gen) * 100 : m === 'co2' ? o.co2 : o.trade;
}

/* ---------- colour scales ---------- */
const lerp = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const ramp = (stops, t) => { t = Math.max(0, Math.min(1, t)); const n = stops.length - 1, i = Math.min(n - 1, Math.floor(t * n)); return `rgb(${lerp(stops[i], stops[i + 1], t * n - i).join(',')})`; };
const RG = [[226, 60, 60], [246, 196, 0], [47, 211, 111]], GR = [...RG].reverse(), TR = [[47, 211, 111], [60, 72, 88], [167, 139, 250]];
export const METRICS = {
  ren: { label: 'Renewables %', color: v => ramp(RG, v / 100), lo: '0 %', hi: '100 %', stops: RG, fmt: v => `${nf(v, 0)} %` },
  price: { label: 'Price', color: v => ramp(GR, v / 25), lo: '0 ct', hi: '25+ ct/kWh', stops: GR, fmt: v => `${nf(v)} ct/kWh` },
  co2: { label: 'CO₂', color: v => ramp(GR, v / 700), lo: '0', hi: '700+ g/kWh', stops: GR, fmt: v => `${nf(v, 0)} g/kWh` },
  trade: { label: 'Import / export', color: v => ramp(TR, 0.5 + v / 10), lo: 'Export', hi: 'Import', stops: TR, fmt: v => `${nf(Math.abs(v))} GW ${v >= 0 ? 'import' : 'export'}` },
};
export const priceColor = ct => (ct == null ? undefined : ct < 8 ? 'var(--grn)' : ct < 15 ? 'var(--yel)' : 'var(--red)');

/* ---------- visitor's country ----------
   On Vercel: /api/geo reads Vercel's x-vercel-ip-country header (no third party involved).
   Locally (npm run dev): falls back to ipapi.co, then the browser language, then Germany. */
export async function detectCountry() {
  const ok = c => (c && COUNTRIES[c.toUpperCase()] ? c.toUpperCase() : null);
  try { const r = await fetch('/api/geo'); if (r.ok && (r.headers.get('content-type') || '').includes('json')) { const c = ok((await r.json()).country); if (c) return c; } } catch { /* no proxy */ }
  try { const r = await fetch('https://ipapi.co/country/'); if (r.ok) { const c = ok((await r.text()).trim()); if (c) return c; } } catch { /* blocked */ }
  for (const l of navigator.languages || []) { const c = ok(l.split('-')[1]); if (c) return c; }
  return 'DE';
}

/* ---------- weather (Open-Meteo) for the dashboard's "sun, clouds & wind" layer ---------- */
import CITIES from './cities.js';
store.wx = {};
export async function loadWeather(cc, force) {
  const cur = store.wx[cc];
  if (cur?.loading || ((cur?.pts || cur?.error) && !force)) return;
  const cities = CITIES[cc] || [];
  if (!cities.length) return;
  store.wx[cc] = { ...(cur || {}), loading: true }; emit();
  const lat = cities.map(c => c[1]).join(','), lon = cities.map(c => c[2]).join(',');
  const parse = js => (Array.isArray(js) ? js : [js]).map((x, i) => ({
    name: cities[i][0], lat: cities[i][1], lon: cities[i][2], t: x.current.temperature_2m, cloud: x.current.cloud_cover,
    ws: x.current.wind_speed_10m, wd: x.current.wind_direction_10m, rad: x.current.shortwave_radiation,
  }));
  try {
    let js = null;
    try { const r = await fetch(`/api/weather?lat=${lat}&lon=${lon}`); if (r.ok && (r.headers.get('content-type') || '').includes('json')) js = await r.json(); } catch { /* no proxy */ }
    if (!js) {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,cloud_cover,wind_speed_10m,wind_direction_10m,shortwave_radiation&timezone=UTC`);
      if (!r.ok) throw new Error(String(r.status));
      js = await r.json();
    }
    store.wx[cc] = { pts: parse(js), src: 'live', at: Date.now() / 1000 };
  } catch (e) {
    store.wx[cc] = cur?.src === 'live' ? { ...cur, loading: false } : { error: e.message || 'unavailable' };
  }
  emit();
}