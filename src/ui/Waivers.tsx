import { useMemo, useState } from 'preact/hooks';
import { waivers } from '../lib/advice';
import { trending } from '../lib/sleeper';
import { league, reports, values, week, weekly } from '../state';
import { Card, Hero, join, More, one, PosFilter, Row, Segmented, signed } from './bits';
import { useLoad } from './load';
import { NeedTeam } from './Need';

export function WaiversPage() {
  const l = league.value; const v = values.value; const me = l.rosters.find((t) => t.id === l.myTeam); const report = reports.value.find((r) => r.team.id === l.myTeam);
  const [mode, setMode] = useState<'season' | 'week'>('season'); const [pos, setPos] = useState('');
  const hot = useLoad(trending, 'trending');
  const w = week.value;
  const { claims, open } = useMemo(() => (me && report ? waivers(l, me, report, v, w ? weekly(l, w) : () => undefined, new Map((hot.data ?? []).map((x) => [x.player_id, x.count]))) : { claims: [], open: 0 }), [l, v, me, report, hot.data, w]);
  if (!me || !report) return <NeedTeam title="Waivers" back="team" />;
  const thisWeek = mode === 'week' && !!w;
  const shown = claims.filter((c) => !pos || c.v.eligible.includes(pos)).sort((a, b) => (thisWeek ? b.weekGain - a.weekGain || b.weekPts - a.weekPts : b.score - a.score)).slice(0, 40);
  const weak = [...report.positions].filter((p) => p.z < -0.4).sort((a, b) => a.z - b.z).map((p) => p.pos);
  const drop = open > 0 ? `You have ${open} open ${open === 1 ? 'spot' : 'spots'}` : claims[0]?.drop ? `Roster full. Drop ${claims[0].drop.player.n} first` : 'Best players nobody owns';
  return (
    <>
      <Hero title="Waivers" back="team" sub={drop} info={<><p>The number on the right is how many points a game the player adds to your best lineup. <b>Depth</b> means they’d sit on your bench.</p><p><b>Need</b> marks a position where you’re weaker than your league{weak.length ? `: ${weak.join(', ')}` : ''}.</p><p>Add counts are today’s, from <a href="https://sleeper.com" target="_blank" rel="noopener">Sleeper</a>.</p></>}>
        {w && <Segmented label="Rank for" value={mode} onChange={setMode} options={[['season', 'To keep'], ['week', `Week ${w} only`]]} />}
      </Hero>
      <PosFilter value={pos} options={report.positions.map((p) => p.pos)} onChange={setPos} />
      <Card flush key={`${mode}${pos}`}>
        <More items={shown} first={12}>{(c) => { const gain = thisWeek ? c.weekGain : c.gain; return <Row key={c.v.id} id={c.v.id} pos={c.v.pos} name={c.v.player.n} inj={c.v.player.inj} tag={weak.includes(c.v.pos) ? 'Need' : undefined}
          meta={join(c.v.player.t, `${one(thisWeek ? c.weekPts : c.v.form.proj)} pts`, c.adds > 0 && `${c.adds >= 1000 ? `${Math.round(c.adds / 1000)}K` : c.adds} adds`)} big={gain > 0.05 ? signed(gain) : undefined} tone="good" small={gain > 0.05 ? 'a game' : 'Depth'} />; }}</More>
        {!shown.length && <p class="blank">Nobody useful is available{pos && ` at ${pos}`}.</p>}
      </Card>
    </>
  );
}
