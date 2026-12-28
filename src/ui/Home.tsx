import { useEffect } from 'preact/hooks';
import type { League } from '../lib/league';
import { advise, live, winChance } from '../lib/week';
import { evaluate, go, leagues, pullScores, scores, selectLeague, setLineup, sub, user, week, weekly } from '../state';
import { cx, fmt, Name, nth, one, pct, Pos, Sections } from './bits';
import { LeaguesPage } from './Leagues';

export function HomePage() {
  // Without an account there is nothing to sum up yet, so go straight to setup.
  if (!user.value || !leagues.value.length) return <LeaguesPage />;
  return <><Sections tab="home" items={[['week', 'This week'], ['exposure', 'Player exposure'], ['leagues', 'Leagues']]} />{sub.value === 'leagues' ? <LeaguesPage /> : sub.value === 'exposure' ? <Exposure /> : <ThisWeek />}</>;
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

function ThisWeek() {
  const ls = leagues.value; const w = week.value;
  useScores(ls);
  if (!w) return <><h1>Season’s over</h1><section class="card"><p>No games are scheduled. Rankings, trades and the rookie board keep updating through the offseason.</p></section></>;
  const cards = ls.map((l) => {
    const me = l.rosters.find((t) => t.id === l.myTeam); const p = l.rosters.length ? weekly(l, w) : null;
    const list = scores.value[l.id]; const mine = list?.find((m) => m.roster_id === l.myTeam); const theirs = mine?.matchup_id ? list!.find((m) => m.matchup_id === mine.matchup_id && m !== mine) : undefined;
    const a = mine && p && theirs ? live(mine, p) : null; const b = theirs && p ? live(theirs, p) : null;
    return { l, me, p, opp: l.rosters.find((t) => t.id === theirs?.roster_id), a, b, chance: a && b ? winChance(a, b) : null, plan: me && p && !l.bestBall && l.status !== 'complete' ? advise(l, me, setLineup(l), p) : null };
  });
  const playing = cards.filter((c) => c.chance !== null); const fixes = cards.filter((c) => c.plan && (c.plan.problems.length || c.plan.gain > 1)).length;
  return (
    <>
      <h1>Week {w}</h1>
      <p class="sub">{[playing.length && `Favored in ${playing.filter((c) => c.chance! > 0.5).length} of ${playing.length} matchups`, fixes ? `${fixes} ${fixes === 1 ? 'lineup needs' : 'lineups need'} a look` : 'every lineup looks set'].filter(Boolean).join(', ')}.</p>
      {cards.map(({ l, me, opp, a, b, chance, plan, p }) => (
        <section key={l.id} class="card">
          <div class="row between"><h2>{l.name}</h2>{me && <button class="link nowrap" onClick={() => open(l, 'team')}>Grade {evaluate(l).r.find((r) => r.team.id === me.id)?.grade}</button>}</div>
          {a && b && opp ? <>
            <div class="versus"><span>{me!.name}</span><b class="big n">{a.score.toFixed(1)}</b><small>{a.left ? `Heading for ${one(a.projected)}, ${a.left} left to play` : 'Finished'}</small></div>
            <div class="versus"><span>{opp.name}</span><b class="big n">{b.score.toFixed(1)}</b><small>{b.left ? `Heading for ${one(b.projected)}, ${b.left} left to play` : 'Finished'}</small></div>
            <div class="beam thin" aria-hidden="true"><i style={{ width: `${chance! * 100}%` }} /></div><p>{pct(chance!)} chance to win</p>
          </> : <p>{me ? 'No matchup this week.' : 'You don’t have a team in this league.'}</p>}
          {plan && p && (plan.problems.length || plan.gain > 1 ? <>
            {plan.problems.map((x, i) => <p key={i} class="todo"><span>{x.id ? <><Name id={x.id}>{p(x.id)!.v.player.n}</Name> is in your lineup: {x.why}</> : `${x.why} at ${x.slot}`}</span></p>)}
            {plan.gain > 1 && !plan.problems.length && <p class="todo"><span>A better lineup is worth about {one(plan.gain)} points.</span></p>}
            <button class="btn" onClick={() => open(l, 'team', 'lineup')}>See lineup changes</button></> : <p class="todo ok"><span>Lineup looks set.</span></p>)}
        </section>))}
      <p class="note">Projections and win chances are this app’s own estimates.</p>
    </>
  );
}

function Exposure() {
  const ls = leagues.value.filter((l) => l.myTeam);
  const own = new Map<string, League[]>();
  for (const l of ls) for (const id of l.rosters.find((t) => t.id === l.myTeam)?.players ?? []) own.set(id, [...(own.get(id) ?? []), l]);
  const rows = [...own.entries()].map(([id, where]) => {
    const v = where.map((l) => evaluate(l).v.byId.get(id)).filter((x) => !!x);
    return { id, where, v: v[0], value: v.reduce((t, x) => t + x.value, 0) };
  }).filter((r) => !!r.v).sort((a, b) => b.where.length - a.where.length || b.value - a.value);
  const many = rows.filter((r) => r.where.length > 1);
  const all = rows.reduce((t, r) => t + r.value, 0) || 1;
  const teams = new Map<string, number>(); for (const r of rows) if (r.v!.player.t) teams.set(r.v!.player.t, (teams.get(r.v!.player.t) ?? 0) + r.value);
  const [big] = [...teams.entries()].sort((a, b) => b[1] - a[1]);
  const hurt = rows.filter((r) => r.v!.player.inj);
  return (
    <>
      <h1>Player exposure</h1>
      <p class="sub">{rows.length} different players across {ls.length} {ls.length === 1 ? 'league' : 'leagues'}</p>
      <section class="card"><h2>In more than one league</h2>
        {many.map((r) => <div key={r.id} class="asset"><Pos p={r.v!.pos} /><span class="grow"><Name id={r.id}>{r.v!.player.n}</Name><small>{r.where.map((l) => l.name).join(', ')}</small></span><span class="gain"><b>{r.where.length} of {ls.length}</b><small>{pct(r.value / all)} of your value</small></span></div>)}
        {!many.length && <p>Nobody. A single injury can only hurt you in one league.</p>}
        {big && <p class="note">Your biggest NFL team is {big[0]}, with {pct(big[1] / all)} of your total value.</p>}</section>
      {hurt.length > 0 && <section class="card"><h2>Your injured players</h2>{hurt.sort((a, b) => b.value - a.value).map((r) => <div key={r.id} class="asset"><Pos p={r.v!.pos} /><span class="grow"><Name id={r.id}>{r.v!.player.n}</Name><small>{r.v!.player.inj}</small><small>{r.where.map((l) => l.name).join(', ')}</small></span></div>)}</section>}
      <section class="card"><h2>Most valuable overall</h2>{[...rows].sort((a, b) => b.value - a.value).slice(0, 10).map((r, i) => <div key={r.id} class={cx('asset')}><span class="rank">{nth(i + 1)}</span><Pos p={r.v!.pos} /><span class="grow"><Name id={r.id}>{r.v!.player.n}</Name></span><b class="val">{fmt(r.value)}</b></div>)}</section>
    </>
  );
}
