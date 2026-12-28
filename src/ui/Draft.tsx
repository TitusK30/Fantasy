import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadProspects, meta, picks as prices } from '../lib/data';
import { auctionPrices, cpuPick, gradeDraft, maxPicks, openSpots, pickLabel, pickPricer, playerPool, rng, rookiePool, slotAt, suggest, type Ctx, type Entry, type Kind, type Order } from '../lib/draft';
import type { League } from '../lib/league';
import { SLOT_NAMES } from '../lib/lineup';
import { draftId, draftLeague, draftState, leagueDrafts, type Draft, type DraftPick } from '../lib/sleeper';
import type { LeagueValues } from '../lib/values';
import { evaluate, league, reports, user, values } from '../state';
import { Card, cx, fmt, Hero, Info, join, More, one, Oops, Pick, PosFilter, Row, Search, Segmented, Sheet, Skeleton, Switch } from './bits';
import { Icon } from './icons';
import { useLoad } from './load';

const when = (t: number) => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const entryOf = (v: LeagueValues, id: string, p?: DraftPick): Entry => {
  const x = v.byId.get(id); const m = p?.metadata;
  return x ? { id, name: x.player.n, pos: x.pos, eligible: x.eligible, value: x.value, pts: x.form.proj, team: x.player.t } : { id, name: [m?.first_name, m?.last_name].filter(Boolean).join(' ') || 'Unknown player', pos: m?.position ?? '', eligible: [m?.position ?? ''], value: 0, pts: 0, team: m?.team };
};
const rookieYear = () => meta.value!.season + 1;

/* ---------- the board both kinds of draft share ---------- */
interface BoardProps {
  order: Order; made: (Entry | undefined)[]; owner: (i: number) => number; me: number | null; name: (key: number) => string; pool: Entry[]; ctx: Omit<Ctx, 'round' | 'rounds'>; base: Entry[];
  onPick?: (id: string) => void; status?: ComponentChildren; hero: { title: string; right?: ComponentChildren; info?: ComponentChildren; sub?: ComponentChildren }; auction?: { money: number; buys: number };
}
export function Board({ order, made, owner, me, name, pool, ctx, base, onPick, status, hero, auction }: BoardProps) {
  const [tab, setTab] = useState<'left' | 'team' | 'picks'>('left'); const [pos, setPos] = useState(''); const [q, setQ] = useState('');
  const total = maxPicks(order); let now = 0; while (now < total && made[now]) now++;
  const done = now >= total; const mine: number[] = []; for (let i = now; i < total; i++) if (!made[i] && owner(i) === me) mine.push(i);
  const next = mine[0]; const after = mine[1]; const round = Math.floor((next ?? now) / order.teams) + 1;
  const myPicks = made.flatMap((e, i) => (e && owner(i) === me ? [e] : [])); const roster = [...base, ...myPicks];
  let wait = 0; for (let i = now; i < (next ?? now); i++) if (!made[i]) wait++;
  const gap = next === undefined ? 0 : (after ?? total) - next - 1;
  // When it is not my turn yet, leave out most of the players other teams will take first.
  const likely = useMemo(() => (wait ? [...pool].sort((a, b) => b.value - a.value).slice(Math.floor(wait * 0.7)) : pool), [pool, wait]);
  const tips = useMemo(() => (me === null || next === undefined || auction ? [] : suggest(likely, roster, { ...ctx, round, rounds: order.rounds }, gap, mine.length)), [likely, me, next, gap, ctx.kind]);
  const cost = auction ? auctionPrices(pool, auction.money, auction.buys) : null;
  const positions = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'].filter((p) => pool.some((e) => e.pos === p)); const best = [...pool].sort((a, b) => b.value - a.value || b.pts - a.pts);
  const about = (e: Entry) => join(e.team, e.pts > 0 && `${one(e.pts)} pts`, e.note);
  const row = (e: Entry, big: ComponentChildren, meta: string, end?: ComponentChildren, small?: string) => <Row key={e.id} id={e.id} pos={e.pos} name={e.name} meta={meta} big={big} small={small} end={end} />;
  const draft = (id: string, first = false) => <button class={cx('btn small', first && 'primary')} onClick={() => onPick!(id)}>Draft</button>;
  const mineNow = next === now && !done; const spots = ctx.kind !== 'rookie' ? openSpots(roster, ctx.slots) : [];
  return (
    <>
      <Hero {...hero} back="players">
        {!done && !auction && <div class={cx('clock', mineNow && 'now')} aria-live="polite">
          <b>{me === null ? `Pick ${pickLabel(now, order.teams)}` : mineNow ? 'You’re on the clock' : next === undefined ? 'You have no picks left' : `${wait} ${wait === 1 ? 'pick' : 'picks'} until yours`}</b>
          <span>{mineNow ? `Pick ${pickLabel(now, order.teams)}` : `${name(owner(now))} at ${pickLabel(now, order.teams)}`}{next !== undefined && next !== now ? `, you at ${pickLabel(next, order.teams)}` : ''}</span></div>}
      </Hero>
      {status}
      {tips.length > 0 && <Card flush title={mineNow ? 'Best picks now' : 'Hope for one of these'}>
        {tips.map((t, i) => <div key={t.entry.id}>{row(t.entry, onPick && mineNow ? undefined : fmt(t.entry.value), about(t.entry), onPick && mineNow ? draft(t.entry.id, i === 0) : undefined)}{t.reasons.length > 0 && <p class="why">{t.reasons[0]}</p>}</div>)}</Card>}
      <Segmented label="Show" value={tab} onChange={setTab} options={[['left', 'Available'], ['team', 'My team'], ['picks', 'Picks']]} />
      {tab === 'left' && <><Search value={q} onChange={setQ} placeholder="Search available players" /><PosFilter value={pos} options={positions} onChange={setPos} />
        <Card flush key={pos}><More items={best.filter((e) => (!pos || e.eligible.includes(pos)) && e.name.toLowerCase().includes(q.trim().toLowerCase()))} first={15}>{(e) => row(e, onPick && mineNow ? undefined : cost ? `$${cost.get(e.id) ?? 1}` : fmt(e.value), about(e), onPick && mineNow ? draft(e.id) : undefined)}</More></Card></>}
      {tab === 'team' && (me === null ? <Card><p class="hint">Choose your spot to see your team.</p></Card> : <Card flush>{myPicks.map((e) => row(e, fmt(e.value), about(e)))}{!myPicks.length && <p class="blank">No picks yet.</p>}{spots.length > 0 && <p class="blank">Still to fill: {spots.map((s) => SLOT_NAMES[s] ?? s).join(', ')}</p>}</Card>)}
      {tab === 'picks' && <Card flush><More items={made.map((e, i) => [e, i] as const).filter((x) => x[0]).reverse()} first={20}>{([e, i]) => row(e!, auction ? '' : pickLabel(i, order.teams), name(owner(i)))}</More>{!made.some(Boolean) && <p class="blank">No picks yet.</p>}</Card>}
    </>
  );
}
const Results = ({ keys, rosters, slots, kind, me, name }: { keys: number[]; rosters: Entry[][]; slots: string[]; kind: Kind; me: number | null; name: (k: number) => string }) => (
  <Card flush title="How it went" end={<Info title="How it went"><p>{kind === 'rookie' ? 'The number is the total value each team drafted, by today’s values.' : 'Teams are ranked by the points their best lineup would average each game. Total value uses today’s values.'}</p></Info>}>
    <More items={gradeDraft(rosters, slots, kind).sort((a, b) => a.rank - b.rank)} first={5}>{(g) => <div key={g.slot} class={cx('line', keys[g.slot] === me && 'mine')}><span class="lead">{g.rank}</span><span class="grow"><b>{name(keys[g.slot])}</b>{kind !== 'rookie' && <small>{fmt(g.value)} total value</small>}</span><span class="num"><b>{kind === 'rookie' ? fmt(g.value) : one(g.points)}</b>{kind !== 'rookie' && <small>pts a game</small>}</span></div>}</More></Card>);

/* ---------- a live Sleeper draft ---------- */
const linked = signal<string | null>(null);
const LIVE = 5000;
export function DraftRoom() {
  const l = league.value; const [text, setText] = useState(''); const [bad, setBad] = useState(''); const [spot, setSpot] = useState(''); const [choosing, setChoosing] = useState(false);
  const found = useLoad(l.rosters.length ? () => leagueDrafts(l.id) : null, `drafts-${l.id}`);
  const list = [...(found.data ?? [])].sort((a, b) => Number(a.status === 'complete') - Number(b.status === 'complete') || Number(b.season) - Number(a.season));
  const id = linked.value ?? list[0]?.draft_id ?? null;
  const [state, setState] = useState<{ id: string; draft: Draft; picks: DraftPick[]; traded: Awaited<ReturnType<typeof draftState>>['traded'] } | null>(null); const [error, setError] = useState('');
  useEffect(() => {
    if (!id) return;
    let alive = true; let timer = 0;
    const pull = async () => {
      let wait = 30000;
      try {
        if (!document.hidden) { const s = await draftState(id); if (!alive) return; setState({ id, ...s }); setError(''); if (s.draft.status === 'drafting') wait = LIVE; if (s.draft.status === 'complete') return; }
      } catch (e) { if (!alive) return; setError((e as Error).message); wait = 15000; }
      if (alive) timer = window.setTimeout(pull, wait);
    };
    const back = () => { if (!document.hidden) { clearTimeout(timer); void pull(); } };
    void pull(); document.addEventListener('visibilitychange', back);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [id]);
  const follow = () => { const d = draftId(text); setBad(d ? '' : 'That doesn’t look like a Sleeper draft link.'); if (d) { linked.value = d; setText(''); setSpot(''); setChoosing(false); } };
  const s = state?.id === id ? state : null;
  const label = (d: Draft) => `${d.season} ${d.settings.player_type === 1 ? 'rookie draft' : 'draft'}`; const lone = !id && !error && !found.error;
  const change = <button class="pill" onClick={() => setChoosing(true)}>Change<Icon n="down" size={16} /></button>;
  const paste = <form class="row" onSubmit={(e) => { e.preventDefault(); follow(); }}><input class="grow" value={text} placeholder="Paste a Sleeper draft link" aria-label="Sleeper draft link" onInput={(e) => setText(e.currentTarget.value)} /><button class="btn primary" disabled={!text.trim()}>Follow</button></form>;
  return (
    <>
      {!s && <Hero title="Draft room" back="players" sub="Follow a Sleeper draft as it happens" right={id ? change : undefined} />}
      {(error || found.error) && <Oops>{error || found.error}</Oops>}
      {lone && (found.data || !l.rosters.length ? <Card title="Follow a draft"><p class="hint">This league has no draft on Sleeper yet. Any Sleeper draft link works, including mock drafts.</p>{paste}{bad && <p class="bad" role="alert">{bad}</p>}</Card> : <Card flush><Skeleton label="Looking for drafts" /></Card>)}
      {id && !s && !error && <Card flush><Skeleton label="Loading the draft" /></Card>}
      {s && <Live key={s.id} l={l} s={s} spot={spot} setSpot={setSpot} right={change} title={list.some((d) => d.draft_id === id) ? label(s.draft) : 'Your link'} />}
      {choosing && <Sheet fit title="Which draft?" onClose={() => setChoosing(false)}>
        {list.length > 0 && <div class="list">{list.map((d) => <button key={d.draft_id} class="line" aria-pressed={d.draft_id === id} onClick={() => { linked.value = d.draft_id; setSpot(''); setChoosing(false); }}><span class="grow"><b>{label(d)}</b><small>{d.status === 'complete' ? 'Finished' : d.status === 'drafting' ? 'Live now' : d.start_time ? when(d.start_time) : 'Not scheduled'}</small></span>{d.draft_id === id && <Icon n="check" />}</button>)}</div>}
        {paste}{bad && <p class="bad" role="alert">{bad}</p>}</Sheet>}
    </>
  );
}
function Live({ l: active, s, spot, setSpot, right, title }: { right: ComponentChildren; title: string; l: League; s: { draft: Draft; picks: DraftPick[]; traded: { season: string; round: number; roster_id: number; owner_id: number }[] }; spot: string; setSpot: (x: string) => void }) {
  const d = s.draft; const own = d.league_id === active.id;
  const l = useMemo(() => (own ? active : draftLeague(d)), [own, active, d.draft_id]);
  const { v, r } = evaluate(l); const teams = d.settings.teams || l.teams; const rounds = d.settings.rounds || l.draftRounds;
  const order: Order = { teams, rounds, type: d.type === 'linear' ? 'linear' : 'snake', reversal: d.settings.reversal_round ?? 0 };
  const map = own ? d.slot_to_roster_id : null; const auction = d.type === 'auction';
  const rookies = d.settings.player_type === 1; const kind: Kind = rookies || (l.type === 'dynasty' && rounds <= 8 && l.rosters.some((t) => t.players.length > 8)) ? 'rookie' : l.type === 'dynasty' ? 'startup' : 'redraft';
  const pros = useLoad(rookies && Number(d.season) >= rookieYear() ? loadProspects : null, 'prospects').data;
  // Teams are known by roster when the draft belongs to a league, and by draft spot otherwise.
  const keyOf = (slot: number) => map?.[slot + 1] ?? -(slot + 1);
  const swaps = new Map(s.traded.filter((t) => t.season === d.season).map((t) => [`${t.round}:${t.roster_id}`, t.owner_id]));
  const ownerAt = (i: number) => { const p = byNo.get(i); if (auction && p) return p.roster_id ?? keyOf(p.draft_slot - 1); const k = keyOf(slotAt(i, order)); return swaps.get(`${Math.floor(i / teams) + 1}:${k}`) ?? k; };
  const byNo = new Map(s.picks.map((p) => [p.pick_no - 1, p]));
  const made = Array.from({ length: Math.max(0, ...s.picks.map((p) => p.pick_no)) }, (_, i) => { const p = byNo.get(i); return p ? entryOf(v, p.player_id, p) : undefined; });
  const slotMine = d.draft_order?.[user.value?.user_id ?? ''];
  const me = own && map && l.myTeam && Object.values(map).includes(l.myTeam) ? l.myTeam : spot ? keyOf(Number(spot) - 1) : slotMine ? keyOf(slotMine - 1) : null;
  const name = (k: number) => (k === me ? 'You' : k > 0 ? l.rosters.find((t) => t.id === k)?.name ?? `Team ${k}` : `Spot ${-k}`);
  const pool = useMemo(() => {
    const gone = new Set(s.picks.map((p) => p.player_id)); if (kind === 'rookie') for (const t of l.rosters) for (const p of t.players) gone.add(p);
    const all = rookies ? rookiePool(l, v, Number(d.season), pros?.players ?? [], pickPricer(prices.value, v.superflex)) : playerPool(v, new Set());
    return all.filter((e) => !gone.has(e.id));
  }, [s.picks.length, l, v, kind, pros]);
  const team = kind === 'rookie' ? l.rosters.find((t) => t.id === me) : undefined;
  const base = (team?.players ?? []).filter((id) => !s.picks.some((p) => p.player_id === id)).map((id) => entryOf(v, id));
  const need = Object.fromEntries((r.find((x) => x.team.id === me)?.positions ?? []).map((p) => [p.pos, -p.z]));
  const keys = Array.from({ length: teams }, (_, i) => keyOf(i));
  const spent = s.picks.reduce((t, p) => t + Number(p.metadata?.amount ?? 0), 0);
  const finished = d.status === 'complete';
  const info = <><p>{own ? `Values are for ${l.name}.` : 'Values use the slots and scoring set on this draft.'} Sleeper is checked every few seconds while the draft is live.</p>{auction && <p>Dollar figures split the money still in the room by each player’s value.</p>}{rookies && pool[0]?.prospect && <p>This rookie class has no market prices yet, so names are ranked from college production.</p>}</>;
  const status = finished ? <Results keys={keys} rosters={keys.map((k) => made.filter((e, i): e is Entry => !!e && ownerAt(i) === k))} slots={l.slots} kind={kind} me={me} name={name} /> : <>
    {d.status === 'pre_draft' && !(d.draft_order || map) && <p class="warn">The order isn’t set yet, so picks assume the listed spots.</p>}
    {(!own || me === null) && <Card><Pick label="Your draft spot" value={spot || String(slotMine ?? '')} onChange={setSpot} options={[['', 'Choose'], ...keys.map((_, i) => [String(i + 1), `Spot ${i + 1}`] as [string, string])]} /></Card>}</>;
  return <Board hero={{ title: 'Draft room', right, info, sub: `${title}, ${finished ? 'finished' : d.status === 'paused' ? 'paused' : d.status === 'pre_draft' ? (d.start_time ? when(d.start_time) : 'not scheduled yet') : 'live now'}` }} status={status} order={finished ? { ...order, rounds: Math.min(rounds, Math.ceil(made.length / teams) || rounds) } : order} made={made} owner={ownerAt} me={me} name={name} pool={pool} ctx={{ slots: l.slots, kind, need }} base={base}
    auction={auction && !finished ? { money: Math.max(0, teams * (d.settings.budget || 200) - spent), buys: maxPicks(order) - s.picks.length } : undefined} />;
}

/* ---------- mock drafts ---------- */
interface Mock { league: string; kind: Kind; order: Order; me: number; seed: number; picks: string[] }
const KEY = 'mock';
const saved = signal<Mock | null>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Mock | null; } catch { return null; } })());
const keep = (m: Mock | null) => { saved.value = m; try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage full */ } };

export function MockPage() {
  const l = league.value; const pros = useLoad(loadProspects, 'prospects'); const m = saved.value;
  if (m && m.league === l.id) return m.kind === 'rookie' && !pros.data && !pros.error ? <><Hero title="Mock draft" back="players" /><Card flush><Skeleton label="Loading the rookie class" /></Card></> : <Mocking key={m.seed} l={l} m={m} prospects={pros.data?.players ?? []} />;
  return <Setup l={l} />;
}
function Setup({ l }: { l: League }) {
  const kinds: [Kind, string][] = l.type === 'dynasty' ? [['rookie', 'Rookies'], ['startup', 'Startup']] : [['redraft', 'Full draft']];
  const [kind, setKind] = useState<Kind>(kinds[0][0]); const full = l.slots.filter((s) => s !== 'IR' && s !== 'TAXI').length;
  const real = kind === 'rookie' && !!l.myTeam && l.rosters.some((t) => t.picks.length > 0);
  const [spot, setSpot] = useState('0'); const [rounds, setRounds] = useState(''); const [type, setType] = useState(''); const [third, setThird] = useState(false);
  const theRounds = Number(rounds) || (kind === 'rookie' ? l.draftRounds : full); const theType = (type || (kind === 'rookie' ? 'linear' : 'snake')) as Order['type'];
  const start = () => keep({ league: l.id, kind, order: { teams: l.teams, rounds: theRounds, type: theType, reversal: third && theType === 'snake' ? 3 : 0 }, me: real ? l.myTeam! : Number(spot) || 1 + Math.floor(Math.random() * l.teams), seed: Math.floor(Math.random() * 1e9), picks: [] });
  return (
    <>
      <Hero title="Mock draft" back="players" sub={`You against ${l.teams - 1} computer teams`} info={<><p>Uses {l.name}’s lineup, scoring and today’s values{l.type === 'dynasty' ? '' : ', so it reflects this season so far'}.</p><p>{kind === 'rookie' ? 'The other teams pick by value, what their roster needs and a little chance.' : 'Everyone starts with an empty roster. The other teams pick by value, need and a little chance.'}{l.type === 'keeper' ? ' Keepers aren’t taken out first.' : ''}</p>{real && <p>Uses the real {Math.min(...l.rosters.flatMap((t) => t.picks.map((p) => p.season)))} pick owners, in order of current record. You draft for your own team.</p>}</>}>
        {kinds.length > 1 && <Segmented label="Kind" value={kind} onChange={(k) => { setKind(k); setRounds(''); setType(''); }} options={kinds} />}</Hero>
      <Card>
        <div class="grid">
          {!real && <Pick label="Your spot" value={spot} onChange={setSpot} options={[['0', 'Random'], ...Array.from({ length: l.teams }, (_, i) => [String(i + 1), String(i + 1)] as [string, string])]} />}
          <Pick label="Rounds" value={theRounds} onChange={setRounds} options={Array.from({ length: kind === 'rookie' ? 6 : Math.max(full, 15) }, (_, i) => [i + 1, String(i + 1)] as [number, string])} /></div>
        <div class="field"><span>Order</span><Segmented label="Order" value={theType} onChange={setType} options={[['snake', 'Snake'], ['linear', 'Same every round']]} /></div>
        {theType === 'snake' && theRounds > 2 && <Switch on={third} onChange={setThird}>Third-round reversal</Switch>}
        <button class="btn primary" onClick={start}><Icon n="play" size={18} />Start drafting</button>
      </Card>
    </>
  );
}
function Mocking({ l, m, prospects }: { l: League; m: Mock; prospects: import('../lib/data').Prospect[] }) {
  const v = values.value; const { order, kind, me } = m; const total = maxPicks(order);
  const all = useMemo(() => (kind === 'rookie' ? rookiePool(l, v, rookieYear(), prospects, pickPricer(prices.value, v.superflex)) : playerPool(v, new Set())), [l, v, kind, prospects]);
  const byId = useMemo(() => new Map(all.map((e) => [e.id, e])), [all]);
  const real = kind === 'rookie' && !!l.myTeam && l.rosters.some((t) => t.picks.length > 0) && me === l.myTeam;
  const seats = useMemo(() => (real ? [...l.rosters].sort((a, b) => a.wins + a.ties / 2 - b.wins - b.ties / 2 || a.pf - b.pf).map((t) => t.id) : Array.from({ length: order.teams }, (_, i) => i + 1)), [real, l, order]);
  const year = Math.min(...l.rosters.flatMap((t) => t.picks.map((p) => p.season)));
  const owner = (i: number) => { const from = seats[slotAt(i, order)]; const round = Math.floor(i / order.teams) + 1; return (real && l.rosters.find((t) => t.picks.some((p) => p.season === year && p.round === round && p.from === from))?.id) || from; };
  const needs = useMemo(() => new Map(real ? reports.value.map((r) => [r.team.id, Object.fromEntries(r.positions.map((p) => [p.pos, -p.z]))]) : []), [real, reports.value]);
  const start = useMemo(() => new Map(seats.map((k) => [k, real ? (l.rosters.find((t) => t.id === k)?.players ?? []).map((id) => entryOf(v, id)) : []])), [seats, real, v]);
  const left = (from: number, k: number) => { let n = 0; for (let i = from; i < total; i++) if (owner(i) === k) n++; return n; };
  /** Lets the computer teams pick until it is my turn, or to the end. */
  const advance = (picks: string[], toEnd = false) => {
    const out = [...picks]; const taken = new Set(out); let pool = all.filter((e) => !taken.has(e.id));
    const rosters = new Map(seats.map((k) => [k, [...(start.get(k) ?? [])]])); out.forEach((id, i) => { const e = byId.get(id); if (e) rosters.get(owner(i))!.push(e); });
    while (out.length < total && pool.length) {
      const i = out.length; const k = owner(i); if (k === me && !toEnd) break;
      const round = Math.floor(i / order.teams) + 1; const ctx = { slots: l.slots, kind, round, rounds: order.rounds, need: needs.get(k) };
      const e = k === me ? suggest(pool, rosters.get(k)!, ctx, order.teams - 1, left(i, k), 1)[0].entry : cpuPick(pool, rosters.get(k)!, ctx, left(i, k), rng(m.seed + i * 7919));
      out.push(e.id); rosters.get(k)!.push(e); pool = pool.filter((x) => x.id !== e.id);
    }
    return out;
  };
  useEffect(() => { const next = advance(m.picks); if (next.length !== m.picks.length) keep({ ...m, picks: next }); }, []);
  const made = m.picks.map((id) => byId.get(id) ?? entryOf(v, id)); const taken = new Set(m.picks); const pool = useMemo(() => all.filter((e) => !taken.has(e.id)), [all, m.picks.length]);
  const pick = (id: string) => { keep({ ...m, picks: advance([...m.picks, id]) }); scrollTo(0, 0); };
  const mineAt = m.picks.map((_, i) => i).filter((i) => owner(i) === me); const done = m.picks.length >= total || !pool.length;
  const name = (k: number) => (k === me ? 'You' : real ? l.rosters.find((t) => t.id === k)?.name ?? '' : `Team ${k}`);
  return (
    <>
      <Board order={order} made={made} owner={owner} me={me} name={name} pool={pool} ctx={{ slots: l.slots, kind, need: needs.get(me) }} base={start.get(me) ?? []} onPick={pick}
        hero={{ title: 'Mock draft', sub: done ? 'Finished' : undefined, right: <button class="pill" onClick={() => keep(null)}><Icon n="refresh" size={18} />New</button>, info: kind === 'rookie' && all[0]?.prospect ? <p>The {rookieYear()} class has no market prices yet, so it’s ranked from college production and priced like the picks themselves.</p> : undefined }}
        status={<>{done && <Results keys={seats} rosters={seats.map((k) => made.filter((_, i) => owner(i) === k))} slots={l.slots} kind={kind} me={me} name={name} />}
          {(mineAt.length > 0 || !done) && <div class="btns">{mineAt.length > 0 && <button class="btn" onClick={() => keep({ ...m, picks: m.picks.slice(0, mineAt.at(-1)) })}><Icon n="undo" size={20} />Undo my pick</button>}{!done && <button class="btn" onClick={() => keep({ ...m, picks: advance(m.picks, true) })}>Finish for me</button>}</div>}</>} />
    </>
  );
}
