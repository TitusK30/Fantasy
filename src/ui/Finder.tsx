import { useMemo, useState } from 'preact/hooks';
import { offersFor, returnsFor, type Offer } from '../lib/tradefinder';
import { asset, clearTrade, finding, go, iGet, iGive, league, partnerId, reports, values } from '../state';
import { cx, fmt, Name, Pos, Segmented, signed } from './bits';
import { NeedTeam } from './Need';
import { Horizon } from './Trade';

export function FinderPage() {
  const l = league.value; const v = values.value; const r = reports.value; const target = finding.value;
  const [mine, setMine] = useState(target?.mine ?? false); const [q, setQ] = useState('');
  const me = l.rosters.find((t) => t.id === l.myTeam);
  const owner = useMemo(() => new Map(l.rosters.flatMap((t) => [...t.players, ...t.picks.map((p) => p.id)].map((id) => [id, t] as const))), [l]);
  const partner = target && owner.get(target.id);
  const offers = useMemo(() => (!me || !target || !partner ? [] : target.mine ? returnsFor(target.id, me, l, v, r) : offersFor(target.id, me, partner, l, v, r)), [target, me, l, v, r]);
  if (!me) return <NeedTeam title="Trade finder" />;
  const t = target && asset(target.id);
  const list = [...owner].filter(([, o]) => (o.id === me.id) === mine).map(([id, o]) => ({ a: asset(id), o })).filter((x) => x.a && x.a.value > 0 && x.a.name.toLowerCase().includes(q.trim().toLowerCase())).sort((x, y) => y.a!.value - x.a!.value).slice(0, 40);
  const use = (o: Offer) => { clearTrade(); partnerId.value = o.partner.id; iGet.value = o.get; iGive.value = o.give; go('trade'); };
  if (t && partner) return (
    <>
      <button class="link back" onClick={() => { finding.value = null; }}>‹ Pick someone else</button>
      <h1>{target.mine ? 'Trading' : 'Landing'} {t.name}</h1>
      <p class="sub">{target.mine ? '' : `From ${partner.name}, `}value {fmt(t.value)}</p>
      <Horizon />
      {offers.map((o, i) => <button key={i} class="card idea-card" onClick={() => use(o)}>
        {target.mine && <b>{o.partner.name}</b>}
        <span>{target.mine ? 'You get' : 'You give'}</span>
        {(target.mine ? o.get : o.give).map((id) => { const a = asset(id)!; return <span key={id} class="row"><Pos p={a.pos} /><b class="grow">{a.name}</b><span class="val">{fmt(a.value)}</span></span>; })}
        <span class="row between"><small>{o.why}</small><small>Your lineup <b class={cx(o.mine > 0.05 && 'good', o.mine < -0.05 && 'bad')}>{signed(o.mine)}</b>, theirs <b class={cx(o.theirs > 0.05 && 'good', o.theirs < -0.05 && 'bad')}>{signed(o.theirs)}</b></small></span>
      </button>)}
      {!offers.length && <section class="card"><p>{target.mine ? 'No other team has a fair match in one or two pieces.' : 'You don’t have a fair package of up to three pieces. Move the slider, or look at a three-team trade.'}</p><button class="btn" onClick={() => go('trade', 'three')}>Three-team trades</button></section>}
      {offers.length > 0 && <p class="note">Tap an offer to open it in the calculator. Lineup changes are points a game. {target.mine ? '' : 'Offers start at even value and run a little over, because the other manager has to say yes.'}</p>}
    </>);
  return (
    <>
      <h1>Trade finder</h1>
      <Segmented label="Direction" value={mine ? 'mine' : 'get'} onChange={(x) => setMine(x === 'mine')} options={[['get', 'Get a player'], ['mine', 'Trade one of mine']]} />
      <input class="search" type="search" placeholder={mine ? 'Search your team' : 'Who do you want?'} aria-label="Search players or picks" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <section class="card flush">
        {list.map(({ a, o }) => <div key={a!.id} class="asset"><Pos p={a!.pos} /><span class="grow">{a!.pick ? <b>{a!.name}</b> : <Name id={a!.id}>{a!.name}</Name>}<small>{[o.id !== me.id && o.name, fmt(a!.value)].filter(Boolean).join(', ')}</small></span><button class="btn" onClick={() => { finding.value = { id: a!.id, mine }; scrollTo(0, 0); }}>{mine ? 'Shop' : 'Find offers'}</button></div>)}
        {!list.length && <p class="pad">No match for “{q}”.</p>}
      </section>
    </>
  );
}
