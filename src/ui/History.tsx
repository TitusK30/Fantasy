import { useMemo, useState } from 'preact/hooks';
import { loadHistory, loadStats, meta, players } from '../lib/data';
import { pastTrades, type TradePiece } from '../lib/sleeper';
import { dropUndone, gradeTrades, habits } from '../lib/tradehistory';
import { league, user, values } from '../state';
import { Badge, Card, Empty, fmt, Fold, Hero, More, Name, one, Oops, Segmented, Skeleton } from './bits';
import { useLoad } from './load';
import { NeedTeam } from './Need';

export function HistoryPage() {
  const l = league.value; const v = values.value; const synced = l.rosters.length > 0; const [view, setView] = useState<'trades' | 'people'>('trades'); const [open, setOpen] = useState('');
  const d = useLoad(synced ? async () => {
    const [trades, h] = await Promise.all([pastTrades(l).then(dropUndone), loadHistory()]);
    const seasons = [...new Set(trades.map((t) => t.season))]; const from = Math.min(...seasons, meta.value!.season);
    return { trades, h, stats: await Promise.all(meta.value!.seasons.filter((s) => s >= from).map(loadStats)) };
  } : null, l.id);
  const graded = useMemo(() => (d.data ? gradeTrades(d.data.trades, l, v, d.data.h, d.data.stats, (id) => players.value[id]?.g) : []), [d.data, l, v]);
  const people = useMemo(() => habits(graded, (id) => players.value[id]?.p), [graded]);
  if (!synced) return <NeedTeam title="Past trades" back="trade" />;
  const piece = (p: TradePiece) => {
    const name = (id: string) => <Name id={id}>{players.value[id]?.n ?? 'Unknown player'}</Name>;
    if (p.player) return name(p.player);
    if (p.faab) return `$${p.faab} waiver budget`;
    const r = `${p.pick!.season} ${['', '1st', '2nd', '3rd'][p.pick!.round] ?? `${p.pick!.round}th`}`;
    return p.pick!.became ? <>{r} <small>became</small> {name(p.pick!.became)}</> : r;
  };
  const byPoints = l.type === 'redraft';
  const pays = (x: number) => (Math.abs(x) < 0.03 ? 'Pays market price' : x > 0 ? `Pays ${Math.round(x * 100)}% over market` : `Pays ${Math.round(-x * 100)}% under market`);
  return (
    <>
      <Hero title="Past trades" back="trade" sub="Last three seasons" info={<><p>{byPoints ? 'Grades compare points scored after the trade, for the rest of that season.' : 'Grades compare what each side is worth today, not how it looked on the day.'}</p><p>{byPoints ? 'A manager’s habits count which positions they take in and give up.' : 'A manager’s habits use market prices the week of each trade.'} A few trades can’t prove a habit, so trust this more for busy traders.</p></>}>
        <Segmented label="Show" value={view} onChange={setView} options={[['trades', 'Trades'], ['people', 'Managers']]} /></Hero>
      {d.error ? <Oops>{d.error}</Oops> : !d.data ? <Card flush><Skeleton label="Loading trades" /></Card> : !graded.length ? <Empty icon="trade" title="No trades yet">Nobody in this league has traded in the last three seasons.</Empty>
        : view === 'people' ? <Card flush>{people.map((h) => { const on = open === h.user; const t = l.rosters.find((x) => x.userId === h.user); return <div key={h.user}>
          <button class="line" aria-expanded={on} onClick={() => setOpen(on ? '' : h.user)}><Badge name={h.name} avatar={t?.avatar} /><span class="grow"><b>{h.name}{h.user === user.value?.user_id ? ' (you)' : ''}</b><small>{!byPoints ? pays(h.paid) : h.likes.length ? `Collects ${h.likes.join(' and ')}` : `${h.trades} ${h.trades === 1 ? 'trade' : 'trades'}`}</small></span><span class="num"><b>{h.won} of {h.trades}</b><small>won</small></span></button>
          <Fold open={on}><div class="fold-in"><ul>{h.overpays && <li>Overpays most for {h.overpays === 'Picks' ? 'picks' : `${h.overpays}s`}</li>}{h.likes.length > 0 && <li>Collects {h.likes.join(' and ')}</li>}{h.sells.length > 0 && <li>Gives up {h.sells.join(' and ')}</li>}{!h.overpays && !h.likes.length && !h.sells.length && <li>No clear habits yet</li>}</ul></div></Fold></div>; })}</Card>
          : <More items={graded} first={6} step={10}>{(g) => <Card key={g.t.id}><div class="trade-sides">{g.sides.map((s, i) => <div key={i}><span class="row between"><small class="clip">{s.name}</small><span class="grade">{s.grade}</span></span>{s.got.map((x, k) => <span key={k}>{piece(x.piece)}</span>)}{!s.got.length && <span>Nothing</span>}<small>{byPoints ? `${one(s.pts)} points since` : `${fmt(s.then)} then, ${fmt(s.now)} now`}</small></div>)}</div>
            <small class="center">{new Date(g.t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</small></Card>}</More>}
    </>
  );
}
