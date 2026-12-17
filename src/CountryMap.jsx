import { useEffect, useMemo, useRef, useState } from 'react';
import { SHAPES, CENTRE, CBOX, project } from './geo.js';
import { COUNTRIES, nf } from './data.js';
import CITIES from './cities.js';
import WindStreaks from './WindStreaks.jsx';

export const FUEL = {
  nuc: ['Nuclear', '#e879f9'], hydro: ['Hydro', '#3aa0f0'], pump: ['Storage / pumped hydro', '#7fb0ff'], gas: ['Gas', '#ff8a1f'],
  coal: ['Coal', '#9aa0a8'], oil: ['Oil', '#c0504d'], bio: ['Biomass', '#5cbf4a'], waste: ['Waste', '#9c8f78'], geo: ['Geothermal', '#7bd389'],
  oth: ['Other', '#8a94a3'], wind: ['Wind farm', '#4fd0e8'], solar: ['Solar park', '#f7c600'],
};
const cloudColor = c => (c < 30 ? '#f6c400' : c < 80 ? '#4fd0e8' : '#a7b1bd');
const mix = (a, b, t) => '#' + [0, 2, 4].map(i => Math.round(parseInt(a.substr(i + 1, 2), 16) * (1 - t) + parseInt(b.substr(i + 1, 2), 16) * t).toString(16).padStart(2, '0')).join('');
const short = (s, n = 24) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function fitView(cc, aspect) {
  const b = CBOX[cc] || [0, 0, 1000, 880];
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  let w = Math.max((b[2] - b[0]) * 1.55, 70), h = Math.max((b[3] - b[1]) * 1.4, 60);
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/* Greedy label placement in screen pixels: an item gets a label only where it doesn't collide
   with labels placed before it (items are passed in priority order). Others show on hover. */
function placeLabels(items, W, H, reserved = []) {
  const boxes = [...reserved], out = {};
  const free = a => a.x >= 2 && a.y >= 2 && a.x + a.w <= W - 2 && a.y + a.h <= H - 2 &&
    !boxes.some(b => a.x < b.x + b.w + 3 && a.x + a.w + 3 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y);
  for (const it of items) {
    // an item may offer several label sizes (e.g. full weather card, then a compact pill)
    outer: for (const alt of it.alts || [it]) {
      for (const [x, y] of alt.cands) {
        const a = { x, y, w: alt.w, h: alt.h };
        if (free(a)) { boxes.push(a); out[it.id] = { ...a, ax: it.ax, ay: it.ay, kind: alt.kind }; break outer; }
      }
    }
  }
  return out;
}
const around = (x, y, w, h, r) => [[x + r, y - h / 2], [x - r - w, y - h / 2], [x - w / 2, y - r - h], [x - w / 2, y + r]];

export default function CountryMap({ cc, layer, plants, flows, wx, windDur = 4, solarOpacity = 0.7 }) {
  const wrap = useRef(null);
  const [size, setSize] = useState([760, 560]);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const ro = new ResizeObserver(() => { const el = wrap.current; if (el) setSize([el.clientWidth || 760, el.clientHeight || 560]); });
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  const [PW, PH] = size;
  const vb = useMemo(() => fitView(cc, PW / PH), [cc, PW, PH]);
  const k = vb.w / PW; // user units per screen pixel
  const toPx = ([x, y]) => [(x - vb.x) / k, (y - vb.y) / k];
  const inView = ([x, y]) => x > vb.x && x < vb.x + vb.w && y > vb.y && y < vb.y + vb.h;

  const model = useMemo(() => {
    const list = (plants?.[cc] || []).map((p, i) => ({ id: 'p' + i, lat: p[0], lon: p[1], f: p[2], mw: p[3], name: p[4], pt: project([p[1], p[0]]) })).filter(p => inView(p.pt));
    const conv = list.filter(p => p.f !== 'wind' && p.f !== 'solar');
    const wind = list.filter(p => p.f === 'wind').slice(0, 260), solar = list.filter(p => p.f === 'solar').slice(0, 260);
    const cities = (CITIES[cc] || []).map((c, i) => ({ id: 'c' + i, name: c[0], pt: project([c[2], c[1]]), capital: i === 0 }));
    // flows: radial arrows from the country centre towards each neighbour
    const a = CENTRE[cc], R = Math.min(vb.w, vb.h) / 2;
    const fl = a ? Object.entries(flows?.v || {}).filter(([n]) => CENTRE[n]).map(([n, v]) => {
      const b = CENTRE[n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      const P = t => [a[0] + ux * R * t, a[1] + uy * R * t];
      const exp = v < 0;
      let lab = P(0.98);
      lab = [Math.max(vb.x + 70 * k, Math.min(vb.x + vb.w - 70 * k, lab[0])), Math.max(vb.y + 24 * k, Math.min(vb.y + vb.h - 90 * k, lab[1]))];
      return { id: 'f' + n, n, v, exp, from: exp ? P(0.5) : P(0.86), to: exp ? P(0.86) : P(0.5), lab, ux, uy };
    }) : [];
    return { conv, wind, solar, cities, fl };
  }, [cc, plants, flows, vb]); // eslint-disable-line react-hooks/exhaustive-deps

  const labels = useMemo(() => {
    // keep the legend area and every marker clear of labels
    const dot = ([x, y], r) => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r });
    const reserve = [{ x: 0, y: PH - 66, w: PW * 0.9, h: 66 }];
    if (layer === 'weather') for (const s of wx?.pts || []) reserve.push(dot(toPx(project([s.lon, s.lat])), 9));
    else {
      for (const p of model.conv) reserve.push(dot(toPx(p.pt), 3 + Math.sqrt(p.mw) / 14));
      for (const c of model.cities) reserve.push(dot(toPx(c.pt), 4));
    }
    if (layer === 'weather') {
      return placeLabels((wx?.pts || []).map((s, i) => {
        const [x, y] = toPx(project([s.lon, s.lat])), w = 178, h = 42, cw = s.name.length * 7.6 + 64, ch = 22;
        return { id: 's' + i, ax: x, ay: y, alts: [
          { kind: 'full', w, h, cands: [[x - w / 2, y - h - 12], [x - w / 2, y + 14], ...around(x, y, w, h, 14)] },
          { kind: 'pill', w: cw, h: ch, cands: [...around(x, y, cw, ch, 11), [x + 8, y - ch - 6], [x - cw - 8, y - ch - 6], [x + 8, y + 6], [x - cw - 8, y + 6]] },
        ] };
      }), PW, PH, reserve);
    }
    const items = [];
    for (const f of model.fl) {
      const [x, y] = toPx(f.lab), name = COUNTRIES[f.n]?.[0] || f.n, w = Math.max(name.length, 13) * 7.6 + 14, h = 38;
      const c = [[x - w / 2, y - h / 2]];
      for (const d of [24, 48, -24, 72]) c.push([x - w / 2 - f.ux * d, y - h / 2 - f.uy * d], [x - w / 2 - f.uy * d, y - h / 2 + f.ux * d]);
      items.push({ id: f.id, w, h, cands: c });
    }
    for (const c of model.cities) { const [x, y] = toPx(c.pt), w = c.name.length * 7.4 + 8, h = 18; items.push({ id: c.id, w, h, ax: x, ay: y, cands: [[x + 6, y + 2], [x - w - 6, y + 2], [x - w / 2, y - h - 6], [x + 6, y - h - 2]] }); }
    for (const p of model.conv.slice(0, 60)) {
      const [x, y] = toPx(p.pt), txt = `${short(p.name)} ${nf(p.mw, 0)} MW`, w = txt.length * 6.6 + 14, h = 20, r = 6 + Math.sqrt(p.mw) / 9;
      items.push({ id: p.id, w, h, ax: x, ay: y, cands: around(x, y, w, h, r) });
    }
    return placeLabels(items, PW, PH, reserve);
  }, [layer, model, wx, PW, PH, vb]); // eslint-disable-line react-hooks/exhaustive-deps

  const pts = wx?.pts || [];
  const avgCloud = pts.length ? pts.reduce((s, p) => s + p.cloud, 0) / pts.length : 60;
  let ex = 0, ey = 0; for (const p of pts) { ex += Math.sin((p.wd * Math.PI) / 180) * p.ws; ey += Math.cos((p.wd * Math.PI) / 180) * p.ws; }
  const meanDir = pts.length ? ((Math.atan2(ex, ey) * 180) / Math.PI + 360) % 360 : 250;
  const meanSpeed = pts.length ? pts.reduce((s, p) => s + p.ws, 0) / pts.length : 15;
  const weather = layer === 'weather';
  const sel = weather ? mix('#3d5a73', '#8b97a5', Math.min(1, avgCloud / 100)) : '#173a52';
  const hv = hover;
  const blade = 'M0,0L0,-9M0,0L7.8,4.5M0,0L-7.8,4.5';
  const graticule = [];
  for (let lat = Math.ceil(71.5 - (vb.y + vb.h) / 23.2); lat <= Math.floor(71.5 - vb.y / 23.2); lat++) graticule.push(lat);

  return (
    <div ref={wrap} className="cmap">
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="cmap-svg" role="img" aria-label={`Map of ${COUNTRIES[cc][0]}`}>
        <defs>
          {[['g', '#2fd36f'], ['v', '#a78bfa']].map(([id, c]) => (
            <marker key={id} id={'cm-' + id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto"><path d="M0,0L10,5L0,10z" fill={c} /></marker>
          ))}
          <marker id="cm-w" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10z" fill="#4fd0e8" /></marker>
        </defs>
        {SHAPES.map((s, i) => (
          <path key={i} d={s.d} vectorEffect="non-scaling-stroke" className="cm-shape"
            fill={s.cc === cc ? sel : weather ? '#121920' : '#18222d'} stroke={s.cc === cc ? (weather ? '#c9d3de' : '#5fb4e6') : '#2c3a4a'} strokeWidth={s.cc === cc ? 2 : 1} />
        ))}
        {graticule.map(lat => { const y = project([0, lat])[1]; return <g key={lat}><line x1={vb.x} x2={vb.x + vb.w} y1={y} y2={y} stroke="#ffffff10" vectorEffect="non-scaling-stroke" /><text x={vb.x + 6 * k} y={y - 4 * k} fontSize={11 * k} fill="#ffffff45">{lat}° N</text></g>; })}

        <g className="cm-layer" style={{ opacity: weather ? 0 : 1 }} pointerEvents={weather ? 'none' : 'auto'}>
          <g style={{ opacity: solarOpacity, transition: 'opacity 1s' }}>
            {model.solar.map(p => { const [x, y] = p.pt, s = (3 + Math.min(5, Math.sqrt(p.mw) / 3)) * k; return <rect key={p.id} x={x - s / 2} y={y - s / 2} width={s} height={s} fill="#f7c600" opacity="0.85" />; })}
          </g>
          {model.wind.map((p, i) => (
            <g key={p.id} transform={`translate(${p.pt[0]},${p.pt[1]}) scale(${k * (0.75 + Math.min(0.6, p.mw / 400))})`}>
              <path d="M0,0L0,10" stroke="#9fdcec" strokeWidth="1" />
              <path className="spin" style={{ animationDuration: windDur + 's', animationDelay: `-${(i * 0.37) % 4}s` }} d={blade} stroke="#4fd0e8" strokeWidth="1.6" fill="none" />
            </g>
          ))}
          {model.conv.map(p => { const [x, y] = p.pt, s = (5 + Math.sqrt(p.mw) / 7) * k; return <rect key={p.id} x={x - s / 2} y={y - s / 2} width={s} height={s} transform={`rotate(45 ${x} ${y})`} fill={FUEL[p.f][1]} stroke="#0c1218" strokeWidth={1 * k} className={hv?.id === p.id ? 'cm-hot' : ''} />; })}
          {model.cities.map(c => <circle key={c.id} cx={c.pt[0]} cy={c.pt[1]} r={(c.capital ? 4.5 : 3) * k} fill="#fff" stroke="#0c1218" strokeWidth={1.2 * k} />)}
          {model.fl.map(f => (
            <line key={f.id} x1={f.from[0]} y1={f.from[1]} x2={f.to[0]} y2={f.to[1]} stroke={f.exp ? '#2fd36f' : '#a78bfa'} strokeWidth={(3 + Math.min(7, Math.abs(f.v) * 1.3)) * k}
              strokeLinecap="round" markerEnd={`url(#cm-${f.exp ? 'g' : 'v'})`} strokeDasharray={`${14 * k} ${8 * k}`} opacity="0.92" pointerEvents="none">
              <animate attributeName="stroke-dashoffset" from="0" to={-22 * k} dur={`${Math.max(0.5, 2.4 - Math.abs(f.v) * 0.35)}s`} repeatCount="indefinite" />
            </line>
          ))}
          {/* invisible hover targets */}
          {[...model.conv, ...model.wind, ...model.solar].map(p => (
            <circle key={'h' + p.id} cx={p.pt[0]} cy={p.pt[1]} r={8 * k} fill="transparent" onMouseEnter={() => setHover({ ...p, kind: 'plant' })} onMouseLeave={() => setHover(null)} />
          ))}
        </g>

        <g className="cm-layer" style={{ opacity: weather ? 1 : 0 }} pointerEvents={weather ? 'auto' : 'none'}>
          {pts.map((s, i) => {
            const [x, y] = project([s.lon, s.lat]), to = ((s.wd + 180) * Math.PI) / 180, L = (12 + Math.min(30, s.ws * 1.1)) * k;
            return (
              <g key={i} onMouseEnter={() => setHover({ id: 's' + i, kind: 'station', s, pt: [x, y] })} onMouseLeave={() => setHover(null)}>
                <line x1={x + Math.sin(to) * 8 * k} y1={y - Math.cos(to) * 8 * k} x2={x + Math.sin(to) * (8 * k + L)} y2={y - Math.cos(to) * (8 * k + L)} stroke="#4fd0e8" strokeWidth={2.2 * k} markerEnd="url(#cm-w)" />
                <circle cx={x} cy={y} r={7 * k} fill="#1d2630" stroke={hv?.id === 's' + i ? '#fff' : cloudColor(s.cloud)} strokeWidth={2 * k} />
                <circle cx={x} cy={y} r={3 * k} fill="#e9eef4" />
                <circle cx={x} cy={y} r={14 * k} fill="transparent" />
              </g>
            );
          })}
        </g>
      </svg>

      <WindStreaks dir={meanDir} speed={meanSpeed} />

      {/* HTML label layer: crisp text, no overlaps, hover reveals the rest */}
      <div className="cm-labels" style={{ opacity: weather ? 0 : 1 }}>
        {model.fl.map(f => { const b = labels[f.id]; if (!b) return null; return (
          <div key={f.id} className="cm-flow" style={{ left: b.x, top: b.y, width: b.w }}>
            <span>{COUNTRIES[f.n]?.[0] || f.n}</span><b style={{ color: f.exp ? 'var(--grn)' : 'var(--imp)' }}>{nf(Math.abs(f.v), 2)} GW {f.exp ? 'export' : 'import'}</b>
          </div>); })}
        {model.cities.map(c => { const b = labels[c.id]; return b ? <div key={c.id} className={'cm-city' + (c.capital ? ' cap' : '')} style={{ left: b.x, top: b.y }}>{c.name}</div> : null; })}
        {model.conv.map(p => { const b = labels[p.id]; return b ? (
          <div key={p.id} className={'cm-plant' + (hv?.id === p.id ? ' hot' : '')} style={{ left: b.x, top: b.y, borderColor: FUEL[p.f][1] }}
            onMouseEnter={() => setHover({ ...p, kind: 'plant' })} onMouseLeave={() => setHover(null)}>{short(p.name)} <b>{nf(p.mw, 0)} MW</b></div>) : null; })}
      </div>
      <div className="cm-labels" style={{ opacity: weather ? 1 : 0 }}>
        {pts.map((s, i) => { const b = labels['s' + i]; if (!weather || !b) return null;
          const hover = { onMouseEnter: () => setHover({ id: 's' + i, kind: 'station', s, pt: project([s.lon, s.lat]) }), onMouseLeave: () => setHover(null) };
          return b.kind === 'pill' ? (
            <div key={i} className={'cm-wxp' + (hv?.id === 's' + i ? ' hot' : '')} style={{ left: b.x, top: b.y, borderColor: cloudColor(s.cloud) }} {...hover}>
              <b>{s.name}</b> {nf(s.t, 0)} °C · {nf(s.cloud, 0)} %
            </div>
          ) : (
            <div key={i} className={'cm-wx' + (hv?.id === 's' + i ? ' hot' : '')} style={{ left: b.x, top: b.y, borderColor: cloudColor(s.cloud) }} {...hover}>
              <div><b>{s.name}</b><span>{nf(s.t, 0)} °C</span></div>
              <div>{nf(s.cloud, 0)} % – {nf(s.ws, 0)} km/h – {nf(s.rad, 0)} W/m²</div>
            </div>
          ); })}
      </div>

      <svg className="cm-leaders" width={PW} height={PH} aria-hidden="true">
        {Object.entries(labels).filter(([, b]) => b.ax != null).map(([id, b]) => {
          const cx = Math.max(b.x, Math.min(b.x + b.w, b.ax)), cy = Math.max(b.y, Math.min(b.y + b.h, b.ay));
          if (Math.hypot(cx - b.ax, cy - b.ay) < 9) return null;
          const plant = id[0] === 'p', hot = hv?.id === id;
          return <line key={id} x1={b.ax} y1={b.ay} x2={cx} y2={cy} stroke={hot ? '#fff' : weather ? '#c9d3de' : '#ffffff'} strokeOpacity={hot ? 0.9 : plant ? 0.35 : 0.55} strokeWidth="1" />;
        })}
      </svg>
      {hv && (() => {
        const [x, y] = toPx(hv.pt), right = x < PW - 240;
        return (
          <div className="cm-tip" style={{ left: right ? x + 14 : x - 234, top: Math.max(6, Math.min(PH - 70, y - 30)) }}>
            {hv.kind === 'plant' ? <>
              <b>{hv.name}</b>
              <div><i style={{ background: FUEL[hv.f][1] }} />{FUEL[hv.f][0]} · {nf(hv.mw, 0)} MW installed</div>
            </> : <>
              <b>{hv.s.name} · {nf(hv.s.t, 1)} °C</b>
              <div>Clouds {nf(hv.s.cloud, 0)} % · wind {nf(hv.s.ws, 0)} km/h from {nf(hv.s.wd, 0)}° · sun {nf(hv.s.rad, 0)} W/m²</div>
            </>}
          </div>
        );
      })()}

      <div className="cm-legend">
        {weather ? <>
          {wx?.error && <span className="err">Weather unavailable ({wx.error})</span>}
          <span><i style={{ background: '#f6c400' }} />Clear &lt;30 %</span><span><i style={{ background: '#4fd0e8' }} />Cloudy</span>
          <span><i style={{ background: '#a7b1bd' }} />Overcast ≥80 %</span><span className="wd">→ wind arrow = km/h</span><span className="src">Open-Meteo</span>
        </> : <>
          {Object.entries(FUEL).filter(([f]) => (plants?.[cc] || []).some(p => p[2] === f)).map(([f, [n, c]]) => <span key={f}><i style={{ background: c }} />{n}</span>)}
          {!(plants?.[cc] || []).length && plants && <span className="err">No plants in the database for this country</span>}
          <span className="src">Hover a marker for details</span>
        </>}
      </div>
    </div>
  );
}
