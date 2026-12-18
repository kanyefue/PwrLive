// ENTSO-E Transparency Platform adapter (https://transparency.entsoe.eu, free API token).
// Turns ENTSO-E XML into the same JSON shapes the app already uses from Energy-Charts:
//   public_power → { unix_seconds, production_types: [{ name, data }] }   (values in GW)
//   price        → { unix_seconds, price, unit }                           (EUR/MWh, 15-min grid)
//   cbpf         → { unix_seconds, countries: [{ name: 'DE', data }] }      (GW, positive = import)

const BASE = 'https://web-api.tp.entsoe.eu/api';
const STEP = 900; // seconds, 15-minute grid

/* EIC area codes (control areas / countries) */
const AREA = {
  AL: '10YAL-KESH-----5', AT: '10YAT-APG------L', BA: '10YBA-JPCC-----D', BE: '10YBE----------2', BG: '10YCA-BULGARIA-R',
  BY: '10Y1001A1001A51S', CH: '10YCH-SWISSGRIDZ', CY: '10YCY-1001A0003J', CZ: '10YCZ-CEPS-----N', DE: '10Y1001A1001A83F',
  DK: '10Y1001A1001A65H', EE: '10Y1001A1001A39I', ES: '10YES-REE------0', FI: '10YFI-1--------U', FR: '10YFR-RTE------C',
  GB: '10YGB----------A', GR: '10YGR-HTSO-----Y', HR: '10YHR-HEP------M', HU: '10YHU-MAVIR----U', IE: '10YIE-1001A00010',
  IT: '10YIT-GRTN-----B', LT: '10YLT-1001A0008Q', LU: '10YLU-CEGEDEL-NQ', LV: '10YLV-1001A00074', MD: '10Y1001A1001A990',
  ME: '10YCS-CG-TSO---S', MK: '10YMK-MEPSO----8', MT: '10Y1001A1001A93C', NL: '10YNL----------L', NO: '10YNO-0--------C',
  PL: '10YPL-AREA-----S', PT: '10YPT-REN------W', RO: '10YRO-TEL------P', RS: '10YCS-SERBIATSOV', SE: '10YSE-1--------K',
  SI: '10YSI-ELES-----O', SK: '10YSK-SEPS-----K', TR: '10YTR-TEIAS----W', UA: '10Y1001C--00003F', XK: '10Y1001C--00100H',
};
/* EIC bidding zones for day-ahead prices (keys = the zone names the app uses) */
const ZONE = {
  AT: '10YAT-APG------L', BE: '10YBE----------2', BG: '10YCA-BULGARIA-R', CH: '10YCH-SWISSGRIDZ', CZ: '10YCZ-CEPS-----N',
  'DE-LU': '10Y1001A1001A82H', DK1: '10YDK-1--------W', DK2: '10YDK-2--------M', EE: '10Y1001A1001A39I', ES: '10YES-REE------0',
  FI: '10YFI-1--------U', FR: '10YFR-RTE------C', GR: '10YGR-HTSO-----Y', HR: '10YHR-HEP------M', HU: '10YHU-MAVIR----U',
  'IE-SEM': '10Y1001A1001A59C', 'IT-North': '10Y1001A1001A73I', LT: '10YLT-1001A0008Q', LV: '10YLV-1001A00074',
  ME: '10YCS-CG-TSO---S', MK: '10YMK-MEPSO----8', NL: '10YNL----------L', NO2: '10YNO-2--------T', PL: '10YPL-AREA-----S',
  PT: '10YPT-REN------W', RO: '10YRO-TEL------P', RS: '10YCS-SERBIATSOV', SE3: '10Y1001A1001A46L', SI: '10YSI-ELES-----O',
  SK: '10YSK-SEPS-----K',
};
/* physical interconnections used for cross-border flows */
const BORDERS = {
  AL: ['ME', 'RS', 'GR', 'MK', 'XK'], AT: ['DE', 'CZ', 'HU', 'SI', 'IT', 'CH'], BA: ['HR', 'RS', 'ME'], BE: ['FR', 'NL', 'DE', 'LU', 'GB'],
  BG: ['RO', 'RS', 'MK', 'GR', 'TR'], CH: ['DE', 'FR', 'IT', 'AT'], CZ: ['DE', 'PL', 'SK', 'AT'],
  DE: ['DK', 'PL', 'CZ', 'AT', 'CH', 'FR', 'LU', 'BE', 'NL', 'SE', 'NO'], DK: ['DE', 'SE', 'NO', 'NL', 'GB'], EE: ['FI', 'LV'],
  ES: ['FR', 'PT'], FI: ['SE', 'EE', 'NO'], FR: ['BE', 'DE', 'CH', 'IT', 'ES', 'GB'], GB: ['FR', 'NL', 'BE', 'NO', 'DK', 'IE'],
  GR: ['AL', 'MK', 'BG', 'TR', 'IT'], HR: ['SI', 'HU', 'RS', 'BA'], HU: ['AT', 'SK', 'RO', 'RS', 'HR', 'SI', 'UA'], IE: ['GB'],
  IT: ['FR', 'CH', 'AT', 'SI', 'GR', 'ME'], LT: ['LV', 'PL', 'SE'], LU: ['DE', 'BE', 'FR'], LV: ['EE', 'LT'], MD: ['RO', 'UA'],
  ME: ['RS', 'BA', 'AL', 'IT'], MK: ['RS', 'BG', 'GR', 'AL', 'XK'], NL: ['DE', 'BE', 'GB', 'NO', 'DK'],
  NO: ['SE', 'FI', 'DK', 'NL', 'DE', 'GB'], PL: ['DE', 'CZ', 'SK', 'LT', 'SE', 'UA'], PT: ['ES'], RO: ['HU', 'BG', 'RS', 'UA', 'MD'],
  RS: ['HU', 'RO', 'BG', 'MK', 'ME', 'BA', 'HR', 'AL', 'XK'], SE: ['NO', 'FI', 'DK', 'DE', 'PL', 'LT'], SI: ['AT', 'IT', 'HR', 'HU'],
  SK: ['CZ', 'PL', 'HU', 'UA'], TR: ['BG', 'GR'], UA: ['PL', 'SK', 'HU', 'RO', 'MD'], XK: ['RS', 'ME', 'AL', 'MK'],
};
/* ENTSO-E production types → names the app's category() understands */
const PSR = {
  B01: 'Biomass', B02: 'Fossil brown coal / lignite', B03: 'Fossil coal-derived gas', B04: 'Fossil gas', B05: 'Fossil hard coal',
  B06: 'Fossil oil', B07: 'Fossil oil shale', B08: 'Fossil peat (other)', B09: 'Geothermal', B10: 'Hydro pumped storage',
  B11: 'Hydro Run-of-River', B12: 'Hydro water reservoir', B13: 'Marine (other renewable)', B14: 'Nuclear', B15: 'Other renewable',
  B16: 'Solar', B17: 'Waste', B18: 'Wind offshore', B19: 'Wind onshore', B20: 'Others', B25: 'Energy storage (other)',
};

export class NoData extends Error { constructor(m) { super(m); this.status = 404; } }

/* ---------- time helpers (days are counted in Europe/Berlin, the API wants UTC) ---------- */
function berlinMidnight(ymd) { // 'YYYY-MM-DD' → unix seconds of 00:00 Europe/Berlin
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const hour = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date(guess));
  return guess / 1000 - hour * 3600; // CET/CEST offset at that midnight
}
function todayBerlin() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date()); // YYYY-MM-DD
}
const stamp = s => new Date(s * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 12); // yyyyMMddHHmm UTC
const iso = s => Date.parse(s.length === 17 ? s.replace('Z', ':00Z') : s) / 1000; // '2026-12-17T23:00Z'

/* ---------- XML parsing (small, dependency-free) ---------- */
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`)); return m ? m[1].trim() : null; };
const blocks = (xml, name) => xml.match(new RegExp(`<${name}>[\\s\\S]*?</${name}>`, 'g')) || [];
const RES = { PT15M: 900, PT30M: 1800, PT60M: 3600, P1D: 86400 };

/* Every Period → [unixSeconds, value] at its native resolution. Missing positions repeat the
   previous value (curve type A03), but never past the end of the period. */
function periodPoints(ts, valueTag) {
  const out = [];
  for (const p of blocks(ts, 'Period')) {
    const start = iso(tag(p, 'start')), end = iso(tag(p, 'end')), res = RES[tag(p, 'resolution')] || 3600;
    const vals = {};
    for (const pt of blocks(p, 'Point')) vals[+tag(pt, 'position')] = +tag(pt, valueTag);
    const n = Math.round((end - start) / res);
    let last = null;
    for (let i = 1; i <= n; i++) {
      if (vals[i] != null) last = vals[i];
      if (last != null) out.push([start + (i - 1) * res, last, res]);
    }
  }
  return out;
}
/* Put points onto the 15-minute grid (a coarser value fills all its 15-minute slots). */
function onGrid(points, t0, n, scale = 1) {
  const data = new Array(n).fill(null);
  for (const [t, v, res] of points) {
    for (let s = 0; s < res; s += STEP) { const i = (t + s - t0) / STEP; if (i >= 0 && i < n) data[i] = v * scale; }
  }
  return data;
}
function ackOrThrow(xml) {
  if (xml.includes('Acknowledgement_MarketDocument')) {
    const reason = tag(xml, 'text') || 'no data';
    if (/no matching data/i.test(reason)) throw new NoData('no data for this country');
    throw new Error(reason.slice(0, 160));
  }
}

/* ENTSO-E's firewall answers bursts with HTTP 599, so keep at most 3 requests in flight
   and retry once after a short pause. */
let active = 0;
const waiting = [];
const acquire = () => (active < 3 ? (active++, Promise.resolve()) : new Promise(r => waiting.push(r)).then(() => { active++; }));
const release = () => { active--; const next = waiting.shift(); if (next) next(); };
const pause = ms => new Promise(r => setTimeout(r, ms));
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 pwrlive/1.0 (+https://github.com/kanyefue/PwrLive)',
  Accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
};

async function call(params, token, ms = 20000) {
  const url = new URL(BASE);
  url.searchParams.set('securityToken', token);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  await acquire();
  try {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(ms) });
      const xml = await r.text();
      if (r.status === 401) throw new Error('ENTSO-E rejected the token (401)');
      if ((r.status === 429 || r.status >= 500) && attempt === 0) { await pause(1500); continue; }
      if (r.status === 429) throw Object.assign(new Error('ENTSO-E rate limit'), { status: 429 });
      ackOrThrow(xml);
      if (!r.ok) {
        const why = xml.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
        throw new Error(`ENTSO-E HTTP ${r.status}${why ? ': ' + why : ''}`);
      }
      return xml;
    }
  } finally { release(); }
}
const tryCall = (params, token, ms) => call(params, token, ms).catch(e => { if (e instanceof NoData) return null; throw e; });

/* ---------- endpoints ---------- */
function dayWindow() {
  const t0 = berlinMidnight(todayBerlin()), now = Date.now() / 1000;
  const n = Math.max(1, Math.floor((now - t0) / STEP) + 1);
  return { t0, n, start: stamp(t0), end: stamp(t0 + 86400) };
}
const trimTail = (t, series) => { // drop trailing slots where every series is empty
  let last = t.length - 1;
  while (last > 0 && series.every(s => s[last] == null)) last--;
  return last + 1;
};

async function publicPower(cc, token) {
  const area = AREA[cc]; if (!area) throw new NoData('no data for this country');
  const { t0, n, start, end } = dayWindow();
  const [gen, load] = await Promise.all([
    tryCall({ documentType: 'A75', processType: 'A16', in_Domain: area, periodStart: start, periodEnd: end }, token),
    tryCall({ documentType: 'A65', processType: 'A16', outBiddingZone_Domain: area, periodStart: start, periodEnd: end }, token),
  ]);
  if (!gen) throw new NoData('no data for this country');
  const byName = {};
  for (const ts of blocks(gen, 'TimeSeries')) {
    const psr = tag(ts, 'psrType'); if (!PSR[psr]) continue;
    const consumption = ts.includes('outBiddingZone_Domain.mRID'); // pumping / charging
    const name = PSR[psr] + (consumption ? ' consumption' : '');
    const data = onGrid(periodPoints(ts, 'quantity'), t0, n, consumption ? -1 / 1000 : 1 / 1000);
    byName[name] = byName[name] ? byName[name].map((v, i) => (v == null && data[i] == null ? null : (v || 0) + (data[i] || 0))) : data;
  }
  if (load) byName.Load = onGrid(blocks(load, 'TimeSeries').flatMap(ts => periodPoints(ts, 'quantity')), t0, n, 1 / 1000);
  const series = Object.values(byName), len = trimTail(new Array(n), series);
  return {
    unix_seconds: Array.from({ length: len }, (_, i) => t0 + i * STEP),
    production_types: Object.entries(byName).map(([name, data]) => ({ name, data: data.slice(0, len) })),
    source: 'ENTSO-E Transparency Platform', deprecated: false,
  };
}

async function price(q, token) {
  const zone = ZONE[q.bzn]; if (!zone) throw new NoData('no day-ahead market data');
  const first = q.start || todayBerlin(), last = q.end || first;
  const t0 = berlinMidnight(first), t1 = berlinMidnight(last) + 86400, n = Math.round((t1 - t0) / STEP);
  const xml = await call({ documentType: 'A44', in_Domain: zone, out_Domain: zone, 'contract_MarketAgreement.type': 'A01', periodStart: stamp(t0), periodEnd: stamp(t1) }, token);
  // some zones publish both hourly and 15-minute series: keep the finest one
  const series = blocks(xml, 'TimeSeries').map(ts => periodPoints(ts, 'price.amount')).filter(p => p.length);
  if (!series.length) throw new NoData('no day-ahead market data');
  const finest = Math.min(...series.map(p => p[0][2]));
  const data = onGrid(series.filter(p => p[0][2] === finest).flat(), t0, n);
  const len = trimTail(data, [data]);
  return { unix_seconds: Array.from({ length: len }, (_, i) => t0 + i * STEP), price: data.slice(0, len), unit: 'EUR / MWh', deprecated: false };
}

async function flows(cc, token) {
  const area = AREA[cc], nbs = (BORDERS[cc] || []).filter(n => AREA[n]);
  if (!area || !nbs.length) throw new NoData('no data for this country');
  const { t0, n, start, end } = dayWindow();
  // all borders are queued at once; the limiter above keeps 3 in flight.
  // A failing border is skipped instead of breaking the others.
  let failed = null;
  const get = (to, from) => tryCall({ documentType: 'A11', in_Domain: AREA[to], out_Domain: AREA[from], periodStart: start, periodEnd: end }, token, 15000)
    .then(xml => (xml ? onGrid(blocks(xml, 'TimeSeries').flatMap(ts => periodPoints(ts, 'quantity')), t0, n, 1 / 1000) : null))
    .catch(e => { failed = e; return null; });
  const results = await Promise.all(nbs.flatMap(nb => [get(cc, nb), get(nb, cc)]));
  const pairs = nbs.map((nb, i) => [nb, results[2 * i], results[2 * i + 1]]);
  const countries = pairs.filter(([, imp, exp]) => imp || exp).map(([nb, imp, exp]) => ({
    name: nb,
    data: Array.from({ length: n }, (_, i) => (imp?.[i] == null && exp?.[i] == null ? null : (imp?.[i] || 0) - (exp?.[i] || 0))),
  }));
  if (!countries.length) throw failed || new NoData('no data for this country'); // a real error, not "no data"
  const len = trimTail(new Array(n), countries.map(c => c.data));
  return {
    unix_seconds: Array.from({ length: len }, (_, i) => t0 + i * STEP),
    countries: countries.map(c => ({ ...c, data: c.data.slice(0, len) })),
    deprecated: false,
  };
}

/** path/query as the app sends them to /api/ec (Energy-Charts style). */
export async function entsoe(path, q, token) {
  const cc = String(q.country || '').toUpperCase().replace(/^UK$/, 'GB');
  if (path === 'public_power') return publicPower(cc, token);
  if (path === 'cbpf') return flows(cc, token);
  if (path === 'price') return price(q, token);
  throw new NoData('not available from ENTSO-E');
}
export const supports = path => path === 'public_power' || path === 'price' || path === 'cbpf';