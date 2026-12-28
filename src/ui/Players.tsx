import { useMemo, useState } from 'preact/hooks';
import { age } from '../lib/data';
import { league, sub, values } from '../state';
import { Card, fmt, Hero, Horizon, join, More, one, PosFilter, Quick, Row, Search, Segmented } from './bits';
import { DraftRoom, MockPage } from './Draft';
import { PlayerPage } from './PlayerPage';
import { PricesPage } from './Prices';
import { RookiesPage } from './Rookies';

const ALL = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'];
export function PlayersPage() {
  if (sub.value.startsWith('p-')) return <PlayerPage key={sub.value} id={sub.value.slice(2)} />;
  const Section = { prices: PricesPage, rookies: RookiesPage, draft: DraftRoom, mock: MockPage }[sub.value] ?? Rankings;
  return <Section />;
}

function Rankings() {
  const l = league.value; const v = values.value;
  const [pos, setPos] = useState('');
  const [q, setQ] = useState('');
  const [who, setWho] = useState<'all' | 'free' | 'mine'>('all');
  const owner = useMemo(() => new Map(l.rosters.flatMap((t) => t.players.map((p) => [p, t] as const))), [l]);
  const has = ALL.filter((p) => v.replacement[p] !== undefined);
  const list = v.list.filter((x) => (x.value > 0 || q) && (!pos || x.eligible.includes(pos)) && x.player.n.toLowerCase().includes(q.trim().toLowerCase())
    && (who === 'all' || (who === 'free' ? !owner.has(x.id) && !!x.player.t : owner.get(x.id)?.id === l.myTeam)));
  return (
    <>
      <Hero title="Players" right={<Horizon />} info={<><p>The number on the right is each player’s trade value in {l.name}.</p><p>Long-term prices start from the market, then adjust to this league. This season’s value comes from points above a replacement player here.</p><p>Players on your team are shaded green.</p></>}>
        <Quick tab="players" items={[['prices', 'Price trends', 'market'], ['draft', 'Draft room', 'draft'], ['mock', 'Mock draft', 'play'], ['rookies', 'Rookies', 'star']]} /></Hero>
      <Search value={q} onChange={setQ} placeholder="Search players" />
      <PosFilter value={pos} options={has} onChange={setPos} />
      {l.rosters.length > 0 && <Segmented label="Availability" value={who} onChange={setWho} options={[['all', 'Everyone'], ['free', 'Free agents'], ['mine', 'My team']]} />}
      <Card flush key={`${pos}${who}`}>
        <More items={list} first={25} step={50}>{(x) => <Row key={x.id} id={x.id} pos={x.pos} name={x.player.n} inj={x.player.inj} lead={pos ? x.posRank : x.rank} mine={who === 'all' && owner.get(x.id)?.id === l.myTeam && !!l.myTeam}
          meta={join(x.player.t || 'Free agent', age(x.player.b) && `Age ${Math.floor(age(x.player.b)!)}`, `${one(x.form.proj)} pts`)} big={fmt(x.value)} />}</More>
        {!list.length && <p class="blank">No players match.</p>}
      </Card>
    </>
  );
}
