import { useEffect, useState } from 'preact/hooks';
import type { League } from '../lib/league';
import { advise, live, winChance } from '../lib/week';
import { evaluate, go, leagues, pullScores, scores, selectLeague, setLineup, sub, user, week, weekly } from '../state';
import { Badge, Card, cx, Empty, Figures, fmt, Hero, More, one, pct, Quick, Row, Segmented, Sheet, tone } from './bits';
import { WinField } from './field';
import { Icon } from './icons';
import { LeaguesPage } from './Leagues';

export function HomePage() {
  // Without an account there is nothing to sum up yet, so go straight to setup.
  if (!user.value || !leagues.value.length || sub.value === 'leagues') return <LeaguesPage />;
  return sub.value === 'exposure' ? <Exposure /> : <ThisWeek />;
}

/** Keep scores fresh while the screen is showing. */
export function useScores(ls: League[]) {
  const key = `${week.value}|${ls.map((l) => `${l.id}:${l.synced}`).join()}`;
  useEffect(() => {
    const pull = () => { if (!document.hidden) void pullScores(ls); };
    pull(); const t = setInterval(pull, 60000);
    return () => clearInterval(t);
  }, [key]);
}
const open = (l: League, ...to: Parameters<typeof go>) => { selectLeague(l.id); go(...to); };
const tools = <Quick tab="home" items={[['leagues', 'Leagues', 'trophy'], ['exposure', 'My players', 'players'], ['ask', 'Ask anything', 'ask']]} />;

function look(l: League, w: number) {
  const me = l.rosters.find((t) => t.id === l.myTeam); const p = l.rosters.length ? weekly(l, w) : null;
  const list = scores.value[l.id]; const mine = list?.find((m) => m.roster_id === l.myTeam); const theirs = mine?.matchup_id ? list!.find((m) => m.matchup_id === mine.matchup_id && m !== mine) : undefined;
  const a = mine && p && theirs ? live(mine, p) : null; const b = theirs && p ? live(theirs, p) : null;
  const plan = me && p && !l.bestBall && l.status !== 'complete' ? advise(l, me, setLineup(l), p) : null;
  return { l, me, p, a, b, plan, opp: l.rosters.find((t) => t.id === theirs?.roster_id), chance: a && b ? winChance(a, b) : null, fix: !!plan && (plan.problems.length > 0 || plan.gain > 1), waiting: !list };
}
type Look = ReturnType<typeof look>;

function ThisWeek() {
  const ls = leagues.value; const w = week.value; const [detail, setDetail] = useState<string | null>(null);
  useScores(ls);
  if (!w) return <><Hero title="Season’s over">{tools}</Hero><Empty icon="trophy" title="No games scheduled" action={<button class="btn primary" onClick={() => go('players', 'rookies')}>See the rookie board</button>}>Rankings and trades keep updating through the offseason.</Empty></>;
  const cards = ls.map((l) => look(l, w)); const playing = cards.filter((c) => c.chance !== null); const fixes = cards.filter((c) => c.fix).length;
  const shown = cards.find((c) => c.l.id === detail); const due = cards.filter((c) => c.waiting && c.me && c.l.status !== 'complete').length;
  return (
    <>
      <Hero title={`Week ${w}`} sub={playing.length ? `Favored in ${playing.filter((c) => c.chance! > 0.5).length} of ${playing.length}${fixes ? `, ${fixes} ${fixes === 1 ? 'lineup needs' : 'lineups need'} a look` : ''}` : undefined}>
        {playing.length + due > 0 && <WinField waiting={due} lanes={playing.map((c) => ({ key: c.l.id, name: c.l.name, chance: c.chance!, text: pct(c.chance!), mark: <Badge size="sm" name={c.l.name} avatar={c.l.avatar} />, onClick: () => setDetail(c.l.id) }))} />}
        {tools}
      </Hero>
      {cards.map((c) => <Match key={c.l.id} c={c} onOpen={() => (c.chance !== null ? setDetail(c.l.id) : open(c.l, 'team'))} />)}
      {shown && <MatchSheet c={shown} onClose={() => setDetail(null)} />}
    </>
  );
}
function Match({ c, onOpen }: { c: Look; onOpen: () => void }) {
  const { l, me, opp, a, b, chance } = c;
  return (
    <button class="card match" onClick={onOpen}>
      <span class="card-head"><h2>{l.name}</h2>{chance !== null ? <span class={cx('odds', tone(chance - 0.5, 0.1))}>{pct(chance)} to win</span> : <Icon n="next" size={18} />}</span>
      {a && b && opp && me ? <><Side name={me.name} avatar={me.avatar} score={a.score} behind={a.score < b.score} /><Side name={opp.name} avatar={opp.avatar} score={b.score} behind={b.score < a.score} /></>
        : <span class="hint">{!me ? 'You don’t have a team here' : c.waiting ? 'Getting the score…' : 'No matchup this week'}</span>}
      {c.fix && <span class="fix"><Icon n="alert" size={20} />{c.plan!.problems.length ? 'Your lineup has a problem' : `Bench could add ${one(c.plan!.gain)} points`}</span>}
    </button>
  );
}
const Side = ({ name, avatar, score, behind }: { name: string; avatar?: string; score: number; behind: boolean }) => <span class={cx('vs', behind && 'behind')}><Badge size="sm" name={name} avatar={avatar} /><span class="clip">{name}</span><b>{score.toFixed(1)}</b></span>;

function MatchSheet({ c, onClose }: { c: Look; onClose: () => void }) {
  const { l, me, opp, a, b, plan, p } = c; if (!a || !b || !me || !opp) return null;
  const left = (n: number) => (n ? `${n} left to play` : 'Finished'); const to = (section: string) => { onClose(); open(l, 'team', section); };
  return (
    <Sheet fit title={l.name} onClose={onClose}>
      <Figures items={[['Your chance to win', pct(c.chance!), undefined, tone(c.chance! - 0.5, 0.1)]]} />
      <div class="deltas"><div><span>{me.name}</span><b>{one(a.score)}</b><small>Heading for {one(a.projected)}<br />{left(a.left)}</small></div><div><span>{opp.name}</span><b>{one(b.score)}</b><small>Heading for {one(b.projected)}<br />{left(b.left)}</small></div></div>
      {plan?.problems.map((x, i) => <p key={i} class="fix"><Icon n="alert" size={20} />{x.id ? `${p!(x.id)!.v.player.n}: ${x.why}` : `${x.why} at ${x.slot}`}</p>)}
      {plan && !plan.problems.length && <p class={cx('fix', plan.gain <= 1 && 'ok')}><Icon n={plan.gain > 1 ? 'alert' : 'check'} size={20} />{plan.gain > 1 ? `A better lineup adds about ${one(plan.gain)} points` : 'Lineup looks set'}</p>}
      <div class="btns"><button class="btn" onClick={() => to('')}>Team</button><button class="btn primary" onClick={() => to('lineup')}>Lineup</button></div>
      <p class="hint center">Projections and win chances are our own estimates.</p>
    </Sheet>
  );
}

function Exposure() {
  const [view, setView] = useState<'many' | 'top' | 'hurt'>('many');
  const ls = leagues.value.filter((l) => l.myTeam);
  const own = new Map<string, League[]>();
  for (const l of ls) for (const id of l.rosters.find((t) => t.id === l.myTeam)?.players ?? []) own.set(id, [...(own.get(id) ?? []), l]);
  const rows = [...own.entries()].map(([id, where]) => {
    const v = where.map((l) => evaluate(l).v.byId.get(id)).filter((x) => !!x);
    return { id, where, v: v[0]!, value: v.reduce((t, x) => t + x.value, 0) };
  }).filter((r) => !!r.v).sort((a, b) => b.where.length - a.where.length || b.value - a.value);
  const all = rows.reduce((t, r) => t + r.value, 0) || 1;
  const teams = new Map<string, number>(); for (const r of rows) if (r.v.player.t) teams.set(r.v.player.t, (teams.get(r.v.player.t) ?? 0) + r.value);
  const [big] = [...teams.entries()].sort((a, b) => b[1] - a[1]);
  const many = rows.filter((r) => r.where.length > 1); const byValue = [...rows].sort((a, b) => b.value - a.value); const hurt = byValue.filter((r) => r.v.player.inj);
  const shown = view === 'many' ? many : view === 'hurt' ? hurt : byValue;
  return (
    <>
      <Hero title="My players" back="home"><Figures items={[['Players', rows.length], ['Leagues', ls.length], ...(big ? [['Biggest NFL team', big[0], `${pct(big[1] / all)} of value`] as [string, string, string]] : [])]} />
        <Segmented label="Show" value={view} onChange={setView} options={[['many', 'Shared'], ['top', 'Most valuable'], ['hurt', 'Injured']]} /></Hero>
      <Card flush key={view}>
        <More items={shown} first={12}>{(r) => <Row key={r.id} id={r.id} pos={r.v.pos} name={r.v.player.n} inj={r.v.player.inj} meta={view === 'hurt' ? r.v.player.inj : r.where.map((l) => l.name.trim()).join(', ')} big={view === 'top' ? fmt(r.value) : `${r.where.length} of ${ls.length}`} small={view === 'top' ? undefined : `${pct(r.value / all)} of value`} />}</More>
        {!shown.length && <p class="blank">{view === 'many' ? 'Nobody is on more than one of your teams.' : 'Everyone is healthy.'}</p>}
      </Card>
    </>
  );
}
