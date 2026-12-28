import { useMemo, useState } from 'preact/hooks';
import { careerBook, similar, type Season } from '../lib/career';
import { age, loadCareers, loadHistory, loadNews, type Headline } from '../lib/data';
import { compileSeason } from '../lib/scoring';
import { finding, go, league, values, week, weekly } from '../state';
import { fmt, Name, nth, one, Pos, Segmented, signed } from './bits';
import { Lines } from './charts';
import { useLoad } from './load';
import { statCols, usePlayer } from './player';
import { GameLog, PointsChart, ValueTiles } from './PlayerSheet';
import { change, PriceChart, priceLine, RANGES } from './Prices';

/** Headlines that name the player in full. */
export const headlinesFor = (items: Headline[], name: string) => items.filter((x) => `${x.t} ${x.d}`.toLowerCase().includes(name.toLowerCase().replace(/ (jr|sr|ii|iii|iv)\.?$/, '')));

export function PlayerPage({ id }: { id: string }) {
  const { sid, gsis, v, log, seen, pos, name } = usePlayer(id); const l = league.value;
  const [weeks, setWeeks] = useState('52'); const [season, setSeason] = useState(0);
  const history = useLoad(sid ? loadHistory : null, 'history').data; const careers = useLoad(loadCareers, 'careers'); const news = useLoad(loadNews, 'news').data;
  const book = useMemo(() => (careers.data ? careerBook(careers.data, compileSeason(l.scoring)) : null), [careers.data, l]);
  const career = (gsis && book?.byId.get(gsis)) || []; const missed = (gsis && book?.missed[gsis]) || [];
  const alike = useMemo(() => (book && gsis ? similar(book, gsis) : null), [book, gsis]);
  if (!name) return <><button class="link back" onClick={() => history_back()}>‹ Back</button><h1>Player not found</h1></>;
  const owner = l.rosters.find((t) => sid && t.players.includes(sid)); const me = l.rosters.find((t) => t.id === l.myTeam);
  const now = week.value; const line = now && sid ? weekly(l, now)(sid) : undefined;
  const scored = line?.game?.final ? log[0].rows.find((r) => r.week === now)?.pts : undefined;
  const price = history && sid ? priceLine(history, sid, name, values.value.superflex, Number(weeks)) : null;
  const month = history && sid ? change(history, sid, values.value.superflex, 4) : null;
  const games = log[season] ?? log[0]; const latest = seen?.rows ?? [];
  const share = (key: string, label: string, a: string, b: string) => ({ key, label, points: latest.filter((r) => r.g(b) > 0).map((r) => ({ x: r.week, y: (100 * r.g(a)) / r.g(b) })) });
  const usage = (['RB', 'WR', 'TE'].includes(pos) ? [share('s', 'Snaps', 'offense_snaps', 'team_snaps'), share('t', 'Targets', 'targets', 'team_targets'), ...(pos === 'RB' ? [share('c', 'Carries', 'carries', 'team_carries')] : [])] : []).filter((x) => x.points.length > 1 && x.points.some((p) => p.y > 0));
  const about = news ? headlinesFor(news.items, name).slice(0, 4) : [];
  const cols = statCols(pos); const out = missed.reduce((t, m) => t + m[3], 0);
  return (
    <>
      <button class="link back" onClick={() => history_back()}>‹ Back</button>
      <h1><Pos p={pos} /> {name}</h1>
      <p class="sub">{[v ? v.player.t || 'Free agent' : '', v?.player.b && `age ${age(v.player.b)!.toFixed(1)}`, v?.player.y && (v.player.d ? `drafted ${nth(v.player.d)} in ${v.player.y}` : `since ${v.player.y}`), v?.player.inj].filter(Boolean).join(' · ')}</p>
      {l.rosters.length > 0 && <p>{owner ? <>On <b>{owner.id === l.myTeam ? 'your team' : owner.name}</b></> : 'Available'} in {l.name}</p>}
      {me && owner && sid && <button class="btn" onClick={() => { finding.value = { id: sid, mine: owner.id === me.id }; go('trade', 'finder'); }}>{owner.id === me.id ? 'See what they’d bring back' : 'Find a trade for them'}</button>}
      {v && <ValueTiles v={v} />}
      {line && <section class="card"><h2>Week {now}</h2>{line.game ? <div class="row between"><span>{line.game.home ? 'vs' : 'at'} {line.game.opp}{line.oppRank ? `, ${nth(line.oppRank)} most points allowed to ${pos}s` : ''}{line.game.final && <small> Game over</small>}</span><span class="gain"><b class="big">{one(scored ?? line.pts)}</b><small>{scored !== undefined ? 'scored' : line.pts ? `${Math.round(line.low)} to ${Math.round(line.high)}` : line.why}</small></span></div> : <p>{line.why || 'No game'}</p>}{scored === undefined && <p class="note">Points are this app’s own estimate.</p>}</section>}
      {price && price.points.length > 3 && <section class="card"><div class="row between"><h2>Market price</h2>{month && Math.abs(month.now / month.then - 1) >= 0.01 && <small>{month.now > month.then ? 'Up' : 'Down'} {Math.abs((month.now / month.then - 1) * 100).toFixed(0)}% in a month</small>}</div><Segmented label="Range" value={weeks} onChange={setWeeks} options={RANGES} /><PriceChart lines={[price]} /></section>}
      {latest.length > 1 && <section class="card"><h2>{seen!.season} points</h2><PointsChart rows={latest} /></section>}
      {usage.length > 0 && <section class="card"><h2>{seen!.season} usage</h2><Lines label="Share of the team’s total (%)" lines={usage} xText={(x) => `Wk ${x}`} fy={(y) => `${y.toFixed(0)}%`} /></section>}
      {careers.error ? <p class="error" role="alert">{careers.error}</p> : !book ? <p role="status">Loading career…</p> : <>
        {career.length > 0 && <section class="card"><h2>Career</h2><Career list={career} cols={cols} /><p class="note">Regular seasons since {book.seasons[0]}, in this league’s scoring. Finish is by total points at {pos}.</p></section>}
        {['QB', 'RB', 'WR', 'TE', 'K'].includes(pos) && career.length > 0 && <section class="card"><h2>Games missed</h2>
          {missed.length ? <><p>{out} {out === 1 ? 'game' : 'games'} since {Math.max(book.seasons[0], career.at(-1)!.season)}</p><div class="scroll"><table><tbody>{[...missed].reverse().map((m) => <tr key={`${m[0]}-${m[1]}`}><td>{m[0]}, {m[1] === m[2] ? `week ${m[1]}` : `weeks ${m[1]} to ${m[2]}`}</td><td>{m[4] === 'Reserve list' ? 'Reserve list, cause not listed' : m[4]}</td><td class="n">{m[3]}</td></tr>)}</tbody></table></div></> : <p>None since {Math.max(book.seasons[0], career.at(-1)!.season)}.</p>}
          <p class="note">From NFL injury reports and weekly rosters.</p></section>}
        {alike && <section class="card"><h2>Similar past seasons</h2>
          <p>{alike.returned ? <>Players who looked like {name} did in {alike.base.season} ({one(alike.base.ppg)} points a game at {Math.floor(alike.base.age!)}) averaged <b>{one(alike.next)}</b> the next year. {alike.better} of {alike.returned} improved.</> : 'None of the closest matches played much the next year.'}</p>
          <div class="scroll"><table><thead><tr><th>Player</th><th class="n">Age</th><th class="n">Pts/g</th><th class="n">Next year</th></tr></thead><tbody>{alike.matches.map((m) => <tr key={m.season.id}><td><Name id={m.season.id}>{m.season.name}</Name> <small>{m.season.season}</small></td><td class="n">{Math.floor(m.season.age!)}</td><td class="n">{one(m.season.ppg)}</td><td class="n">{m.next ? <><b>{one(m.next.ppg)}</b> <small>{signed(m.next.ppg - m.season.ppg)}</small></> : <small>Didn’t play</small>}</td></tr>)}</tbody></table></div>
          <p class="note">Matched on position, age, scoring and usage since {book.seasons[0]}. History, not a forecast: in tests on 2022 to 2025, matches got the direction right about two times in three.</p></section>}</>}
      {about.length > 0 && <Headlines items={about} />}
      {games?.rows.length > 0 && <section class="card"><h2>Game log</h2>{log.filter((s) => s.rows.length).length > 1 && <Segmented label="Season" value={String(season)} onChange={(x) => setSeason(Number(x))} options={log.map((s, i) => [String(i), String(s.season)] as [string, string]).filter(([i]) => log[Number(i)].rows.length)} />}<GameLog rows={games.rows} pos={pos} /></section>}
      {!seen && !career.length && book && <section class="card"><p>No NFL games yet.</p></section>}
    </>
  );
}
const history_back = () => { if (window.history.length > 1) window.history.back(); else go('players'); };
function Career({ list, cols }: { list: Season[]; cols: ReturnType<typeof statCols> }) {
  return <div class="scroll"><table><thead><tr><th>Season</th><th class="n">G</th><th class="n">Pts/g</th><th class="n">Finish</th>{cols.map(([n]) => <th key={n} class="n">{n}</th>)}</tr></thead><tbody>{list.map((s) => <tr key={s.season}><td>{s.season} <small>{s.team}</small></td><td class="n">{s.games}</td><td class="n"><b>{one(s.ppg)}</b></td><td class="n">{s.pos}{s.rank}</td>{cols.map(([n, f]) => <td key={n} class="n">{fmt(f(s.get))}</td>)}</tr>)}</tbody></table></div>;
}
export const Headlines = ({ items }: { items: Headline[] }) => <section class="card"><h2>Headlines</h2>{items.map((x) => <a key={x.u} class="headline" href={x.u} target="_blank" rel="noopener"><b>{x.t}</b><small>{x.d}</small><small>ESPN{x.at ? `, ${new Date(x.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}</small></a>)}</section>;
