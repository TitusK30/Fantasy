import type { TeamReport } from '../lib/analysis';
import { SLOT_NAMES } from '../lib/lineup';
import { asset, go, league, partnerId, reports, sub, teamView, values } from '../state';
import { LineupPage } from './Lineup';
import { LONG } from './names';
import { OutlookPage } from './Outlook';
import { WaiversPage } from './Waivers';
import { cx, fmt, Name, nth, one, Pick, Pos, Sections } from './bits';
import { Strengths } from './charts';
import { Horizon, Ideas } from './Trade';

export function TeamPage() {
  return <><Sections tab="team" items={[['grade', 'Grade'], ['lineup', 'Start/sit'], ['waivers', 'Waivers'], ['outlook', 'Outlook']]} />{sub.value === 'lineup' ? <LineupPage /> : sub.value === 'waivers' ? <WaiversPage /> : sub.value === 'outlook' ? <OutlookPage /> : <Grade />}</>;
}

function Grade() {
  const l = league.value; const all = reports.value;
  if (!all.length) return <><h1>Team analyzer</h1><section class="card"><p>Team grades compare every roster in a league, so they need a synced Sleeper league.</p><button class="btn primary" onClick={() => go('home', 'leagues')}>Connect Sleeper</button></section></>;
  const r = all.find((x) => x.team.id === (teamView.value ?? l.myTeam)) ?? all[0];
  const n = all.length; const v = values.value;
  const mine = r.team.id === l.myTeam;
  const ranked = [...r.positions].sort((a, b) => b.z - a.z);
  const strong = ranked.filter((p) => p.z > 0.4); const weak = ranked.filter((p) => p.z < -0.4).reverse();
  const starting = new Set(r.lineup.map((x) => x.id));
  const bench = r.team.players.filter((id) => !starting.has(id)).map((id) => v.byId.get(id)).filter((x) => !!x).sort((a, b) => b.value - a.value);
  return (
    <>
      <Pick label="Team" value={r.team.id} onChange={(x) => { teamView.value = Number(x); }} options={all.map((x) => [x.team.id, x.team.name + (x.team.id === l.myTeam ? ' (you)' : '')])} />
      <section class="card report">
        <div class="grade huge">{r.grade}</div>
        <div><h1>{r.team.name}</h1><p>{r.outlook}. {nth(r.ranks.overall)} of {n} overall.</p></div>
      </section>
      <Horizon />
      <dl class="tiles">
        <div><dt>Starting lineup</dt><dd>{one(r.points)}</dd><small>{nth(r.ranks.points)} of {n}, points a game</small></div>
        <div><dt>Total value</dt><dd>{fmt(r.value)}</dd><small>{nth(r.ranks.value)} of {n}</small></div>
        <div><dt>Bench depth</dt><dd>{nth(r.ranks.depth)}</dd><small>of {n}</small></div>
        <div><dt>Average age</dt><dd>{one(r.avgAge)}</dd><small>weighted by value</small></div>
      </dl>
      <section class="card">
        <h2>Strong and weak spots</h2>
        <Strengths rows={r.positions.map((p) => ({ label: p.pos, z: p.z, text: `${nth(p.rank)}` }))} />
        {strong.length > 0 && <p><b class="good">Strong:</b> {strong.map((p) => `${LONG[p.pos].toLowerCase()} (${nth(p.rank)}, ${one(p.pts)} pts)`).join(', ')}.</p>}
        {weak.length > 0 && <p><b class="bad">Weak:</b> {weak.map((p) => `${LONG[p.pos].toLowerCase()} (${nth(p.rank)}, ${one(p.pts)} pts)`).join(', ')}.</p>}
        {!strong.length && !weak.length && <p>Close to league average everywhere.</p>}
      </section>
      <Partners r={r} mine={mine} />
      {mine && <Ideas me={r.team} />}
      <section class="card"><h2>Best lineup</h2>
        {r.lineup.map((x) => { const p = v.byId.get(x.id)!; return <div key={x.id} class="asset"><span class="slot">{SLOT_NAMES[x.slot] ?? x.slot}</span><span class="grow"><Name id={x.id}>{p.player.n}</Name><small>{[p.player.t, p.player.inj].filter(Boolean).join(', ')}</small></span><b class="val">{one(x.pts)}</b></div>; })}</section>
      <section class="card"><h2>Bench</h2>
        {bench.map((p) => <div key={p.id} class="asset"><Pos p={p.pos} /><span class="grow"><Name id={p.id}>{p.player.n}</Name><small>{[p.player.t || 'Free agent', `${one(p.form.proj)} pts/g`, p.player.inj].filter(Boolean).join(', ')}</small></span><b class="val">{fmt(p.value)}</b></div>)}</section>
      {r.team.picks.length > 0 && <section class="card"><div class="row between"><h2>Draft picks</h2><b>{fmt(r.pickValue)}</b></div>
        {r.team.picks.map((p) => asset(p.id)!).sort((a, b) => b.value - a.value).map((a) => <div key={a.id} class="asset"><Pos p="PICK" /><span class="grow">{a.name}</span><b class="val">{fmt(a.value)}</b></div>)}</section>}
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
  }).filter((x) => x.fit > 0.5).sort((a, b) => b.fit - a.fit).slice(0, 4);
  if (!fits.length) return null;
  return (
    <section class="card"><h2>Best trade partners</h2>
      {fits.map((f) => <button key={f.o.team.id} class={cx('idea')} onClick={() => { if (mine) { partnerId.value = f.o.team.id; go('trade'); } else teamView.value = f.o.team.id; }}><span class="grow"><b>{f.o.team.name}</b><span>Has {LONG[f.need!.pos].toLowerCase()} depth, needs {LONG[f.offer!.pos].toLowerCase()}</span></span><span aria-hidden="true">›</span></button>)}
    </section>
  );
}
