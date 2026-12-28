import { useState } from 'preact/hooks';
import { age, loadHistory } from '../lib/data';
import type { Valued } from '../lib/values';
import { asset, finding, go, goPlayer, league, openPlayer, values } from '../state';
import { Face, Figures, fmt, join, one, Pos, Segmented, Sheet } from './bits';
import { Lines } from './charts';
import { Icon } from './icons';
import { useLoad } from './load';
import { statCols, usePlayer, type LogRow } from './player';
import { PriceChart, priceLine } from './Prices';

export const ValueFigures = ({ v }: { v: Valued }) => <Figures items={[['Value', fmt(v.value), `${v.pos}${v.posRank}`], ['Points', one(v.form.proj), 'a game'], ['Win now', fmt(v.season)], ['Long term', fmt(v.dynasty)]]} />;
export function GameLog({ rows, pos }: { rows: LogRow[]; pos: string }) {
  const cols = statCols(pos);
  return (
    <div class="scroll"><table><thead><tr><th>Week</th><th class="n">Pts</th>{cols.map(([n]) => <th key={n} class="n">{n}</th>)}</tr></thead>
      <tbody>{[...rows].reverse().map((r) => <tr key={r.week}><td class="nowrap">{r.week} <small>{r.opp}</small></td><td class="n"><b>{one(r.pts)}</b></td>{cols.map(([n, f]) => <td key={n} class="n">{f(r.g)}</td>)}</tr>)}</tbody></table></div>
  );
}
export const PointsChart = ({ rows }: { rows: LogRow[] }) => <Lines label="Fantasy points" lines={[{ key: 'p', label: 'Points', points: rows.map((r) => ({ x: r.week, y: r.pts })) }]} xText={(x) => `Wk ${x}`} fy={one} />;

/** The quick look at a player, from any list. */
export function PlayerSheet({ id }: { id: string }) {
  const { sid, v, log, seen, pos, name } = usePlayer(id); const [view, setView] = useState<'points' | 'price' | 'games'>('points');
  const history = useLoad(sid ? loadHistory : null, 'history').data; const l = league.value;
  const price = sid && history ? priceLine(history, sid, name ?? '', values.value.superflex, 52) : null; const hasPrice = !!price && price.points.length > 3;
  const owner = l.rosters.find((t) => sid && t.players.includes(sid)); const me = l.rosters.find((t) => t.id === l.myTeam);
  const season = log.find((s) => s.rows.length); const close = () => { openPlayer.value = null; };
  return (
    <Sheet title={<span class="sr">{name ?? 'Player'}</span>} onClose={close}
      foot={(shut) => <div class="btns">{me && owner && sid && asset(sid) && <button class="btn" onClick={() => { shut(); finding.value = { id: sid, mine: owner.id === me.id }; go('trade', 'finder'); }}><Icon n="trade" size={20} />{owner.id === me.id ? 'Shop' : 'Trade for'}</button>}<button class="btn primary" onClick={() => goPlayer(id)}>Full profile</button></div>}>
      <div class="player"><Face big id={sid ?? id} pos={pos} name={name ?? '?'} /><div class="grow"><b class="big">{name ?? 'Player'}</b><p><Pos p={pos} />{join(v && (v.player.t || 'Free agent'), v?.player.b && `Age ${Math.floor(age(v.player.b)!)}`)}</p>{l.rosters.length > 0 && <p>{owner ? (owner.id === l.myTeam ? 'On your team' : owner.name) : 'Available'}</p>}</div></div>
      {v?.player.inj && <p class="warn">{v.player.inj}</p>}
      {v && <ValueFigures v={v} />}
      {season ? <><Segmented label="Show" value={view === 'price' && !hasPrice ? 'points' : view} onChange={setView} options={[['points', 'Points'], ...(hasPrice ? [['price', 'Price'] as ['price', string]] : []), ['games', 'Games']]} />
        {view === 'price' && hasPrice ? <PriceChart lines={[price]} /> : view === 'games' ? <GameLog rows={season.rows} pos={pos} /> : season.rows.length > 1 ? <PointsChart rows={season.rows} /> : <GameLog rows={season.rows} pos={pos} />}
        {view !== 'price' && <p class="hint center">{season.season} season</p>}</> : !seen && <p class="hint center">No games in the last two seasons.</p>}
      {values.value.superflex && v && <p class="hint center">Includes <a href="https://www.dynastydealer.com" target="_blank" rel="noopener">Values by Dynasty Dealer</a></p>}
    </Sheet>
  );
}
