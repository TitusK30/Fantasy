import { useMemo, useState } from 'preact/hooks';
import { threeWay, threeWayIdeas } from '../lib/tradefinder';
import { asset, league, threeMoves, threeTeams, values } from '../state';
import { AssetPicker, assetsOf } from './AssetPicker';
import { AssetRow, Badge, Card, cx, Hero, Horizon, More, one, Segmented, signed, TeamSheet, tone } from './bits';
import { Icon } from './icons';
import { NeedTeam } from './Need';

export function ThreePage() {
  const l = league.value; const v = values.value; const me = l.rosters.find((t) => t.id === l.myTeam);
  const [to, setTo] = useState<number | null>(null); const [search, setSearch] = useState(false); const [swapping, setSwapping] = useState<number | null>(null);
  const ideas = useMemo(() => (search && me ? threeWayIdeas(me, l, v) : []), [search, me, l, v]);
  if (!me || l.rosters.length < 3) return <NeedTeam title="Three teams" back="trade" />;
  const others = l.rosters.filter((t) => t.id !== me.id); const teams = [me.id, ...(threeTeams.value ?? others.slice(0, 2).map((t) => t.id))]; const moves = threeMoves.value;
  const team = (id: number) => l.rosters.find((t) => t.id === id)!; const name = (id: number) => (id === me.id ? 'You' : team(id)?.name ?? '');
  const sides = threeWay(teams, moves, l, v, (id) => asset(id)?.value ?? 0);
  const setTeam = (k: number, id: number) => { const next = teams.slice(1); next[k] = id; threeTeams.value = next; threeMoves.value = moves.filter((m) => [me.id, ...next].includes(m.from) && [me.id, ...next].includes(m.to)); };
  const everyone = sides.every((s) => s.gets.length && s.gives.length);
  const diff = (s: (typeof sides)[number]) => (s.in - s.out) / Math.max(s.in, s.out, 1);
  const best = [...sides].sort((a, b) => diff(b) - diff(a))[0];
  return (
    <>
      <Hero title="Three-way" back="trade" right={<Horizon />}
        info={<><p>Add what each team gets, and choose which team it comes from.</p><p>Percentages compare what a team gets with what it sends. Points are what the trade adds to its starting lineup each game.</p></>}>
        {everyone && <div class="verdict" aria-live="polite"><b>{sides.every((s) => Math.abs(diff(s)) < 0.05) ? 'Fair all around' : sides.every((s) => Math.abs(diff(s)) < 0.12) ? 'Close to fair' : `${name(best.team)} ${best.team === me.id ? 'come' : 'comes'} out ahead`}</b></div>}
      </Hero>
      {sides.map((s, k) => { const d = diff(s); const t = team(s.team); return (
        <Card key={s.team} flush title={<button class="switcher" disabled={!k} aria-label={k ? `${t.name}. Change team` : 'You'} style={k ? undefined : { opacity: 1 }} onClick={() => setSwapping(k - 1)}><Badge size="sm" name={t.name} avatar={t.avatar} /><span>{k ? t.name : 'You get'}</span>{k > 0 && <Icon n="down" size={18} />}</button>}
          end={(s.gets.length > 0 || s.gives.length > 0) && <span class={cx('gain', tone(d))}>{Math.abs(d) < 0.05 ? 'Even' : `${d > 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(0)}%`}</span>}>
          {moves.filter((m) => m.to === s.team).map((m) => <AssetRow key={m.id} id={m.id} meta={`From ${m.from === me.id ? 'you' : name(m.from)}`} end={<button class="x" aria-label={`Remove ${asset(m.id)?.name}`} onClick={() => { threeMoves.value = moves.filter((x) => x !== m); }}><Icon n="close" size={18} /></button>} />)}
          <button class="add" onClick={() => setTo(s.team)}><span><Icon n="plus" size={20} /></span>{s.gets.length ? 'Add another' : k ? 'What do they get?' : 'What do you get?'}</button>
          {everyone && <p class="why">Lineup {signed(s.delta)} points a game{s.roster > s.limit ? `, ${s.roster - s.limit} over the roster limit` : ''}</p>}
        </Card>); })}
      {moves.length > 0 && <button class="more" onClick={() => { threeMoves.value = []; }}>Clear this trade</button>}
      {!search ? <Card title="Need an idea?"><p class="hint">Find deals that make all three lineups better.</p><button class="btn primary" onClick={() => setSearch(true)}><Icon n="wand" size={20} />Find three-team deals</button></Card>
        : <><h2>Deals that help everyone</h2><More items={ideas} first={3} step={3}>{(x, i) => <button key={i} class="card deal" onClick={() => { threeTeams.value = [x.teams[1].id, x.teams[2].id]; threeMoves.value = x.moves; scrollTo({ top: 0, behavior: 'smooth' }); }}>
          {x.moves.map((m) => <span key={m.id} class="row"><Badge size="sm" name={team(m.to).name} avatar={team(m.to).avatar} /><span class="grow"><b class="who">{v.byId.get(m.id)!.player.n}</b><small>to {m.to === me.id ? 'you' : name(m.to)}</small></span></span>)}
          <span class="deal-foot"><small>Points a game</small><span class={cx('gain', tone(x.gains[0]))}>You {signed(x.gains[0])}</span></span></button>}</More>{!ideas.length && <Card><p>No three-team deal helps everyone right now.</p></Card>}</>}
      {to !== null && <Receive to={to} teams={teams} name={name} onClose={() => setTo(null)} />}
      {swapping !== null && <TeamSheet l={l} title="Choose a team" value={teams[swapping + 1]} teams={others.filter((t) => t.id !== teams[2 - swapping])} onPick={(id) => setTeam(swapping, id)} onClose={() => setSwapping(null)} />}
    </>
  );
}
function Receive({ to, teams, name, onClose }: { to: number; teams: number[]; name: (id: number) => string; onClose: () => void }) {
  const others = teams.filter((t) => t !== to); const [from, setFrom] = useState(others[0]);
  const team = league.value.rosters.find((t) => t.id === from)!; const moves = threeMoves.value; const items = useMemo(() => assetsOf(team), [team]);
  const flip = (id: string) => { const had = moves.find((m) => m.id === id); const rest = moves.filter((m) => m.id !== id); threeMoves.value = had?.to === to ? rest : [...rest, { id, from, to }]; };
  return <AssetPicker title={to === teams[0] ? 'You get' : `${name(to)} gets`} items={items} on={(id) => moves.find((m) => m.id === id)?.to === to} onFlip={flip} onClose={onClose}
    note={(a) => { const m = moves.find((x) => x.id === a.id); return m && m.to !== to ? `Going to ${name(m.to) === 'You' ? 'you' : name(m.to)}` : a.pick ? undefined : `${one(values.value.byId.get(a.id)?.form.proj ?? 0)} pts`; }}
    extra={<Segmented label="From" value={String(from)} onChange={(x) => setFrom(Number(x))} options={others.map((t) => [String(t), <span class="clip">From {name(t) === 'You' ? 'you' : name(t)}</span>] as [string, preact.ComponentChildren])} />} />;
}
