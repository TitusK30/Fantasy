import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import type { Team } from '../lib/league';
import { asset, genericPicks, values, type AssetView } from '../state';
import { cx, fmt, More, PosFilter, Row, Search, Sheet } from './bits';
import { Icon } from './icons';

export function assetsOf(team?: Team): AssetView[] {
  const ids = team ? [...team.players, ...team.picks.map((p) => p.id)] : [...values.value.list.filter((x) => x.value > 0).map((x) => x.id), ...genericPicks().map((p) => p.id)];
  return ids.map(asset).filter((x) => !!x).sort((a, b) => b.value - a.value);
}
export const Tick = ({ on }: { on: boolean }) => <span class={cx('tick')} aria-hidden="true"><Icon n={on ? 'check' : 'plus'} size={16} /></span>;
/** Search a list of players and picks and tap to add or remove them. */
export function AssetPicker({ title, items, on, onFlip, onClose, note, extra }: { title: string; items: AssetView[]; on: (id: string) => boolean; onFlip: (id: string) => void; onClose: () => void; note?: (a: AssetView) => string | undefined; extra?: ComponentChildren }) {
  const [q, setQ] = useState(''); const [pos, setPos] = useState('');
  const kinds = useMemo(() => ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB', 'PICK'].filter((p) => items.some((a) => a.pos === p)), [items]);
  const list = items.filter((a) => (!pos || a.pos === pos) && a.name.toLowerCase().includes(q.trim().toLowerCase()));
  const count = items.filter((a) => on(a.id)).length;
  return (
    <Sheet title={title} onClose={onClose} foot={(close) => <button class="btn primary wide" onClick={close}>{count ? `Done, ${count} picked` : 'Done'}</button>}
      head={<>{extra}<Search value={q} onChange={setQ} placeholder="Search players or picks" /><PosFilter value={pos} options={kinds} onChange={setPos} /></>}>
      <div class="list" key={`${pos}${q}`}><More items={list} first={25} step={50}>{(a) => <Row key={a.id} id={a.id} pos={a.pos} name={a.name} meta={note?.(a) ?? a.sub} big={fmt(a.value)} pressed={on(a.id)} onClick={() => onFlip(a.id)} end={<Tick on={on(a.id)} />} />}</More></div>
      {!list.length && <p class="blank">No match{q && ` for “${q}”`}.</p>}
    </Sheet>
  );
}
