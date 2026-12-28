import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { pickName } from '../lib/analysis';
import { loadProspects, meta, type Prospect } from '../lib/data';
import { league, reports, values } from '../state';
import { cx, fmt, Name, nth, one, Pos, Segmented } from './bits';
import { useLoad } from './load';
import { LONG } from './names';

const KEY = 'stars';
const stars = signal<string[]>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } })());
const flip = (id: string) => { stars.value = stars.value.includes(id) ? stars.value.filter((x) => x !== id) : [...stars.value, id]; try { localStorage.setItem(KEY, JSON.stringify(stars.value)); } catch { /* storage full */ } };
const Star = ({ id, name }: { id: string; name: string }) => <button class="star" aria-pressed={stars.value.includes(id)} aria-label={`Star ${name}`} onClick={() => flip(id)}>{stars.value.includes(id) ? '★' : '☆'}</button>;

export function RookiesPage() {
  const l = league.value; const v = values.value; const season = meta.value!.season;
  const d = useLoad(loadProspects, 'prospects');
  const [cls, setCls] = useState<'next' | 'now'>('next'); const [order, setOrder] = useState<'best' | 'fit'>('best'); const [pos, setPos] = useState('');
  const report = reports.value.find((r) => r.team.id === l.myTeam);
  const need = new Map(report?.positions.map((p) => [p.pos, -p.z]) ?? []);
  const needs = report ? [...report.positions].filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos)).sort((a, b) => a.z - b.z).slice(0, 2).map((p) => p.pos) : [];
  const mine = (report?.team.picks ?? []).filter((p) => p.season === Math.min(...report!.team.picks.map((x) => x.season)) && p.round <= 3);
  // In a one-quarterback league, quarterbacks go much later than NFL teams take them.
  const posWeight: Record<string, number> = { QB: v.superflex ? 0.75 : 0.35, RB: 1.25, WR: 1, TE: (l.scoring.bonus_rec_te ?? 0) > 0 ? 0.85 : 0.7 };
  const worth = (p: Prospect) => (posWeight[p.p] / Math.sqrt(p.pick)) * (order === 'fit' ? 1 + 0.25 * Math.max(-1, Math.min(2, need.get(p.p) ?? 0)) : 1);
  // Once the market prices the new class, its prices are better than anything built from college numbers.
  const market = v.list.filter((x) => x.player.y === (cls === 'next' ? season + 1 : season) && x.dynasty > 0).sort((a, b) => b.dynasty * (order === 'fit' ? 1 + 0.25 * Math.max(-1, Math.min(2, need.get(b.pos) ?? 0)) : 1) - a.dynasty * (order === 'fit' ? 1 + 0.25 * Math.max(-1, Math.min(2, need.get(a.pos) ?? 0)) : 1));
  const useMarket = cls === 'now' || market.length >= 20;
  const pros = (d.data?.players ?? []).filter((p) => !pos || p.p === pos).sort((a, b) => worth(b) - worth(a));
  const stat = (p: Prospect) => { const s = (k: string) => p.s[k] ?? 0; return p.p === 'QB' ? `${fmt(s('payd'))} yds, ${s('patd')} TD, ${s('int')} int, ${fmt(s('ruyd'))} rushing` : p.p === 'RB' ? `${fmt(s('ruyd'))} yds, ${one(s('ruyd') / Math.max(1, s('car')))} a carry, ${s('rutd')} TD, ${s('rec')} catches` : `${s('rec')} catches, ${fmt(s('recyd'))} yds, ${s('rectd')} TD`; };
  const starred = <T,>(xs: T[], id: (x: T) => string) => [...xs.filter((x) => stars.value.includes(id(x))), ...xs.filter((x) => !stars.value.includes(id(x)))];
  return (
    <>
      <h1>Rookie draft board</h1>
      <Segmented label="Class" value={cls} onChange={setCls} options={[['next', `${season + 1} class`], ['now', `${season} rookies`]]} />
      {report && <section class="card"><h2>Your draft</h2><p>{mine.length ? `You hold ${mine.map((p) => pickName({ ...p, from: -1 })).join(', ')}.` : 'You have no picks in the first three rounds.'} {needs.length > 0 && `Your thinnest spots are ${needs.map((p) => LONG[p].toLowerCase()).join(' and ')}.`}</p></section>}
      {report && <Segmented label="Order" value={order} onChange={setOrder} options={[['best', 'Best available'], ['fit', 'Fits my team']]} />}
      <div class="chips">{['', 'QB', 'RB', 'WR', 'TE'].map((p) => <button key={p} class="chip" aria-pressed={pos === p} onClick={() => setPos(p)}>{p || 'All'}</button>)}</div>
      <section class="card flush">
        {useMarket ? starred(market.filter((x) => !pos || x.pos === pos), (x) => x.id).slice(0, 60).map((x, i) => <div key={x.id} class="asset"><Star id={x.id} name={x.player.n} /><span class="rank">{i + 1}</span><Pos p={x.pos} /><span class="grow"><Name id={x.id}>{x.player.n}</Name><small>{[x.player.t, x.player.d ? `picked ${nth(x.player.d)}` : '', `${one(x.form.proj)} pts/g`].filter(Boolean).join(', ')}</small></span><b class="val">{fmt(x.dynasty)}</b></div>)
          : d.error ? <p class="pad">{d.error}</p> : !d.data ? <p class="pad" role="status">Loading prospects…</p>
            : starred(pros, (p) => p.id).slice(0, 80).map((p, i) => <div key={p.id} class={cx('asset')}><Star id={p.id} name={p.n} /><span class="rank">{i + 1}</span><Pos p={p.p} /><span class="grow"><b>{p.n}</b><small>{p.school}, {p.year === 3 ? 'junior' : 'senior'}{p.h ? `, ${Math.floor(p.h / 12)}′${p.h % 12}″` : ''}{p.w ? ` ${p.w} lb` : ''}</small><small>{stat(p)}</small></span><span class="gain"><b>{p.score}</b><small>of 99</small></span></div>)}
      </section>
      <p class="note">{useMarket ? 'Ordered by market price, adjusted to this league.' : <>A watch list from {season} college production, not scouting or a mock draft. It’s most useful for receivers and tight ends, and weakest for quarterbacks. Juniors may stay in school. This board switches to market prices once they cover the class. College stats: <a href="https://github.com/sportsdataverse/cfbfastR-data" target="_blank" rel="noopener">cfbfastR</a>, CC BY 4.0.</>}</p>
    </>
  );
}
