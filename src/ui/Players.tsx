import { useMemo, useState } from 'preact/hooks';
import { age, meta } from '../lib/data';
import { league, sub, values } from '../state';
import { cx, fmt, Name, one, Pos, Sections, Segmented } from './bits';
import { DraftRoom, MockPage } from './Draft';
import { PlayerPage } from './PlayerPage';
import { PricesPage } from './Prices';
import { RookiesPage } from './Rookies';
import { Credit, Horizon } from './Trade';

const ALL = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'];
export function PlayersPage() {
  if (sub.value.startsWith('p-')) return <PlayerPage key={sub.value} id={sub.value.slice(2)} />;
  const Section = { prices: PricesPage, rookies: RookiesPage, draft: DraftRoom, mock: MockPage }[sub.value] ?? Rankings;
  return <><Sections tab="players" items={[['rank', 'Rankings'], ['prices', 'Value history'], ['draft', 'Draft room'], ['mock', 'Mock draft'], ['rookies', 'Rookie board']]} /><Section /></>;
}

function Rankings() {
  const l = league.value; const v = values.value;
  const [pos, setPos] = useState('');
  const [q, setQ] = useState('');
  const [who, setWho] = useState<'all' | 'free' | 'mine'>('all');
  const [n, setN] = useState(60);
  const owner = useMemo(() => new Map(l.rosters.flatMap((t) => t.players.map((p) => [p, t] as const))), [l]);
  const has = ALL.filter((p) => v.replacement[p] !== undefined);
  const list = v.list.filter((x) => (x.value > 0 || q) && (!pos || x.eligible.includes(pos)) && x.player.n.toLowerCase().includes(q.trim().toLowerCase())
    && (who === 'all' || (who === 'free' ? !owner.has(x.id) && !!x.player.t : owner.get(x.id)?.id === l.myTeam)));
  return (
    <>
      <h1>Rankings</h1>
      <p class="sub">For {l.name}</p>
      <Horizon />
      <input class="search" type="search" placeholder="Search players" aria-label="Search players" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <div class="chips"><button class="chip" aria-pressed={!pos} onClick={() => setPos('')}>All</button>{has.map((p) => <button key={p} class="chip" aria-pressed={pos === p} onClick={() => setPos(p)}>{p}</button>)}</div>
      {l.rosters.length > 0 && <Segmented label="Availability" value={who} onChange={setWho} options={[['all', 'Everyone'], ['free', 'Free agents'], ['mine', 'My team']]} />}
      <section class="card flush">
        {list.slice(0, n).map((x) => (
          <div key={x.id} class={cx('asset', owner.get(x.id)?.id === l.myTeam && 'me')}><span class="rank">{pos ? x.posRank : x.rank}</span><Pos p={x.pos} /><span class="grow"><Name id={x.id}>{x.player.n}</Name>
            <small>{[x.player.t || 'Free agent', age(x.player.b)?.toFixed(1), `${one(x.form.proj)} pts/g`, x.player.inj, owner.get(x.id)?.name].filter(Boolean).join(' · ')}</small></span><b class="val">{fmt(x.value)}</b></div>))}
        {!list.length && <p class="pad">No players match.</p>}
      </section>
      {list.length > n && <button class="btn wide" onClick={() => setN(n + 100)}>Show more</button>}
      <p class="note">Long-term prices start from <a href="https://dynastyprocess.com" target="_blank" rel="noopener">DynastyProcess</a> ({meta.value?.valueDate}), then adjust to this league. This season’s value comes from points above a replacement player here.</p>
      {v.superflex && meta.value?.dealer && <Credit />}
    </>
  );
}
