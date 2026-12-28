import { useState } from 'preact/hooks';
import { customLeague, describe, isSuperflex, type League } from '../lib/league';
import { SLOT_NAMES, SLOTS } from '../lib/lineup';
import { unsupported, type Scoring } from '../lib/scoring';
import { connect, custom, disconnect, evaluate, go, league, leagues, reports, selectLeague, sync, syncError, syncing, teamView, user } from '../state';
import { Badge, Card, cx, Hero, join, Num, one, Oops, Pick, Segmented, Sheet } from './bits';
import { Icon } from './icons';

const gradeIn = (l: League) => (l.rosters.length ? evaluate(l).r.find((r) => r.team.id === l.myTeam)?.grade : undefined);
const LeagueLine = ({ l, onPick }: { l: League; onPick: () => void }) => (
  <button class="line" aria-pressed={league.value.id === l.id} onClick={onPick}><Badge name={l.name} avatar={l.avatar} /><span class="grow"><b>{l.name}</b><small>{join(...describe(l).slice(0, 4))}</small></span>{gradeIn(l) ? <span class="grade">{gradeIn(l)}</span> : league.value.id === l.id && <Icon n="check" />}</button>
);
/** Switch leagues from any page. */
export function LeagueSheet({ onClose }: { onClose: () => void }) {
  const pick = (id: string) => { selectLeague(id); onClose(); };
  return <Sheet fit title="Your leagues" onClose={onClose}><div class="list">{leagues.value.map((l) => <LeagueLine key={l.id} l={l} onPick={() => pick(l.id)} />)}<LeagueLine l={custom.value} onPick={() => pick('custom')} /></div><button class="btn wide" onClick={() => { onClose(); go('home', 'leagues'); }}><Icon n="gear" size={20} />Standings and settings</button></Sheet>;
}

export function LeaguesPage() {
  const l = league.value; const [view, setView] = useState<'table' | 'rules'>('table');
  return (
    <>
      {user.value ? <Hero title="Leagues" back="home" sub={`Signed in as ${user.value.display_name}`} right={<button class="pill" disabled={syncing.value} onClick={() => sync()}><Icon n="refresh" size={18} />{syncing.value ? 'Refreshing' : 'Refresh'}</button>} /> : <Connect />}
      {syncError.value && <Oops>{syncError.value}</Oops>}
      {user.value && <Card flush>{leagues.value.map((x) => <LeagueLine key={x.id} l={x} onPick={() => selectLeague(x.id)} />)}<LeagueLine l={custom.value} onPick={() => selectLeague('custom')} /></Card>}
      {l.id === 'custom' ? <Editor /> : <><Segmented label={`About ${l.name}`} value={view} onChange={setView} options={[['table', 'Power rankings'], ['rules', 'League settings']]} />{view === 'table' ? <Standings l={l} /> : <Settings l={l} />}</>}
      {user.value && <button class="more" onClick={disconnect}>Use another Sleeper username</button>}
    </>
  );
}

function Connect() {
  const [name, setName] = useState('');
  return (
    <header class="hero"><div class="hello">
      <h1>Win every league you’re in</h1>
      <p>Trades, lineups and grades, tuned to each league’s own rules.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) void connect(name); }}>
        <input aria-label="Sleeper username" placeholder="Sleeper username" value={name} onInput={(e) => setName(e.currentTarget.value)} autocapitalize="none" autocorrect="off" spellcheck={false} />
        <button class="btn" disabled={syncing.value || !name.trim()}>{syncing.value ? 'Connecting…' : 'Connect'}</button>
      </form>
      <p>No password needed. Not on Sleeper? Set up a custom league below.</p>
    </div></header>
  );
}

function Standings({ l }: { l: League }) {
  const rows = [...reports.value].sort((a, b) => b.score - a.score);
  if (!rows.length) return null;
  return (
    <Card flush>{rows.map((r, i) => (
      <button key={r.team.id} class={cx('line', r.team.id === l.myTeam && 'mine')} onClick={() => { teamView.value = r.team.id; go('team'); }}><span class="lead">{i + 1}</span><Badge name={r.team.name} avatar={r.team.avatar} /><span class="grow"><b>{r.team.name}</b><small>{join(`${r.team.wins}-${r.team.losses}${r.team.ties ? `-${r.team.ties}` : ''}`, `${one(r.points)} pts a game`)}</small></span><span class="grade">{r.grade}</span></button>))}
    </Card>
  );
}

const LABELS: Record<string, string> = { pass_yd: 'Passing yard', pass_td: 'Passing TD', pass_int: 'Interception', rush_yd: 'Rushing yard', rush_td: 'Rushing TD', rec: 'Reception', rec_yd: 'Receiving yard', rec_td: 'Receiving TD', bonus_rec_te: 'Extra per TE catch', bonus_rec_rb: 'Extra per RB catch', bonus_rec_wr: 'Extra per WR catch', fum_lost: 'Fumble lost', rush_fd: 'Rushing first down', rec_fd: 'Receiving first down', pass_fd: 'Passing first down', rush_att: 'Carry', pass_cmp: 'Completion', pass_inc: 'Incompletion', pass_sack: 'Sack taken' };
const slotList = (slots: string[]) => [...new Set(slots)].map((s) => `${slots.filter((x) => x === s).length} ${SLOT_NAMES[s] ?? s}`);

function Settings({ l }: { l: League }) {
  const miss = unsupported(l.scoring);
  const odd = [...new Set(l.slots.filter((s) => !SLOTS[s] && !['BN', 'IR', 'TAXI'].includes(s)))];
  const tags = (xs: string[]) => <div class="chips">{xs.map((x) => <span key={x} class="chip">{x}</span>)}</div>;
  return (
    <Card title="Format">
      {tags(describe(l))}<h3>Lineup</h3>{tags(slotList(l.slots))}
      <details><summary>Scoring rules</summary><dl class="rules">{Object.entries(l.scoring).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{LABELS[k] ?? k.replaceAll('_', ' ')}</dt><dd>{+v.toFixed(3)}</dd></div>)}</dl></details>
      {miss.length > 0 && <details><summary>Rules left out of projections</summary><p class="hint">No public stat exists for these: {miss.map((m) => m.replaceAll('_', ' ')).join(', ')}.</p></details>}
      {odd.length > 0 && <p class="hint">These lineup slots aren’t recognized yet: {odd.join(', ')}.</p>}
      <button class="btn" onClick={() => { custom.value = { ...l, id: 'custom', name: 'Custom league', avatar: undefined, rosters: [], myTeam: undefined, synced: undefined }; selectLeague('custom'); }}><Icon n="copy" size={20} />Copy and edit</button>
    </Card>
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
  const Step = (s: string) => <div key={s} class="stepper"><span>{SLOT_NAMES[s] ?? s}</span><button aria-label={`One less ${s}`} disabled={!count(s)} onClick={() => setCount(s, count(s) - 1)}>−</button><b>{count(s)}</b><button aria-label={`One more ${s}`} onClick={() => setCount(s, count(s) + 1)}>+</button></div>;
  const slots = [...Object.keys(SLOTS), 'BN']; const usual = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF', 'BN'].filter((s) => slots.includes(s));
  return (
    <Card title="Custom league" end={<button class="link" onClick={() => { custom.value = customLeague(); }}>Reset</button>}>
      <Segmented label="League type" value={l.type} onChange={(type) => set({ type })} options={[['redraft', 'Redraft'], ['keeper', 'Keeper'], ['dynasty', 'Dynasty']]} />
      <div class="grid">
        <Pick label="Teams" value={l.teams} onChange={(v) => set({ teams: Number(v) })} options={Array.from({ length: 29 }, (_, i) => [i + 4, String(i + 4)])} />
        <Num label="Points per catch" value={l.scoring.rec} step={0.25} onChange={(v) => score('rec', v)} />
        <Num label="Extra per TE catch" value={l.scoring.bonus_rec_te} step={0.25} placeholder="0" onChange={(v) => score('bonus_rec_te', v)} />
        <Num label="Passing TD" value={l.scoring.pass_td} step={1} onChange={(v) => score('pass_td', v)} />
      </div>
      <details open><summary>Lineup{isSuperflex(l) ? ' (superflex values)' : ''}</summary><div class="steppers">{usual.map(Step)}</div></details>
      <details><summary>Other lineup spots</summary><div class="steppers">{slots.filter((s) => !usual.includes(s)).map(Step)}</div></details>
      <details><summary>More scoring</summary><div class="grid">{Object.keys(LABELS).filter((k) => !['rec', 'bonus_rec_te', 'pass_td'].includes(k)).map((k) => <Num key={k} label={LABELS[k]} value={l.scoring[k]} placeholder="0" onChange={(v) => score(k, v)} />)}</div></details>
    </Card>
  );
}
