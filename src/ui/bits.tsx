import { render, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { players } from '../lib/data';
import type { League, Team } from '../lib/league';
import { asset, evaluate, go, horizon, league, openPlayer, setHorizon, type Tab } from '../state';
import { Icon, type IconName } from './icons';

export const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ');
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const one = (n: number) => n.toFixed(1);
export const signed = (n: number) => `${n >= 0.05 ? '+' : n <= -0.05 ? '−' : ''}${Math.abs(n).toFixed(1)}`;
export const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
export const pct = (x: number) => (x > 0 && x < 0.01 ? '<1%' : x < 1 && x > 0.99 ? '>99%' : `${Math.round(x * 100)}%`);
export const tone = (n: number, by = 0.05) => (n > by ? 'good' : n < -by ? 'bad' : '');
export const join = (...x: (string | number | false | undefined | null)[]) => x.filter(Boolean).join(' · ');

/* ---------- page frame ---------- */
/** The green top of a page. `back` names the tab a tool belongs to. `info` holds the small print, one tap away. */
export function Hero({ title, back, sub, info, right, children }: { title: ComponentChildren; back?: Tab | (() => void); sub?: ComponentChildren; info?: ComponentChildren; right?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <header class="hero">
      <div class="hero-row">
        {back && <button class="round" aria-label="Back" onClick={() => (typeof back === 'string' ? go(back) : back())}><Icon n="back" /></button>}
        <div class="grow"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
        {right}{info && <Info>{info}</Info>}
      </div>
      {children}
    </header>
  );
}
export function Info({ title = 'How this works', children }: { title?: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return <><button class="round" aria-label={title} onClick={() => setOpen(true)}><Icon n="info" /></button>{open && <Sheet fit title={title} onClose={() => setOpen(false)}><div class="prose">{children}</div></Sheet>}</>;
}
/** The row of tools a tab offers. */
export const Quick = ({ tab, items }: { tab: Tab; items: [key: string, label: string, icon: IconName][] }) => (
  <div class="quick">{items.map(([k, label, icon]) => <button key={k} onClick={() => (k === 'ask' ? go('ask') : go(tab, k))}><span><Icon n={icon} size={24} /></span>{label}</button>)}</div>
);
export const Card = ({ title, end, children, flush }: { title?: ComponentChildren; end?: ComponentChildren; children?: ComponentChildren; flush?: boolean }) => (
  <section class={cx('card', flush && 'flush')}>{title && <div class="card-head"><h2>{title}</h2>{end}</div>}{children}</section>
);
export const Empty = ({ icon, title, children, action }: { icon: IconName; title: string; children?: ComponentChildren; action?: ComponentChildren }) => (
  <section class="card empty"><span><Icon n={icon} size={30} /></span><h2>{title}</h2>{children && <p>{children}</p>}{action}</section>
);
export const Skeleton = ({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) => <div class="skel" role="status" aria-label={label}>{Array.from({ length: rows }, (_, i) => <div key={i}><i /><span><b /><b /></span></div>)}</div>;
export const Oops = ({ children }: { children: ComponentChildren }) => <p class="oops" role="alert"><Icon n="alert" /><span>{children}</span></p>;
/** Shows the start of a long list, so a page is never a wall of rows. */
export function More<T>({ items, first = 8, step = 25, children }: { items: T[]; first?: number; step?: number; children: (x: T, i: number) => ComponentChildren }) {
  const [n, setN] = useState(first);
  return <>{items.slice(0, n).map(children)}{items.length > n && <button class="more" onClick={() => setN(n + step)}>Show more <Icon n="down" size={18} /></button>}</>;
}

/* ---------- people ---------- */
export const Pos = ({ p }: { p: string }) => <span class={`pos pos-${p}`}>{p === 'PICK' ? 'Pick' : p}</span>;
export const Name = ({ id, children }: { id: string; children: ComponentChildren }) => (
  <button class="name" onClick={(e) => { e.stopPropagation(); openPlayer.value = id; }}>{children}</button>
);
const initials = (s: string) => s.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?';
/** A picture that quietly gives way to initials when it can't load. */
function Photo({ src }: { src?: string }) {
  const [state, set] = useState<'' | 'ok' | 'bad'>('');
  return src && state !== 'bad' ? <img src={src} alt="" loading="lazy" decoding="async" class={state} onLoad={() => set('ok')} onError={() => set('bad')} /> : null;
}
const CDN = 'https://sleepercdn.com';
export function Face({ id, pos, name, big }: { id: string; pos: string; name: string; big?: boolean }) {
  const src = pos === 'PICK' || !players.value[id] ? undefined : pos === 'DEF' ? `${CDN}/images/team_logos/nfl/${id.toLowerCase()}.png` : `${CDN}/content/nfl/players/thumb/${id}.jpg`;
  return <span class={cx('face', `pos-${pos}`, big && 'big-face', pos === 'DEF' && 'logo')} aria-hidden="true">{pos === 'PICK' ? <Icon n="ticket" /> : pos === 'DEF' ? id.slice(0, 3) : initials(name)}<Photo key={src} src={src} /></span>;
}
export const Badge = ({ name, avatar, size }: { name: string; avatar?: string | null; size?: 'sm' | 'lg' }) => {
  const hue = [...name].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 5, 7) % 5;
  return <span class={cx('badge', `hue-${hue}`, size)} aria-hidden="true">{initials(name)}<Photo key={avatar} src={avatar ? `${CDN}/avatars/thumbs/${avatar}` : undefined} /></span>;
};
const SHORT: [RegExp, string][] = [[/^questionable/i, 'Q'], [/^doubtful/i, 'D'], [/^out/i, 'Out'], [/^(ir|injured)/i, 'IR'], [/^pup/i, 'PUP'], [/^sus/i, 'Susp']];
export const Hurt = ({ inj }: { inj?: string }) => inj ? <span class="hurt" title={inj}>{SHORT.find(([r]) => r.test(inj))?.[1] ?? 'Inj'}<span class="sr">, {inj}</span></span> : null;

export interface RowProps { id: string; pos: string; name: string; inj?: string; meta?: ComponentChildren; big?: ComponentChildren; small?: ComponentChildren; tone?: string; lead?: ComponentChildren; mine?: boolean; tag?: string; onClick?: () => void; end?: ComponentChildren; dim?: boolean; pressed?: boolean; expanded?: boolean }
/** One player or pick. The whole row is the button, and it opens the player unless told otherwise. */
export function Row({ id, pos, name, inj, meta, big, small, tone: t, lead, mine, tag, onClick, end, dim, pressed, expanded }: RowProps) {
  const act = onClick ?? (pos === 'PICK' || (!players.value[id] && !id.startsWith('00-')) ? undefined : () => { openPlayer.value = id; });
  const inside = <>
    {lead !== undefined && <span class={cx('lead', typeof lead === 'string' && 'slot')}>{lead}</span>}<Face id={id} pos={pos} name={name} />
    <span class="grow"><span class="who"><b>{name}</b><Hurt inj={inj} />{tag && <span class="tag">{tag}</span>}</span><small><Pos p={pos} />{meta}</small></span>
    {(big !== undefined || small !== undefined) && <span class="num"><b class={t}>{big}</b>{small && <small>{small}</small>}</span>}</>;
  return <div class={cx('prow', mine && 'mine', dim && 'dim', pressed && 'picked')}>{act ? <button class="prow-in" aria-pressed={pressed} aria-expanded={expanded} onClick={act}>{inside}</button> : <div class="prow-in">{inside}</div>}{end}</div>;
}
export function AssetRow({ id, ...rest }: { id: string } & Partial<RowProps>) {
  const a = asset(id);
  return a && <Row id={id} pos={a.pos} name={a.name} meta={a.sub} big={fmt(a.value)} {...rest} />;
}
/** Smoothly opens what belongs to the row above it. */
export const Fold = ({ open, children }: { open: boolean; children: ComponentChildren }) => <div class={cx('fold', open && 'open')} inert={!open}><div>{open && children}</div></div>;

/* ---------- controls ---------- */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, ComponentChildren, string?][]; onChange: (v: T) => void; label: string }) {
  const at = Math.max(0, options.findIndex(([v]) => v === value));
  return (
    <div class="seg" role="group" aria-label={label} style={{ '--n': options.length, '--at': at }}>
      <i aria-hidden="true" />{options.map(([v, text, aria]) => <button key={v} aria-pressed={v === value} aria-label={aria} onClick={() => onChange(v)}>{text}</button>)}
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
/** One position, or all of them. */
export const PosFilter = ({ value, options, onChange }: { value: string; options: string[]; onChange: (p: string) => void }) => (
  <div class="chips slide" role="group" aria-label="Position"><button class="chip" aria-pressed={!value} onClick={() => onChange('')}>All</button>{options.map((p) => <button key={p} class={`chip pos-${p}`} aria-pressed={value === p} onClick={() => onChange(value === p ? '' : p)}>{p === 'PICK' ? 'Picks' : p}</button>)}</div>
);
export const Search = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) => (
  <label class="search"><Icon n="search" /><input type="search" placeholder={placeholder} aria-label={placeholder} value={value} autocomplete="off" autocorrect="off" spellcheck={false} onInput={(e) => onChange(e.currentTarget.value)} />{value && <button aria-label="Clear search" onClick={(e) => { e.preventDefault(); onChange(''); }}><Icon n="close" size={18} /></button>}</label>
);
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
export const Switch = ({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ComponentChildren }) => <button class="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}><span class="grow">{children}</span><i aria-hidden="true" /></button>;
export const Figures = ({ items }: { items: [label: string, value: ComponentChildren, note?: ComponentChildren, tone?: string][] }) => (
  <dl class="figures">{items.map(([l, v, n, t]) => <div key={l}><dt>{l}</dt><dd class={t}>{v}</dd>{n && <small>{n}</small>}</div>)}</dl>
);

/* ---------- pop-ups ---------- */
let openSheets = 0;
interface SheetProps { title: ComponentChildren; onClose: () => void; children: ComponentChildren; fit?: boolean; head?: ComponentChildren; foot?: ComponentChildren | ((close: () => void) => ComponentChildren) }
/** Slides up from the bottom. Drag the top down, tap outside, or press the cross to close. `fit` makes it only as tall as its content. */
export function Sheet(props: SheetProps) {
  // Drawn at the end of the page, so it never picks up the styling of whatever opened it.
  const host = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => { const el = document.body.appendChild(document.createElement('div')); host.current = el; return () => { render(null, el); el.remove(); }; }, []);
  useLayoutEffect(() => { render(<SheetBox {...props} />, host.current!); });
  return null;
}
function SheetBox({ title, onClose, children, fit, head, foot }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null); const from = useRef<number | null>(null);
  useEffect(() => { ref.current?.showModal(); openSheets++; document.documentElement.classList.add('locked'); return () => { if (!--openSheets) document.documentElement.classList.remove('locked'); }; }, []);
  const close = () => { const d = ref.current; if (!d || d.classList.contains('closing')) return; d.style.transform = ''; d.classList.add('closing'); setTimeout(() => d.close(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200); };
  const move = (e: PointerEvent) => { if (from.current !== null && ref.current) ref.current.style.transform = `translateY(${Math.max(0, e.clientY - from.current)}px)`; };
  const drop = (e: PointerEvent) => { if (from.current === null) return; const far = e.clientY - from.current > 90; from.current = null; if (ref.current) { ref.current.classList.remove('dragging'); if (far) close(); else ref.current.style.transform = ''; } };
  return (
    <dialog ref={ref} class={cx('sheet', fit && 'fit')} onClose={(e) => { if (e.target === ref.current) onClose(); }} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); close(); } }} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div class="sheet-in">
        <header onPointerDown={(e) => { if ((e.target as Element).closest('button')) return; from.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); ref.current?.classList.add('dragging'); }} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
          <h2>{title}</h2><button class="round" aria-label="Close" onClick={close}><Icon n="close" /></button></header>
        {head && <div class="sheet-head">{head}</div>}
        <div class="sheet-body">{children}</div>
        {foot && <div class="sheet-foot">{typeof foot === 'function' ? foot(close) : foot}</div>}
      </div>
    </dialog>
  );
}

/** Which team to look at or trade with. */
export function TeamSheet({ l, title, value, teams = l.rosters, onPick, onClose }: { l: League; title: string; value?: number | null; teams?: Team[]; onPick: (id: number) => void; onClose: () => void }) {
  const grade = new Map(evaluate(l).r.map((r) => [r.team.id, r.grade]));
  return (
    <Sheet title={title} onClose={onClose} fit>
      <div class="list">{teams.map((t) => <button key={t.id} class="line" aria-pressed={t.id === value} onClick={() => { onPick(t.id); onClose(); }}><Badge name={t.name} avatar={t.avatar} /><span class="grow"><b>{t.name}{t.id === l.myTeam ? ' (you)' : ''}</b><small>{t.wins}-{t.losses}{t.ties ? `-${t.ties}` : ''}{t.owner && t.owner !== t.name ? ` · ${t.owner}` : ''}</small></span><span class="grade">{grade.get(t.id)}</span></button>)}</div>
    </Sheet>
  );
}
const aim = (h: number) => (h <= 0.2 ? 'Win now' : h < 0.45 ? 'Mostly now' : h <= 0.6 ? 'Balanced' : h < 0.8 ? 'Mostly future' : 'Long term');
/** Whether values lean on this season or the years after it. Remembered for each league. */
export function Horizon() {
  const [open, setOpen] = useState(false); const h = horizon.value;
  return (
    <><button class="pill" onClick={() => setOpen(true)} aria-label={`Values: ${aim(h)}. Change`}><Icon n="sliders" size={18} />{aim(h)}</button>
      {open && <Sheet fit title="What matters more to you?" onClose={() => setOpen(false)}>
        <p class="aim">{aim(h)}</p>
        <input class="range" type="range" min="0" max="1" step="0.05" value={h} aria-label="Balance between this season and long-term value" style={{ '--p': `${h * 100}%` }} onInput={(e) => setHorizon(Number(e.currentTarget.value))} />
        <div class="ends"><span>Points this season</span><span>Years of value</span></div>
        <p class="hint">This changes every value, grade and trade in {league.value.name}.</p></Sheet>}</>
  );
}
