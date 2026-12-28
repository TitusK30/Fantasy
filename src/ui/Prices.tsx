import { signal } from '@preact/signals';
import { useMemo, useState } from 'preact/hooks';
import { loadHistory, type History } from '../lib/data';
import { genericPicks, league, values } from '../state';
import { cx, fmt, Name, Pos, Segmented, Sheet } from './bits';
import { Lines, type Line } from './charts';
import { useLoad } from './load';

const day = (x: number) => new Date(x).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
export const PriceChart = ({ lines }: { lines: Line[] }) => <Lines label="Price" lines={lines} xText={day} tip={(x) => new Date(x).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} fy={fmt} />;
const series = (h: History, id: string) => h.players[id] ?? h.picks[id];
/** One player's or pick's weekly market price. Weeks without a price are left out rather than drawn as zero. */
export function priceLine(h: History, id: string, label: string, sf: boolean, weeks = Infinity): Line {
  const from = Math.max(0, h.weeks.length - weeks);
  return { key: id, label, points: (series(h, id)?.[sf ? 1 : 0] ?? []).map((y, i) => ({ x: Date.parse(h.weeks[i]), y, i })).filter((p) => p.i >= from && p.y > 0) };
}
/** Price change over a number of weeks, or null if the player was not priced at both ends. */
export function change(h: History, id: string, sf: boolean, weeks: number): { now: number; then: number } | null {
  const s = series(h, id)?.[sf ? 1 : 0]; const now = s?.at(-1); const then = s?.at(-1 - Math.min(weeks, s.length - 1));
  return now && then ? { now, then } : null;
}
export const RANGES: [string, string][] = [['13', '3 months'], ['52', '1 year'], ['999', 'All']];
const picked = signal<string[] | null>(null);
const pickIds = (h: History) => { const years = new Set(genericPicks().map((p) => String(p.season))); return Object.keys(h.picks).filter((k) => years.has(k.slice(0, 4)) && h.picks[k][0].at(-1)); };

export function PricesPage() {
  const l = league.value; const v = values.value; const sf = v.superflex;
  const { data: h, error } = useLoad(loadHistory, 'history');
  const [weeks, setWeeks] = useState('52'); const [span, setSpan] = useState('4'); const [way, setWay] = useState<'up' | 'down'>('up'); const [who, setWho] = useState<'all' | 'mine'>('all'); const [adding, setAdding] = useState(false);
  const me = l.rosters.find((t) => t.id === l.myTeam);
  const moves = useMemo(() => (h ? v.list.filter((x) => who === 'all' || me?.players.includes(x.id)).flatMap((x) => { const c = change(h, x.id, sf, Number(span)); return c && Math.max(c.now, c.then) >= 500 ? [{ x, ...c, diff: c.now - c.then }] : []; }) : []), [h, v, span, who, me]);
  const shown = moves.filter((m) => (way === 'up' ? m.diff > 0 : m.diff < 0)).sort((a, b) => (way === 'up' ? b.diff - a.diff : a.diff - b.diff)).slice(0, 15);
  if (!h) return <><h1>Value history</h1><section class="card"><p role="status">{error || 'Loading prices…'}</p></section></>;
  const ids = picked.value ?? [...v.list].filter((x) => !me || me.players.includes(x.id)).sort((a, b) => b.dynasty - a.dynasty).slice(0, 3).map((x) => x.id);
  const name = (id: string) => v.byId.get(id)?.player.n ?? id;
  const lines = ids.map((id) => priceLine(h, id, name(id), sf, Number(weeks))).filter((x) => x.points.length > 1);
  const from = Math.max(0, h.weeks.length - Number(weeks));
  const team = me ? { key: 'team', label: 'Total price', points: h.weeks.map((w, i) => ({ x: Date.parse(w), i, y: me.players.reduce((t, id) => t + (h.players[id]?.[sf ? 1 : 0][i] ?? 0), 0) })).filter((p) => p.i >= from) } : null;
  const flip = (id: string) => { picked.value = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-5); };
  return (
    <>
      <h1>Value history</h1>
      <p class="sub">{sf ? 'Superflex' : 'One-quarterback'} market prices, week by week since {new Date(h.weeks[0]).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</p>
      <Segmented label="Range" value={weeks} onChange={setWeeks} options={RANGES} />
      <section class="card">
        <div class="chips">{ids.map((id) => <button key={id} class="chip on" aria-label={`Remove ${name(id)}`} onClick={() => flip(id)}>{name(id)} ×</button>)}<button class="chip" onClick={() => setAdding(true)}>+ Compare</button></div>
        {lines.length ? <PriceChart lines={lines} /> : <p>{ids.length ? 'No prices in this range.' : 'Add a player or pick to see how the price has moved.'}</p>}
      </section>
      {team && <section class="card"><h2>Your roster’s price</h2><PriceChart lines={[team]} /><p class="note">What the players you have now would have cost each week. Picks aren’t included.</p></section>}
      <section class="card"><h2>Biggest moves</h2>
        <Segmented label="Direction" value={way} onChange={setWay} options={[['up', 'Rising'], ['down', 'Falling']]} />
        <Segmented label="Over" value={span} onChange={setSpan} options={[['4', '1 month'], ['13', '3 months'], ['52', '1 year']]} />
        {me && <Segmented label="Whose" value={who} onChange={setWho} options={[['all', 'Everyone'], ['mine', 'My team']]} />}
        <div>{shown.map((m) => <div key={m.x.id} class="asset"><Pos p={m.x.pos} /><span class="grow"><Name id={m.x.id}>{m.x.player.n}</Name><small>{fmt(m.then)} to {fmt(m.now)}</small></span><span class="gain"><b class={cx(m.diff > 0 ? 'good' : 'bad')}>{m.diff > 0 ? '+' : '−'}{fmt(Math.abs(m.diff))}</b><small>{m.diff > 0 ? '+' : '−'}{Math.abs((m.diff / m.then) * 100).toFixed(0)}%</small></span></div>)}</div>
        {!shown.length && <p>No big moves here.</p>}
      </section>
      <p class="note">Prices are <a href="https://dynastyprocess.com" target="_blank" rel="noopener">DynastyProcess</a> dynasty values before any adjustment for this league, so they can differ from the values elsewhere in the app.</p>
      {adding && <Compare ids={ids} h={h} flip={flip} onClose={() => setAdding(false)} />}
    </>
  );
}
function Compare({ ids, h, flip, onClose }: { ids: string[]; h: History; flip: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(''); const v = values.value; const k = v.superflex ? 1 : 0;
  const all = useMemo(() => [...v.list.filter((x) => h.players[x.id]).map((x) => ({ id: x.id, name: x.player.n, pos: x.pos, price: h.players[x.id][k].at(-1)! })), ...pickIds(h).map((id) => ({ id, name: id, pos: 'PICK', price: h.picks[id][k].at(-1)! }))].sort((a, b) => b.price - a.price), [v, h]);
  return (
    <Sheet title="Compare up to 5" onClose={onClose}>
      <input class="search" type="search" placeholder="Search players or picks" aria-label="Search players or picks" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      {all.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 50).map((x) => <button key={x.id} class="asset pickable" aria-pressed={ids.includes(x.id)} onClick={() => flip(x.id)}><Pos p={x.pos} /><span class="grow"><b>{x.name}</b></span><b class="val">{x.price ? fmt(x.price) : '–'}</b><span class="check" aria-hidden="true">{ids.includes(x.id) ? '✓' : '+'}</span></button>)}
    </Sheet>
  );
}
