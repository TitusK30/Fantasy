import { useMemo, useState } from 'preact/hooks';
import { timeline } from '../lib/advice';
import type { Valued } from '../lib/values';
import { league, odds, seasonOf, teamView, values, week } from '../state';
import { Badge, Card, cx, Figures, fmt, Hero, Info, join, nth, one, Oops, pct, Row, Segmented, Skeleton, TeamSheet } from './bits';
import { Icon } from './icons';
import { useLoad } from './load';
import { NeedTeam } from './Need';

export function OutlookPage() {
  const l = league.value; const v = values.value; const [picking, setPicking] = useState(false); const [kind, setKind] = useState<'keep' | 'sell'>('keep');
  const id = teamView.value ?? l.myTeam ?? l.rosters[0]?.id;
  const over = !week.value || l.status === 'complete' || l.status === 'pre_draft' || l.status === 'drafting';
  const d = useLoad(l.rosters.length && !over ? () => seasonOf(l) : null, `${l.id}|${l.synced}`);
  const all = useMemo(() => (d.data ? odds(l, d.data) : null), [d.data, l, v]);
  const future = useMemo(() => (l.type !== 'redraft' && l.rosters.length ? timeline(l, v) : null), [l, v]);
  if (!l.rosters.length) return <NeedTeam title="Outlook" back="team" />;
  const team = l.rosters.find((t) => t.id === id)!; const n = l.rosters.length; const mine = id === l.myTeam;
  const f = future?.get(id!); const o = all?.get(id!);
  const inPlayoffs = !!week.value && week.value >= (l.playoffs?.start ?? 15);
  const rows = all ? l.rosters.map((t) => ({ t, o: all.get(t.id)! })).filter((r) => !inPlayoffs || r.o.playoffs).sort((a, b) => b.o.title - a.o.title || b.o.playoffs - a.o.playoffs) : [];
  const aged = (x: Valued) => `Age ${((Date.now() - Date.parse(x.player.b!)) / 31557600000).toFixed(1)}`;
  const people = f ? (kind === 'sell' && f.sell.length ? f.sell : f.keep.length ? f.keep : f.sell) : [];
  return (
    <>
      <Hero title="Outlook" back="team" sub={over ? (l.status === 'complete' ? 'This season is over' : 'Odds start once the season does') : undefined}
        right={<button class="pill" onClick={() => setPicking(true)}><Badge size="sm" name={team.name} avatar={team.avatar} />{mine ? 'You' : 'Team'}<Icon n="down" size={16} /></button>}
        info={<><p>Odds come from playing out the rest of the season 4,000 times, using our own projections and how much scores swing in your league.</p>{l.playoffs?.roundType ? <p>Two-week rounds are treated as one game.</p> : null}{f && <p>Future years follow how scoring has really changed with age since 2016. Future picks count as players of the same price. Two years out is a rough guide.</p>}</>}>
        {!mine && <b class="big">{team.name}</b>}
        {o && <Figures items={[...(inPlayoffs ? [] : [['Playoffs', pct(o.playoffs)], ['Bye', pct(o.bye)], ['Wins', one(o.wins)]] as [string, string][]), ['Win the title', pct(o.title)]]} />}
        {!over && !o && !d.error && <p class="center" role="status">Playing out the season…</p>}
      </Hero>
      {d.error && <Oops>{d.error}</Oops>}
      {!over && !d.error && <Card flush title={inPlayoffs ? 'Title race' : 'Playoff race'}>{!rows.length ? <Skeleton rows={6} /> : rows.map((r, i) => <div key={r.t.id} class={cx('line', r.t.id === id && 'mine')}><span class="lead">{i + 1}</span><Badge name={r.t.name} avatar={r.t.avatar} /><span class="grow"><b>{r.t.name}</b>{!inPlayoffs && <small>{join(`${one(r.o.wins)} wins`, `${pct(r.o.playoffs)} playoffs`)}</small>}</span><span class="num"><b>{pct(r.o.title)}</b><small>title</small></span></div>)}</Card>}
      {f && <Card title={f.verdict} end={<Info title={f.verdict}><p>{mine ? f.plan : f.plan.replace(/^You’re/, 'They’re').replace(/^Your/, 'Their').replace(/ your /g, ' their ')}</p></Info>}>
        <div class="path">{['Now', 'Next year', 'In two years'].map((t, i) => <div key={t}><small>{t}</small><b>{nth(f.ranks[i])}</b><small>of {n}</small></div>)}</div></Card>}
      {f && people.length > 0 && <>{f.sell.length > 0 && f.keep.length > 0 && <Segmented label="Players" value={kind} onChange={setKind} options={[['keep', 'Young core'], ['sell', 'Sell soon']]} />}
        <Card flush key={kind}>{people.map((x) => <Row key={x.id} id={x.id} pos={x.pos} name={x.player.n} inj={x.player.inj} meta={join(aged(x), `${one(x.form.proj)} pts`)} big={fmt(x.dynasty)} />)}</Card></>}
      {picking && <TeamSheet l={l} title="Choose a team" value={id} onPick={(x) => { teamView.value = x === l.myTeam ? null : x; }} onClose={() => setPicking(false)} />}
    </>
  );
}
