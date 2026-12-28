import { useMemo, useState } from 'preact/hooks';
import { signals } from '../lib/advice';
import { loadHistory } from '../lib/data';
import { clearTrade, go, iGet, iGive, league, openPlayer, partnerId, values } from '../state';
import { Card, fmt, Fold, Hero, join, More, Row, Segmented, signed } from './bits';
import { Icon } from './icons';
import { useLoad } from './load';

export function MarketPage() {
  const l = league.value; const v = values.value;
  const [kind, setKind] = useState<'buy' | 'sell'>('buy'); const [mine, setMine] = useState(true); const [open, setOpen] = useState('');
  const h = useLoad(loadHistory, 'history');
  const all = useMemo(() => signals(v, h.data, l.type !== 'redraft'), [v, h.data, l.type]);
  const owner = useMemo(() => new Map(l.rosters.flatMap((t) => t.players.map((p) => [p, t] as const))), [l]);
  const hasTeam = !!l.myTeam;
  const list = all.filter((s) => s.kind === kind && (!hasTeam || (kind === 'buy' ? owner.get(s.v.id)?.id !== l.myTeam : !mine || owner.get(s.v.id)?.id === l.myTeam))).slice(0, 25);
  const offer = (id: string) => { clearTrade(); const t = owner.get(id); if (kind === 'buy') { if (hasTeam && t) partnerId.value = t.id; iGet.value = [id]; } else iGive.value = [id]; go('trade'); };
  return (
    <>
      <Hero title="Buy and sell" back="trade" info={<><p><b>Buy low:</b> players getting plenty of targets, carries or throws, but scoring less than that usually brings.</p><p><b>Sell high:</b> players scoring more than their usage usually brings.</p><p>The number is how far their scoring sits from their usage, in points a game over the last six games.</p><p>Last season, sell-high players dropped about 3 points a game over the next five. Buy-low players rose by about 1, so treat buys as softer calls.</p></>}>
        <Segmented label="Kind" value={kind} onChange={(k) => { setKind(k); setOpen(''); }} options={[['buy', 'Buy low'], ['sell', 'Sell high']]} />
      </Hero>
      {kind === 'sell' && hasTeam && <Segmented label="Whose" value={mine ? 'mine' : 'all'} onChange={(x) => setMine(x === 'mine')} options={[['mine', 'My team'], ['all', 'Whole league']]} />}
      <Card flush key={`${kind}${mine}`}>
        <More items={list} first={10}>{(s) => { const t = owner.get(s.v.id); const on = open === s.v.id; return <div key={s.v.id} class="prow-group">
          <Row id={s.v.id} pos={s.v.pos} name={s.v.player.n} inj={s.v.player.inj} meta={join(s.v.player.t, l.rosters.length > 0 && (t?.id === l.myTeam ? 'You' : t?.name ?? 'Available'))} big={signed(s.pts - s.exp)} small={`Value ${fmt(s.v.value)}`} tone={kind === 'buy' ? 'bad' : 'good'} expanded={on} onClick={() => setOpen(on ? '' : s.v.id)} end={<span class={`chev${on ? ' up-side' : ''}`}><Icon n="down" size={18} /></span>} />
          <Fold open={on}><div class="fold-in"><ul>{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul><div class="btns">{(kind === 'buy' ? !hasTeam || t : !hasTeam || t?.id === l.myTeam) && <button class="btn small primary" onClick={() => offer(s.v.id)}>{kind === 'buy' ? 'Build an offer' : 'Shop them'}</button>}<button class="btn small" onClick={() => { openPlayer.value = s.v.id; }}>Player</button></div></div></Fold></div>; }}</More>
        {!list.length && <p class="blank">{kind === 'sell' && hasTeam && mine ? 'Nobody on your team is scoring well above their usage.' : 'No strong calls right now.'}</p>}
      </Card>
    </>
  );
}
