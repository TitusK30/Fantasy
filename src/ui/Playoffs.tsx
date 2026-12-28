import { useMemo, useState } from 'preact/hooks';
import { loadNext, meta } from '../lib/data';
import { playoffWeeks, teamWeeks, type Matchup, type Run } from '../lib/playoffs';
import { league, playoffRuns, teamView, values, week } from '../state';
import { Card, cx, Empty, Figures, Hero, More, nth, one, PosFilter, Row, Segmented, Skeleton } from './bits';
import { useLoad } from './load';
import { NeedTeam } from './Need';

type Who = 'mine' | 'free' | 'theirs';
const mood = (m: Matchup) => (!m.game ? 'bye' : m.factor >= 1.05 ? 'good' : m.factor <= 0.95 ? 'bad' : '');
/** Each opponent in turn, green for a soft matchup and red for a hard one. */
const Foes = ({ weeks }: { weeks: Matchup[] }) => <span class="foes">{weeks.map((m) => <i key={m.week} class={mood(m)}>{m.game ? `${m.game.home ? '' : '@'}${m.game.opp}` : 'Bye'}<span class="sr">, week {m.week}{mood(m) === 'good' ? ', soft matchup' : mood(m) === 'bad' ? ', hard matchup' : ''}</span></i>)}</span>;
const span = (w: number[]) => (w.length > 1 ? `Weeks ${w[0]}–${w.at(-1)}` : `Week ${w[0]}`);

export function PlayoffsPage() {
  const l = league.value; const v = values.value; const all = playoffWeeks(l); const season = meta.value!.season;
  const id = teamView.value ?? l.myTeam; const me = l.rosters.find((t) => t.id === id);
  const now = playoffRuns(l);
  const [year, setYear] = useState<'now' | 'next'>(now.weeks.length ? 'now' : 'next');
  const [who, setWho] = useState<Who>('mine'); const [pos, setPos] = useState('');
  const next = useLoad(loadNext, 'next'); const coming = year === 'next';
  const ready = !coming || !!next.data?.games.length;
  const { weeks, runs } = useMemo(() => (coming ? playoffRuns(l, next.data?.games ?? []) : now), [coming, next.data, v, l]);
  const team = useMemo(() => (me && ready ? teamWeeks(l, me.id, runs, weeks, coming) : []), [me, ready, runs, l, coming]);
  if (!me) return <NeedTeam title="Playoff schedule" back="team" />;
  const closed = !coming && !!l.deadline && (week.value ?? 0) > l.deadline;
  const owned = new Set(l.rosters.flatMap((t) => t.players)); const mine = new Set(me.players);
  const list = [...runs.values()].filter((r) => (who === 'mine' ? mine.has(r.v.id) : who === 'free' ? !owned.has(r.v.id) && r.v.player.st !== 'RES' : owned.has(r.v.id) && !mine.has(r.v.id)) && r.v.eligible.some((p) => v.replacement[p] !== undefined) && (!pos || r.v.eligible.includes(pos)));
  // Someone else's player is worth asking about when the schedule helps them, so those are ordered by the help.
  const useful = (r: Run) => r.v.pos !== 'K' && r.v.pos !== 'DEF' && r.v.form.proj >= (v.replacement[r.v.pos] ?? 0);
  const shown = who === 'theirs' ? list.filter(useful).sort((a, b) => b.boost - a.boost) : list.sort((a, b) => b.pts - a.pts);
  const positions = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'].filter((p) => v.replacement[p] !== undefined);
  return (
    <>
      <Hero title="Playoff schedule" back="team" sub={coming ? `${season + 1}, ${span(all).toLowerCase()}` : `${span(weeks)} ${weeks.length < all.length ? 'still to play' : `of ${season}`}`}
        info={<><p>These are {l.name}’s own playoff weeks, {span(all).toLowerCase()}.</p><p><b class="good">Green</b> is a soft matchup and <b class="bad">red</b> a hard one, for that position under your scoring. The number is our own estimate of points a game, and the percentage is what the schedule adds or takes away.</p><p>Defenses change over a summer, so next season’s matchups count half as much.</p></>}>
        <Segmented label="Season" value={year} onChange={setYear} options={[['now', String(season)], ['next', String(season + 1)]]} />
        {ready && team.length > 0 && <Figures items={team.map((t): [string, string, string] => [`Week ${t.week}`, one(t.pts), `${nth(t.rank)} of ${l.rosters.length}`])} />}
      </Hero>
      {coming && !next.data && !next.error ? <Skeleton rows={6} />
        : !ready ? <Empty icon="clock" title={`The ${season + 1} schedule isn’t out yet`}>The NFL usually releases it in May. It shows up here by itself.</Empty>
        : !weeks.length ? <Empty icon="trophy" title={`The ${season} playoffs are over`}>Look at {season + 1} instead.</Empty>
        : <>
          <Segmented label="Players" value={who} onChange={setWho} options={[['mine', teamView.value && teamView.value !== l.myTeam ? 'Roster' : 'My team'], ['free', 'Available'], ['theirs', closed ? 'Other teams' : 'Trade for']]} />
          <PosFilter value={pos} options={positions} onChange={setPos} />
          <Card flush key={`${year}${who}${pos}`}>
            <More items={shown} first={12}>{(r) => <Row key={r.v.id} id={r.v.id} pos={r.v.pos} name={r.v.player.n} inj={coming ? undefined : r.v.player.inj} meta={<Foes weeks={r.weeks} />} big={one(r.pts)} small={<span class={cx(r.boost >= 0.02 && 'good', r.boost <= -0.02 && 'bad')}>{r.boost >= 0.005 ? '+' : r.boost <= -0.005 ? '−' : ''}{Math.abs(Math.round(r.boost * 100))}%</span>} />}</More>
            {!shown.length && <p class="blank">Nobody here{pos && ` at ${pos}`}.</p>}
          </Card>
        </>}
    </>
  );
}
