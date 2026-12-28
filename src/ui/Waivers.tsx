import { useMemo, useState } from 'preact/hooks';
import { waivers } from '../lib/advice';
import { trending } from '../lib/sleeper';
import { league, reports, values, week, weekly } from '../state';
import { fmt, Name, one, Pos, Segmented, signed } from './bits';
import { useLoad } from './load';
import { NeedTeam } from './Need';

export function WaiversPage() {
  const l = league.value; const v = values.value; const me = l.rosters.find((t) => t.id === l.myTeam); const report = reports.value.find((r) => r.team.id === l.myTeam);
  const [mode, setMode] = useState<'season' | 'week'>('season'); const [pos, setPos] = useState('');
  const hot = useLoad(trending, 'trending');
  const w = week.value;
  const { claims, open } = useMemo(() => (me && report ? waivers(l, me, report, v, w ? weekly(l, w) : () => undefined, new Map((hot.data ?? []).map((x) => [x.player_id, x.count]))) : { claims: [], open: 0 }), [l, v, me, report, hot.data, w]);
  if (!me || !report) return <NeedTeam title="Waiver finder" />;
  const thisWeek = mode === 'week' && !!w;
  const shown = claims.filter((c) => !pos || c.v.eligible.includes(pos)).sort((a, b) => (thisWeek ? b.weekGain - a.weekGain || b.weekPts - a.weekPts : b.score - a.score)).slice(0, 25);
  const weak = [...report.positions].filter((p) => p.z < -0.4).sort((a, b) => a.z - b.z).map((p) => p.pos);
  const why = (c: (typeof claims)[number]) => [weak.includes(c.v.pos) && `${c.v.pos} is a weak spot for you`, c.adds > 0 && `${c.adds.toLocaleString('en-US')} adds on Sleeper today`, c.v.player.inj].filter(Boolean).join(', ');
  return (
    <>
      <h1>Waiver finder</h1>
      <p class="sub">{weak.length ? `Your weak spots: ${weak.join(', ')}` : 'No clear weak spots, so these are the best available'}</p>
      {w && <Segmented label="Rank for" value={mode} onChange={setMode} options={[['season', 'Keep long term'], ['week', `Week ${w} only`]]} />}
      <div class="chips"><button class="chip" aria-pressed={!pos} onClick={() => setPos('')}>All</button>{report.positions.map((p) => <button key={p.pos} class="chip" aria-pressed={pos === p.pos} onClick={() => setPos(p.pos)}>{p.pos}</button>)}</div>
      <section class="card">
        {shown.map((c) => { const gain = thisWeek ? c.weekGain : c.gain; return (
          <div key={c.v.id} class="asset"><Pos p={c.v.pos} /><span class="grow"><Name id={c.v.id}>{c.v.player.n}</Name><small>{[c.v.player.t, `${one(thisWeek ? c.weekPts : c.v.form.proj)} ${thisWeek ? 'this week' : 'pts/g'}`, `value ${fmt(c.v.value)}`].join(', ')}</small>{why(c) && <small>{why(c)}</small>}</span>
            <span class="gain">{gain > 0.05 ? <><b class="good">{signed(gain)}</b><small>to lineup</small></> : <small>Depth</small>}</span></div>); })}
        {!shown.length && <p>Nobody useful is available at {pos || 'any position'}.</p>}
      </section>
      <p class="note">{open > 0 ? `You have ${open} open ${open === 1 ? 'spot' : 'spots'}.` : claims[0]?.drop ? `Your roster is full. ${claims[0].drop.player.n} is your least valuable bench player.` : ''} Add counts come from <a href="https://sleeper.com" target="_blank" rel="noopener">Sleeper</a>.</p>
    </>
  );
}
