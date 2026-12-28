import { useMemo, useState } from 'preact/hooks';
import { heirs, risks, stashes, type Risk } from '../lib/cover';
import { recent } from '../lib/data';
import { league, teamView, values } from '../state';
import { Card, Fold, Hero, join, More, one, PosFilter, Row, Segmented } from './bits';
import { LONG } from './names';
import { NeedTeam } from './Need';

export function CoverPage() {
  const l = league.value; const v = values.value; const id = teamView.value ?? l.myTeam; const me = l.rosters.find((t) => t.id === id); const mine = id === l.myTeam;
  const [show, setShow] = useState<'mine' | 'add'>('mine'); const [open, setOpen] = useState(''); const [pos, setPos] = useState('');
  const next = useMemo(() => heirs(v, recent.value[0]), [v]);
  const list = useMemo(() => (me ? risks(l, me, v, next) : []), [l, me, v, next]);
  const adds = useMemo(() => stashes(l, v, next, recent.value[0]), [l, v, next]);
  if (!me) return <NeedTeam title="Backup plan" back="team" />;
  const whose = (r: Risk) => (!r.heir ? '' : r.free ? 'Available' : r.owner!.id === me.id ? (mine ? 'You have them' : 'On this team') : `On ${r.owner!.name}`);
  const top = list.find((r) => r.loss > 0.05);
  const shown = adds.filter((s) => !pos || s.heir.v.eligible.includes(pos));
  return (
    <>
      <Hero title="Backup plan" back="team" sub={top ? top.down ? `${top.v.player.n} is out` : `Biggest risk: ${top.v.player.n}` : 'Who steps up when a starter goes down'}
        info={<><p>The number is what {mine ? 'your' : 'this team’s'} best lineup loses a game without that player. Tap a player for the plan.</p><p><b>Next up</b> comes from the team’s depth chart. The points a backup would score are our own estimate, based on 1,182 games since 2021 in which a regular was out.</p><p>Running backs and quarterbacks have clear backups. When a receiver is out, the targets spread around, so nobody gains much.</p></>}>
        <Segmented label="Show" value={show} onChange={setShow} options={[['mine', mine ? 'My starters' : 'Starters'], ['add', 'Worth adding']]} />
      </Hero>
      {show === 'mine' ? <Card flush key="mine">
        {list.map((r) => <div key={r.v.id} class="prow-group">
          <Row id={r.v.id} pos={r.v.pos} name={r.v.player.n} inj={r.v.player.inj} expanded={open === r.v.id} onClick={() => setOpen(open === r.v.id ? '' : r.v.id)}
            meta={r.heir ? `Next up: ${r.heir.v.player.n}` : 'No clear backup'} tag={r.free && r.heir!.then > (r.fill?.form.proj ?? 0) && r.heir!.then > r.v.form.proj / 2 ? 'Add backup' : undefined} big={r.loss > 0.05 ? `−${one(r.loss)}` : r.down ? 'Out' : '0.0'} tone={r.loss > 0.05 ? 'bad' : undefined} small={r.loss > 0.05 ? 'a game' : r.down ? undefined : 'covered'} />
          <Fold open={open === r.v.id}>
            {r.heir && <Row id={r.heir.v.id} pos={r.heir.v.pos} name={r.heir.v.player.n} inj={r.heir.v.player.inj} meta={whose(r)} big={one(r.heir.then)} small={`now ${one(r.heir.now)}`} />}
            {r.fill && r.fill.id !== r.heir?.v.id && <Row id={r.fill.id} pos={r.fill.pos} name={r.fill.player.n} inj={r.fill.player.inj} meta={`Best ${LONG[r.v.pos].toLowerCase()} available`} big={one(r.fill.form.proj)} small="pts" />}
          </Fold>
        </div>)}
        {!list.length && <p class="blank">No starters yet.</p>}
      </Card> : <>
        <PosFilter value={pos} options={['QB', 'RB', 'WR', 'TE'].filter((p) => v.replacement[p] !== undefined)} onChange={setPos} />
        <Card flush key={`add${pos}`}>
          <More items={shown} first={10}>{(s) => <Row key={s.heir.v.id} id={s.heir.v.id} pos={s.heir.v.pos} name={s.heir.v.player.n} inj={s.heir.v.player.inj} mine={s.owner?.id === me.id} tag={s.down ? 'Up now' : undefined}
            meta={join(s.heir.v.player.t, `${s.down ? 'for' : 'behind'} ${s.star.player.n}`)} big={one(s.heir.then)} small={s.down ? 'pts' : 'if starting'} />}</More>
          {!shown.length && <p class="blank">No useful backups are available{pos && ` at ${pos}`}.</p>}
        </Card></>}
    </>
  );
}
