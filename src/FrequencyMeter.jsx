import { useEffect, useRef, useState } from 'react';
import { nf, store } from './data.js';

const CX = 150, CY = 140, R = 112, MIN = 49.8, MAX = 50.2;
const ang = f => Math.PI + Math.max(0, Math.min(1, (f - MIN) / (MAX - MIN))) * Math.PI; // left → right over the top
const pt = (a, r) => [CX + r * Math.cos(a), CY + r * Math.sin(a)];
function arc(f1, f2, c) {
  const [x1, y1] = pt(ang(f1), R), [x2, y2] = pt(ang(f2), R);
  return <path d={`M${x1},${y1}A${R},${R} 0 0 1 ${x2},${y2}`} stroke={c} strokeWidth="16" fill="none" />;
}
/* Calm sound: a soft, slowly "breathing" pad (root, fifth, octave; each voice gently detuned)
   through a low-pass filter and a quiet echo. The pad glides up/down a few semitones with the
   deviation from 50 Hz (≈1 semitone per 12 mHz) and gets slightly brighter when the grid is
   further from 50 Hz. Starts muted; browsers require a click before audio can play. */
const semis = f => Math.max(-5, Math.min(5, ((f - 50) * 1000) / 12));
const rootFor = f => 110 * 2 ** (semis(f) / 12);
const VOICES = [[1, 0.5], [1.5, 0.22], [2, 0.18], [3, 0.05]];
function buildPad(AC) {
  const ctx = new AC(), master = ctx.createGain(), filter = ctx.createBiquadFilter();
  master.gain.value = 0;
  filter.type = 'lowpass'; filter.frequency.value = 650; filter.Q.value = 0.4;
  const delay = ctx.createDelay(2), fb = ctx.createGain(), wet = ctx.createGain(), dry = ctx.createGain();
  delay.delayTime.value = 0.62; fb.gain.value = 0.38; wet.gain.value = 0.35; dry.gain.value = 0.8;
  filter.connect(dry).connect(master);
  filter.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(master);
  master.connect(ctx.destination);
  const breath = ctx.createGain(); breath.gain.value = 1; breath.connect(filter);
  const lfo = ctx.createOscillator(), lfoAmt = ctx.createGain();
  lfo.frequency.value = 0.09; lfoAmt.gain.value = 0.25; lfo.connect(lfoAmt).connect(breath.gain); lfo.start();
  const oscs = [];
  for (const [mult, g] of VOICES) for (const cents of [-4, 4]) {
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sine'; o.detune.value = cents; og.gain.value = g / 2;
    o.connect(og).connect(breath); o.start(); oscs.push([o, mult]);
  }
  return { ctx, master, filter, oscs };
}

export default function FrequencyMeter({ compact, sound = false }) {
  const { pts, src } = store.freq;
  const [t, f] = pts.length ? pts[pts.length - 1] : [0, null];
  const [on, setOn] = useState(false);
  const [vol, setVol] = useState(() => { try { return +localStorage.getItem('hz-vol') || 0.4; } catch { return 0.4; } });
  const audio = useRef(null);

  function toggle() {
    if (!audio.current) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      audio.current = buildPad(AC);
      if (f != null) for (const [o, m] of audio.current.oscs) o.frequency.value = rootFor(f) * m;
    }
    const a = audio.current;
    a.ctx.resume?.();
    a.master.gain.setTargetAtTime(on ? 0 : vol * 0.12, a.ctx.currentTime, on ? 0.3 : 1.2); // slow fade in/out
    setOn(!on);
  }
  useEffect(() => {
    const a = audio.current; if (!a || f == null) return;
    const t = a.ctx.currentTime, root = rootFor(f);
    for (const [o, m] of a.oscs) o.frequency.setTargetAtTime(root * m, t, 1.5); // slow glide
    a.filter.frequency.setTargetAtTime(550 + Math.min(1100, Math.abs(f - 50) * 1000 * 22), t, 2);
  }, [f]);
  useEffect(() => {
    const a = audio.current;
    if (a && on) a.master.gain.setTargetAtTime(vol * 0.12, a.ctx.currentTime, 0.2);
    try { localStorage.setItem('hz-vol', String(vol)); } catch { /* storage unavailable */ }
  }, [vol, on]);
  useEffect(() => () => audio.current?.ctx.close?.(), []);

  if (f == null) return <div className="card"><h3>Grid frequency</h3><div className="muted">Loading …</div></div>;
  const df = (f - 50) * 1000;
  const old = pts.find(p => p[0] >= t - 60) || pts[0];
  const trend = ((f - old[1]) * 1000) / Math.max(1, t - old[0]);
  const vals = pts.map(p => p[1]), lo = Math.min(49.96, ...vals), hi = Math.max(50.04, ...vals);
  const cw = 300, ch = 70, y = v => ch - ((v - lo) / (hi - lo)) * ch;
  const [nx, ny] = pt(ang(f), R - 22);

  return (
    <div className="card freq">
      <div className="card-head">
        <h3>Grid frequency · Continental Europe</h3>
        <span className={'badge ' + (src === 'live' ? 'live' : 'demo')} title={src === 'live' ? '' : 'The frequency feed could not be reached; showing a simulated signal'}>{src === 'live' ? 'LIVE' : 'SIMULATED'}</span>
      </div>
      <svg viewBox="0 0 300 160" className="gauge" aria-hidden="true">
        {arc(49.8, 49.9, '#e0323a')}{arc(49.9, 49.98, '#f0a020')}{arc(49.98, 50.02, '#2fd36f')}{arc(50.02, 50.1, '#f0a020')}{arc(50.1, 50.2, '#e0323a')}
        {[49.8, 49.9, 50, 50.1, 50.2].map(v => { const [x, yy] = pt(ang(v), R + 20); return <text key={v} x={x} y={yy + 4} textAnchor="middle">{v.toFixed(1)}</text>; })}
        <line x1={CX} y1={CY} x2={nx} y2={ny} stroke="#fff" strokeWidth="4" strokeLinecap="round" style={{ transition: 'all .4s' }} />
        <circle cx={CX} cy={CY} r="9" fill="#f6c400" /><circle cx={CX} cy={CY} r="4" fill="#151c25" />
      </svg>
      <div className="hz" style={{ color: Math.abs(df) < 50 ? '#fff' : Math.abs(df) < 200 ? 'var(--org)' : 'var(--red)' }}>
        {f.toFixed(3)}<small> Hz</small>
      </div>
      <div className="hz-sub">{df > 10 ? 'Generation slightly above demand' : df < -10 ? 'Demand slightly above generation' : 'Generation and demand balanced'}</div>
      {!compact && <div className="hz-sub muted">Primary reserve (FCR) ≈ {df > 0 ? '−' : '+'}{nf(Math.abs(df * 15), 0)} MW · trend {trend >= 0 ? '+' : '−'}{nf(Math.abs(trend), 2)} mHz/s</div>}
      <svg viewBox={`0 0 ${cw} ${ch}`} preserveAspectRatio="none" className="fchart" aria-hidden="true">
        <rect x="0" y={y(50.01)} width={cw} height={y(49.99) - y(50.01)} fill="#2fd36f18" />
        <line x1="0" x2={cw} y1={y(50)} y2={y(50)} stroke="#2fd36f80" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <polyline fill="none" stroke="#fff" strokeWidth="1.3" vectorEffect="non-scaling-stroke"
          points={pts.map(p => `${(((p[0] - (t - 1800)) / 1800) * cw).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')} />
      </svg>
      <div className="axis"><span>−30 min</span><span>{nf(Math.min(...vals), 3)} – {nf(Math.max(...vals), 3)} Hz</span><span>now</span></div>
      {sound && <div className="sound">
        <button className={'btn ' + (on ? 'on' : '')} onClick={toggle} aria-pressed={on}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />{on ? <path d="M16 8c1.5 1.2 1.5 6.8 0 8M19 5c3 2.5 3 11.5 0 14" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /> : <path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}</svg>
          {on ? 'Sound on' : 'Live sound'}</button>
        <input type="range" min="0" max="1" step="0.05" value={vol} onChange={e => setVol(+e.target.value)} aria-label="Volume" disabled={!on} />
        <span className="muted">{on ? `calm pad · ${semis(f) >= 0 ? '+' : '−'}${nf(Math.abs(semis(f)), 1)} semitones` : 'muted'}</span>
      </div>}
    </div>
  );
}
