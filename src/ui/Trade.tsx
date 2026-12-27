import { useMemo, useState } from 'preact/hooks';
import { impact, judge, tradeIdeas, type Idea } from '../lib/analysis';
import { meta } from '../lib/data';
import type { Team } from '../lib/league';
import { asset, clearTrade, genericPicks, horizon, iGet, iGive, league, partnerId, setHorizon, values, type AssetView } from '../state';
import { cx, fmt, Name, one, Pick, Pos, Sheet, signed } from './bits';

export function TradePage() {
  const l = league.value;
  const [adding, setAdding] = useState<'get' | 'give' | null>(null);
  const me = l.rosters.find((t) => t.id === l.myTeam);
  const partner = l.rosters.find((t) => t.id === partnerId.value);
  const gets = iGet.value.map(asset).filter((x) => !!x); const gives = iGive.value.map(asset).filter((x) => !!x);
  const v = judge(gets.map((x) => x.value), gives.map((x) => x.value));
  const both = gets.length > 0 && gives.length > 0;
  const light = v.winner === 'a' ? 'give' : 'get';
  return (
    <>
      <div class="row between"><h1>Trade calculator</h1>{(gets.length > 0 || gives.length > 0) && <button class="btn quiet" onClick={clearTrade}>Clear</button>}</div>
      <Horizon />
      {me && <Pick label="Trade with" value={partnerId.value ?? ''} onChange={(x) => { partnerId.value = x ? Number(x) : null; iGet.value = []; }} options={[['', 'Pick a team'], ...l.rosters.filter((t) => t.id !== me.id).map((t) => [t.id, t.name] as [number, string])]} />}
      <section class="sides">
        <Side title="You get" list={gets} total={v.a} onAdd={() => setAdding('get')} onRemove={(id) => { iGet.value = iGet.value.filter((x) => x !== id); }} disabled={!!me && !partner} />
        <Side title="You give" list={gives} total={v.b} onAdd={() => setAdding('give')} onRemove={(id) => { iGive.value = iGive.value.filter((x) => x !== id); }} />
      </section>
      {both && (
        <section class={cx('card verdict', v.winner === 'a' && 'win', v.winner === 'b' && 'lose')} aria-live="polite">
          <p class="big">{v.winner === null ? 'Fair trade' : `${v.label} to ${v.winner === 'a' ? 'you' : (partner?.name ?? 'them')}`}</p>
          <div class="beam" aria-hidden="true"><i style={{ width: `${v.share * 100}%` }} /></div>
          <div class="row between"><span>You get {fmt(v.a)}</span><span>You give {fmt(v.b)}</span></div>
          {v.winner && <Even need={v.needed} side={light} partner={partner} me={me} />}
          <p class="note">Totals count a package for less than its parts, because one star fills a single lineup spot.</p>
        </section>)}
      {both && me && partner && <Lineups me={me} partner={partner} />}
      {me && l.rosters.length > 1 && <Ideas me={me} />}
      {values.value.superflex && meta.value?.dealer && <Credit />}
      {adding && <Adder side={adding} team={me ? (adding === 'get' ? partner : me) : undefined} onClose={() => setAdding(null)} />}
    </>
  );
}
export const Credit = () => <p class="note">Superflex values include <a href="https://www.dynastydealer.com" target="_blank" rel="noopener">Values by Dynasty Dealer</a>.</p>;

export function Horizon() {
  const h = horizon.value;
  return (
    <label class="horizon"><span>Win now</span><input type="range" min="0" max="1" step="0.05" value={h} aria-label="Balance between this season and long-term value" onInput={(e) => setHorizon(Number(e.currentTarget.value))} /><span>Long term</span></label>
  );
}

function Side({ title, list, total, onAdd, onRemove, disabled }: { title: string; list: AssetView[]; total: number; onAdd: () => void; onRemove: (id: string) => void; disabled?: boolean }) {
  return (
    <div class="card side">
      <div class="row between"><h2>{title}</h2>{list.length > 0 && <b>{fmt(total)}</b>}</div>
      {list.map((a) => (
        <div key={a.id} class="asset"><Pos p={a.pos} /><span class="grow">{a.pick ? <b>{a.name}</b> : <Name id={a.id}>{a.name}</Name>}<small>{a.sub}</small></span><b class="val">{fmt(a.value)}</b><button class="x" aria-label={`Remove ${a.name}`} onClick={() => onRemove(a.id)}>×</button></div>))}
      <button class="btn add" onClick={onAdd} disabled={disabled}>{disabled ? 'Pick a team first' : 'Add player or pick'}</button>
    </div>
  );
}

function assetsOf(team?: Team): AssetView[] {
  const ids = team ? [...team.players, ...team.picks.map((p) => p.id)] : [...values.value.list.filter((x) => x.value > 0).map((x) => x.id), ...genericPicks().map((p) => p.id)];
  return ids.map(asset).filter((x) => !!x).sort((a, b) => b.value - a.value);
}

/** Pieces that would close the gap, from the side that is short. */
function Even({ need, side, partner, me }: { need: number; side: 'get' | 'give'; partner?: Team; me?: Team }) {
  const target = side === 'get' ? iGet : iGive;
  const taken = new Set([...iGet.value, ...iGive.value]);
  const options = assetsOf(me ? (side === 'get' ? partner : me) : undefined).filter((a) => !taken.has(a.id)).sort((a, b) => Math.abs(a.value - need) - Math.abs(b.value - need)).slice(0, 3);
  return (
    <div class="even"><p>{side === 'get' ? 'Ask for' : 'Adding'} about <b>{fmt(need)}</b> more {side === 'get' ? 'to even it out' : 'would even it out'}:</p>
      <div class="chips">{options.map((o) => <button key={o.id} class="chip" onClick={() => { target.value = [...target.value, o.id]; }}>+ {o.name} ({fmt(o.value)})</button>)}</div></div>
  );
}

function Lineups({ me, partner }: { me: Team; partner: Team }) {
  const l = league.value; const v = values.value;
  const real = (ids: string[]) => ids.filter((x) => !x.startsWith('pick:'));
  const get = real(iGet.value); const give = real(iGive.value);
  const mine = impact(me, give, get, l, v); const theirs = impact(partner, get, give, l, v);
  const before = new Map(mine.before.map((x) => [x.id, x]));
  const changed = mine.after.filter((x) => !before.has(x.id));
  const dropped = mine.before.filter((x) => !mine.after.some((y) => y.id === x.id));
  return (
    <section class="card">
      <h2>Starting lineups</h2>
      <div class="deltas">
        <div><span>You</span><b class={cx('big', mine.delta > 0.05 && 'good', mine.delta < -0.05 && 'bad')}>{signed(mine.delta)}</b><small>points a game</small></div>
        <div><span>{partner.name}</span><b class={cx('big', theirs.delta > 0.05 && 'good', theirs.delta < -0.05 && 'bad')}>{signed(theirs.delta)}</b><small>points a game</small></div>
      </div>
      {changed.length > 0 && <p>Into your lineup: {changed.map((x) => `${v.byId.get(x.id)!.player.n} (${one(x.pts)})`).join(', ')}</p>}
      {dropped.length > 0 && <p>Out of your lineup: {dropped.map((x) => `${v.byId.get(x.id)!.player.n} (${one(x.pts)})`).join(', ')}</p>}
      {mine.roster > mine.limit && <p class="warn">You’d have {mine.roster} players for {mine.limit} spots, so you’d drop {mine.roster - mine.limit}.</p>}
    </section>
  );
}

export function Ideas({ me }: { me: Team }) {
  const l = league.value; const v = values.value;
  const [open, setOpen] = useState(false);
  const ideas = useMemo(() => (open ? tradeIdeas(me, l, v) : []), [open, me, l, v]);
  const names = (ids: string[]) => ids.map((id) => v.byId.get(id)!.player.n).join(' + ');
  const use = (i: Idea) => { partnerId.value = i.partner.id; iGet.value = i.get; iGive.value = i.give; scrollTo({ top: 0, behavior: 'smooth' }); };
  return (
    <section class="card">
      <h2>Trade ideas</h2>
      {!open ? <><p>Find fair trades that improve both starting lineups.</p><button class="btn" onClick={() => setOpen(true)}>Find trades</button></>
        : ideas.length ? ideas.map((i, k) => (
          <button key={k} class="idea" onClick={() => use(i)}><span class="grow"><small>{i.partner.name}</small><span>Get <b>{names(i.get)}</b></span><span>Give <b>{names(i.give)}</b></span></span><span class="gain"><b class="good">{signed(i.mine)}</b><small>pts/g</small></span></button>))
          : <p>No fair trade helps both lineups right now. Try moving the slider, or check back after the next games.</p>}
    </section>
  );
}

function Adder({ side, team, onClose }: { side: 'get' | 'give'; team?: Team; onClose: () => void }) {
  const [q, setQ] = useState('');
  const target = side === 'get' ? iGet : iGive;
  const other = side === 'get' ? iGive : iGet;
  const all = useMemo(() => assetsOf(team), [team, side]);
  const list = all.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()) && !other.value.includes(a.id)).slice(0, 60);
  const flip = (id: string) => { target.value = target.value.includes(id) ? target.value.filter((x) => x !== id) : [...target.value, id]; };
  return (
    <Sheet title={side === 'get' ? `You get${team ? ` from ${team.name}` : ''}` : 'You give'} onClose={onClose}>
      <input class="search" type="search" placeholder="Search players or picks" aria-label="Search players or picks" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      {list.map((a) => (
        <button key={a.id} class="asset pickable" aria-pressed={target.value.includes(a.id)} onClick={() => flip(a.id)}><Pos p={a.pos} /><span class="grow"><b>{a.name}</b><small>{a.sub}</small></span><b class="val">{fmt(a.value)}</b><span class="check" aria-hidden="true">{target.value.includes(a.id) ? '✓' : '+'}</span></button>))}
      {!list.length && <p>No match for “{q}”.</p>}
    </Sheet>
  );
}
