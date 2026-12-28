import type { ComponentChildren } from 'preact';
import { Ball } from './icons';

const Yards = ({ children, left, right, kick }: { children: ComponentChildren; left: string; right: string; kick?: boolean }) => <div class={`field-view${kick ? ' kick' : ''}`}><div class="endzone them"><span>{left}</span></div><div class="yards">{children}</div><div class="endzone"><span>{right}</span></div></div>;
/** Each marker is one matchup, on the yard line of its chance to win. */
export const WinField = ({ lanes, waiting = 0 }: { waiting?: number; lanes: { key: string; name: string; chance: number; text: string; mark: ComponentChildren; onClick: () => void }[] }) => (
  <Yards left="Loss" right="Win">{lanes.map((x) => <button key={x.key} class="lane" aria-label={`${x.name}: ${x.text} chance to win`} onClick={x.onClick}><span class={`spot${x.chance > 0.5 ? ' flip' : ''}`} style={{ '--x': `${x.chance * 100}%` }}>{x.mark}<b>{x.text}</b></span></button>)}{Array.from({ length: waiting }, (_, i) => <div key={i} class="lane" />)}</Yards>
);
/** The ball sits at midfield on an even trade and moves toward whoever comes out ahead. */
export const TradeField = ({ share }: { share: number }) => {
  const x = Math.min(0.97, Math.max(0.03, 0.5 + (share - 0.5) * 2.2));
  return <Yards kick left="Them" right="You"><div class="lane" aria-hidden="true"><span class="spot" style={{ '--x': `${x * 100}%` }}><Ball size={46} /></span></div></Yards>;
};
