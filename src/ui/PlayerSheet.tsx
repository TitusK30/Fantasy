import { useMemo } from 'preact/hooks';
import { age, loadHistory, players, recent } from '../lib/data';
import { openPlayer, rule, values } from '../state';
import { fmt, one, Pos, Sheet } from './bits';
import { Lines } from './charts';
import { useLoad } from './load';

export function PlayerSheet({ id }: { id: string }) {
  // Explorer rows carry nflverse ids; everything else uses Sleeper ids.
  const sid = players.value[id] ? id : Object.keys(players.value).find((k) => players.value[k].g === id);
  const v = sid ? values.value.byId.get(sid) : undefined;
  const gsis = sid ? players.value[sid].g : id;
  const log = useMemo(() => recent.value.map((s) => {
    const k = s.players.findIndex((p) => p.id === gsis);
    const c = s.cols; const rows = [];
    for (let i = 0; i < c.player.length; i++) if (c.player[i] === k) {
      const g = (col: string) => ((c[col] as number[] | undefined)?.[i] ?? 0);
      rows.push({ week: c.week[i], opp: c.opp[i], pts: rule.value(g, s.players[k].p), g });
    }
    return { season: s.season, name: s.players[k]?.n, pos: s.players[k]?.p, rows: rows.sort((a, b) => a.week - b.week) };
  }), [gsis, rule.value, recent.value]);
  const history = useLoad(sid ? loadHistory : null, 'history').data;
  const price = (sid && history?.players[sid]?.[values.value.superflex ? 1 : 0].map((y, i) => ({ x: Date.parse(history.weeks[i]), y })).filter((p) => p.y).slice(-52)) || [];
  const seen = log.find((s) => s.rows.length);
  const pos = v?.pos ?? seen?.pos ?? '';
  const cols: [string, (g: (c: string) => number) => number][] = pos === 'QB' ? [['Pass yd', (g) => g('passing_yards')], ['Pass TD', (g) => g('passing_tds')], ['Int', (g) => g('passing_interceptions')], ['Rush yd', (g) => g('rushing_yards')]]
    : pos === 'RB' ? [['Car', (g) => g('carries')], ['Rush yd', (g) => g('rushing_yards')], ['Rec', (g) => g('receptions')], ['TD', (g) => g('rushing_tds') + g('receiving_tds')]]
      : pos === 'WR' || pos === 'TE' ? [['Tgt', (g) => g('targets')], ['Rec', (g) => g('receptions')], ['Yds', (g) => g('receiving_yards')], ['TD', (g) => g('rushing_tds') + g('receiving_tds')]]
        : pos === 'K' ? [['FG', (g) => g('fg_made')], ['FGA', (g) => g('fg_att')], ['XP', (g) => g('pat_made')]]
          : pos === 'DEF' ? [['Pts alw', (g) => g('points_allowed')], ['Sacks', (g) => g('def_sacks')], ['Int', (g) => g('def_interceptions')]]
            : [['Solo', (g) => g('def_tackles_solo') + g('def_tackles_with_assist')], ['Ast', (g) => g('def_tackle_assists')], ['Sacks', (g) => g('def_sacks')], ['Int', (g) => g('def_interceptions')]];
  return (
    <Sheet title={<><Pos p={pos} /> {v?.player.n ?? seen?.name ?? 'Player'}</>} onClose={() => { openPlayer.value = null; }}>
      {v && <>
        <p class="sub">{[v.player.t || 'Free agent', v.player.b && `age ${age(v.player.b)!.toFixed(1)}`, v.player.inj].filter(Boolean).join(' · ')}</p>
        <dl class="tiles">
          <div><dt>Value here</dt><dd>{fmt(v.value)}</dd><small>{v.pos}{v.posRank}, {v.rank} overall</small></div>
          <div><dt>Projected</dt><dd>{one(v.form.proj)}</dd><small>points a game</small></div>
          <div><dt>This season</dt><dd>{fmt(v.season)}</dd><small>win-now value</small></div>
          <div><dt>Long term</dt><dd>{fmt(v.dynasty)}</dd><small>{Math.abs(v.adj - 1) < 0.02 ? 'market price' : `${v.adj > 1 ? '+' : '−'}${Math.abs((v.adj - 1) * 100).toFixed(0)}% for this league`}</small></div>
        </dl>
        {price.length > 3 && <section><h3>Market price, last year</h3><Lines label="Price" lines={[{ key: 'v', label: 'Price', points: price }]} xText={(x) => new Date(x).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' })} fy={fmt} /></section>}</>}
      {log.filter((s) => s.rows.length).map((s, i) => (
        <section key={s.season}><h3>{s.season}</h3>
          {i === 0 && s.rows.length > 1 && <Lines label="Fantasy points" lines={[{ key: 'p', label: 'Points', points: s.rows.map((r) => ({ x: r.week, y: r.pts })) }]} xText={(x) => `Wk ${x}`} fy={one} />}
          <div class="scroll"><table><thead><tr><th>Week</th><th class="n">Pts</th>{cols.map(([n]) => <th key={n} class="n">{n}</th>)}</tr></thead>
            <tbody>{[...s.rows].reverse().map((r) => <tr key={r.week}><td>{r.week} vs {r.opp}</td><td class="n"><b>{one(r.pts)}</b></td>{cols.map(([n, f]) => <td key={n} class="n">{f(r.g)}</td>)}</tr>)}</tbody></table></div>
        </section>))}
      {!seen && <p>No games in the last two seasons.</p>}
    </Sheet>
  );
}
