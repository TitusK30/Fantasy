import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';

const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];
export function ticks(lo: number, hi: number, n = 5): number[] {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / n; const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return out;
}
const tickText = (v: number) => (Math.abs(v) >= 10000 ? `${+(v / 1000).toFixed(1)}K` : v.toLocaleString('en-US', { maximumFractionDigits: 2 }));

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setW(Math.max(200, el.clientWidth)));
    ro.observe(el); setW(Math.max(200, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
interface TipState { x: number; y: number; body: ComponentChildren }
const Tip = ({ t, w }: { t: TipState | null; w: number }) => t && <div class="tip" role="status" style={{ left: `${Math.min(Math.max(t.x, 80), w - 80)}px`, top: `${t.y}px` }}>{t.body}</div>;

export interface BarItem { key: string; label: string; sub?: string; value: number; text: string; onClick?: () => void }
export function Bars({ items }: { items: BarItem[] }) {
  const max = Math.max(...items.map((i) => i.value), 0); const min = Math.min(...items.map((i) => i.value), 0);
  const span = max - min || 1;
  return (
    <div class="bars">
      {items.map((i) => (
        <button key={i.key} class="bar-row" onClick={i.onClick} disabled={!i.onClick}>
          <span class="bar-label">{i.label}<small>{i.sub}</small></span>
          <span class="bar-track"><i class={i.value < 0 ? 'neg' : ''} style={{ marginLeft: `${((Math.min(i.value, 0) - min) / span) * 100}%`, width: `${(Math.abs(i.value) / span) * 100}%` }} /></span>
          <span class="bar-value">{i.text}</span>
        </button>
      ))}
    </div>
  );
}

export interface Dot { key: string; label: string; x: number; y: number; series: number; onClick?: () => void }
export function Scatter({ dots, xLabel, yLabel, fx, fy, series }: { dots: Dot[]; xLabel: string; yLabel: string; fx: (v: number) => string; fy: (v: number) => string; series: string[] }) {
  const [ref, w] = useWidth();
  const [tip, setTip] = useState<TipState | null>(null);
  const h = Math.min(460, Math.max(320, w * 0.8)); const m = { l: 46, r: 14, t: 24, b: 42 };
  const ext = (v: number[]) => { const lo = Math.min(...v); const hi = Math.max(...v); const p = (hi - lo || 1) * 0.06; return [lo >= 0 ? Math.max(0, lo - p) : lo - p, hi + p]; };
  const [x0, x1] = ext(dots.map((d) => d.x)); const [y0, y1] = ext(dots.map((d) => d.y));
  const X = (v: number) => m.l + ((v - x0) / (x1 - x0)) * (w - m.l - m.r); const Y = (v: number) => h - m.b - ((v - y0) / (y1 - y0)) * (h - m.t - m.b);
  const mean = (k: 'x' | 'y') => dots.reduce((t, d) => t + d[k], 0) / dots.length;
  // Name the outliers, skipping any label that would land on another.
  const sd = (k: 'x' | 'y') => Math.sqrt(dots.reduce((t, d) => t + (d[k] - mean(k)) ** 2, 0) / dots.length) || 1;
  const [mx, my, sx, sy] = [mean('x'), mean('y'), sd('x'), sd('y')];
  const boxes: number[][] = [];
  const labels = [...dots].sort((a, b) => Math.hypot((b.x - mx) / sx, (b.y - my) / sy) - Math.hypot((a.x - mx) / sx, (a.y - my) / sy)).slice(0, 16).filter((d) => {
    const tw = d.label.length * 5.8; const left = X(d.x) + 8 + tw > w - 2; const x = left ? X(d.x) - 8 - tw : X(d.x) + 8; const b = [x, Y(d.y) - 7, x + tw, Y(d.y) + 7];
    if (x < m.l || boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false;
    boxes.push(b); return true;
  });
  const nearest = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect(); const px = e.clientX - r.left; const py = e.clientY - r.top;
    let best: Dot | null = null; let bd = 30;
    for (const d of dots) { const q = Math.hypot(X(d.x) - px, Y(d.y) - py); if (q < bd) { bd = q; best = d; } }
    return best;
  };
  const show = (d: Dot | null) => setTip(d && { x: X(d.x), y: Y(d.y) - 10, body: <><b>{d.label}</b><span>{xLabel}: {fx(d.x)}</span><span>{yLabel}: {fy(d.y)}</span></> });
  return (
    <div class="chart" ref={ref} onPointerLeave={() => setTip(null)}>
      {series.length > 1 && <Legend names={series} />}
      <div class="plot">
        <svg width={w} height={h} role="img" aria-label={`${yLabel} against ${xLabel}, ${dots.length} points`} onPointerMove={(e) => show(nearest(e))} onClick={(e) => { const d = nearest(e as unknown as PointerEvent); show(d); if (d && matchMedia('(hover: hover)').matches) d.onClick?.(); }}>
          {ticks(y0, y1).map((t) => <g key={t}><line class="grid" x1={m.l} x2={w - m.r} y1={Y(t)} y2={Y(t)} /><text class="tick-text" x={m.l - 6} y={Y(t) + 4} text-anchor="end">{tickText(t)}</text></g>)}
          {ticks(x0, x1).map((t) => <text key={t} class="tick-text" x={X(t)} y={h - m.b + 16} text-anchor="middle">{tickText(t)}</text>)}
          <line class="ref" x1={X(mx)} x2={X(mx)} y1={m.t} y2={h - m.b} /><line class="ref" x1={m.l} x2={w - m.r} y1={Y(my)} y2={Y(my)} />
          {dots.map((d) => <circle key={d.key} cx={X(d.x)} cy={Y(d.y)} r="4.5" fill={SERIES[d.series]} class="dot" />)}
          {labels.map((d) => { const left = X(d.x) + 8 + d.label.length * 5.8 > w - 2; return <text key={d.key} class="dot-label" x={X(d.x) + (left ? -8 : 8)} y={Y(d.y) + 4} text-anchor={left ? 'end' : 'start'}>{d.label}</text>; })}
          <text class="axis" x={m.l} y={14}>{yLabel}</text><text class="axis" x={w - m.r} y={h - 6} text-anchor="end">{xLabel}</text>
        </svg>
        <Tip t={tip} w={w} />
      </div>
      <p class="hint center">Dotted lines mark the average</p>
    </div>
  );
}
const Legend = ({ names }: { names: string[] }) => <div class="legend">{names.map((n, i) => <span key={n}><i style={{ background: SERIES[i] }} />{n}</span>)}</div>;

export interface Line { key: string; label: string; points: { x: number; y: number }[] }
export function Lines({ lines, xText, fy, label, tip = xText, zero = true }: { zero?: boolean; lines: Line[]; xText: (x: number) => string; fy: (v: number) => string; label: string; tip?: (x: number) => string }) {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const h = 230; const m = { l: 40, r: 12, t: 24, b: 28 }; const area = useId();
  const xs = [...new Set(lines.flatMap((l) => l.points.map((p) => p.x)))].sort((a, b) => a - b);
  const ys = lines.flatMap((l) => l.points.map((p) => p.y));
  const low = Math.min(...ys); const high = Math.max(...ys);
  // Prices rarely come near zero, so their charts zoom in on the range that matters.
  const y0 = zero ? Math.min(0, low) : Math.max(0, low - Math.max(high - low, high * 0.1) * 0.25); const y1 = Math.max(high + (high - y0) * 0.05, y0 + 1);
  const X = (v: number) => m.l + (xs.length > 1 ? (v - xs[0]) / (xs.at(-1)! - xs[0]) : 0.5) * (w - m.l - m.r); const Y = (v: number) => h - m.b - ((v - y0) / (y1 - y0)) * (h - m.t - m.b);
  const every = Math.ceil(xs.length / Math.floor((w - 60) / (xText(xs[0]).length > 5 ? 56 : 34)));
  const move = (e: PointerEvent) => { const px = e.clientX - ref.current!.getBoundingClientRect().left; setAt(xs.reduce((a, b) => (Math.abs(X(b) - px) < Math.abs(X(a) - px) ? b : a), xs[0])); };
  return (
    <div class="chart" ref={ref} onPointerLeave={() => setAt(null)}>
      {lines.length > 1 && <Legend names={lines.map((l) => l.label)} />}
      <div class="plot">
        <svg width={w} height={h} role="img" aria-label={`${label} over time`} onPointerMove={move} onPointerDown={move}>
          {ticks(y0, y1, 4).map((t) => <g key={t}><line class="grid" x1={m.l} x2={w - m.r} y1={Y(t)} y2={Y(t)} /><text class="tick-text" x={m.l - 6} y={Y(t) + 4} text-anchor="end">{tickText(t)}</text></g>)}
          {xs.map((x, i) => i % every === 0 && <text key={x} class="tick-text" x={X(x)} y={h - 8} text-anchor="middle">{xText(x)}</text>)}
          {at !== null && <line class="cross" x1={X(at)} x2={X(at)} y1={m.t} y2={h - m.b} />}
          {lines.length === 1 && lines[0].points.length > 1 && <><defs><linearGradient id={area} x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--s1)" stop-opacity=".28" /><stop offset="1" stop-color="var(--s1)" stop-opacity="0" /></linearGradient></defs><polygon fill={`url(#${area})`} points={`${X(lines[0].points[0].x)},${h - m.b} ${lines[0].points.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} ${X(lines[0].points.at(-1)!.x)},${h - m.b}`} /></>}
          {lines.map((l, i) => <g key={l.key}><polyline points={l.points.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" stroke={SERIES[i]} stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
            {l.points.filter((p, k) => p.x === at || k === l.points.length - 1).map((p) => <circle key={p.x} class="dot" cx={X(p.x)} cy={Y(p.y)} r="4.5" fill={SERIES[i]} />)}</g>)}
          <text class="axis" x={m.l} y={14}>{label}</text>
        </svg>
        {at !== null && <Tip w={w} t={{ x: X(at), y: m.t + 4, body: <><b>{tip(at)}</b>{lines.map((l, i) => { const p = l.points.find((q) => q.x === at); return <span key={l.key}><i style={{ background: SERIES[i] }} />{l.label}: {p ? fy(p.y) : '–'}</span>; })}</> }} />}
      </div>
    </div>
  );
}

export function Histogram({ data, label, f }: { data: { v: number; name: string }[]; label: string; f: (v: number) => string }) {
  const [ref, w] = useWidth();
  const [hit, setHit] = useState<number | null>(null);
  const h = 280; const m = { l: 38, r: 10, t: 24, b: 40 };
  const lo = Math.min(...data.map((d) => d.v)); const hi = Math.max(...data.map((d) => d.v));
  const t = ticks(lo, hi, 12); const step = t.length > 1 ? t[1] - t[0] : 1;
  const start = Math.floor(lo / step + 1e-9) * step; const n = Math.max(1, Math.floor((hi - start) / step + 1e-9) + 1);
  const bins = Array.from({ length: n }, (_, i) => ({ from: start + i * step, items: [] as { v: number; name: string }[] }));
  for (const d of data) bins[Math.min(n - 1, Math.floor((d.v - start) / step + 1e-9))].items.push(d);
  const top = Math.max(...bins.map((b) => b.items.length)); const band = (w - m.l - m.r) / n; const bw = Math.min(band - 2, 48);
  const Y = (v: number) => h - m.b - (v / (top * 1.05)) * (h - m.t - m.b);
  const every = Math.ceil(n / Math.floor((w - 50) / 44));
  return (
    <div class="chart" ref={ref} onPointerLeave={() => setHit(null)}>
      <div class="plot">
        <svg width={w} height={h} role="img" aria-label={`Distribution of ${label}`}>
          {ticks(0, top, 4).filter(Number.isInteger).map((v) => <g key={v}><line class="grid" x1={m.l} x2={w - m.r} y1={Y(v)} y2={Y(v)} /><text class="tick-text" x={m.l - 6} y={Y(v) + 4} text-anchor="end">{v}</text></g>)}
          {bins.map((b, i) => { const x = m.l + i * band + (band - bw) / 2; const y = Y(b.items.length); const r = Math.min(4, h - m.b - y); return (
            <g key={b.from} onPointerEnter={() => setHit(i)} onPointerDown={() => setHit(i)}>
              <rect x={m.l + i * band} y={m.t} width={band} height={h - m.t - m.b} fill="transparent" />
              {b.items.length > 0 && <path d={`M${x},${h - m.b}V${y + r}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}V${h - m.b}z`} fill="var(--s1)" opacity={hit === null || hit === i ? 1 : 0.55} />}
              {i % every === 0 && <text class="tick-text" x={m.l + i * band} y={h - m.b + 16} text-anchor="middle">{tickText(b.from)}</text>}
            </g>); })}
          <text class="axis" x={m.l} y={14}>Count</text><text class="axis" x={w - m.r} y={h - 6} text-anchor="end">{label}</text>
        </svg>
        {hit !== null && bins[hit]?.items.length > 0 && <Tip w={w} t={{ x: m.l + (hit + 0.5) * band, y: Y(bins[hit].items.length) - 6, body: <><b>{f(bins[hit].from)} to {f(bins[hit].from + step)}</b><span>{bins[hit].items.length} in this range</span>{bins[hit].items.sort((a, b) => b.v - a.v).slice(0, 3).map((x, i) => <span key={i}>{x.name}: {f(x.v)}</span>)}</> }} />}
      </div>
    </div>
  );
}

/** How far above or below the league average each position sits. */
export function Strengths({ rows }: { rows: { label: string; z: number; text: string }[] }) {
  return (
    <div class="strengths">
      {rows.map((r) => { const s = Math.min(1, Math.abs(r.z) / 2.2) * 50; return (
        <div key={r.label} class="st-row"><b>{r.label}</b><span class="st-track"><i class={r.z >= 0 ? 'up' : 'down'} style={r.z >= 0 ? { left: '50%', width: `${s}%` } : { right: '50%', width: `${s}%` }} /></span><span class="st-text">{r.text}</span></div>); })}
      <div class="st-row st-foot"><b /><span class="st-scale"><small>Weaker</small><small>League average</small><small>Stronger</small></span><span class="st-text" /></div>
    </div>
  );
}
