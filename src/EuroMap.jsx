import { useEffect, useMemo, useRef, useState } from 'react';
import { COUNTRIES, METRICS, metricOf, nf, store } from './data.js';

import { W, H, SHAPES, CENTRE, CBOX } from './geo.js';

function targetView(cc) {
  const b = CBOX[cc]; if (!b) return [0, 0, W, H];
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  let w = Math.max((b[2] - b[0]) * 2.1, 220), h = Math.max((b[3] - b[1]) * 2.1, 220 * H / W);
  if (w / h > W / H) h = w * H / W; else w = h * W / H;
  w = Math.min(w, W); h = Math.min(h, H);
  return [cx - w / 2, cy - h / 2, w, h];
}
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function EuroMap({ sel, zoomed, metric, onSelect, onOpen, home }) {
  const [vb, setVb] = useState([0, 0, W, H]);
  const vbRef = useRef(vb);
  vbRef.current = vb;
  const target = useMemo(() => (zoomed && sel ? targetView(sel) : [0, 0, W, H]), [zoomed, sel]);

  useEffect(() => {
    const from = vbRef.current, t0 = performance.now(), dur = reduced() ? 0 : 700;
    let raf;
    const step = now => {
      const t = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - (1 - t) ** 3;
      setVb(from.map((v, i) => v + (target[i] - v) * e));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  const svgRef = useRef(null);
  const [size, setSize] = useState([W, H]);
  useEffect(() => {
    const ro = new ResizeObserver(() => { const el = svgRef.current; if (el) setSize([el.clientWidth || W, el.clientHeight || H]); });
    ro.observe(svgRef.current);
    return () => ro.disconnect();
  }, []);
  // user units per screen pixel, so labels and lines keep a constant on-screen size at every zoom level
  const k = Math.max(vb[2] / size[0], vb[3] / size[1]);
  const color = METRICS[metric].color;
  const flows = sel ? store.cbpf[sel] : null;

  return (
    <svg ref={svgRef} className="map" viewBox={vb.join(' ')} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Map of Europe">
      <defs>
        {[['g', '#2fd36f'], ['v', '#a78bfa']].map(([id, c]) => (
          <marker key={id} id={'arrow-' + id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto">
            <path d="M0,0L10,5L0,10z" fill={c} />
          </marker>
        ))}
      </defs>
      {SHAPES.map((s, i) => {
        const ok = !!s.cc, v = ok ? metricOf(s.cc, metric) : null;
        const fill = !ok ? '#1b232c' : v != null ? color(v) : store.pp[s.cc]?.error ? '#2a3139' : '#23415c';
        const tip = ok ? `${COUNTRIES[s.cc][0]}${v != null ? ` – ${METRICS[metric].fmt(v)}` : ''}\nClick to select · double-click for detailed view` : s.name;
        return (
          <path key={i} d={s.d} fill={fill} vectorEffect="non-scaling-stroke"
            className={'cty' + (ok ? ' ok' : '') + (s.cc && s.cc === sel ? ' sel' : '') + (zoomed && s.cc !== sel ? ' dim' : '')}
            onClick={ok ? () => onSelect(s.cc) : undefined} onDoubleClick={ok ? () => onOpen(s.cc) : undefined}>
            <title>{tip}</title>
          </path>
        );
      })}
      {flows?.v && CENTRE[sel] && Object.entries(flows.v).filter(([c]) => CENTRE[c]).map(([c, v]) => {
        const a = CENTRE[sel], b = CENTRE[c], exp = v < 0, [s, e] = exp ? [a, b] : [b, a];
        const p = t => [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t];
        const [x1, y1] = p(0.18), [x2, y2] = p(0.8);
        return (
          <g key={c} pointerEvents="none">
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={exp ? '#2fd36f' : '#a78bfa'} strokeWidth={(2.5 + Math.min(7, Math.abs(v) * 1.2)) * k}
              strokeLinecap="round" markerEnd={`url(#arrow-${exp ? 'g' : 'v'})`} opacity="0.92"
              strokeDasharray={`${14 * k} ${8 * k}`}>
              {!reduced() && <animate attributeName="stroke-dashoffset" from="0" to={-22 * k} dur={`${Math.max(0.5, 2.4 - Math.abs(v) * 0.35)}s`} repeatCount="indefinite" />}
            </line>
            <text x={b[0]} y={b[1] + 5 * k} textAnchor="middle" fontSize={14 * k} fontWeight="700" fill="#fff"
              stroke="#0b1117" strokeWidth={3.5 * k} paintOrder="stroke">{nf(Math.abs(v), 1)} GW</text>
          </g>
        );
      })}
      {home && CENTRE[home] && (
        <g pointerEvents="none" transform={`translate(${CENTRE[home][0]},${CENTRE[home][1]}) scale(${k})`}>
          <circle r="16" fill="none" stroke="#f6c400" strokeWidth="2" className="home-ring" />
          <path d="M0,0 C-7,-9 -9,-14 -9,-18 A9,9 0 1 1 9,-18 C9,-14 7,-9 0,0Z" fill="#f6c400" stroke="#0b1117" strokeWidth="1.5" />
          <circle cy="-18" r="3.5" fill="#0b1117" />
        </g>
      )}
    </svg>
  );
}
