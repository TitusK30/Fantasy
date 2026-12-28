import { useState } from 'preact/hooks';
import type { TeamReport } from '../lib/analysis';
import { SLOT_NAMES } from '../lib/lineup';
import { clearTrade, go, league, partnerId, reports, sub, teamView, values } from '../state';
import { AssetRow, Badge, Card, Empty, Figures, fmt, Hero, Horizon, Info, join, More, nth, one, Quick, Row, Segmented, TeamSheet } from './bits';
import { Strengths } from './charts';
import { Icon } from './icons';
import { LineupPage } from './Lineup';
import { LONG } from './names';
import { CoverPage } from './Cover';
import { OutlookPage } from './Outlook';
import { PlayoffsPage } from './Playoffs';
import { WaiversPage } from './Waivers';

export function TeamPage() {
  return sub.value === 'lineup' ? <LineupPage /> : sub.value === 'waivers' ? <WaiversPage /> : sub.value === 'outlook' ? <OutlookPage /> : sub.value === 'playoffs' ? <PlayoffsPage /> : sub.value === 'cover' ? <CoverPage /> : <Grade />;
}
/** A slot name short enough for the left edge of a row. */
export const slotName = (s: string) => ({ FLEX: 'Flex', SUPER_FLEX: 'Super', REC_FLEX: 'W/T', WRRB_FLEX: 'W/R', IDP_FLEX: 'IDP' })[s] ?? (s.length > 5 ? (SLOT_NAMES[s] ?? s).slice(0, 5) : s);

function Grade() {
  const l = league.value; const all = reports.value; const [picking, setPicking] = useState(false); const [list, setList] = useState<'start' | 'bench' | 'picks'>('start');
  if (!all.length) return <><Hero title="Team" /><Empty icon="team" title="See your team’s grade" action={<button class="btn primary" onClick={() => go('home', 'leagues')}>Connect Sleeper</button>}>Grades compare every roster in a league, so they need a Sleeper league.</Empty></>;
  const r = all.find((x) => x.team.id === (teamView.value ?? l.myTeam)) ?? all[0];
  const n = all.length; const v = values.value; const mine = r.team.id === l.myTeam;
  const starting = new Set(r.lineup.map((x) => x.id));
  const bench = r.team.players.filter((id) => !starting.has(id)).map((id) => v.byId.get(id)).filter((x) => !!x).sort((a, b) => b.value - a.value);
  const show = list === 'picks' && !r.team.picks.length ? 'start' : list;
  return (
    <>
      <Hero title={mine ? 'My team' : r.team.name} back={mine ? undefined : () => { teamView.value = null; }} right={<Horizon />} info={<><p><b>The grade</b> compares this team with the rest of the league, using its best lineup, total value and depth.</p><p><b>Lineup</b> is the best starting lineup’s projected points a game under this league’s scoring.</p><p><b>Average age</b> counts valuable players more.</p></>}>
        <div class="report"><span class="grade">{r.grade}</span><div class="grow">{mine && <b>{r.team.name}</b>}<span>{r.outlook}, {nth(r.ranks.overall)} of {n}</span><button class="pill" onClick={() => setPicking(true)}><Icon n="players" size={18} />Other teams</button></div></div>
        {mine && <Quick tab="team" items={[['lineup', 'Start or sit', 'lineup'], ['waivers', 'Waivers', 'add'], ['outlook', 'Outlook', 'outlook'], ['playoffs', 'Playoffs', 'trophy'], ['cover', 'Backups', 'shield']]} />}
      </Hero>
      <Card><Figures items={[['Lineup', one(r.points), nth(r.ranks.points)], ['Value', r.value >= 10000 ? `${(r.value / 1000).toFixed(1)}K` : fmt(r.value), nth(r.ranks.value)], ['Depth', nth(r.ranks.depth), `of ${n}`], ['Age', one(r.avgAge), 'average']]} /></Card>
      <Card title="Strong and weak spots"><Strengths rows={r.positions.map((p) => ({ label: p.pos, z: p.z, text: nth(p.rank) }))} /></Card>
      <Partners r={r} mine={mine} />
      {picking && <TeamSheet l={l} title="Choose a team" value={r.team.id} onPick={(id) => { teamView.value = id === l.myTeam ? null : id; scrollTo(0, 0); }} onClose={() => setPicking(false)} />}
      <Segmented label="Roster" value={show} onChange={setList} options={[['start', 'Starters'], ['bench', 'Bench'], ...(r.team.picks.length ? [['picks', 'Picks'] as ['picks', string]] : [])]} />
      <Card flush key={show}>
        {show === 'start' && r.lineup.map((x) => { const p = v.byId.get(x.id)!; return <Row key={x.id} id={x.id} pos={p.pos} name={p.player.n} inj={p.player.inj} lead={slotName(x.slot)} meta={p.player.t} big={one(x.pts)} small="pts" />; })}
        {show === 'bench' && <More items={bench}>{(p) => <Row key={p.id} id={p.id} pos={p.pos} name={p.player.n} inj={p.player.inj} meta={join(p.player.t || 'Free agent', `${one(p.form.proj)} pts`)} big={fmt(p.value)} />}</More>}
        {show === 'picks' && <More items={[...r.team.picks].sort((a, b) => v.pick(b) - v.pick(a))}>{(p) => <AssetRow key={p.id} id={p.id} />}</More>}
      </Card>
    </>
  );
}

/** Teams that are strong where this one is weak, and the reverse. */
function Partners({ r, mine }: { r: TeamReport; mine: boolean }) {
  const fits = reports.value.filter((o) => o !== r).map((o) => {
    const pair = r.positions.map((p, i) => ({ pos: p.pos, me: p.z, them: o.positions[i].z })).filter((p) => p.pos !== 'K' && p.pos !== 'DEF');
    const need = pair.filter((p) => p.me < 0 && p.them > 0).sort((a, b) => b.them - b.me - (a.them - a.me))[0];
    const offer = pair.filter((p) => p.me > 0 && p.them < 0).sort((a, b) => b.me - b.them - (a.me - a.them))[0];
    return { o, need, offer, fit: need && offer ? Math.min(need.them - need.me, offer.me - offer.them) : 0 };
  }).filter((x) => x.fit > 0.5).sort((a, b) => b.fit - a.fit).slice(0, 3);
  if (!fits.length) return null;
  return (
    <Card title="Best trade partners" end={<Info title="Best trade partners"><p>These teams are strong where {mine ? 'you are' : 'this team is'} weak, and weak where {mine ? 'you are' : 'it is'} strong.</p></Info>}>
      <div class="list">{fits.map((f) => <button key={f.o.team.id} class="line" onClick={() => { if (mine) { clearTrade(); partnerId.value = f.o.team.id; go('trade'); } else { teamView.value = f.o.team.id; scrollTo(0, 0); } }}><Badge name={f.o.team.name} avatar={f.o.team.avatar} /><span class="grow"><b>{f.o.team.name}</b><small>Has {LONG[f.need!.pos].toLowerCase()}s, needs {LONG[f.offer!.pos].toLowerCase()}s</small></span><Icon n="next" size={18} /></button>)}</div>
    </Card>
  );
}
