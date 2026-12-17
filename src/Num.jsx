import { useEffect, useRef, useState } from 'react';
import { nf } from './data.js';

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* Counts up from 0 on first show and glides to every new value, like the livestream tiles. */
export default function Num({ value, d = 1, dur = 1100 }) {
  const [v, setV] = useState(reduced() ? value : 0);
  const from = useRef(reduced() ? value : 0);
  useEffect(() => {
    if (value == null || !isFinite(value) || reduced()) { setV(value); from.current = value; return; }
    const a = isFinite(from.current) ? from.current : 0, t0 = performance.now();
    let raf;
    const step = now => {
      const t = Math.min(1, (now - t0) / dur), x = a + (value - a) * (1 - (1 - t) ** 3);
      setV(x); from.current = x;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, dur]);
  return nf(v, d);
}
