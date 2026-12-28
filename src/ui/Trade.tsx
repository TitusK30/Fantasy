import { useMemo, useState } from 'preact/hooks';
import { impact, judge, tradeIdeas, type Idea } from '../lib/analysis';
import type { Team } from '../lib/league';
import { pitch, type Tone } from '../lib/pitch';
import type { Odds } from '../lib/season';
import { asset, clearTrade, iGet, iGive, league, odds, partnerId, reports, seasonOf, sub, values, week, type AssetView } from '../state';
import { AssetPicker, assetsOf } from './AssetPicker';
import { AssetRow, Badge, Card, cx, fmt, Hero, Horizon, Info, More, one, pct, Quick, Segmented, signed, TeamSheet, tone } from './bits';
import { TradeField } from './field';
import { FinderPage } from './Finder';
import { HistoryPage } from './History';
import { Icon } from './icons';
import { MarketPage } from './Market';
import { LONG } from './names';
import { ThreePage } from './Three';

export function TradePage() {
  return sub.value === 'finder' ? <FinderPage /> : sub.value === 'three' ? <ThreePage /> : sub.value === 'market' ? <MarketPage /> : sub.value === 'history' ? <HistoryPage /> : <Calculator />;
}
const real = (ids: string[]) => ids.filter((x) => !x.startsWith('pick:'));

function Calculator() {
  const l = league.value;
  const [adding, setAdding] = useState<'get' | 'give' | null>(null); const [picking, setPicking] = useState(false); const [after, setAfter] = useState<'lineups' | 'odds' | 'pitch'>('lineups');
  const me = l.rosters.find((t) => t.id === l.myTeam);
  const partner = l.rosters.find((t) => t.id === partnerId.value);
  const gets = iGet.value.map(asset).filter((x) => !!x); const gives = iGive.value.map(asset).filter((x) => !!x);
  const v = judge(gets.map((x) => x.value), gives.map((x) => x.value), values.value.star);
  const both = gets.length > 0 && gives.length > 0; const any = gets.length > 0 || gives.length > 0;
  const hasOdds = !!week.value && week.value < (l.playoffs?.start ?? 15) && l.status === 'in_season'; const tab = after === 'odds' && !hasOdds ? 'lineups' : after;
  return (
    <>
      <Hero title="Trade" right={<>{any && <button class="pill" onClick={clearTrade}>Clear</button>}<Horizon /></>}
        info={<><p>Add what each side gets. The ball moves toward whoever comes out ahead, and midfield is an even trade.</p><p>A package counts for less than the sum of its parts, because one star fills a single lineup spot.</p><p>The button beside this one shifts values between winning now and the long term.</p></>}>
        {me && <button class={cx('with', !partner && 'blank-team')} onClick={() => setPicking(true)}>{partner ? <Badge name={partner.name} avatar={partner.avatar} /> : <span class="badge"><Icon n="plus" /></span>}<span class="grow"><small>Trading with</small><b>{partner?.name ?? 'Choose a team'}</b></span><Icon n="down" size={20} /></button>}
        {both ? <div class="verdict" aria-live="polite"><b>{v.winner === null ? 'Fair trade' : v.label === 'Lopsided' ? (v.winner === 'a' ? 'You win big' : 'They win big') : `${v.label} to ${v.winner === 'a' ? 'you' : 'them'}`}</b><TradeField share={v.share} /><div class="totals"><span>You give <b>{fmt(v.b)}</b></span><span>You get <b>{fmt(v.a)}</b></span></div></div>
          : !any && <Quick tab="trade" items={[['finder', 'Trade finder', 'search'], ['market', 'Buy and sell', 'market'], ['three', 'Three teams', 'three'], ['history', 'Past trades', 'clock']]} />}
      </Hero>
      <section class="sides">
        <Side title="You get" list={gets} total={v.a} onAdd={() => setAdding('get')} onRemove={(id) => { iGet.value = iGet.value.filter((x) => x !== id); }} disabled={!!me && !partner} />
        <Side title="You give" list={gives} total={v.b} onAdd={() => setAdding('give')} onRemove={(id) => { iGive.value = iGive.value.filter((x) => x !== id); }} />
      </section>
      {both && v.winner && <Even need={v.needed} side={v.winner === 'a' ? 'give' : 'get'} partner={partner} me={me} />}
      {both && me && partner && <>
        <Segmented label="What it means" value={tab} onChange={setAfter} options={[['lineups', 'Lineups'], ...(hasOdds ? [['odds', 'Season odds'] as ['odds', string]] : []), ['pitch', 'Message']]} />
        {tab === 'lineups' ? <Lineups me={me} partner={partner} /> : tab === 'odds' ? <Chances key={`${iGet.value}|${iGive.value}`} me={me} partner={partner} /> : <Pitch me={me} partner={partner} />}</>}
      {me && l.rosters.length > 1 && !both && <Ideas me={me} />}
      {picking && me && <TeamSheet l={l} title="Trade with" value={partnerId.value} teams={l.rosters.filter((t) => t.id !== me.id)} onPick={(id) => { if (id !== partnerId.value) iGet.value = []; partnerId.value = id; }} onClose={() => setPicking(false)} />}
      {adding && <Adder side={adding} team={me ? (adding === 'get' ? partner : me) : undefined} onClose={() => setAdding(null)} />}
    </>
  );
}
const Side = ({ title, list, total, onAdd, onRemove, disabled }: { title: string; list: AssetView[]; total: number; onAdd: () => void; onRemove: (id: string) => void; disabled?: boolean }) => (
  <Card title={title} end={list.length > 1 && <b>{fmt(total)}</b>} flush>
    {list.map((a) => <AssetRow key={a.id} id={a.id} end={<button class="x" aria-label={`Remove ${a.name}`} onClick={() => onRemove(a.id)}><Icon n="close" size={18} /></button>} />)}
    <button class="add" onClick={onAdd} disabled={disabled}><span><Icon n="plus" size={20} /></span>{disabled ? 'Choose a team first' : list.length ? 'Add another' : 'Add a player or pick'}</button>
  </Card>
);
function Adder({ side, team, onClose }: { side: 'get' | 'give'; team?: Team; onClose: () => void }) {
  const target = side === 'get' ? iGet : iGive; const other = side === 'get' ? iGive : iGet;
  const all = useMemo(() => assetsOf(team).filter((a) => !other.value.includes(a.id)), [team, side]);
  return <AssetPicker title={side === 'get' ? 'You get' : 'You give'} items={all} on={(id) => target.value.includes(id)} onFlip={(id) => { target.value = target.value.includes(id) ? target.value.filter((x) => x !== id) : [...target.value, id]; }} onClose={onClose} />;
}

/** Pieces that would close the gap, from the side that is short. */
function Even({ need, side, partner, me }: { need: number; side: 'get' | 'give'; partner?: Team; me?: Team }) {
  const target = side === 'get' ? iGet : iGive;
  const taken = new Set([...iGet.value, ...iGive.value]);
  const options = assetsOf(me ? (side === 'get' ? partner : me) : undefined).filter((a) => !taken.has(a.id)).sort((a, b) => Math.abs(a.value - need) - Math.abs(b.value - need)).slice(0, 4);
  return (
    <div class="even"><h3>{side === 'get' ? 'Ask for one of these to even it out' : 'Add one of these to even it out'}</h3>
      <div class="chips slide">{options.map((o) => <button key={o.id} class="chip" onClick={() => { target.value = [...target.value, o.id]; }}><Icon n="plus" size={16} />{o.name} <small>{fmt(o.value)}</small></button>)}</div></div>
  );
}

function Lineups({ me, partner }: { me: Team; partner: Team }) {
  const l = league.value; const v = values.value;
  const get = real(iGet.value); const give = real(iGive.value);
  const mine = impact(me, give, get, l, v); const theirs = impact(partner, get, give, l, v);
  const inn = mine.after.filter((x) => !mine.before.some((y) => y.id === x.id)); const out = mine.before.filter((x) => !mine.after.some((y) => y.id === x.id));
  const names = (xs: typeof inn) => xs.map((x) => `${v.byId.get(x.id)!.player.n} (${one(x.pts)})`).join(', ');
  return (
    <Card title="Starting lineups" end={<small>points a game</small>}>
      <div class="deltas"><div><span>You</span><b class={tone(mine.delta)}>{signed(mine.delta)}</b></div><div><span>{partner.name}</span><b class={tone(theirs.delta)}>{signed(theirs.delta)}</b></div></div>
      {inn.length > 0 && <p><span class="hint">In: </span>{names(inn)}</p>}{out.length > 0 && <p><span class="hint">Out: </span>{names(out)}</p>}
      {mine.roster > mine.limit && <p class="warn">You’d need to drop {mine.roster - mine.limit} {mine.roster - mine.limit === 1 ? 'player' : 'players'} to fit.</p>}
    </Card>
  );
}

/** One suggested trade, short enough to read at a glance. */
export function Deal({ partner, get, give, mine, theirs, onClick }: { partner?: Team; get?: string[]; give?: string[]; mine: number; theirs?: number; onClick: () => void }) {
  const names = (ids: string[]) => <span>{ids.map((id) => <b key={id}>{asset(id)?.name}</b>)}</span>;
  return (
    <button class="card deal" onClick={onClick}>
      {get && <span class="deal-row"><small>Get</small>{names(get)}</span>}{give && <span class="deal-row"><small>Give</small>{names(give)}</span>}
      <span class="deal-foot"><span class="row">{partner && <><Badge size="sm" name={partner.name} avatar={partner.avatar} /><small class="clip">{partner.name}</small></>}</span><span class="row"><span class={cx('gain', tone(mine))}>You {signed(mine)}</span>{theirs !== undefined && <span class={cx('gain', tone(theirs))}>Them {signed(theirs)}</span>}</span></span>
    </button>
  );
}
function Ideas({ me }: { me: Team }) {
  const l = league.value; const v = values.value;
  const [open, setOpen] = useState(false);
  const ideas = useMemo(() => (open ? tradeIdeas(me, l, v) : []), [open, me, l, v]);
  const use = (i: Idea) => { partnerId.value = i.partner.id; iGet.value = i.get; iGive.value = i.give; scrollTo({ top: 0, behavior: 'smooth' }); };
  if (!open) return <Card title="Need an idea?"><p class="hint">Find fair trades that make both lineups better.</p><button class="btn primary" onClick={() => setOpen(true)}><Icon n="wand" size={20} />Find trades for me</button></Card>;
  return (
    <><div class="card-head"><h2>Trades that help both teams</h2><Info title="Trade ideas"><p>Each one is close to even value and improves both starting lineups. The numbers are points a game.</p><p>Tap one to open it in the calculator.</p></Info></div>
      <More items={ideas} first={4} step={4}>{(i, k) => <Deal key={k} partner={i.partner} get={i.get} give={i.give} mine={i.mine} theirs={i.theirs} onClick={() => use(i)} />}</More>
      {!ideas.length && <Card><p>No fair trade helps both lineups right now. Try changing what matters more to you at the top.</p></Card>}</>
  );
}

/** Reruns the season with both lineups changed. Same random numbers each time, so the difference is the trade. */
function Chances({ me, partner }: { me: Team; partner: Team }) {
  const l = league.value; const v = values.value;
  const [out, setOut] = useState<{ a: Map<number, Odds>; b: Map<number, Odds> } | string | null>(null);
  const get = real(iGet.value); const give = real(iGive.value);
  const run = async () => {
    setOut('Playing out the season…');
    try {
      const data = await seasonOf(l);
      const change = new Map([[me.id, impact(me, give, get, l, v).delta], [partner.id, impact(partner, get, give, l, v).delta]]);
      setOut({ a: odds(l, data), b: odds(l, data, change) });
    } catch (e) { setOut((e as Error).message); }
  };
  const line = (t: Team, k: 'playoffs' | 'title') => { const s = out as { a: Map<number, Odds>; b: Map<number, Odds> }; const a = s.a.get(t.id)![k]; const b = s.b.get(t.id)![k]; return <>{pct(a)} → <b class={tone(b - a, 0.005)}>{pct(b)}</b></>; };
  return (
    <Card title="Season odds">
      {out && typeof out !== 'string' ? <table><thead><tr><th>Team</th><th class="n">Playoffs</th><th class="n">Title</th></tr></thead><tbody>{[me, partner].map((t) => <tr key={t.id}><td>{t === me ? 'You' : t.name}</td><td class="n">{line(t, 'playoffs')}</td><td class="n">{line(t, 'title')}</td></tr>)}</tbody></table>
        : <><p class="hint" role="status">{out ?? 'See how this trade moves both teams’ playoff and title chances.'}</p><button class="btn primary" onClick={run}>Check the odds</button></>}
    </Card>
  );
}

function Pitch({ me, partner }: { me: Team; partner: Team }) {
  const l = league.value; const v = values.value;
  const [voice, setVoice] = useState<Tone>('friendly');
  const [edit, setEdit] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const gets = iGet.value.map(asset).filter((x) => !!x); const gives = iGive.value.map(asset).filter((x) => !!x);
  const weak = (id: number) => reports.value.find((r) => r.team.id === id)?.positions.filter((p) => p.z < -0.3 && !['K', 'DEF'].includes(p.pos)).sort((a, b) => a.z - b.z) ?? [];
  const theirs = weak(partner.id).find((p) => gives.some((g) => g.pos === p.pos)); const mine = weak(me.id).find((p) => gets.some((g) => g.pos === p.pos));
  const verdict = judge(gets.map((x) => x.value), gives.map((x) => x.value), values.value.star);
  const text = edit ?? pitch({
    to: partner.owner ?? partner.name, give: gives.map((g) => g.name.replace(/ \(.*\)$/, '')), get: gets.map((g) => g.name.replace(/ \(.*\)$/, '')), theirGain: impact(partner, real(iGet.value), real(iGive.value), l, v).delta,
    theirNeed: theirs && LONG[theirs.pos].toLowerCase(), iGiveNeed: !!theirs, myNeed: mine && LONG[mine.pos].toLowerCase(), fairness: (verdict.a - verdict.b) / Math.max(verdict.a, verdict.b, 1),
  }, voice);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the text is selectable either way */ } };
  return (
    <Card title={`Message for ${partner.owner ?? partner.name}`}>
      <Segmented label="Tone" value={voice} onChange={(t) => { setVoice(t); setEdit(null); }} options={[['friendly', 'Friendly'], ['direct', 'Direct'], ['short', 'Short']]} />
      <textarea aria-label="Message" rows={7} value={text} onInput={(e) => setEdit(e.currentTarget.value)} />
      <div class="btns"><button class="btn primary" onClick={copy}><Icon n={copied ? 'check' : 'copy'} size={20} />{copied ? 'Copied' : 'Copy'}</button>{'share' in navigator && <button class="btn" onClick={() => { void navigator.share({ text }).catch(() => {}); }}><Icon n="share" size={20} />Share</button>}</div>
    </Card>
  );
}
