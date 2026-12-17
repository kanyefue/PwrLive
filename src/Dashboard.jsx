import { useEffect, useState } from 'react';
import CountryMap, { FUEL } from './CountryMap.jsx';
import FrequencyMeter from './FrequencyMeter.jsx';
import Num from './Num.jsx';
import { LineChart, PriceBars } from './charts.jsx';
import {
  CAT, COUNTRIES, GEN, REN, SYNC, hm, lastIdx, loadWeather, nf, priceAt, priceColor, priceNow, snapshot, store,
} from './data.js';
import './dashboard.css';

const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '');

function useStageScale() {
  const [s, set] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const f = () => set({ w: innerWidth, h: innerHeight });
    addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  const k = Math.min(s.w / 1920, s.h / 1080);
  return `translate(${(s.w - 1920 * k) / 2}px, ${(s.h - 1080 * k) / 2}px) scale(${k})`;
}

function compute(d, P) {
  const i = lastIdx(d), o = snapshot(d, i);
  const tot = { gen: 0, load: 0, trade: 0, value: 0, co2: 0, pumpT: 0, pumpP: 0 }, bySrc = {};
  const load = [], gen = [], pumpNet = [], wind = [], solar = [];
  for (let k = 0; k <= i; k++) {
    const s = snapshot(d, k), dt = k < d.t.length - 1 ? (d.t[k + 1] - d.t[k]) / 3600 : 0.25;
    tot.gen += s.gen * dt; tot.load += s.load * dt; tot.trade += s.trade * dt; tot.co2 += s.gen * s.co2 * dt;
    tot.pumpT += s.pump * dt; tot.pumpP += -s.pumpc * dt;
    const pr = priceAt(P, d.t[k]); if (pr != null) tot.value += s.gen * dt * pr; // GWh·€/MWh = k€
    for (const g of GEN) bySrc[g] = (bySrc[g] || 0) + s[g] * dt;
    load.push(s.load); gen.push(s.gen); pumpNet.push(s.pump + s.pumpc); wind.push(s.wind); solar.push(s.solar);
  }
  return { d, i, o, ts: d.t[i], tot, bySrc, load, gen, pumpNet, wind, solar };
}

function priceInfo(P) {
  if (!P?.p) return null;
  const now = Date.now() / 1000, d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const t0 = d0 / 1000, today = P.p.filter((_, i) => P.t[i] >= t0 && P.t[i] < t0 + 86400);
  const fut = P.t.map((t, i) => [t, P.p[i]]).filter(p => p[0] >= now - 900);
  let best = null;
  for (let i = 0; i + 12 <= fut.length; i++) {
    const a = fut.slice(i, i + 12).reduce((s, p) => s + p[1], 0) / 12;
    if (!best || a < best.avg) best = { from: fut[i][0], avg: a };
  }
  return { now: priceNow(P), today, avg: today.reduce((a, b) => a + b, 0) / Math.max(1, today.length), best };
}

function Spark({ vals }) {
  if (!vals?.length) return null;
  const w = 200, h = 56, mn = Math.min(...vals), mx = Math.max(...vals);
  const now = new Date(), idx = Math.floor((now.getHours() * 60 + now.getMinutes()) / 15);
  const y = v => h - ((v - mn) / (mx - mn || 1)) * h;
  return (
    <svg className="spark" width={w} height={h} aria-hidden="true">
      <polyline className="draw" pathLength="1" points={vals.map((v, i) => `${(i / (vals.length - 1)) * w},${y(v)}`).join(' ')} fill="none" stroke="#ff4b4b" strokeWidth="2.5" />
      {idx < vals.length && <circle className="pulse-dot" cx={(idx / (vals.length - 1)) * w} cy={y(vals[idx])} r="5" fill="#fff" />}
    </svg>
  );
}

const LAYERS = [['power', 'Power plants & flows'], ['weather', 'Sun, clouds & wind']];

export default function Dashboard({ cc, onClose, onOpen, now }) {
  const transform = useStageScale();
  const [plants, setPlants] = useState(null);
  const [layer, setLayer] = useState('power');
  const [auto, setAuto] = useState(true);
  useEffect(() => { import('./plants.json').then(m => setPlants(m.default)); }, []);
  useEffect(() => { loadWeather(cc); const t = setInterval(() => loadWeather(cc, true), 15 * 60e3); return () => clearInterval(t); }, [cc]);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setLayer(l => (l === 'power' ? 'weather' : 'power')), 20000);
    return () => clearInterval(t);
  }, [auto]);
  const wx = store.wx?.[cc];
  const name = COUNTRIES[cc][0], d = store.pp[cc], F = store.cbpf[cc];
  const live = d?.src === 'live';
  const head = (
    <header className="d-head">
      <div className="d-logo"><span className="hz">Hz</span><div>pwr<span className="y">live</span> {name}<small>Live power grid dashboard</small></div></div>
      <div id="d-chips" className="d-chips" />
    </header>
  );
  if (!d?.t && !d?.error) {
    return (
      <div className="dash-wrap"><div className="stage" style={{ transform }}>
        {head}
        <div className="d-loading">Loading {name} …<small>The public API allows about 2 requests per minute.</small>
          <button className="btn" onClick={onClose}>← Back to Europe</button></div>
      </div></div>
    );
  }

  const nd = !d?.t; // no live generation data for this country (e.g. not reported to ENTSO-E)
  const c = compute(nd ? { t: [Date.now() / 1000], c: {} } : d, store.price[cc]), { o, tot, ts } = c, pi = priceInfo(store.price[cc]);
  if (nd) { for (const key in o) o[key] = NaN; for (const key in tot) tot[key] = NaN; }
  const rg = (o.ren / o.gen) * 100, rl = (o.ren / o.load) * 100;
  const amp = rl >= 80 ? ['Green', 'var(--grn)'] : rl >= 50 ? ['Yellow', 'var(--yel)'] : ['Red', 'var(--red)'];
  const order = GEN.filter(k => o[k] > 0.005);
  const top = [...order].sort((a, b) => o[b] - o[a])[0];
  const renK = order.filter(k => REN.includes(k)), fosK = order.filter(k => !REN.includes(k));
  const pct = k => (o[k] / o.gen) * 100;
  const flows = F?.v ? Object.entries(F.v).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])) : [];
  const fmax = Math.max(0.1, ...flows.map(x => Math.abs(x[1])));
    const pct2 = pi?.now == null ? null : pi.now / 10;
  const net = o.pump + o.pumpc, hasPump = o.pump > 0.005 || o.pumpc < -0.005 || tot.pumpT > 0.05;
  const ticker = [
    nd ? null : `${name}: ${nf(o.load)} GW load`, nd ? null : `${nf(rg, 0)} % renewables`, pct2 != null ? `day-ahead ${nf(pct2)} ct/kWh` : null,
    nd ? `no live generation data for ${name}` : `${o.trade >= 0 ? 'importing' : 'exporting'} ${nf(Math.abs(o.trade))} GW`, top ? `largest source: ${CAT[top][0]} ${nf(o[top])} GW` : null,
    nd ? null : `${nf(tot.gen, 0)} GWh generated today`, pi?.best ? `cheapest 3 h: ${hm(pi.best.from)}–${hm(pi.best.from + 10800)}` : null,
    'Data: Energy-Charts / Fraunhofer ISE (CC BY 4.0) · ENTSO-E Transparency',
  ].filter(Boolean);
  const badge = x => (x?.src === 'live' ? 'live' : x?.error ? 'demo' : '');

  return (
    <div className="dash-wrap" role="dialog" aria-label={`${name} dashboard`}>
      <div className="stage" style={{ transform }}>
        <header className="d-head">
          <div className="d-logo"><span className="hz">Hz</span><div>pwr<span className="y">live</span> {name}<small>Live power grid dashboard</small></div></div>
          {nd ? <div className="chip" title={d.error}>No live generation data for {name}</div> : <>
            <div className="chip"><span className="dot" style={{ background: amp[1] }} />Renewables {amp[0].toLowerCase()} · <Num value={rl} d={0} /> % of load</div>
            <div className="chip" style={{ color: o.trade >= 0 ? 'var(--imp)' : 'var(--grn)' }}>{o.trade >= 0 ? 'Import' : 'Export'}: <Num value={Math.abs(o.trade)} /> GW</div>
            {top && top !== 'wind' && top !== 'solar' && <div className="chip">{CAT[top][0]}: <Num value={o[top]} /> GW ({nf(pct(top), 0)} %)</div>}
            <div className="chip">Wind <Num value={o.wind} /> · Solar <Num value={o.solar} /> GW</div>
          </>}
          <div className={'chip ' + (live ? 'is-live' : 'is-demo')} title={d?.error || ''}><span className="live-dot" />{live ? 'LIVE' : 'NO DATA'}</div>
          <div className="d-date">{now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>
          <div className="d-clock">{now.toLocaleTimeString('en-GB')}</div>
          <button className="btn d-close" onClick={onClose}>← Europe</button>
        </header>

        <main className="d-main">
          <section className="panel d-left anim" style={{ '--i': 0 }}>
            <div className="ph accent">
              <div className="lhead">
                <span>{layer === 'power' ? `${name} · plants & flows` : `${name} · sun, clouds & wind`}</span>
                <div className="ltabs" role="tablist">
                  {LAYERS.map(([k, n]) => <button key={k} role="tab" aria-selected={layer === k} className={layer === k ? 'on' : ''} onClick={() => { setLayer(k); setAuto(false); }}>{n}</button>)}
                  <button className={auto ? 'on' : ''} onClick={() => setAuto(a => !a)} aria-pressed={auto} title="Switch layers every 20 s">Auto</button>
                </div>
              </div>
              <small>{layer === 'power'
                ? <><span className="g">➜</span> export · <span className="v">➜</span> import · plant data: WRI Global Power Plant Database (2021) · hover for details</>
                : (() => { const p = wx?.pts || []; const av = f => p.length ? p.reduce((s, x) => s + x[f], 0) / p.length : null;
                    return `Clouds Ø ${nf(av('cloud'), 0)} % – wind Ø ${nf(av('ws'), 0)} km/h – irradiance Ø ${nf(av('rad'), 0)} W/m² – temperature Ø ${nf(av('t'), 1)} °C`; })()}</small>
            </div>
            <div className="d-map">
              <CountryMap cc={cc} layer={layer} plants={plants} flows={F} wx={wx}
                windDur={nd ? 5 : Math.max(1.1, 6 - 4.8 * (o.wind / Math.max(0.01, ...c.wind)))}
                solarOpacity={nd ? 0.6 : 0.15 + 0.85 * Math.min(1, o.solar / Math.max(0.01, ...c.solar))} />
            </div>
            <div className="d-lbot">
              <div>
                <h4>Physical flows (GW){F?.t ? ` · ${hm(F.t)}` : ''}</h4>
                {F?.error && !F?.v ? <div className="muted">No flow data ({F.error})</div> : !F?.v ? <div className="muted">Loading …</div> : flows.slice(0, 7).map(([k, v]) => {
                  const exp = v < 0;
                  return (
                    <div key={k} className="frow">
                      <span>{COUNTRIES[k]?.[0] || k}</span>
                      <div className="track"><i className="grow-x" style={{ [exp ? 'left' : 'right']: '50%', width: (Math.abs(v) / fmax) * 50 + '%', background: exp ? 'var(--grn)' : 'var(--imp)' }} /></div>
                      <b style={{ color: exp ? 'var(--grn)' : 'var(--imp)' }}>{nf(Math.abs(v), 2)} {exp ? 'exp' : 'imp'}</b>
                    </div>
                  );
                })}
              </div>
              <div>
                <h4>Largest power plants (installed)</h4>
                {!plants ? <div className="muted">Loading …</div> : (plants[cc] || []).filter(p => p[2] !== 'wind' && p[2] !== 'solar').slice(0, 8).map((p, j) => (
                  <div key={j} className="prow" title={p[4]}><span><i style={{ background: FUEL[p[2]][1] }} />{p[4]}</span><b><Num value={p[3]} d={0} /> MW</b></div>
                ))}
              </div>
            </div>
          </section>

          <section className="d-right">
            <div className="tiles">
              <div className="panel anim" style={{ '--i': 1 }}>
                <div className="ph">Electricity demand {name}</div>
                <div className="tb">
                  <div className="big"><Num value={o.load} /><small>GW</small></div>
                  <div className="l1">Generation ({hm(ts)}): {nf(o.gen)} GW</div>
                  <div className="l2">Trade {sgn(o.trade)}{nf(Math.abs(o.trade))} GW · pumping {nf(Math.abs(o.pumpc))} GW</div>
                </div>
              </div>
              <div className="panel anim" style={{ '--i': 2 }}>
                <div className="ph">Wholesale price <small>(day-ahead {COUNTRIES[cc][2] || 'n/a'})</small></div>
                <div className="tb rel">
                  <Spark vals={pi?.today} />
                  <div className="big" style={{ color: priceColor(pct2) }}>{pct2 == null ? '–' : <Num value={pct2} />}<small>ct/kWh</small></div>
                  <div className="l1">{pi?.now != null ? `${nf(pi.now)} €/MWh · Ø today ${nf(pi.avg / 10)} ct` : `No day-ahead price${store.price[cc]?.error ? ` (${store.price[cc].error})` : ''}`}</div>
                  <div className="l2">≈ {nf(o.co2, 0)} g CO₂/kWh generation (estimate)</div>
                  {pi?.best && <div className="pill">Cheapest 3 h: {hm(pi.best.from)}–{hm(pi.best.from + 10800)} ({nf(pi.best.avg / 10)} ct)</div>}
                </div>
              </div>
              <div className="panel anim" style={{ '--i': 3 }}>
                <div className="ph">Renewables</div>
                <div className="tb">
                  <div className="big g"><Num value={rg} d={0} /><small>% of generation</small></div>
                  <div className="l1">= {nf(rl, 0)} % of demand</div>
                  <div className="l2">{nf(o.ren)} of {nf(o.gen)} GW</div>
                </div>
              </div>
            </div>

            <div className="panel today anim" style={{ '--i': 4 }}>
              <span className="tag">Today since 00:00</span>
              <span className="today-t">
                <b><Num value={tot.gen} d={0} /></b> GWh generated – <b><Num value={tot.load} d={0} /></b> GWh demand – <b><Num value={tot.value / 1000} /> M€</b> market value –{' '}
                <b><Num value={tot.co2 / 1000} d={1} /> kt</b> CO₂ – Ø <b>{nf(tot.value / Math.max(tot.gen, 0.01) / 10)}</b> ct/kWh – balance{' '}
                <b style={{ color: tot.trade >= 0 ? 'var(--imp)' : 'var(--grn)' }}>{sgn(tot.trade)}{nf(Math.abs(tot.trade), 0)} GWh</b>
              </span>
            </div>

            <div className="panel anim" style={{ '--i': 5 }}>
              <div className="ph">What {name} is generating right now <small>Public net generation · as of {hm(ts)} (ENTSO-E reporting lag)</small></div>
              {nd && <div className="nodata-banner">No live generation data for {name} on Energy-Charts / ENTSO-E ({d.error}). Plants, weather, flows and prices are shown where available.</div>}
              <div className="mixwrap" style={nd ? { display: 'none' } : undefined}>
                <div>
                  <div className="mixhead">
                    <div style={{ flex: renK.reduce((a, k) => a + pct(k), 0) || 0.001, borderColor: 'var(--grn)', color: 'var(--grn)' }}>Renewables {nf(rg, 0)} % ({nf(o.ren)} GW)</div>
                    <div style={{ flex: fosK.reduce((a, k) => a + pct(k), 0) || 0.001, borderColor: 'var(--mut)', color: 'var(--mut)' }}>Nuclear, fossil &amp; other {nf(100 - rg, 0)} %</div>
                  </div>
                  <div className="mixbar">
                    {order.map(k => (
                      <div key={k} style={{ flex: pct(k), background: CAT[k][1] }} title={CAT[k][0]}>
                        {pct(k) > 10 && <span className="nm">{CAT[k][0]}</span>}{pct(k) > 3.5 && <span>{nf(pct(k), 0)} %</span>}
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mixhead"><div style={{ flex: 1, borderColor: 'var(--imp)', color: 'var(--imp)' }}>Trade</div></div>
                  <div className="tradebox" style={{ color: o.trade >= 0 ? 'var(--imp)' : 'var(--grn)', borderColor: o.trade >= 0 ? 'var(--imp)' : 'var(--grn)' }}>
                    {sgn(o.trade)}<Num value={Math.abs(o.trade)} /> GW<small>{o.trade >= 0 ? 'import' : 'export'}</small>
                  </div>
                </div>
              </div>
              <div className="dlegend">{order.map(k => <span key={k}><i style={{ background: CAT[k][1] }} />{CAT[k][0]} <b>{nf(o[k])} GW</b></span>)}</div>
            </div>

            <div className="d-bottom">
              <div className="anim" style={{ '--i': 6 }}><FrequencyMeter sound /></div>
              <div className="panel anim" style={{ '--i': 7 }}>
                <div className="ph">Grid &amp; storage {name}</div>
                <div className="netz">
                  <div className="ncard" style={{ '--c': '#7fb0ff' }}>
                    <h5>PUMPED STORAGE {hasPump && <span>{net >= 0 ? 'Generating' : 'Pumping'}</span>}</h5>
                    {hasPump ? <>
                      <div className="cv">{sgn(net)}<Num value={Math.abs(net)} d={2} /> GW</div>
                      <LineChart series={[c.pumpNet]} colors={['#7fb0ff']} h={62} />
                      <div className="cs"><span>Generated {nf(tot.pumpT)} GWh</span><span>Pumped {nf(tot.pumpP)} GWh</span></div>
                    </> : <div className="muted nodata">No pumped storage reported for {name}.</div>}
                  </div>
                  <div className="ncard" style={{ '--c': '#4fd0e8' }}>
                    <h5>WIND &amp; SOLAR TODAY <span>{nf(o.wind + o.solar)} GW</span></h5>
                    <div className="cv"><span style={{ color: '#4fd0e8' }}><Num value={o.wind} /></span> / <span style={{ color: '#f7c600' }}><Num value={o.solar} /></span> GW</div>
                    {nd ? <div className="muted nodata">No live data.</div> : <LineChart series={[c.wind, c.solar]} colors={['#4fd0e8', '#f7c600']} h={62} />}
                    <div className="cs"><span className="wd">━ wind</span><span className="sl">━ solar</span></div>
                  </div>
                  <div className="ncard" style={{ '--c': '#f6c400' }}>
                    <h5>DAY-AHEAD (15 MIN) <span>{store.price[cc]?.p?.length > 96 ? 'today + tomorrow' : 'today'}</span></h5>
                    {store.price[cc]?.p ? <>
                      <div className="cv" style={{ color: priceColor(pct2) }}>{nf(pct2)}<small>ct/kWh now</small></div>
                      <PriceBars P={store.price[cc]} h={62} />
                      <div className="cs"><span>00:00</span><span>{nf(Math.min(...store.price[cc].p) / 10)} – {nf(Math.max(...store.price[cc].p) / 10)} ct</span><span>24:00</span></div>
                    </> : <div className="muted nodata">No day-ahead price available.</div>}
                  </div>
                  <div className="ncard" style={{ '--c': '#2fd36f' }}>
                    <h5>DEMAND vs. GENERATION <span>{o.trade >= 0 ? 'Import' : 'Export'}</span></h5>
                    <div className="cv">{nf(Math.abs(o.trade), 2)} GW<small>{o.trade >= 0 ? 'imported' : 'surplus'}</small></div>
                    {nd ? <div className="muted nodata">No live data.</div> : <LineChart series={[c.load, c.gen]} colors={['#fff', '#2fd36f']} h={62} />}
                    <div className="cs"><span>━ demand</span><span className="g">━ generation</span></div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>

        <footer className="d-foot">
          <div className="st">
            {[['Generation', d], ['Price', store.price[cc]], ['Flows', F], ['Weather', wx]].map(([n, x]) => <span key={n} className={badge(x)} title={x?.error || ''}>{n} {x?.src === 'live' ? 'LIVE' : x?.error ? 'n/a' : '…'}</span>)}
            <span>Sync area: {SYNC[cc] || 'Continental Europe'}</span>
          </div>
          <div className="ticker"><div className="ticker-in">{[0, 1].map(r => <span key={r}>{ticker.map((t, j) => <span key={j}>{t}<i>◆</i></span>)}</span>)}</div></div>
        </footer>
      </div>
    </div>
  );
}
