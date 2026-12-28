import { useMemo, useState } from 'preact/hooks';
import { offersFor, returnsFor, type Offer } from '../lib/tradefinder';
import { asset, clearTrade, finding, go, iGet, iGive, league, partnerId, reports, values } from '../state';
import { AssetRow, Card, Empty, Face, Hero, Horizon, More, Search, Segmented } from './bits';
import { Icon } from './icons';
import { NeedTeam } from './Need';
import { Deal } from './Trade';

export function FinderPage() {
  const l = league.value; const v = values.value; const r = reports.value; const target = finding.value;
  const [mine, setMine] = useState(target?.mine ?? false); const [q, setQ] = useState('');
  const me = l.rosters.find((t) => t.id === l.myTeam);
  const owner = useMemo(() => new Map(l.rosters.flatMap((t) => [...t.players, ...t.picks.map((p) => p.id)].map((id) => [id, t] as const))), [l]);
  const partner = target && owner.get(target.id);
  const offers = useMemo(() => (!me || !target || !partner ? [] : target.mine ? returnsFor(target.id, me, l, v, r) : offersFor(target.id, me, partner, l, v, r)), [target, me, l, v, r]);
  if (!me) return <NeedTeam title="Trade finder" back="trade" />;
  const t = target && asset(target.id);
  const use = (o: Offer) => { clearTrade(); partnerId.value = o.partner.id; iGet.value = o.get; iGive.value = o.give; go('trade'); };
  if (t && partner) return (
    <>
      <Hero title={target.mine ? 'Shop' : 'Trade for'} back={() => { finding.value = null; }} right={<Horizon />}
        info={<><p>Tap an offer to open it in the calculator. The numbers are points a game added to each starting lineup.</p>{!target.mine && <p>Offers start at even value and run a little over, because the other manager has to say yes.</p>}</>}>
        <div class="player"><Face big id={t.id} pos={t.pos} name={t.name} /><div class="grow"><b class="big">{t.name}</b><p>{target.mine ? 'On your team' : `On ${partner.name}`}</p></div></div>
      </Hero>
      <More items={offers} first={5} step={5}>{(o, i) => <Deal key={i} partner={target.mine ? o.partner : undefined} get={target.mine ? o.get : undefined} give={target.mine ? undefined : o.give} mine={o.mine} theirs={o.theirs} onClick={() => use(o)} />}</More>
      {!offers.length && <Empty icon="trade" title="No fair match" action={<button class="btn primary" onClick={() => go('trade', 'three')}><Icon n="three" size={20} />Try three teams</button>}>{target.mine ? 'No other team has a fair match in one or two pieces.' : 'You don’t have a fair package of up to three pieces.'}</Empty>}
    </>);
  const list = [...owner].filter(([, o]) => (o.id === me.id) === mine).map(([id, o]) => ({ a: asset(id)!, o })).filter((x) => x.a && x.a.value > 0 && x.a.name.toLowerCase().includes(q.trim().toLowerCase())).sort((x, y) => y.a.value - x.a.value);
  return (
    <>
      <Hero title="Trade finder" back="trade" sub="Pick a player to see fair offers"><Segmented label="Direction" value={mine ? 'mine' : 'get'} onChange={(x) => setMine(x === 'mine')} options={[['get', 'Get a player'], ['mine', 'Trade one of mine']]} /></Hero>
      <Search value={q} onChange={setQ} placeholder={mine ? 'Search your team' : 'Who do you want?'} />
      <Card flush key={`${mine}${q}`}>
        <More items={list} first={12}>{({ a, o }) => <AssetRow key={a.id} id={a.id} meta={o.id === me.id ? a.sub : o.name} onClick={() => { finding.value = { id: a.id, mine }; scrollTo(0, 0); }} />}</More>
        {!list.length && <p class="blank">No match for “{q}”.</p>}
      </Card>
    </>
  );
}
