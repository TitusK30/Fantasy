import { useMemo } from 'preact/hooks';
import { loadHistory, loadStats, meta, players } from '../lib/data';
import { pastTrades, type TradePiece } from '../lib/sleeper';
import { dropUndone, gradeTrades, habits } from '../lib/tradehistory';
import { league, user, values } from '../state';
import { fmt, one, Name } from './bits';
import { useLoad } from './load';
import { NeedTeam } from './Need';

export function HistoryPage() {
  const l = league.value; const v = values.value; const synced = l.rosters.length > 0;
  const d = useLoad(synced ? async () => {
    const [trades, h] = await Promise.all([pastTrades(l).then(dropUndone), loadHistory()]);
    const seasons = [...new Set(trades.map((t) => t.season))]; const from = Math.min(...seasons, meta.value!.season);
    return { trades, h, stats: await Promise.all(meta.value!.seasons.filter((s) => s >= from).map(loadStats)) };
  } : null, l.id);
  const graded = useMemo(() => (d.data ? gradeTrades(d.data.trades, l, v, d.data.h, d.data.stats, (id) => players.value[id]?.g) : []), [d.data, l, v]);
  const people = useMemo(() => habits(graded, (id) => players.value[id]?.p), [graded]);
  if (!synced) return <NeedTeam title="Trade history" />;
  const piece = (p: TradePiece) => {
    const name = (id: string) => <Name id={id}>{players.value[id]?.n ?? 'Unknown player'}</Name>;
    if (p.player) return name(p.player);
    if (p.faab) return `$${p.faab} waiver budget`;
    const r = `${p.pick!.season} ${['', '1st', '2nd', '3rd'][p.pick!.round] ?? `${p.pick!.round}th`}`;
    return p.pick!.became ? <>{r} (became {name(p.pick!.became)})</> : r;
  };
  const byPoints = l.type === 'redraft';
  const extreme = (x: number) => (Math.abs(x) < 0.03 ? 'Pays about market price' : x > 0 ? `Pays ${Math.round(x * 100)}% over market` : `Pays ${Math.round(-x * 100)}% under market`);
  return (
    <>
      <h1>Trade history</h1>
      {d.error ? <p class="error" role="alert">{d.error}</p> : !d.data ? <p role="status">Loading trades from this season and the two before…</p> : !graded.length ? <section class="card"><p>No trades in this league in the last three seasons.</p></section> : <>
        <section class="card"><h2>How each manager trades</h2>
          {people.map((h) => <div key={h.user} class="item"><div class="row between"><b>{h.name}{h.user === user.value?.user_id ? ' (you)' : ''}</b><small>{h.trades} {h.trades === 1 ? 'trade' : 'trades'}, came out ahead in {h.won}</small></div>
            <div class="why"><span>{extreme(h.paid)}{h.overpays ? `, most of all for ${h.overpays === 'Picks' ? 'picks' : `${h.overpays}s`}` : ''}</span>{(h.likes.length > 0 || h.sells.length > 0) && <span>{[h.likes.length && `Collects ${h.likes.join(' and ')}`, h.sells.length && `gives up ${h.sells.join(' and ')}`].filter(Boolean).join(', ').replace(/^g/, 'G')}</span>}</div></div>)}
          <p class="note">Based on market prices the week of each trade. A few trades can’t prove a habit, so trust this more for busy traders.</p></section>
        <section class="card"><h2>Every trade, graded</h2>
          {graded.map((g) => <div key={g.t.id} class="item"><small>{new Date(g.t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</small>
            <div class="trade-sides">{g.sides.map((s, i) => <div key={i}><span class="row between"><b>{s.name}</b><span class="big">{s.grade}</span></span>{s.got.map((x, k) => <span key={k}>{piece(x.piece)}</span>)}{!s.got.length && <span>Nothing</span>}<small>{byPoints ? `${one(s.pts)} points since` : `Worth ${fmt(s.then)} then, ${fmt(s.now)} now`}</small>{!byPoints && s.pts > 0 && <small>{one(s.pts)} points since</small>}</div>)}</div></div>)}
          <p class="note">{byPoints ? 'Grades compare points scored after the trade, for the rest of that season.' : 'Grades compare what each side is worth today, not how it looked on the day.'}</p></section></>}
    </>
  );
}
