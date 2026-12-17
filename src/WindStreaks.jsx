import { useEffect, useRef } from 'react';

/* Faint streaks drifting across the map in the wind direction, like the livestream.
   dir = meteorological wind direction (degrees the wind comes FROM), speed in km/h. */
export default function WindStreaks({ dir = 250, speed = 15, color = '170,235,205' }) {
  const ref = useRef(null);
  const wind = useRef({ dir, speed });
  wind.current = { dir, speed };

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current, ctx = cv.getContext('2d');
    let w = 0, h = 0, raf, last = performance.now();
    const resize = () => { w = cv.width = cv.clientWidth; h = cv.height = cv.clientHeight; };
    const ro = new ResizeObserver(resize); ro.observe(cv); resize();
    const spawn = p => Object.assign(p, { x: Math.random() * w, y: Math.random() * h, life: 0, max: 3 + Math.random() * 4, len: 40 + Math.random() * 70, a: 0.08 + Math.random() * 0.16 });
    const parts = Array.from({ length: 55 }, () => spawn({}));
    const frame = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const to = ((wind.current.dir + 180) * Math.PI) / 180, v = 25 + wind.current.speed * 3.5;
      const vx = Math.sin(to), vy = -Math.cos(to);
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';
      for (const p of parts) {
        p.life += dt; p.x += vx * v * dt; p.y += vy * v * dt;
        if (p.life > p.max || p.x < -120 || p.y < -120 || p.x > w + 120 || p.y > h + 120) spawn(p);
        const fade = Math.sin(Math.PI * Math.min(1, p.life / p.max));
        const g = ctx.createLinearGradient(p.x, p.y, p.x - vx * p.len, p.y - vy * p.len);
        g.addColorStop(0, `rgba(${color},${(p.a * fade).toFixed(3)})`);
        g.addColorStop(1, `rgba(${color},0)`);
        ctx.strokeStyle = g; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - vx * p.len, p.y - vy * p.len); ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [color]);

  return <canvas ref={ref} className="streaks" aria-hidden="true" />;
}
