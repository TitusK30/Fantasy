import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { go, openPlayer, sub, type Tab } from '../state';

export const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ');
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const one = (n: number) => n.toFixed(1);
export const signed = (n: number) => `${n >= 0.05 ? '+' : n <= -0.05 ? '−' : ''}${Math.abs(n).toFixed(1)}`;
export const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

export const Pos = ({ p }: { p: string }) => <span class={`pos pos-${p}`}>{p === 'PICK' ? 'PK' : p}</span>;
export const Name = ({ id, children }: { id: string; children: ComponentChildren }) => (
  <button class="name" onClick={(e) => { e.stopPropagation(); openPlayer.value = id; }}>{children}</button>
);
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}
export function Chips({ options, value, onChange, label }: { options: [string, string][]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <div class="chips" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} class="chip" aria-pressed={value.includes(v)} onClick={() => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])}>{text}</button>)}
    </div>
  );
}
export const Pick = ({ label, value, options, onChange }: { label: string; value: string | number; options: [string | number, string][]; onChange: (v: string) => void }) => (
  <label class="field"><span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.currentTarget.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
  </label>
);
export const Num = ({ label, value, onChange, step, placeholder }: { label: string; value?: number; onChange: (v: number | undefined) => void; step?: number; placeholder?: string }) => (
  <label class="field"><span>{label}</span>
    <input type="number" inputMode="decimal" step={step ?? 'any'} placeholder={placeholder} value={value ?? ''} onChange={(e) => { const t = e.currentTarget.value; onChange(t === '' ? undefined : Number(t)); }} />
  </label>
);

export function Sheet({ title, onClose, children }: { title: ComponentChildren; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); document.documentElement.classList.add('locked'); return () => document.documentElement.classList.remove('locked'); }, []);
  return (
    <dialog ref={ref} class="sheet" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div class="sheet-in">
        <header><h2>{title}</h2><button class="btn quiet" onClick={() => ref.current?.close()}>Done</button></header>
        <div class="sheet-body">{children}</div>
      </div>
    </dialog>
  );
}

/** Sections within a tab. The first one is the default. */
export const Sections = ({ tab, items }: { tab: Tab; items: [string, string][] }) => {
  const on = items.some(([k]) => k === sub.value) ? sub.value : items[0][0];
  const bar = useRef<HTMLDivElement>(null);
  // Scrolls only the bar, never the page, so a section past the edge is not cut off.
  useEffect(() => { const el = bar.current; const b = el?.querySelector<HTMLElement>('[aria-current]'); if (el && b) el.scrollLeft = b.offsetLeft - el.offsetLeft - (el.clientWidth - b.offsetWidth) / 2; }, [on]);
  return <div ref={bar} class="sections" role="group" aria-label="Section">{items.map(([k, text], i) => <button key={k} aria-current={k === on ? 'page' : undefined} onClick={() => go(tab, i ? k : '')}>{text}</button>)}</div>;
};
export const pct = (x: number) => (x > 0 && x < 0.01 ? '<1%' : x < 1 && x > 0.99 ? '>99%' : `${Math.round(x * 100)}%`);
