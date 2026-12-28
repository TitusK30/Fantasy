import { useMemo, useState } from 'preact/hooks';
import { signals } from '../lib/advice';
import { loadHistory } from '../lib/data';
import { clearTrade, go, iGet, iGive, league, partnerId, values } from '../state';
import { fmt, Name, Pos, Segmented } from './bits';
import { useLoad } from './load';

export function MarketPage() {
  const l = league.value; const v = values.value;
  const [kind, setKind] = useState<'buy' | 'sell'>('buy'); const [mine, setMine] = useState(true);
  const h = useLoad(loadHistory, 'history');
  const all = useMemo(() => signals(v, h.data, l.type !== 'redraft'), [v, h.data, l.type]);
  const owner = useMemo(() => new Map(l.rosters.flatMap((t) => t.players.map((p) => [p, t] as const))), [l]);
  const hasTeam = !!l.myTeam;
  const list = all.filter((s) => s.kind === kind && (!hasTeam || (kind === 'buy' ? owner.get(s.v.id)?.id !== l.myTeam : !mine || owner.get(s.v.id)?.id === l.myTeam))).slice(0, 25);
  const offer = (id: string) => { clearTrade(); const t = owner.get(id); if (kind === 'buy') { if (hasTeam && t) partnerId.value = t.id; iGet.value = [id]; } else iGive.value = [id]; go('trade'); };
  return (
    <>
      <h1>{kind === 'buy' ? 'Buy low' : 'Sell high'}</h1>
      <Segmented label="Kind" value={kind} onChange={setKind} options={[['buy', 'Buy low'], ['sell', 'Sell high']]} />
      {kind === 'sell' && hasTeam && <Segmented label="Whose" value={mine ? 'mine' : 'all'} onChange={(x) => setMine(x === 'mine')} options={[['mine', 'My team'], ['all', 'Whole league']]} />}
      <section class="card">
        {list.map((s) => { const t = owner.get(s.v.id); return (
          <div key={s.v.id} class="item"><div class="row"><Pos p={s.v.pos} /><span class="grow"><Name id={s.v.id}>{s.v.player.n}</Name><small> {[s.v.player.t, l.rosters.length ? t?.name ?? 'Available' : ''].filter(Boolean).join(', ')}</small></span><b class="val">{fmt(s.v.value)}</b></div>
            <div class="why">{s.reasons.map((r) => <span key={r}>{r}</span>)}</div>
            {(kind === 'buy' ? !hasTeam || t : !hasTeam || t?.id === l.myTeam) && <button class="btn" onClick={() => offer(s.v.id)}>{kind === 'buy' ? 'Build an offer' : 'Shop in a trade'}</button>}</div>); })}
        {!list.length && <p>{kind === 'sell' && hasTeam && mine ? 'Nobody on your team is running well ahead of his usage.'.replace('his', 'their') : 'No strong calls right now.'}</p>}
      </section>
      <p class="note">Usage value is what an average player would score from the same targets, carries and throws over the last six games. In last season’s games, players this far above their usage dropped about 3 points a game over the next five. Players below it rose by about 1, so treat buys as softer calls.</p>
    </>
  );
}
