import { useState } from 'preact/hooks';
import { advise, locked, type WeekLine } from '../lib/week';
import { league, scores, setLineup, week, weekly } from '../state';
import { Card, Empty, Figures, Hero, join, More, Name, one, Row, Segmented, signed } from './bits';
import { useScores } from './Home';
import { Icon } from './icons';
import { NeedTeam } from './Need';
import { slotName } from './Team';

export function LineupPage() {
  const l = league.value; const now = week.value; const [ahead, setAhead] = useState<'now' | 'next'>('now'); const [view, setView] = useState<'best' | 'sit'>('best');
  useScores(l.rosters.length ? [l] : []);
  const me = l.rosters.find((t) => t.id === l.myTeam);
  if (!me) return <NeedTeam title="Start or sit" back="team" />;
  if (!now) return <><Hero title="Start or sit" back="team" /><Empty icon="lineup" title="No games right now">Lineup help comes back when the next week is scheduled.</Empty></>;
  const w = ahead === 'next' ? now + 1 : now; const p = weekly(l, w);
  const points = w === now ? scores.value[l.id]?.find((m) => m.roster_id === l.myTeam)?.players_points : undefined;
  /** Real points once a player's game is over, the estimate until then. */
  const actual = (x: WeekLine) => (x.game?.final ? points?.[x.id] : undefined);
  const sum = (ids: (string | undefined)[]) => ids.reduce((t, id) => { const x = id ? p(id) : undefined; return t + (x ? actual(x) ?? x.pts : 0); }, 0);
  const plan = advise(l, me, setLineup(l), p);
  const starting = new Set(plan.seats.map((s) => s.best));
  const bench = me.players.filter((id) => !starting.has(id) && !me.taxi.includes(id)).map(p).filter((x): x is WeekLine => !!x).sort((a, b) => b.pts - a.pts);
  const change = !l.bestBall && plan.swaps.length > 0 && plan.gain > 0.3; const last = 18;
  return (
    <>
      <Hero title="Start or sit" back="team" info={<><p>These are our own estimates, not Sleeper’s projections.</p><p>They use recent scoring, how many points the opponent gives up to the position, the betting line and injuries.</p><p><b>Easy</b> and <b>Tough</b> describe how many points the opponent allows to that position.</p><p>The small range under a projection covers about 6 in 10 games. Finished games show the real score.</p></>}>
        <Figures items={[['Our estimate for your best lineup', one(sum(plan.seats.map((s) => s.best)))], ...(change ? [['You’d gain', signed(plan.gain)] as [string, string]] : [])]} />
        {now < last && <Segmented label="Week" value={ahead} onChange={setAhead} options={[['now', `Week ${now}`], ['next', `Week ${now + 1}`]]} />}
      </Hero>
      {l.bestBall ? <p class="fix ok"><Icon n="check" size={20} />Best ball sets your lineup for you</p> : change ? <Card title="Make these moves">
        <div>{plan.swaps.map((s) => <div key={s.in} class="swap"><span><small>Start</small><Name id={s.in}>{p(s.in)!.v.player.n}</Name></span><b class="good">{signed(s.gain)}</b><span>{s.out ? <><small>Sit</small><Name id={s.out}>{p(s.out)?.v.player.n ?? 'this player'}</Name></> : <small class="nowrap">Fills an empty spot</small>}</span></div>)}</div>
        <a class="btn primary" href={`https://sleeper.com/leagues/${l.id}/team`} target="_blank" rel="noopener">Change it in Sleeper<Icon n="out" size={18} /></a></Card>
        : <p class="fix ok"><Icon n="check" size={20} />Your lineup is set</p>}
      <Segmented label="Players" value={view} onChange={setView} options={[['best', 'Start'], ['sit', 'Sit']]} />
      <Card flush key={view}>
        {view === 'best' ? plan.seats.map((s, i) => { const x = s.best ? p(s.best) : undefined; return x ? <Line key={i} x={x} actual={actual(x)} slot={s.slot} isNew={!l.bestBall && !plan.seats.some((o) => o.current === s.best)} /> : <p key={i} class="blank">Nobody available for {slotName(s.slot)}</p>; })
          : <More items={bench} first={10}>{(x) => <Line key={x.id} x={x} actual={actual(x)} />}</More>}</Card>
    </>
  );
}

function Line({ x, slot, isNew, actual }: { x: WeekLine; actual?: number; slot?: string; isNew?: boolean }) {
  const g = x.game; const n = x.oppRank;
  const status = !g ? x.why || 'No game' : g.final ? 'Final' : locked(g) ? 'Live' : x.out && x.why ? x.why : n ? (n <= 10 ? 'Easy' : n >= 23 ? 'Tough' : '') : '';
  return <Row id={x.id} pos={x.v.pos} name={x.v.player.n} inj={x.v.player.inj} tag={isNew ? 'Move in' : undefined} dim={x.out && actual === undefined} lead={slot && slotName(slot)} meta={join(g && `${g.home ? 'vs' : 'at'} ${g.opp}`, status)}
    big={one(actual ?? x.pts)} small={actual !== undefined ? 'scored' : x.pts > 0 ? `${Math.round(x.low)} to ${Math.round(x.high)}` : undefined} />;
}
