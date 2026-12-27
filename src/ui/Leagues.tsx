import { useEffect, useState } from 'preact/hooks';
import { meta } from '../lib/data';
import { customLeague, describe, isSuperflex, type League } from '../lib/league';
import { SLOT_NAMES, SLOTS } from '../lib/lineup';
import { unsupported, type Scoring } from '../lib/scoring';
import { matchups, type Matchup } from '../lib/sleeper';
import { activeId, connect, custom, disconnect, evaluate, go, league, leagues, reports, selectLeague, sync, syncError, syncing, teamView, user } from '../state';
import { cx, fmt, Num, one, Pick, Segmented } from './bits';

export function LeaguesPage() {
  const l = league.value;
  return (
    <>
      {user.value ? (
        <div class="row between"><h1>Your leagues</h1><button class="btn quiet" disabled={syncing.value} onClick={() => sync()}>{syncing.value ? 'Refreshing…' : 'Refresh'}</button></div>
      ) : <Connect />}
      {syncError.value && <p class="error" role="alert">{syncError.value}</p>}
      <div class="league-list">
        {leagues.value.map((x) => <LeagueCard key={x.id} l={x} />)}
        <LeagueCard l={custom.value} />
      </div>
      {l.id === 'custom' ? <Editor /> : <><Scoreboard key={l.id} l={l} /><Standings l={l} /><Settings l={l} /></>}
      {user.value && <p class="note">Signed in as {user.value.display_name}. <button class="link" onClick={disconnect}>Use another username</button></p>}
    </>
  );
}

function Connect() {
  const [name, setName] = useState('');
  return (
    <section class="hero">
      <h1>Every league you’re in, priced its own way</h1>
      <p>Enter your Sleeper username to pull in your leagues, rosters and scoring. No password needed.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) void connect(name); }}>
        <input aria-label="Sleeper username" placeholder="Sleeper username" value={name} onInput={(e) => setName(e.currentTarget.value)} autocapitalize="none" autocorrect="off" spellcheck={false} />
        <button class="btn primary" disabled={syncing.value || !name.trim()}>{syncing.value ? 'Connecting…' : 'Connect'}</button>
      </form>
      <p class="note">Not on Sleeper? Set up a custom league below and use the trade calculator, rankings and stats.</p>
    </section>
  );
}

function LeagueCard({ l }: { l: League }) {
  const mine = l.rosters.length ? evaluate(l).r.find((r) => r.team.id === l.myTeam) : undefined;
  return (
    <button class={cx('league', league.value.id === l.id && 'on')} aria-pressed={activeId.value === l.id} onClick={() => selectLeague(l.id)}>
      <span class="grow"><b>{l.name}</b><small>{describe(l).slice(0, 4).join(' · ')}</small></span>
      {mine && <span class="grade">{mine.grade}</span>}
    </button>
  );
}

function Scoreboard({ l }: { l: League }) {
  const [games, setGames] = useState<Matchup[] | null>(null);
  const week = meta.value?.nextWeek;
  useEffect(() => {
    if (!week) return;
    const pull = () => { if (!document.hidden) matchups(l.id, week).then(setGames, () => {}); };
    pull();
    const t = setInterval(pull, 60000);
    return () => clearInterval(t);
  }, [l.id, week]);
  const me = games?.find((g) => g.roster_id === l.myTeam);
  const opp = me?.matchup_id ? games!.find((g) => g.matchup_id === me.matchup_id && g !== me) : undefined;
  if (!me || !opp) return null;
  const name = (id: number) => l.rosters.find((t) => t.id === id)?.name ?? '';
  return (
    <section class="card score">
      <h2>Week {week}</h2>
      <div class="score-row"><span>{name(me.roster_id)}</span><b class="big">{(me.points ?? 0).toFixed(2)}</b></div>
      <div class="score-row"><span>{name(opp.roster_id)}</span><b class="big">{(opp.points ?? 0).toFixed(2)}</b></div>
    </section>
  );
}

function Standings({ l }: { l: League }) {
  const rows = [...reports.value].sort((a, b) => b.score - a.score);
  if (!rows.length) return null;
  return (
    <section class="card">
      <h2>Power rankings</h2>
      <div class="scroll"><table>
        <thead><tr><th>Team</th><th class="n">Grade</th><th class="n">Lineup</th><th class="n">Value</th><th class="n">Record</th></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.team.id} class={cx('tap', r.team.id === l.myTeam && 'me')} onClick={() => { teamView.value = r.team.id; go('team'); }}>
            <td><div class="ranked"><span class="rank">{i + 1}</span><button class="name">{r.team.name}</button></div></td><td class="n"><b>{r.grade}</b></td><td class="n">{one(r.points)}</td><td class="n">{fmt(r.value)}</td><td class="n">{r.team.wins}-{r.team.losses}{r.team.ties ? `-${r.team.ties}` : ''}</td>
          </tr>))}</tbody>
      </table></div>
      <p class="note">Lineup is the best starting lineup’s projected points a game under this league’s scoring.</p>
    </section>
  );
}

const LABELS: Record<string, string> = { pass_yd: 'Passing yard', pass_td: 'Passing TD', pass_int: 'Interception', rush_yd: 'Rushing yard', rush_td: 'Rushing TD', rec: 'Reception', rec_yd: 'Receiving yard', rec_td: 'Receiving TD', bonus_rec_te: 'Extra per TE catch', bonus_rec_rb: 'Extra per RB catch', bonus_rec_wr: 'Extra per WR catch', fum_lost: 'Fumble lost', rush_fd: 'Rushing first down', rec_fd: 'Receiving first down', pass_fd: 'Passing first down', rush_att: 'Carry', pass_cmp: 'Completion', pass_inc: 'Incompletion', pass_sack: 'Sack taken' };
const slotList = (slots: string[]) => [...new Set(slots)].map((s) => `${slots.filter((x) => x === s).length} ${SLOT_NAMES[s] ?? s}`).join(', ');

function Settings({ l }: { l: League }) {
  const miss = unsupported(l.scoring);
  const odd = [...new Set(l.slots.filter((s) => !SLOTS[s] && !['BN', 'IR', 'TAXI'].includes(s)))];
  return (
    <section class="card">
      <h2>Settings in use</h2>
      <p>{describe(l).join(' · ')}</p>
      <p>{slotList(l.slots)}</p>
      <details><summary>All scoring rules</summary><dl class="rules">{Object.entries(l.scoring).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{LABELS[k] ?? k.replaceAll('_', ' ')}</dt><dd>{+v.toFixed(3)}</dd></div>)}</dl></details>
      {miss.length > 0 && <p class="note">No public stat exists for these rules, so projections leave them out: {miss.map((m) => m.replaceAll('_', ' ')).join(', ')}.</p>}
      {odd.length > 0 && <p class="note">These lineup slots aren’t recognized yet: {odd.join(', ')}.</p>}
      <button class="btn" onClick={() => { custom.value = { ...l, id: 'custom', name: 'Custom league', rosters: [], myTeam: undefined, synced: undefined }; selectLeague('custom'); }}>Copy to a custom league and edit</button>
    </section>
  );
}

function Editor() {
  const l = custom.value;
  const set = (o: Partial<League>) => { custom.value = { ...custom.value, ...o }; };
  const score = (k: string, v: number | undefined) => { const s: Scoring = { ...l.scoring }; if (v === undefined) delete s[k]; else s[k] = v; set({ scoring: s }); };
  const count = (s: string) => l.slots.filter((x) => x === s).length;
  const setCount = (s: string, n: number) => {
    const order = [...Object.keys(SLOTS), 'BN'];
    set({ slots: [...l.slots.filter((x) => x !== s), ...Array(Math.max(0, n)).fill(s)].sort((a, b) => order.indexOf(a) - order.indexOf(b)) });
  };
  return (
    <section class="card">
      <div class="row between"><h2>Custom league</h2><button class="link" onClick={() => { custom.value = customLeague(); }}>Reset</button></div>
      <Segmented label="League type" value={l.type} onChange={(type) => set({ type })} options={[['redraft', 'Redraft'], ['keeper', 'Keeper'], ['dynasty', 'Dynasty']]} />
      <div class="grid">
        <Pick label="Teams" value={l.teams} onChange={(v) => set({ teams: Number(v) })} options={Array.from({ length: 29 }, (_, i) => [i + 4, String(i + 4)])} />
        <Num label="Points per catch" value={l.scoring.rec} step={0.25} onChange={(v) => score('rec', v)} />
        <Num label="Extra per TE catch" value={l.scoring.bonus_rec_te} step={0.25} placeholder="0" onChange={(v) => score('bonus_rec_te', v)} />
        <Num label="Passing TD" value={l.scoring.pass_td} step={1} onChange={(v) => score('pass_td', v)} />
      </div>
      <h3>Lineup {isSuperflex(l) && <small>Superflex values</small>}</h3>
      <div class="steppers">{[...Object.keys(SLOTS), 'BN'].map((s) => (
        <div key={s} class="stepper"><span>{SLOT_NAMES[s] ?? s}</span><button aria-label={`One less ${s}`} disabled={!count(s)} onClick={() => setCount(s, count(s) - 1)}>−</button><b>{count(s)}</b><button aria-label={`One more ${s}`} onClick={() => setCount(s, count(s) + 1)}>+</button></div>))}</div>
      <details><summary>More scoring</summary><div class="grid">{Object.keys(LABELS).filter((k) => !['rec', 'bonus_rec_te', 'pass_td'].includes(k)).map((k) => <Num key={k} label={LABELS[k]} value={l.scoring[k]} placeholder="0" onChange={(v) => score(k, v)} />)}</div></details>
    </section>
  );
}
