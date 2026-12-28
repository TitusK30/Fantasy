import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { pickName } from '../lib/analysis';
import { loadProspects, meta, type Prospect } from '../lib/data';
import { rookieWeight } from '../lib/draft';
import { league, reports, values } from '../state';
import { Card, Figures, fmt, Hero, join, More, one, Oops, PosFilter, Row, Segmented, Sheet, Skeleton, Switch } from './bits';
import { Icon } from './icons';
import { useLoad } from './load';
import { LONG } from './names';

const KEY = 'stars';
const stars = signal<string[]>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } })());
const flip = (id: string) => { stars.value = stars.value.includes(id) ? stars.value.filter((x) => x !== id) : [...stars.value, id]; try { localStorage.setItem(KEY, JSON.stringify(stars.value)); } catch { /* storage full */ } };
const Star = ({ id, name }: { id: string; name: string }) => <button class="star" aria-pressed={stars.value.includes(id)} aria-label={`Star ${name}`} onClick={() => flip(id)}><Icon n="star" /></button>;

export function RookiesPage() {
  const l = league.value; const v = values.value; const season = meta.value!.season;
  const d = useLoad(loadProspects, 'prospects');
  const [cls, setCls] = useState<'next' | 'now'>('next'); const [order, setOrder] = useState<'best' | 'fit'>('best'); const [pos, setPos] = useState(''); const [open, setOpen] = useState<Prospect | null>(null);
  const report = reports.value.find((r) => r.team.id === l.myTeam);
  const need = new Map(report?.positions.map((p) => [p.pos, -p.z]) ?? []);
  const needs = report ? [...report.positions].filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos)).sort((a, b) => a.z - b.z).slice(0, 2).map((p) => p.pos) : [];
  const mine = (report?.team.picks ?? []).filter((p) => p.season === Math.min(...report!.team.picks.map((x) => x.season)) && p.round <= 3);
  const posWeight = rookieWeight(l, v);
  const worth = (p: Prospect) => (posWeight[p.p] / Math.sqrt(p.pick)) * (order === 'fit' ? 1 + 0.25 * Math.max(-1, Math.min(2, need.get(p.p) ?? 0)) : 1);
  // Once the market prices the new class, its prices are better than anything built from college numbers.
  const market = v.list.filter((x) => x.player.y === (cls === 'next' ? season + 1 : season) && x.dynasty > 0).sort((a, b) => b.dynasty * (order === 'fit' ? 1 + 0.25 * Math.max(-1, Math.min(2, need.get(b.pos) ?? 0)) : 1) - a.dynasty * (order === 'fit' ? 1 + 0.25 * Math.max(-1, Math.min(2, need.get(a.pos) ?? 0)) : 1));
  const useMarket = cls === 'now' || market.length >= 20;
  const pros = (d.data?.players ?? []).filter((p) => !pos || p.p === pos).sort((a, b) => worth(b) - worth(a));
  const stat = (p: Prospect) => { const s = (k: string) => p.s[k] ?? 0; return p.p === 'QB' ? `${fmt(s('payd'))} yds, ${s('patd')} TD, ${s('int')} int, ${fmt(s('ruyd'))} rushing` : p.p === 'RB' ? `${fmt(s('ruyd'))} yds, ${one(s('ruyd') / Math.max(1, s('car')))} a carry, ${s('rutd')} TD, ${s('rec')} catches` : `${s('rec')} catches, ${fmt(s('recyd'))} yds, ${s('rectd')} TD`; };
  const starred = <T,>(xs: T[], id: (x: T) => string) => [...xs.filter((x) => stars.value.includes(id(x))), ...xs.filter((x) => !stars.value.includes(id(x)))];
  const board = useMarket ? starred(market.filter((x) => !pos || x.pos === pos), (x) => x.id).map((x) => ({ id: x.id, name: x.player.n, pos: x.pos, inj: x.player.inj, meta: join(x.player.t, x.player.d && `Pick ${x.player.d}`, `${one(x.form.proj)} pts`), big: fmt(x.dynasty), p: null as Prospect | null }))
    : starred(pros, (p) => p.id).map((p) => ({ id: p.id, name: p.n, pos: p.p, inj: undefined, meta: join(p.school, p.year === 3 ? 'Junior' : 'Senior'), big: String(p.score), p }));
  return (
    <>
      <Hero title="Rookies" back="players" sub={report && needs.length ? `You’re thinnest at ${needs.join(' and ')}` : undefined}
        info={<>{useMarket ? <p>Ordered by market price, adjusted to this league.</p> : <><p>A watch list from {season} college production, scored out of 99. It isn’t scouting or a mock draft.</p><p>It’s most useful for receivers and tight ends, and weakest for quarterbacks. Juniors may stay in school.</p><p>This board switches to market prices once they cover the class.</p></>}{report && <p><b>Fits my team</b> moves up the positions where you’re weakest.</p>}<p>Tap a star to keep a player at the top.</p><p>College stats: <a href="https://github.com/sportsdataverse/cfbfastR-data" target="_blank" rel="noopener">cfbfastR</a>, CC BY 4.0.</p></>}>
        <Segmented label="Class" value={cls} onChange={setCls} options={[['next', `${season + 1} class`], ['now', `${season} rookies`]]} /></Hero>
      {report && <Card><div class="row between"><b>Your picks</b><span class="hint">{mine.length ? mine.map((p) => pickName({ ...p, from: -1 })).join(', ') : 'None in the first three rounds'}</span></div><Switch on={order === 'fit'} onChange={(on) => setOrder(on ? 'fit' : 'best')}>Fits my team</Switch></Card>}
      <PosFilter value={pos} options={['QB', 'RB', 'WR', 'TE']} onChange={setPos} />
      {d.error && !useMarket ? <Oops>{d.error}</Oops> : <Card flush key={`${cls}${pos}`}>{!useMarket && !d.data ? <Skeleton label="Loading prospects" /> : <More items={board} first={15}>{(x, i) => <Row key={x.id} id={x.id} pos={x.pos} name={x.name} inj={x.inj} lead={i + 1} meta={x.meta} big={x.big} onClick={x.p ? () => setOpen(x.p) : undefined} end={<Star id={x.id} name={x.name} />} />}</More>}</Card>}
      {open && <Sheet fit title={open.n} onClose={() => setOpen(null)}><Figures items={[['Score', open.score, 'of 99'], ['Height', open.h ? `${Math.floor(open.h / 12)}′${open.h % 12}″` : '–'], ['Weight', open.w || '–', 'lb']]} /><p class="center">{join(LONG[open.p], open.school, open.year === 3 ? 'Junior' : 'Senior')}</p><p class="center"><b>{stat(open)}</b><br /><small>{season} season</small></p></Sheet>}
    </>
  );
}
