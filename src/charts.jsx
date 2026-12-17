import { useEffect, useRef, useState } from 'react';

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(400);
  useEffect(() => {
    const ro = new ResizeObserver(() => setW(ref.current?.clientWidth || 400));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export function LineChart({ series, colors, slots = 96, h = 110 }) {
  const [ref, w] = useWidth();
  const all = series.flat().filter(v => v != null);
  const mx = Math.max(...all) * 1.08, mn = Math.min(0, ...all);
  const y = v => h - ((v - mn) / (mx - mn || 1)) * h;
  return (
    <svg ref={ref} className="chart" height={h} aria-hidden="true">
      {[0.25, 0.5, 0.75].map(p => <line key={p} x1="0" x2={w} y1={h * p} y2={h * p} stroke="#ffffff10" />)}
      {series.map((s, j) => (
        <polyline key={j} className="draw" pathLength="1" fill="none" stroke={colors[j]} strokeWidth="2"
          points={s.map((v, i) => (v == null ? '' : `${((i / (slots - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(' ')} />
      ))}
    </svg>
  );
}

export function PriceBars({ P, h = 110 }) {
  const [ref, w] = useWidth();
  const now = Date.now() / 1000, mx = Math.max(...P.p), mn = Math.min(0, ...P.p), bw = w / P.p.length;
  const y = v => h - ((v - mn) / (mx - mn || 1)) * h;
  return (
    <svg ref={ref} className="chart" height={h} aria-hidden="true">
      {P.p.map((v, i) => {
        const cur = P.t[i] <= now && (P.t[i + 1] ?? 1e12) > now, ct = v / 10;
        return <rect key={i} className="grow-y" style={{ animationDelay: `${i * 5}ms` }} x={i * bw} width={Math.max(1, bw - 0.6)} y={Math.min(y(v), y(0))} height={Math.abs(y(0) - y(v))}
          fill={cur ? '#fff' : ct < 8 ? '#2fd36f' : ct < 15 ? '#f6c400' : '#ff4b4b'} opacity={P.t[i] < now && !cur ? 0.45 : 1} />;
      })}
      {P.p.length > 96 && <line x1={96 * bw} x2={96 * bw} y1="0" y2={h} stroke="#fff8" strokeDasharray="3 3" />}
    </svg>
  );
}
