import { signal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { meta, players } from '../lib/data';
import { DEFAULT_COLS, formatStat, GROUPS, newQuery, noSituation, run, statById, STATS, type Query, type Result, type Situation } from '../lib/explore';
import { go, league, openPlayer, rule } from '../state';
import { Chips, cx, Face, Hero, Name, Num, Oops, Pick, Pos, PosFilter, Segmented, Sheet, Skeleton, Switch } from './bits';
import { Bars, Histogram, Lines, Scatter } from './charts';
import { Icon } from './icons';
import { sleeperId } from './player';

export type Chart = 'table' | 'bars' | 'scatter' | 'trend' | 'spread';
export interface View { q: Query; cols: string[]; sort: string; desc: boolean; chart: Chart; x: string; y: string }
const KEY = 'views';
const read = (): Record<string, View> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
const saved = signal(read());
const keep = (v: Record<string, View>) => { saved.value = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage full */ } };
const view = signal<View | null>(null);
export const openView = (v: View) => { view.value = v; go('stats'); };
export const start = (season: number): View => ({ q: newQuery(season), cols: DEFAULT_COLS.ALL, sort: 'fpts', desc: true, chart: 'table', x: 'opps', y: 'fppg' });

const PRESETS: [string, (s: number) => View][] = [
  ['Points leaders', start],
  ['Target hogs', (s) => ({ ...start(s), q: { ...newQuery(s), pos: ['WR', 'TE'], minGames: 6 }, cols: DEFAULT_COLS.WR, sort: 'target_share', chart: 'scatter', x: 'target_share', y: 'fppg' })],
  ['Red zone backs', (s) => ({ ...start(s), q: { ...newQuery(s), pos: ['RB'], minGames: 4 }, cols: ['games', 'rz_opps', 'gl_carries', 'rz_targets', 'total_tds', 'fppg'], sort: 'rz_opps', chart: 'bars' })],
  ['Third-down targets', (s) => ({ ...start(s), q: { ...newQuery(s), pos: ['RB', 'WR', 'TE'], sit: { ...noSituation(), downs: [3] } }, cols: ['games', 'targets', 'receptions', 'receiving_yards', 'receiving_first_downs', 'catch_rate'], sort: 'targets' })],
  ['Best matchups for WRs', (s) => ({ ...start(s), q: { ...newQuery(s), unit: 'against', pos: ['WR'], per: 'game' }, cols: ['games', 'fpts', 'targets', 'receptions', 'receiving_yards', 'receiving_tds'], sort: 'fpts', chart: 'bars' })],
  ['Steady QBs', (s) => ({ ...start(s), q: { ...newQuery(s), pos: ['QB'], minGames: 6 }, cols: ['games', 'fppg', 'fp_sd', 'boom', 'epa_drop'], sort: 'fppg', chart: 'scatter', x: 'fp_sd', y: 'fppg' })],
  ['Biggest games since 2016', () => ({ ...start(meta.value!.season), q: { ...newQuery(meta.value!.season), unit: 'game', seasonFrom: Math.min(...meta.value!.seasons), games: 'all' }, cols: ['fpts', 'scrimmage', 'total_tds', 'receptions', 'passing_yards', 'passing_tds'] })],
];
const TEAMS = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
const statOptions = STATS.map((s) => [s.id, `${s.group}: ${s.label}`] as [string, string]);
const byPos = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'];

export function StatsPage() {
  const m = meta.value!;
  if (!view.value) view.value = start(m.season);
  const v = view.value;
  const set = (o: Partial<View>) => { view.value = { ...view.value!, ...o }; };
  const setQ = (o: Partial<Query>) => set({ q: { ...view.value!.q, ...o } });
  const [rows, setRows] = useState<Result[] | null>(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<'filters' | 'cols' | 'axes' | 'views' | null>(null);
  const [limit, setLimit] = useState(50);
  const l = league.value;
  const ids = useMemo(() => {
    const g = (list: string[]) => new Set(list.map((id) => players.value[id]?.g ?? id));
    return { mine: g(l.rosters.find((t) => t.id === l.myTeam)?.players ?? []), taken: g(l.rosters.flatMap((t) => t.players)) };
  }, [l, players.value]);
  const [trend, setTrend] = useState<Result[]>([]);

  useEffect(() => {
    let live = true;
    setError('');
    const ctx = { rule: rule.value, rosterIds: v.q.roster === 'mine' ? ids.mine : null, excludeIds: v.q.roster === 'free' ? ids.taken : null };
    run(v.q, ctx).then((r) => { if (live) { setRows(r); setLimit(50); } }, (e: Error) => { if (live) { setRows([]); setError(`${e.message}. Check your connection.`); } });
    return () => { live = false; };
  }, [v.q, rule.value, ids]);

  const sorted = useMemo(() => {
    const k = (r: Result) => { const x = r.value(v.sort); return Number.isFinite(x) ? x : v.desc ? -Infinity : Infinity; };
    return [...(rows ?? [])].sort((a, b) => (v.desc ? k(b) - k(a) : k(a) - k(b)));
  }, [rows, v.sort, v.desc]);
  const per = v.q.per === 'game';
  const f = (s: string) => (x: number) => formatStat(s, x, per);
  const label = (s: string) => statById.get(s)!.label + (per && !statById.get(s)!.rate ? ' per game' : '');
  const who = (r: Result) => [r.team !== r.name && !r.name.startsWith('vs ') && r.team, v.q.unit === 'game' ? `${r.season} wk ${r.week} vs ${r.opp}` : v.q.seasonFrom !== v.q.seasonTo && v.q.unit !== 'range' && r.season].filter(Boolean).join(' ');
  const click = (r: Result) => (r.pos ? () => { openPlayer.value = r.id; } : undefined);

  // Trend lines follow the top five players through the same filters, week by week or season by season.
  const oneSeason = v.q.seasonFrom === v.q.seasonTo;
  useEffect(() => {
    if (v.chart !== 'trend' || !rows) return;
    let live = true;
    const teamUnit = v.q.unit === 'team' || v.q.unit === 'against';
    if (teamUnit && !oneSeason) { run(v.q, { rule: rule.value }).then((r) => live && setTrend(r)); return () => { live = false; }; }
    const keep = new Set(sorted.slice(0, 40).map((r) => r.id));
    const q: Query = { ...v.q, stats: [], minGames: 1, unit: oneSeason ? 'game' : 'season', roster: '' };
    run(q, { rule: rule.value, rosterIds: teamUnit ? null : keep }).then((r) => live && setTrend(r));
    return () => { live = false; };
  }, [v.chart, v.q, sorted, rule.value]);
  const lines = useMemo(() => {
    const top: Result[] = [];
    for (const r of sorted) if (!top.some((t) => t.id === r.id) && top.length < 5) top.push(r);
    return top.map((t) => ({ key: t.id, label: t.name, points: trend.filter((r) => r.id === t.id).map((r) => ({ x: oneSeason ? r.week ?? r.season : r.season, y: r.value(v.sort) })).filter((p) => Number.isFinite(p.y)).sort((a, b) => a.x - b.x) })).filter((x) => x.points.length);
  }, [trend, sorted, v.sort, oneSeason]);

  const posSeries = v.q.pos.length && v.q.pos.length <= 3 && v.q.unit !== 'team' && v.q.unit !== 'against' ? v.q.pos : [];
  const good = (r: Result, ...s: string[]) => s.every((x) => Number.isFinite(r.value(x)));
  const dots = sorted.slice(0, 250).filter((r) => good(r, v.x, v.y)).map((r) => ({ key: r.key, label: v.q.unit === 'game' ? `${r.name} wk ${r.week}` : r.name, x: r.value(v.x), y: r.value(v.y), series: Math.max(0, posSeries.indexOf(r.pos)), onClick: click(r) }));
  const chips = activeFilters(v.q, setQ);
  const title = { season: 'Player seasons', range: 'Players, seasons combined', game: 'Single games', team: 'NFL teams', against: 'Defenses, by what they allow' }[v.q.unit] + (oneSeason ? `, ${v.q.seasonFrom}` : `, ${v.q.seasonFrom} to ${v.q.seasonTo}`);

  const list = Object.entries(saved.value);
  const only = (p: string) => { const cols = DEFAULT_COLS[p || 'ALL']; set({ q: { ...v.q, pos: p ? [p] : ['QB', 'RB', 'WR', 'TE'] }, cols, sort: cols.includes(v.sort) ? v.sort : 'fpts' }); };
  const count = rows && rows.length > 0 ? `${rows.length.toLocaleString('en-US')} results${v.chart === 'bars' && rows.length > 25 ? ', top 25 shown' : v.chart === 'scatter' && rows.length > 250 ? ', top 250 shown' : v.chart === 'trend' ? ', top 5 shown' : ''}` : '';
  return (
    <>
      <Hero title="Stats" sub={title} right={<button class="pill" onClick={() => setSheet('views')}><Icon n="bolt" size={18} />Views</button>} info={<><p>Every season since {Math.min(...m.seasons)}. Fantasy points use {l.name} scoring.</p><p>Tap a column heading to sort by it, or a player to open them.</p><p>Play filters, like third down or the red zone, rebuild every stat from only the plays that match. Stats that need whole games are blank while they’re on.</p></>}>
        <Segmented label="Chart type" value={v.chart} onChange={(chart) => set({ chart })} options={CHARTS.map(([k, t]) => [k, <span class="kind"><Icon n={k} size={20} />{t}</span>, t])} /></Hero>
      <div class="tools"><button onClick={() => setSheet('filters')}><Icon n="filter" size={20} />Filters{chips.length > 0 && <em>{chips.length}</em>}</button>{v.chart === 'table' ? <button onClick={() => setSheet('cols')}><Icon n="columns" size={20} />Columns</button> : <button onClick={() => setSheet('axes')}><Icon n="sliders" size={20} /><span class="clip">{v.chart === 'scatter' ? 'Stats' : statById.get(v.sort)!.short}</span></button>}</div>
      <PosFilter value={v.q.pos.length === 1 ? v.q.pos[0] : ''} options={byPos} onChange={only} />
      {chips.length > 0 && <div class="chips slide">{chips.map((c) => <button key={c.text} class="chip on" aria-label={`Remove filter: ${c.text}`} onClick={c.clear}>{c.text}<Icon n="close" size={14} /></button>)}</div>}
      {error && <Oops>{error}</Oops>}
      <section class="card flush" aria-busy={rows === null}>
        {rows === null ? <Skeleton rows={8} label="Loading stats" /> : !rows.length ? <p class="blank">Nothing matches these filters. Remove one to see more.</p>
          : v.chart === 'table' ? <Table rows={sorted.slice(0, limit)} v={v} set={set} who={who} f={f} />
            : v.chart === 'bars' ? <><p class="chart-title">{label(v.sort)}</p><Bars items={sorted.slice(0, 25).filter((r) => good(r, v.sort)).map((r) => ({ key: r.key, label: r.name, sub: who(r), value: r.value(v.sort), text: f(v.sort)(r.value(v.sort)), onClick: click(r) }))} /></>
              : v.chart === 'scatter' ? (dots.length > 1 ? <Scatter dots={dots} xLabel={label(v.x)} yLabel={label(v.y)} fx={f(v.x)} fy={f(v.y)} series={posSeries} /> : <p class="blank">These filters leave too few points to plot.</p>)
                : v.chart === 'trend' ? (lines.length ? <Lines lines={lines} label={label(v.sort)} xText={(x) => (oneSeason ? `Wk ${x}` : String(x))} fy={f(v.sort)} /> : <p class="blank">No trend for this view. Pick a player view, or a longer range of seasons.</p>)
                  : <Histogram data={sorted.filter((r) => good(r, v.sort)).map((r) => ({ v: r.value(v.sort), name: `${r.name} ${who(r)}` }))} label={label(v.sort)} f={f(v.sort)} />}
        {v.chart === 'table' && sorted.length > limit && <button class="more" onClick={() => setLimit(limit + 100)}>Show more <Icon n="down" size={18} /></button>}
      </section>
      {count && <p class="hint center">{count}</p>}
      {sheet === 'filters' && <Filters q={v.q} setQ={setQ} count={rows ? rows.length : null} onClose={() => setSheet(null)} />}
      {sheet === 'cols' && <Columns cols={v.cols} onChange={(cols) => set({ cols, sort: cols.includes(v.sort) || !cols.length ? v.sort : cols[0] })} onClose={() => setSheet(null)} />}
      {sheet === 'axes' && <Sheet fit title={v.chart === 'scatter' ? 'Stats to compare' : 'Stat to show'} onClose={() => setSheet(null)}>{v.chart === 'scatter' ? <><Pick label="Across" value={v.x} options={statOptions} onChange={(x) => set({ x })} /><Pick label="Up" value={v.y} options={statOptions} onChange={(y) => set({ y })} /></> : <Pick label="Stat" value={v.sort} options={statOptions} onChange={(sort) => set({ sort })} />}</Sheet>}
      {sheet === 'views' && <Views list={list} onOpen={(x) => { view.value = x; setSheet(null); }} onSave={(n) => { keep({ ...saved.value, [n]: v }); setSheet(null); }} onDelete={(n) => { const { [n]: _, ...rest } = saved.value; keep(rest); }} season={m.season} onClose={() => setSheet(null)} />}
    </>
  );
}
const CHARTS: [Chart, string][] = [['table', 'Table'], ['bars', 'Bars'], ['scatter', 'Scatter'], ['trend', 'Trend'], ['spread', 'Spread']];

/** Ready-made questions, and the ones you've kept. */
function Views({ list, season, onOpen, onSave, onDelete, onClose }: { list: [string, View][]; season: number; onOpen: (v: View) => void; onSave: (name: string) => void; onDelete: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Sheet fit title="Views" onClose={onClose}>
      {list.length > 0 && <div class="list">{list.map(([n, x]) => <div key={n} class="prow"><button class="line" onClick={() => onOpen(x)}><Icon n="save" size={20} /><b class="clip">{n}</b></button><button class="x" aria-label={`Delete ${n}`} onClick={() => onDelete(n)}><Icon n="trash" size={19} /></button></div>)}</div>}
      <div class="list">{PRESETS.map(([n, make]) => { const x = make(season); return <button key={n} class="line" onClick={() => onOpen(x)}><Icon n={x.chart} size={20} /><span class="grow"><b>{n}</b></span><Icon n="next" size={18} /></button>; })}</div>
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name.trim()); }}><input class="grow" value={name} placeholder="Name what’s on screen now" aria-label="Name for this view" onInput={(e) => setName(e.currentTarget.value)} /><button class="btn primary" disabled={!name.trim()}>Save</button></form>
    </Sheet>
  );
}

function Table({ rows, v, set, who, f }: { rows: Result[]; v: View; set: (o: Partial<View>) => void; who: (r: Result) => string; f: (s: string) => (x: number) => string }) {
  return (
    <div class="scroll"><table class="stats">
      <thead><tr><th class="stick">Name</th>{v.cols.map((c) => <th key={c} class="n" aria-sort={v.sort === c ? (v.desc ? 'descending' : 'ascending') : undefined}><button class={cx('sort', v.sort === c && 'on')} title={statById.get(c)!.label} onClick={() => set(v.sort === c ? { desc: !v.desc } : { sort: c, desc: true })}>{statById.get(c)!.short}{v.sort === c ? (v.desc ? ' ↓' : ' ↑') : ''}</button></th>)}</tr></thead>
      <tbody>{rows.map((r) => { const id = sleeperId(r.id) ?? r.id; return <tr key={r.key}><td class="stick"><div>{r.pos && <Face id={id} pos={r.pos} name={r.name} />}<span class="grow">{r.pos ? <Name id={r.id}>{r.name.replace(/^(\p{L})[^\s]*\s/u, '$1. ')}</Name> : <b>{r.name}</b>}<small>{r.pos && <Pos p={r.pos} />}{who(r)}</small></span></div></td>{v.cols.map((c) => <td key={c} class={cx('n', v.sort === c && 'on')}>{f(c)(r.value(c))}</td>)}</tr>; })}</tbody>
    </table></div>
  );
}

function Columns({ cols, onChange, onClose }: { cols: string[]; onChange: (c: string[]) => void; onClose: () => void }) {
  const [g, setG] = useState(GROUPS[0]); const here = (x: string) => STATS.filter((s) => s.group === x && cols.includes(s.id)).length;
  return <Sheet title="Columns" onClose={onClose} foot={(close) => <button class="btn primary wide" onClick={close}>Done, {cols.length} picked</button>}
    head={<div class="chips slide" role="group" aria-label="Kind of stat">{GROUPS.map((x) => <button key={x} class="chip" aria-pressed={x === g} onClick={() => setG(x)}>{x}{here(x) > 0 && <small>{here(x)}</small>}</button>)}</div>}>
    <Chips label={g} value={cols} onChange={onChange} options={STATS.filter((s) => s.group === g).map((s) => [s.id, s.label])} /></Sheet>;
}

const numList = (v: number[]) => v.map(String);
function Filters({ q, setQ, count, onClose }: { count: number | null; q: Query; setQ: (o: Partial<Query>) => void; onClose: () => void }) {
  const seasons = [...meta.value!.seasons].sort((a, b) => b - a).map((s) => [s, String(s)] as [number, string]);
  const weeks = Array.from({ length: 22 }, (_, i) => [i + 1, String(i + 1)] as [number, string]);
  const sit = (o: Partial<Situation>) => setQ({ sit: { ...q.sit, ...o } });
  const s = q.sit; const l = league.value;
  const [part, setPart] = useState<'who' | 'when' | 'game' | 'play'>('who');
  return (
    <Sheet title="Filters" onClose={onClose} foot={(close) => <div class="btns"><button class="btn" onClick={() => setQ({ ...newQuery(meta.value!.season), pos: q.pos })}>Clear all</button><button class="btn primary" onClick={close}>{count === null ? 'Show results' : `Show ${count.toLocaleString('en-US')}`}</button></div>}
      head={<Segmented label="Kind of filter" value={part} onChange={setPart} options={[['who', 'Who'], ['when', 'When'], ['game', 'Game'], ['play', 'Plays']]} />}>
      {part === 'who' && <>
      <Chips label="Positions" value={q.pos} onChange={(pos) => setQ({ pos })} options={byPos.map((p) => [p, p])} />
      <label class="field"><span>Names, separated by commas</span><input value={q.names.join(', ')} placeholder="Chase, Jefferson" onChange={(e) => setQ({ names: e.currentTarget.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></label>
      <div class="grid"><Num label="Youngest age" value={q.ageMin} step={1} placeholder="Any" onChange={(ageMin) => setQ({ ageMin })} /><Num label="Oldest age" value={q.ageMax} step={1} placeholder="Any" onChange={(ageMax) => setQ({ ageMax })} />
        <Pick label="Experience" value={q.rookies ? 'r' : ''} options={[['', 'Anyone'], ['r', 'Rookie seasons']]} onChange={(v) => setQ({ rookies: v === 'r' })} />
        {l.rosters.length > 0 && <Pick label={l.name} value={q.roster} options={[['', 'Everyone'], ['mine', 'My team'], ['free', 'Free agents']]} onChange={(roster) => setQ({ roster })} />}</div>
      <details open={q.teams.length > 0}><summary>Their team</summary><Chips label="Teams" value={q.teams} onChange={(teams) => setQ({ teams })} options={TEAMS.map((t) => [t, t])} /></details>
      <details open={q.opps.length > 0}><summary>Opponent</summary><Chips label="Opponents" value={q.opps} onChange={(opps) => setQ({ opps })} options={TEAMS.map((t) => [t, t])} /></details>
      <h3>Stat limits</h3>
      {q.stats.map((x, i) => { const edit = (o: Partial<typeof x>) => setQ({ stats: q.stats.map((y, k) => (k === i ? { ...y, ...o } : y)) }); return (
        <div key={i} class="stat-filter"><select aria-label="Stat" value={x.stat} onChange={(e) => edit({ stat: e.currentTarget.value })}>{statOptions.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <select aria-label="Comparison" value={x.op} onChange={(e) => edit({ op: e.currentTarget.value as '>=' })}><option value=">=">at least</option><option value="<=">at most</option></select>
          <input aria-label="Value" type="number" inputMode="decimal" step="any" value={x.value} onChange={(e) => edit({ value: Number(e.currentTarget.value) })} /><button class="x" aria-label="Remove" onClick={() => setQ({ stats: q.stats.filter((_, k) => k !== i) })}><Icon n="close" size={18} /></button></div>); })}
      <button class="btn" onClick={() => setQ({ stats: [...q.stats, { stat: 'targets', op: '>=', value: 50 }] })}>Add a stat filter</button>
      </>}
      {part === 'when' && <>
      <div class="grid"><Pick label="Each row is" value={q.unit} onChange={(v) => setQ({ unit: v as Query['unit'] })} options={[['season', 'A player’s season'], ['range', 'A player, all seasons together'], ['game', 'A single game'], ['team', 'An NFL team'], ['against', 'A defense they faced']]} />
        <Pick label="Counting stats" value={q.per} onChange={(v) => setQ({ per: v as Query['per'] })} options={[['total', 'Totals'], ['game', 'Per game']]} /></div>
      <div class="grid"><Pick label="From season" value={q.seasonFrom} options={seasons} onChange={(v) => setQ({ seasonFrom: +v, seasonTo: Math.max(+v, q.seasonTo) })} /><Pick label="To season" value={q.seasonTo} options={seasons} onChange={(v) => setQ({ seasonTo: +v, seasonFrom: Math.min(+v, q.seasonFrom) })} />
        <Pick label="From week" value={q.weekFrom} options={weeks} onChange={(v) => setQ({ weekFrom: +v })} /><Pick label="To week" value={q.weekTo} options={weeks} onChange={(v) => setQ({ weekTo: +v })} />
        <Pick label="Games" value={q.games} onChange={(v) => setQ({ games: v as Query['games'] })} options={[['reg', 'Regular season'], ['post', 'Playoffs'], ['all', 'Both']]} /><Num label="At least this many games" value={q.minGames} step={1} onChange={(v) => setQ({ minGames: v ?? 1 })} /></div>
      </>}
      {part === 'game' && <>
      <div class="grid"><Pick label="Venue" value={q.venue} options={[['', 'Any'], ['home', 'Home'], ['away', 'Away']]} onChange={(v) => setQ({ venue: v as Query['venue'] })} /><Pick label="Roof" value={q.roof} options={[['', 'Any'], ['indoor', 'Indoors'], ['outdoor', 'Outdoors']]} onChange={(v) => setQ({ roof: v as Query['roof'] })} />
        <Pick label="Result" value={q.result} options={[['', 'Any'], ['win', 'Wins'], ['loss', 'Losses']]} onChange={(v) => setQ({ result: v as Query['result'] })} /><Pick label="Betting line" value={q.line} options={[['', 'Any'], ['fav', 'Favored'], ['dog', 'Underdog']]} onChange={(v) => setQ({ line: v as Query['line'] })} /></div>
      <div><Switch on={q.cold} onChange={(cold) => setQ({ cold })}>40°F or colder</Switch><Switch on={q.windy} onChange={(windy) => setQ({ windy })}>Wind 15 mph or more</Switch></div>
      </>}
      {part === 'play' && <>
      <p class="hint">Rebuilds every stat from only the plays that match.</p>
      <h3>Down</h3><Chips label="Down" value={numList(s.downs)} onChange={(v) => sit({ downs: v.map(Number) })} options={[['1', '1st down'], ['2', '2nd down'], ['3', '3rd down'], ['4', '4th down']]} />
      <h3>Quarter</h3><Chips label="Quarter" value={numList(s.qtrs)} onChange={(v) => sit({ qtrs: v.map(Number) })} options={[['1', 'Q1'], ['2', 'Q2'], ['3', 'Q3'], ['4', 'Q4'], ['5', 'OT']]} />
      <div class="grid"><Num label="Yards to go, from" value={s.distMin} step={1} placeholder="Any" onChange={(distMin) => sit({ distMin })} /><Num label="Yards to go, to" value={s.distMax} step={1} placeholder="Any" onChange={(distMax) => sit({ distMax })} />
        <Pick label="Field position" value={s.zone} onChange={(v) => sit({ zone: v as Situation['zone'] })} options={[['', 'Anywhere'], ['rz', 'Red zone'], ['gl', 'Inside the 5'], ['mid', 'Opponent’s 21 to 50'], ['own', 'Own half']]} /><Pick label="Score" value={s.score} onChange={(v) => sit({ score: v as Situation['score'] })} options={[['', 'Any'], ['lead', 'Leading'], ['trail', 'Trailing'], ['close', 'Within 8 points']]} />
        <Pick label="Formation" value={s.formation} onChange={(v) => sit({ formation: v as Situation['formation'] })} options={[['', 'Any'], ['gun', 'Shotgun'], ['under', 'Under center']]} /><Pick label="No huddle" value={s.tempo} onChange={(v) => sit({ tempo: v as Situation['tempo'] })} options={[['', 'Any'], ['yes', 'Only no huddle'], ['no', 'Only huddle']]} />
        <Num label="Throw depth, from" value={s.depthMin} step={1} placeholder="Any" onChange={(depthMin) => sit({ depthMin })} /><Num label="Throw depth, to" value={s.depthMax} step={1} placeholder="Any" onChange={(depthMax) => sit({ depthMax })} /></div>
      <h3>Direction</h3><Chips label="Direction" value={numList(s.loc)} onChange={(v) => sit({ loc: v.map(Number) })} options={[['1', 'Left'], ['2', 'Middle'], ['3', 'Right']]} />
      <h3>Run gap</h3><Chips label="Run gap" value={numList(s.gap)} onChange={(v) => sit({ gap: v.map(Number) })} options={[['2', 'Runs at guard'], ['3', 'Runs at tackle'], ['1', 'Runs at end']]} />
      <Switch on={s.twoMin} onChange={(twoMin) => sit({ twoMin })}>Last 2 minutes of a half</Switch>
      </>}
    </Sheet>
  );
}

function activeFilters(q: Query, setQ: (o: Partial<Query>) => void): { text: string; clear: () => void }[] {
  const out: { text: string; clear: () => void }[] = [];
  const add = (on: unknown, text: string, o: Partial<Query>) => { if (on) out.push({ text, clear: () => setQ(o) }); };
  const s = q.sit; const sit = (on: unknown, text: string, o: Partial<Situation>) => add(on, text, { sit: { ...s, ...o } });
  const season = meta.value!.season;
  const range = (a: number | undefined, b: number | undefined, unit: string) => (a !== undefined && b !== undefined ? `${a} to ${b} ${unit}` : a !== undefined ? `${a}+ ${unit}` : `up to ${b} ${unit}`);
  add(q.unit !== 'season', { range: 'Seasons together', game: 'Single games', team: 'By NFL team', against: 'By defense faced', season: '' }[q.unit], { unit: 'season' });
  add(q.per === 'game', 'Per game', { per: 'total' });
  add(q.seasonFrom !== season || q.seasonTo !== season, q.seasonFrom === q.seasonTo ? String(q.seasonFrom) : `${q.seasonFrom} to ${q.seasonTo}`, { seasonFrom: season, seasonTo: season });
  add(q.weekFrom > 1 || q.weekTo < 22, `Weeks ${q.weekFrom} to ${q.weekTo}`, { weekFrom: 1, weekTo: 22 });
  add(q.games !== 'reg', q.games === 'post' ? 'Playoffs' : 'With playoffs', { games: 'reg' });
  add(q.minGames > 1, `${q.minGames}+ games`, { minGames: 1 });
  add(q.names.length, q.names.join(', '), { names: [] }); add(q.teams.length, `Team: ${q.teams.join(', ')}`, { teams: [] }); add(q.opps.length, `Against: ${q.opps.join(', ')}`, { opps: [] });
  add(q.ageMin !== undefined || q.ageMax !== undefined, `Age ${range(q.ageMin, q.ageMax, '')}`.trim(), { ageMin: undefined, ageMax: undefined }); add(q.rookies, 'Rookies', { rookies: false });
  add(q.roster, q.roster === 'mine' ? 'My team' : 'Free agents', { roster: '' });
  add(q.venue, q.venue === 'home' ? 'Home' : 'Away', { venue: '' }); add(q.roof, q.roof === 'indoor' ? 'Indoors' : 'Outdoors', { roof: '' }); add(q.result, q.result === 'win' ? 'Wins' : 'Losses', { result: '' }); add(q.line, q.line === 'fav' ? 'Favored' : 'Underdog', { line: '' });
  add(q.cold, 'Cold', { cold: false }); add(q.windy, 'Windy', { windy: false });
  q.stats.forEach((x, i) => add(true, `${statById.get(x.stat)!.short} ${x.op === '>=' ? '≥' : '≤'} ${x.value}`, { stats: q.stats.filter((_, k) => k !== i) }));
  sit(s.downs.length, `Down ${s.downs.join(', ')}`, { downs: [] }); sit(s.qtrs.length, s.qtrs.map((x) => (x === 5 ? 'OT' : `Q${x}`)).join(', '), { qtrs: [] });
  sit(s.distMin !== undefined || s.distMax !== undefined, range(s.distMin, s.distMax, 'to go'), { distMin: undefined, distMax: undefined });
  sit(s.zone, { rz: 'Red zone', gl: 'Inside the 5', mid: 'Opponent’s 21 to 50', own: 'Own half', '': '' }[s.zone], { zone: '' }); sit(s.score, { lead: 'Leading', trail: 'Trailing', close: 'Within 8', '': '' }[s.score], { score: '' });
  sit(s.formation, s.formation === 'gun' ? 'Shotgun' : 'Under center', { formation: '' }); sit(s.tempo, s.tempo === 'yes' ? 'No huddle' : 'Huddle', { tempo: '' }); sit(s.twoMin, 'Last 2 minutes', { twoMin: false });
  sit(s.depthMin !== undefined || s.depthMax !== undefined, range(s.depthMin, s.depthMax, 'yd throws'), { depthMin: undefined, depthMax: undefined });
  sit(s.loc.length, s.loc.map((x) => ['', 'Left', 'Middle', 'Right'][x]).join(', '), { loc: [] }); sit(s.gap.length, `Runs at ${s.gap.map((x) => ['', 'end', 'guard', 'tackle'][x]).join(', ')}`, { gap: [] });
  return out;
}
