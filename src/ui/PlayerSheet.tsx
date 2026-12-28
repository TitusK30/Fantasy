import { age, loadHistory } from '../lib/data';
import { goPlayer, openPlayer, values } from '../state';
import { fmt, one, Pos, Sheet } from './bits';
import { Lines } from './charts';
import { useLoad } from './load';
import { statCols, usePlayer, type LogRow } from './player';
import { PriceChart, priceLine } from './Prices';
import type { Valued } from '../lib/values';

export const ValueTiles = ({ v }: { v: Valued }) => (
  <dl class="tiles">
    <div><dt>Value here</dt><dd>{fmt(v.value)}</dd><small>{v.pos}{v.posRank}, {v.rank} overall</small></div>
    <div><dt>Projected</dt><dd>{one(v.form.proj)}</dd><small>points a game</small></div>
    <div><dt>This season</dt><dd>{fmt(v.season)}</dd><small>win-now value</small></div>
    <div><dt>Long term</dt><dd>{fmt(v.dynasty)}</dd><small>{Math.abs(v.adj - 1) < 0.02 ? 'market price' : `${v.adj > 1 ? '+' : '−'}${Math.abs((v.adj - 1) * 100).toFixed(0)}% for this league`}</small></div>
  </dl>
);
export function GameLog({ rows, pos }: { rows: LogRow[]; pos: string }) {
  const cols = statCols(pos);
  return (
    <div class="scroll"><table><thead><tr><th>Week</th><th class="n">Pts</th>{cols.map(([n]) => <th key={n} class="n">{n}</th>)}</tr></thead>
      <tbody>{[...rows].reverse().map((r) => <tr key={r.week}><td>{r.week} vs {r.opp}</td><td class="n"><b>{one(r.pts)}</b></td>{cols.map(([n, f]) => <td key={n} class="n">{f(r.g)}</td>)}</tr>)}</tbody></table></div>
  );
}
export const PointsChart = ({ rows }: { rows: LogRow[] }) => <Lines label="Fantasy points" lines={[{ key: 'p', label: 'Points', points: rows.map((r) => ({ x: r.week, y: r.pts })) }]} xText={(x) => `Wk ${x}`} fy={one} />;

export function PlayerSheet({ id }: { id: string }) {
  const { sid, v, log, seen, pos, name } = usePlayer(id);
  const history = useLoad(sid ? loadHistory : null, 'history').data;
  const price = sid && history ? priceLine(history, sid, name ?? '', values.value.superflex, 52) : null;
  return (
    <Sheet title={<><Pos p={pos} /> {name ?? 'Player'}</>} onClose={() => { openPlayer.value = null; }}>
      {v && <p class="sub">{[v.player.t || 'Free agent', v.player.b && `age ${age(v.player.b)!.toFixed(1)}`, v.player.inj].filter(Boolean).join(' · ')}</p>}
      <button class="btn primary" onClick={() => goPlayer(id)}>Open full page</button>
      {v && <ValueTiles v={v} />}
      {price && price.points.length > 3 && <section><h3>Market price, last year</h3><PriceChart lines={[price]} /></section>}
      {log.filter((s) => s.rows.length).map((s, i) => <section key={s.season}><h3>{s.season}</h3>{i === 0 && s.rows.length > 1 && <PointsChart rows={s.rows} />}<GameLog rows={s.rows} pos={pos} /></section>)}
      {!seen && <p>No games in the last two seasons.</p>}
    </Sheet>
  );
}
