import { useMemo, useState } from 'preact/hooks';
import { careerBook, similar, type Season } from '../lib/career';
import { age, loadCareers, loadHistory } from '../lib/data';
import { compileSeason } from '../lib/scoring';
import { finding, go, league, values, week, weekly } from '../state';
import { Card, Empty, Face, fmt, Hero, Info, join, Name, nth, one, Oops, Segmented, signed, Skeleton, tone } from './bits';
import { Lines } from './charts';
import { Icon } from './icons';
import { useLoad } from './load';
import { statCols, usePlayer } from './player';
import { GameLog, PointsChart, ValueFigures } from './PlayerSheet';
import { change, PriceChart, priceLine, RANGES } from './Prices';

const history_back = () => { if (window.history.length > 1) window.history.back(); else go('players'); };
export function PlayerPage({ id }: { id: string }) {
  const { sid, gsis, v, log, seen, pos, name } = usePlayer(id); const l = league.value;
  const [view, setView] = useState<'now' | 'games' | 'career'>('now'); const [weeks, setWeeks] = useState('52'); const [season, setSeason] = useState(0);
  const history = useLoad(sid ? loadHistory : null, 'history').data; const careers = useLoad(loadCareers, 'careers');
  const book = useMemo(() => (careers.data ? careerBook(careers.data, compileSeason(l.scoring)) : null), [careers.data, l]);
  const career = (gsis && book?.byId.get(gsis)) || []; const missed = (gsis && book?.missed[gsis]) || [];
  const alike = useMemo(() => (book && gsis ? similar(book, gsis) : null), [book, gsis]);
  if (!name) return <><Hero title="Player" back={history_back} /><Empty icon="search" title="Player not found" /></>;
  const owner = l.rosters.find((t) => sid && t.players.includes(sid)); const me = l.rosters.find((t) => t.id === l.myTeam);
  const now = week.value; const line = now && sid ? weekly(l, now)(sid) : undefined;
  const scored = line?.game?.final ? log[0].rows.find((r) => r.week === now)?.pts : undefined;
  const price = history && sid ? priceLine(history, sid, name, values.value.superflex, Number(weeks)) : null;
  const month = history && sid ? change(history, sid, values.value.superflex, 4) : null; const moved = month ? month.now / month.then - 1 : 0;
  const games = log[season]?.rows.length ? log[season] : log.find((s) => s.rows.length); const latest = seen?.rows ?? [];
  const share = (key: string, label: string, a: string, b: string) => ({ key, label, points: latest.filter((r) => r.g(b) > 0).map((r) => ({ x: r.week, y: (100 * r.g(a)) / r.g(b) })) });
  const usage = (['RB', 'WR', 'TE'].includes(pos) ? [share('s', 'Snaps', 'offense_snaps', 'team_snaps'), share('t', 'Targets', 'targets', 'team_targets'), ...(pos === 'RB' ? [share('c', 'Carries', 'carries', 'team_carries')] : [])] : []).filter((x) => x.points.length > 1 && x.points.some((p) => p.y > 0));
  const cols = statCols(pos); const out = missed.reduce((t, m) => t + m[3], 0); const since = book && Math.max(book.seasons[0], career.at(-1)?.season ?? 0);
  return (
    <>
      <Hero title={<span class="sr">{name}</span>} back={history_back} right={me && owner && sid ? <button class="pill lit" onClick={() => { finding.value = { id: sid, mine: owner.id === me.id }; go('trade', 'finder'); }}><Icon n="trade" size={18} />{owner.id === me.id ? 'Shop' : 'Trade for'}</button> : undefined}>
        <div class="player"><Face big id={sid ?? id} pos={pos} name={name} /><div class="grow"><h1 aria-hidden="true">{name}</h1><p>{join(pos, v ? v.player.t || 'Free agent' : '', v?.player.b && `Age ${age(v.player.b)!.toFixed(1)}`)}</p><p>{l.rosters.length > 0 && (owner ? (owner.id === l.myTeam ? 'On your team' : `On ${owner.name}`) : 'Available')}</p></div></div>
        <Segmented label="Show" value={view} onChange={setView} options={[['now', 'Now'], ['games', 'Games'], ['career', 'Career']]} />
      </Hero>
      {view === 'now' && <>
        {v ? <Card>{v.player.inj && <p class="warn">{v.player.inj}</p>}<ValueFigures v={v} /></Card> : <Card><p class="hint">Not on an NFL roster now.</p></Card>}
        {line && <Card flush><div class="line"><span class="grow"><b>Week {now}</b><small>{line.game ? join(`${line.game.home ? 'vs' : 'at'} ${line.game.opp}`, line.oppRank && `${nth(line.oppRank)} most points to ${pos}s`) : line.why || 'No game'}</small></span>{line.game && <span class="num"><b>{one(scored ?? line.pts)}</b><small>{scored !== undefined ? 'scored' : line.pts ? 'our estimate' : line.why}</small></span>}</div></Card>}
        {price && price.points.length > 3 && <Card title="Market price" end={Math.abs(moved) >= 0.01 && <span class={`gain ${tone(moved, 0)}`}>{moved > 0 ? 'Up' : 'Down'} {Math.abs(moved * 100).toFixed(0)}% this month</span>}><PriceChart lines={[price]} /><Segmented label="Range" value={weeks} onChange={setWeeks} options={RANGES} /></Card>}
        {usage.length > 0 && <Card title={`${seen!.season} usage`} end={<Info title="Usage"><p>The share of the team’s snaps, targets and carries that went to {name} each week.</p></Info>}><Lines label="Share of the team (%)" lines={usage} xText={(x) => `Wk ${x}`} fy={(y) => `${y.toFixed(0)}%`} /></Card>}</>}
      {view === 'games' && (games ? <>
        {log.filter((s) => s.rows.length).length > 1 && <Segmented label="Season" value={String(log.indexOf(games))} onChange={(x) => setSeason(Number(x))} options={log.map((s, i) => [String(i), String(s.season)] as [string, string]).filter(([i]) => log[Number(i)].rows.length)} />}
        {games.rows.length > 1 && <Card><PointsChart rows={games.rows} /></Card>}<Card title="Game log"><GameLog rows={games.rows} pos={pos} /></Card></> : <Empty icon="stats" title="No recent games">Nothing in the last two seasons.</Empty>)}
      {view === 'career' && (careers.error ? <Oops>{careers.error}</Oops> : !book ? <Card flush><Skeleton label="Loading career" /></Card> : <>
        {career.length > 0 ? <Card title="Seasons" end={<Info title="Seasons"><p>Regular seasons since {book.seasons[0]}, in this league’s scoring. Finish is by total points at {pos}.</p></Info>}>{v?.player.y && <p class="hint">{v.player.d ? `Drafted ${nth(v.player.d)} in ${v.player.y}` : `In the NFL since ${v.player.y}`}</p>}<Career list={career} cols={cols} /></Card> : <Empty icon="players" title="No NFL games yet" />}
        {alike && <Card title="Similar seasons" end={<Info title="Similar seasons"><p>Matched on position, age, scoring and usage since {book.seasons[0]}.</p><p>This is history, not a forecast. In tests on 2022 to 2025, matches got the direction right about two times in three.</p></Info>}>
          {alike.returned ? <><div class="deltas"><div><span>{alike.base.season}</span><b>{one(alike.base.ppg)}</b><small>{name}, pts a game</small></div><div><span>Year after</span><b class={tone(alike.next - alike.base.ppg)}>{one(alike.next)}</b><small>players like that</small></div></div><p class="hint center">{alike.better} of {alike.returned} improved</p></> : <p class="hint">None of the closest matches played much the next year.</p>}
          <details><summary>See the matches</summary><div class="scroll"><table><thead><tr><th>Player</th><th class="n">Age</th><th class="n">Pts</th><th class="n">Next</th></tr></thead><tbody>{alike.matches.map((m) => <tr key={m.season.id}><td><Name id={m.season.id}>{m.season.name}</Name> <small>{m.season.season}</small></td><td class="n">{Math.floor(m.season.age!)}</td><td class="n">{one(m.season.ppg)}</td><td class="n">{m.next ? <><b>{one(m.next.ppg)}</b> <small>{signed(m.next.ppg - m.season.ppg)}</small></> : <small>Didn’t play</small>}</td></tr>)}</tbody></table></div></details></Card>}
        {['QB', 'RB', 'WR', 'TE', 'K'].includes(pos) && career.length > 0 && <Card title="Games missed" end={<b class="big">{out}</b>}><p class="hint">Since {since}, from NFL injury reports and weekly rosters</p>
          {missed.length > 0 && <details><summary>See each absence</summary><table><tbody>{[...missed].reverse().map((m) => <tr key={`${m[0]}-${m[1]}`}><td>{m[4] === 'Reserve list' ? 'Reserve list, cause not listed' : m[4]}<br /><small>{m[0]}, {m[1] === m[2] ? `week ${m[1]}` : `weeks ${m[1]} to ${m[2]}`}</small></td><td class="n"><b>{m[3]}</b></td></tr>)}</tbody></table></details>}</Card>}</>)}
    </>
  );
}
function Career({ list, cols }: { list: Season[]; cols: ReturnType<typeof statCols> }) {
  return <div class="scroll"><table><thead><tr><th>Season</th><th class="n">Pts/g</th><th class="n">Finish</th><th class="n">G</th>{cols.map(([n]) => <th key={n} class="n">{n}</th>)}</tr></thead><tbody>{list.map((s) => <tr key={s.season}><td class="nowrap">{s.season} <small>{s.team}</small></td><td class="n"><b>{one(s.ppg)}</b></td><td class="n">{s.pos}{s.rank}</td><td class="n">{s.games}</td>{cols.map(([n, f]) => <td key={n} class="n">{fmt(f(s.get))}</td>)}</tr>)}</tbody></table></div>;
}
