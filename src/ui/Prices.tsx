import { signal } from '@preact/signals';
import { useMemo, useState } from 'preact/hooks';
import { loadHistory, type History } from '../lib/data';
import { genericPicks, league, values } from '../state';
import { AssetPicker } from './AssetPicker';
import { Card, fmt, Hero, More, Oops, Row, Segmented, Skeleton } from './bits';
import { Lines, type Line } from './charts';
import { Icon } from './icons';
import { useLoad } from './load';

const day = (x: number) => new Date(x).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
export const PriceChart = ({ lines }: { lines: Line[] }) => <Lines zero={false} label="Price" lines={lines} xText={day} tip={(x) => new Date(x).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} fy={fmt} />;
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
  const [weeks, setWeeks] = useState('52'); const [span, setSpan] = useState('4'); const [way, setWay] = useState<'up' | 'down'>('up'); const [who, setWho] = useState<'all' | 'mine'>('all'); const [adding, setAdding] = useState(false); const [chart, setChart] = useState<'players' | 'roster'>('players');
  const me = l.rosters.find((t) => t.id === l.myTeam);
  const moves = useMemo(() => (h ? v.list.filter((x) => who === 'all' || me?.players.includes(x.id)).flatMap((x) => { const c = change(h, x.id, sf, Number(span)); return c && Math.max(c.now, c.then) >= 500 ? [{ x, ...c, diff: c.now - c.then }] : []; }) : []), [h, v, span, who, me]);
  const shown = moves.filter((m) => (way === 'up' ? m.diff > 0 : m.diff < 0)).sort((a, b) => (way === 'up' ? b.diff - a.diff : a.diff - b.diff)).slice(0, 15);
  if (!h) return <><Hero title="Price trends" back="players" />{error ? <Oops>{error}</Oops> : <Card flush><Skeleton label="Loading prices" /></Card>}</>;
  const ids = picked.value ?? [...v.list].filter((x) => !me || me.players.includes(x.id)).sort((a, b) => b.dynasty - a.dynasty).slice(0, 3).map((x) => x.id);
  const name = (id: string) => v.byId.get(id)?.player.n ?? id;
  const lines = ids.map((id) => priceLine(h, id, name(id), sf, Number(weeks))).filter((x) => x.points.length > 1);
  const from = Math.max(0, h.weeks.length - Number(weeks));
  const team = me ? { key: 'team', label: 'Total price', points: h.weeks.map((w, i) => ({ x: Date.parse(w), i, y: me.players.reduce((t, id) => t + (h.players[id]?.[sf ? 1 : 0][i] ?? 0), 0) })).filter((p) => p.i >= from) } : null;
  const flip = (id: string) => { picked.value = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-5); };
  return (
    <>
      <Hero title="Price trends" back="players" sub={`${sf ? 'Superflex' : 'One-quarterback'} market prices`} info={<><p>Weekly prices since {new Date(h.weeks[0]).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}, from <a href="https://dynastyprocess.com" target="_blank" rel="noopener">DynastyProcess</a>. They’re before any adjustment for this league, so they can differ from values elsewhere in the app.</p>{team && <p><b>My roster</b> shows what the players you have now would have cost each week. Picks aren’t included.</p>}</>}>
        {team && <Segmented label="Chart" value={chart} onChange={setChart} options={[['players', 'Players'], ['roster', 'My roster']]} />}</Hero>
      <Card>
        {chart === 'roster' && team ? <PriceChart lines={[team]} /> : <><div class="chips">{ids.map((id) => <button key={id} class="chip" aria-label={`Remove ${name(id)}`} onClick={() => flip(id)}>{name(id)}<Icon n="close" size={14} /></button>)}<button class="chip on" onClick={() => setAdding(true)}><Icon n="plus" size={16} />Compare</button></div>
          {lines.length ? <PriceChart lines={lines} /> : <p class="hint">{ids.length ? 'No prices in this range.' : 'Add a player or pick to see how the price has moved.'}</p>}</>}
        <Segmented label="Range" value={weeks} onChange={setWeeks} options={RANGES} />
      </Card>
      <h2>Biggest moves</h2>
      <Segmented label="Direction" value={way} onChange={setWay} options={[['up', 'Rising'], ['down', 'Falling']]} />
      <div class="chips slide" role="group" aria-label="Over">{([['4', '1 month'], ['13', '3 months'], ['52', '1 year']] as const).map(([k, t]) => <button key={k} class="chip" aria-pressed={span === k} onClick={() => setSpan(k)}>{t}</button>)}{me && <button class="chip" aria-pressed={who === 'mine'} onClick={() => setWho(who === 'mine' ? 'all' : 'mine')}>My team only</button>}</div>
      <Card flush key={`${way}${span}${who}`}>
        <More items={shown} first={6}>{(m) => <Row key={m.x.id} id={m.x.id} pos={m.x.pos} name={m.x.player.n} inj={m.x.player.inj} meta={`${fmt(m.then)} to ${fmt(m.now)}`} big={`${m.diff > 0 ? '+' : '−'}${Math.abs((m.diff / m.then) * 100).toFixed(0)}%`} tone={m.diff > 0 ? 'good' : 'bad'} />}</More>
        {!shown.length && <p class="blank">No big moves here.</p>}
      </Card>
      {adding && <Compare ids={ids} h={h} flip={flip} onClose={() => setAdding(false)} />}
    </>
  );
}
function Compare({ ids, h, flip, onClose }: { ids: string[]; h: History; flip: (id: string) => void; onClose: () => void }) {
  const v = values.value; const k = v.superflex ? 1 : 0;
  const all = useMemo(() => [...v.list.filter((x) => h.players[x.id]).map((x) => ({ id: x.id, name: x.player.n, pos: x.pos, sub: x.player.t || 'Free agent', pick: false, value: h.players[x.id][k].at(-1)! })), ...pickIds(h).map((id) => ({ id, name: id, pos: 'PICK', sub: 'Draft pick', pick: true, value: h.picks[id][k].at(-1)! }))].sort((a, b) => b.value - a.value), [v, h]);
  return <AssetPicker title="Compare up to 5" items={all} on={(id) => ids.includes(id)} onFlip={flip} onClose={onClose} />;
}
