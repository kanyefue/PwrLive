import { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import EuroMap from './EuroMap.jsx';
import FrequencyMeter from './FrequencyMeter.jsx';
import Dashboard from './Dashboard.jsx';
import {
  CAT, COUNTRIES, GEN, METRICS, lastIdx, loadFlows, loadFreq, loadPP, loadPrice,
  detectCountry, nf, priceColor, priceNow, snapshot, store, tickSim, useStore,
} from './data.js';

const CODES = Object.keys(COUNTRIES);
const fromHash = () => { const h = location.hash.slice(1).toUpperCase(); return COUNTRIES[h] ? h : null; };

function SourceBadges({ cc }) {
  const items = [['Generation', store.pp[cc]], ['Price', store.price[cc]], ['Flows', store.cbpf[cc]]];
  return (
    <div className="badges">
      {items.map(([n, x]) => (
        <span key={n} className={'badge ' + (x?.src === 'live' ? 'live' : x?.error ? 'demo' : '')} title={x?.error || ''}>
          {n} {x?.src === 'live' ? 'LIVE' : x?.error ? `n/a – ${x.error}` : x ? '…' : '–'}
        </span>
      ))}
    </div>
  );
}

function MixBar({ o, legend = true }) {
  const order = GEN.filter(k => o[k] > 0.005);
  return (
    <>
      <div className="mix">
        {order.map(k => {
          const p = (o[k] / o.gen) * 100;
          return <div key={k} style={{ flex: p, background: CAT[k][1] }} title={`${CAT[k][0]} ${nf(p, 0)} %`}>{p >= 8 ? `${nf(p, 0)}%` : ''}</div>;
        })}
      </div>
      {legend && (
        <div className="legend">
          {order.map(k => <span key={k}><i style={{ background: CAT[k][1] }} />{CAT[k][0]} <b>{nf(o[k])} GW</b></span>)}
        </div>
      )}
    </>
  );
}

function Kpi({ label, value, unit, color }) {
  return <div className="kpi"><div>{label}</div><b style={{ color }}>{value}<small>{unit}</small></b></div>;
}

function Summary({ cc, onOpen, home }) {
  if (!cc) return <div className="card empty">Click a country on the map.<br />Double-click to open its live dashboard.</div>;
  const d = store.pp[cc], pn = priceNow(store.price[cc]);
  const head = (
    <div className="card-head">
      <div><h2>{COUNTRIES[cc][0]}</h2>{home && <div className="muted small">{cc === home ? 'Your location (by IP)' : `Your location: ${COUNTRIES[home][0]}`}</div>}</div>
      <button className="btn primary" onClick={() => onOpen(cc)}>Open live dashboard →</button>
    </div>
  );
  if (d?.error) return <div className="card">{head}<div className="muted">No live generation data for {COUNTRIES[cc][0]} ({d.error}). The dashboard still shows plants, weather and any available flows and prices.</div><SourceBadges cc={cc} /></div>;
  if (!d?.t) return <div className="card">{head}<div className="muted">Loading data … (the public API allows about 2 requests per minute)</div></div>;
  const o = snapshot(d, lastIdx(d));
  return (
    <div className="card">
      {head}
      <div className="kpis three">
        <Kpi label="Load" value={nf(o.load)} unit="GW" />
        <Kpi label="Renewables" value={nf((o.ren / o.gen) * 100, 0)} unit="%" color="var(--grn)" />
        <Kpi label="Day-ahead" value={pn == null ? '–' : nf(pn / 10)} unit="ct/kWh" color={priceColor(pn == null ? null : pn / 10)} />
      </div>
      <MixBar o={o} legend={false} />
      <SourceBadges cc={cc} />
    </div>
  );
}

export default function App() {
  useStore();
  const [sel, setSel] = useState(() => fromHash());
  const [home, setHome] = useState(null);
  useEffect(() => { detectCountry().then(cc => { setHome(cc); setSel(s => s || cc); }); }, []);
  const [zoomed, setZoomed] = useState(() => !!fromHash());
  const [dash, setDash] = useState(() => !!fromHash());
  const [metric, setMetric] = useState('ren');
  const [crawl, setCrawl] = useState(false);
  const [now, setNow] = useState(new Date());

  useEffect(() => { const t = setInterval(() => { setNow(new Date()); tickSim(); }, 1000); return () => clearInterval(t); }, []);
  useEffect(() => { loadFreq(); const t = setInterval(loadFreq, 45e3); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!sel) return;
    loadPP(sel); loadPrice(sel); loadFlows(sel);
    const t = setInterval(() => { loadPP(sel, true); loadFlows(sel, true); }, 6 * 60e3);
    return () => clearInterval(t);
  }, [sel]);
  useEffect(() => {
    try { history.replaceState(null, '', dash && sel ? '#' + sel.toLowerCase() : location.pathname); } catch { /* sandboxed */ }
  }, [dash, sel]);
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') { setDash(false); setZoomed(false); } };
    const onHash = () => { const h = fromHash(); if (h) { setSel(h); setZoomed(true); setDash(true); } else { setDash(false); setZoomed(false); } };
    addEventListener('keydown', onKey); addEventListener('hashchange', onHash);
    return () => { removeEventListener('keydown', onKey); removeEventListener('hashchange', onHash); };
  }, []);
  useEffect(() => {
    if (!crawl) return;
    let stop = false;
    (async () => {
      for (const cc of CODES) { if (stop) break; if (metric === 'price') loadPrice(cc); if (!store.pp[cc]?.t) await loadPP(cc); }
      if (!stop) setCrawl(false);
    })();
    return () => { stop = true; };
  }, [crawl]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = cc => {
    setSel(cc);
    if (dash) return; // already in the dashboard: just switch country
    setZoomed(true); // zoom the map in first, then open the dashboard
    const fast = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => setDash(true), fast ? 0 : 750);
  };
  const close = () => { setDash(false); setZoomed(false); };
  const loaded = CODES.filter(k => store.pp[k]?.t).length;
  const m = METRICS[metric];

  return (
    <div className="app">
      <header>
        <div className="logo">pwr<span>live</span> Europe</div>
        <div className="seg" role="group" aria-label="Map colour">
          {Object.entries(METRICS).map(([k, v]) => <button key={k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>{v.label}</button>)}
        </div>
        <div className="scale">{m.lo}<span style={{ background: `linear-gradient(90deg,${m.stops.map(c => `rgb(${c})`).join(',')})` }} />{m.hi}</div>
        <button className="btn" onClick={() => setCrawl(c => !c)}>{crawl ? `Loading … ${loaded}/${CODES.length}` : `Load all countries (${loaded}/${CODES.length})`}</button>
        <div className="clock">{now.toLocaleTimeString('en-GB')}</div>
      </header>

      <main>
        <section className="panel mapPanel">
          <div className="panel-head">
            <h2>Europe</h2>
            <span className="muted small">Click selects · double-click opens the live dashboard · arrows: <span className="g">export</span> / <span className="v">import</span></span>
          </div>
          <div className="mapWrap"><EuroMap home={home} sel={sel} zoomed={zoomed} metric={metric} onSelect={cc => { setSel(cc); }} onOpen={open} /></div>
        </section>
        <section className="side">
          <>
            <Summary cc={sel} onOpen={open} home={home} />
            <FrequencyMeter compact />
            <div className="card small muted">
              Map colour shows <b>{m.label}</b> for countries already loaded; dark blue = not loaded yet, grey = no data available.
              The public API allows about 2 requests per minute, so “Load all countries” fills the map over roughly a quarter of an hour.
            </div>
          </>
        </section>
      </main>

      {dash && sel && <Dashboard cc={sel} onClose={close} onOpen={open} now={now} />}
      <footer>
        Data: Energy-Charts / Fraunhofer ISE (CC BY 4.0), based on ENTSO-E Transparency · Map: Natural Earth via world-atlas ·
        Generation data lag 45–90 min · CO₂ is an estimate · IT, NO, SE, DK use one reference price zone (IT-North, NO2, SE3, DK1) ·
        n/a = no data from the source for this country (hover for the reason)
      </footer>
      <Analytics />
    </div>
  );
}