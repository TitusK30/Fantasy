import { useState } from 'preact/hooks';
import { SLOT_NAMES } from '../lib/lineup';
import { advise, locked, type WeekLine } from '../lib/week';
import { league, scores, setLineup, week, weekly } from '../state';
import { cx, Name, nth, one, Pos, Segmented, signed } from './bits';
import { useScores } from './Home';
import { NeedTeam } from './Need';

export function LineupPage() {
  const l = league.value; const now = week.value; const [ahead, setAhead] = useState<'now' | 'next'>('now');
  useScores(l.rosters.length ? [l] : []);
  const me = l.rosters.find((t) => t.id === l.myTeam);
  if (!me) return <NeedTeam title="Start/sit helper" />;
  if (!now) return <><h1>Start/sit helper</h1><section class="card"><p>No games are scheduled right now.</p></section></>;
  const w = ahead === 'next' ? now + 1 : now; const p = weekly(l, w);
  const points = w === now ? scores.value[l.id]?.find((m) => m.roster_id === l.myTeam)?.players_points : undefined;
  /** Real points once a player's game is over, the estimate until then. */
  const actual = (x: WeekLine) => (x.game?.final ? points?.[x.id] : undefined);
  const sum = (ids: (string | undefined)[]) => ids.reduce((t, id) => { const x = id ? p(id) : undefined; return t + (x ? actual(x) ?? x.pts : 0); }, 0);
  const plan = advise(l, me, setLineup(l), p);
  const starting = new Set(plan.seats.map((s) => s.best));
  const bench = me.players.filter((id) => !starting.has(id) && !me.taxi.includes(id)).map(p).filter((x): x is WeekLine => !!x).sort((a, b) => b.pts - a.pts);
  const last = 18;
  return (
    <>
      <h1>Start/sit helper</h1>
      {now < last && <Segmented label="Week" value={ahead} onChange={setAhead} options={[['now', `Week ${now}`], ['next', `Week ${now + 1}`]]} />}
      <section class="card">
        {l.bestBall ? <p>Best ball sets your lineup for you. This is the one we’d expect to count.</p> : plan.swaps.length && plan.gain > 0.3 ? <>
          <h2>Worth about {one(plan.gain)} more points</h2>
          {plan.swaps.map((s) => <div key={s.in} class="swap item"><span>Start <Name id={s.in}>{p(s.in)!.v.player.n}</Name></span><span class="gain"><b class="good">{signed(s.gain)}</b></span><span>{s.out ? <>Sit <Name id={s.out}>{p(s.out)?.v.player.n ?? 'this player'}</Name></> : 'Fills an empty spot'}</span></div>)}
          <a class="btn" href={`https://sleeper.com/leagues/${l.id}/team`} target="_blank" rel="noopener">Open in Sleeper</a></> : <><h2>Your lineup is set</h2><p>Nothing on your bench projects better.</p></>}
      </section>
      <section class="card"><div class="row between"><h2>Best lineup</h2><b>{one(sum(plan.seats.map((s) => s.best)))}</b></div>
        {plan.seats.map((s, i) => { const x = s.best ? p(s.best) : undefined; return x ? <Line key={i} x={x} actual={actual(x)} tag={SLOT_NAMES[s.slot] ?? s.slot} isNew={!l.bestBall && s.best !== undefined && !plan.seats.some((o) => o.current === s.best)} /> : <div key={i} class="asset"><span class="slot">{SLOT_NAMES[s.slot] ?? s.slot}</span><span class="grow bad">Nobody available</span></div>; })}</section>
      <section class="card"><h2>Sit</h2>{bench.map((x) => <Line key={x.id} x={x} actual={actual(x)} sit />)}</section>
      <p class="note">Our own estimates, not Sleeper’s projections. They use recent scoring, how many points the opponent gives up to the position, the betting line and injuries. The range covers about 6 in 10 games.</p>
    </>
  );
}

function Line({ x, tag, sit, isNew, actual }: { x: WeekLine; actual?: number; tag?: string; sit?: boolean; isNew?: boolean }) {
  const g = x.game;
  const bits = [g ? `${g.home ? 'vs' : 'at'} ${g.opp}` : '', g && x.oppRank && !locked(g) ? `${x.oppRank <= 16 ? `${nth(x.oppRank)} most` : `${nth(33 - x.oppRank)} fewest`} points to ${x.v.pos}s` : g?.final ? 'final' : locked(g) ? 'playing now' : '', x.why].filter(Boolean);
  return (
    <div class={cx('asset', sit && x.out && 'sit')}>{tag ? <span class="slot">{tag}</span> : <Pos p={x.v.pos} />}<span class="grow"><Name id={x.id}>{x.v.player.n}</Name>{isNew && <small class="good">Move in</small>}<small>{bits.join(', ')}</small></span>
      <span class="gain">{actual !== undefined ? <><b>{one(actual)}</b><small>scored</small></> : <><b>{one(x.pts)}</b>{x.pts > 0 && <small>{Math.round(x.low)} to {Math.round(x.high)}</small>}</>}</span></div>
  );
}
