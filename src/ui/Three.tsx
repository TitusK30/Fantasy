import { useMemo, useState } from 'preact/hooks';
import { threeWay, threeWayIdeas, type Move } from '../lib/tradefinder';
import { asset, league, threeMoves, threeTeams, values } from '../state';
import { cx, fmt, Name, one, Pick, Pos, Segmented, Sheet, signed } from './bits';
import { NeedTeam } from './Need';
import { Horizon } from './Trade';

export function ThreePage() {
  const l = league.value; const v = values.value; const me = l.rosters.find((t) => t.id === l.myTeam);
  const [to, setTo] = useState<number | null>(null); const [search, setSearch] = useState(false);
  const ideas = useMemo(() => (search && me ? threeWayIdeas(me, l, v) : []), [search, me, l, v]);
  if (!me || l.rosters.length < 3) return <NeedTeam title="Three-team trade" />;
  const others = l.rosters.filter((t) => t.id !== me.id); const teams = [me.id, ...(threeTeams.value ?? others.slice(0, 2).map((t) => t.id))]; const moves = threeMoves.value;
  const name = (id: number) => (id === me.id ? 'You' : l.rosters.find((t) => t.id === id)?.name ?? '');
  const sides = threeWay(teams, moves, l, v, (id) => asset(id)?.value ?? 0);
  const setTeam = (k: number, id: number) => { const next = teams.slice(1); next[k] = id; threeTeams.value = next; threeMoves.value = moves.filter((m) => [me.id, ...next].includes(m.from) && [me.id, ...next].includes(m.to)); };
  const everyone = sides.every((s) => s.gets.length && s.gives.length);
  const diff = (s: (typeof sides)[number]) => (s.in - s.out) / Math.max(s.in, s.out, 1);
  return (
    <>
      <div class="row between"><h1>Three-team trade</h1>{moves.length > 0 && <button class="btn quiet" onClick={() => { threeMoves.value = []; }}>Clear</button>}</div>
      <Horizon />
      <div class="grid">{[0, 1].map((k) => <Pick key={k} label={k ? 'Third team' : 'Second team'} value={teams[k + 1]} onChange={(x) => setTeam(k, Number(x))} options={others.filter((t) => t.id !== teams[2 - k]).map((t) => [t.id, t.name] as [number, string])} />)}</div>
      {sides.map((s) => { const d = diff(s); return (
        <section key={s.team} class="card side"><div class="row between"><h2>{name(s.team)} {s.team === me.id ? 'get' : 'gets'}</h2>{(s.gets.length > 0 || s.gives.length > 0) && <b class={cx(d > 0.05 && 'good', d < -0.05 && 'bad')}>{Math.abs(d) < 0.05 ? 'Even' : `${d > 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(0)}%`}</b>}</div>
          {moves.filter((m) => m.to === s.team).map((m) => { const a = asset(m.id); return a && <div key={m.id} class="asset"><Pos p={a.pos} /><span class="grow">{a.pick ? <b>{a.name}</b> : <Name id={a.id}>{a.name}</Name>}<small>from {name(m.from) === 'You' ? 'you' : name(m.from)}</small></span><b class="val">{fmt(a.value)}</b><button class="x" aria-label={`Remove ${a.name}`} onClick={() => { threeMoves.value = moves.filter((x) => x !== m); }}>×</button></div>; })}
          {s.gives.length > 0 && <small>{s.team === me.id ? 'You send' : 'Sends'} {s.gives.map((id) => asset(id)?.name).join(', ')}</small>}
          {everyone && <small>Starting lineup {signed(s.delta)} points a game{s.roster > s.limit ? `, and ${s.roster - s.limit} over the roster limit` : ''}</small>}
          <button class="btn add" onClick={() => setTo(s.team)}>Add player or pick</button></section>); })}
      {everyone && <section class="card" aria-live="polite"><p class="big">{sides.every((s) => Math.abs(diff(s)) < 0.05) ? 'Fair all around' : sides.every((s) => Math.abs(diff(s)) < 0.12) ? 'Close to fair' : (() => { const best = [...sides].sort((a, b) => diff(b) - diff(a))[0]; return `${name(best.team)} ${best.team === me.id ? 'come' : 'comes'} out ahead`; })()}</p><p class="note">Percentages compare what each team gets with what it sends.</p></section>}
      <section class="card"><h2>Three-team ideas</h2>
        {!search ? <><p>Find deals that improve all three starting lineups.</p><button class="btn" onClick={() => setSearch(true)}>Find deals</button></>
          : ideas.length ? ideas.map((x, i) => <button key={i} class="idea" onClick={() => { threeTeams.value = [x.teams[1].id, x.teams[2].id]; threeMoves.value = x.moves; scrollTo({ top: 0, behavior: 'smooth' }); }}><span class="grow">{x.moves.map((m: Move, k) => <span key={m.id}><small>{name(m.to)}{k ? ' gets' : ' get'}</small> <b>{v.byId.get(m.id)!.player.n}</b></span>)}</span><span class="gain"><b class="good">{signed(x.gains[0])}</b><small>pts/g for you</small></span></button>)
            : <p>No three-team deal helps everyone right now.</p>}
      </section>
      {to !== null && <Receive to={to} teams={teams} name={name} onClose={() => setTo(null)} />}
    </>
  );
}
function Receive({ to, teams, name, onClose }: { to: number; teams: number[]; name: (id: number) => string; onClose: () => void }) {
  const others = teams.filter((t) => t !== to); const [from, setFrom] = useState(others[0]); const [q, setQ] = useState('');
  const team = league.value.rosters.find((t) => t.id === from)!; const moves = threeMoves.value;
  const all = useMemo(() => [...team.players, ...team.picks.map((p) => p.id)].map(asset).filter((x) => !!x).sort((a, b) => b.value - a.value), [team]);
  const flip = (id: string) => { const had = moves.find((m) => m.id === id); const rest = moves.filter((m) => m.id !== id); threeMoves.value = had?.to === to ? rest : [...rest, { id, from, to }]; };
  return (
    <Sheet title={to === teams[0] ? 'You get' : `${name(to)} gets`} onClose={onClose}>
      <Segmented label="From" value={String(from)} onChange={(x) => setFrom(Number(x))} options={others.map((t) => [String(t), `From ${name(t) === 'You' ? 'you' : name(t)}`] as [string, string])} />
      <input class="search" type="search" placeholder="Search players or picks" aria-label="Search players or picks" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      {all.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 50).map((a) => { const m = moves.find((x) => x.id === a.id); return <button key={a.id} class="asset pickable" aria-pressed={m?.to === to} onClick={() => flip(a.id)}><Pos p={a.pos} /><span class="grow"><b>{a.name}</b><small>{m && m.to !== to ? `Going to ${name(m.to) === 'You' ? 'you' : name(m.to)}` : a.pick ? a.sub : `${one(ptsOf(a.id))} pts/g`}</small></span><b class="val">{fmt(a.value)}</b><span class="check" aria-hidden="true">{m?.to === to ? '✓' : '+'}</span></button>; })}
    </Sheet>
  );
}
const ptsOf = (id: string) => values.value.byId.get(id)?.form.proj ?? 0;
