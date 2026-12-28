import { useMemo } from 'preact/hooks';
import { timeline } from '../lib/advice';
import type { Valued } from '../lib/values';
import { league, odds, seasonOf, teamView, values, week } from '../state';
import { cx, fmt, Name, nth, one, pct, Pick, Pos } from './bits';
import { useLoad } from './load';
import { NeedTeam } from './Need';

export function OutlookPage() {
  const l = league.value; const v = values.value;
  const id = teamView.value ?? l.myTeam ?? l.rosters[0]?.id;
  const over = !week.value || l.status === 'complete' || l.status === 'pre_draft' || l.status === 'drafting';
  const d = useLoad(l.rosters.length && !over ? () => seasonOf(l) : null, `${l.id}|${l.synced}`);
  const all = useMemo(() => (d.data ? odds(l, d.data) : null), [d.data, l, v]);
  const future = useMemo(() => (l.type !== 'redraft' && l.rosters.length ? timeline(l, v) : null), [l, v]);
  if (!l.rosters.length) return <NeedTeam title="Season outlook" />;
  const team = l.rosters.find((t) => t.id === id)!; const n = l.rosters.length; const mine = id === l.myTeam;
  const f = future?.get(id!); const o = all?.get(id!);
  const inPlayoffs = !!week.value && week.value >= (l.playoffs?.start ?? 15);
  const rows = all ? l.rosters.map((t) => ({ t, o: all.get(t.id)! })).sort((a, b) => b.o.title - a.o.title || b.o.playoffs - a.o.playoffs) : [];
  const list = (title: string, xs: Valued[]) => xs.length > 0 && <><h3>{title}</h3>{xs.map((x) => <div key={x.id} class="asset"><Pos p={x.pos} /><span class="grow"><Name id={x.id}>{x.player.n}</Name><small>Age {((Date.now() - Date.parse(x.player.b!)) / 31557600000).toFixed(1)}, {one(x.form.proj)} pts/g</small></span><b class="val">{fmt(x.dynasty)}</b></div>)}</>;
  return (
    <>
      <Pick label="Team" value={id!} onChange={(x) => { teamView.value = Number(x); }} options={l.rosters.map((t) => [t.id, t.name + (t.id === l.myTeam ? ' (you)' : '')])} />
      <section class="card"><h2>{inPlayoffs ? 'Title odds' : 'Playoff odds'}</h2>
        {over ? <p>{l.status === 'complete' ? 'This league’s season is over.' : 'Odds start once the season does.'}</p> : d.error ? <p class="error" role="alert">{d.error}</p> : !o ? <p role="status">Playing out the season…</p> : <>
          <dl class="tiles inset">{!inPlayoffs && <><div><dt>Make the playoffs</dt><dd>{pct(o.playoffs)}</dd></div><div><dt>First-round bye</dt><dd>{pct(o.bye)}</dd></div><div><dt>Expected wins</dt><dd>{one(o.wins)}</dd></div></>}<div><dt>Win the title</dt><dd>{pct(o.title)}</dd></div></dl>
          <div class="scroll"><table><thead><tr><th>Team</th>{!inPlayoffs && <><th class="n">Wins</th><th class="n">Playoffs</th></>}<th class="n">Title</th></tr></thead><tbody>{rows.filter((r) => !inPlayoffs || r.o.playoffs).map((r) => <tr key={r.t.id} class={cx(r.t.id === id && 'me')}><td>{r.t.name}</td>{!inPlayoffs && <><td class="n">{one(r.o.wins)}</td><td class="n">{pct(r.o.playoffs)}</td></>}<td class="n"><b>{pct(r.o.title)}</b></td></tr>)}</tbody></table></div>
          <p class="note">From 4,000 simulated seasons, using this app’s projections and how much scores swing in your league.{l.playoffs?.roundType ? ' Two-week rounds are treated as one game.' : ''}</p></>}</section>
      {f && <section class="card"><h2>{f.verdict}</h2><p>{mine ? f.plan : f.plan.replace(/^You’re/, 'They’re').replace(/^Your/, 'Their').replace(/ your /g, ' their ')}</p>
        <div class="scroll"><table><thead><tr><th>Lineup strength</th><th class="n">Now</th><th class="n">Next year</th><th class="n">In two years</th></tr></thead><tbody><tr><td>Rank of {n}</td>{f.ranks.map((r, i) => <td key={i} class="n"><b>{nth(r)}</b></td>)}</tr><tr><td>Points a game</td>{f.points.map((p, i) => <td key={i} class="n">{one(p)}</td>)}</tr></tbody></table></div>
        {list('Aging: sell before the drop', f.sell)}{list('Young core', f.keep)}
        <p class="note">Aging follows how scoring really changed by position and age since 2016. Future picks count as players of the same price. Two years out is a rough guide for {team.name}.</p></section>}
    </>
  );
}
