import { go, type Tab } from '../state';
import { Empty, Hero } from './bits';
export const NeedTeam = ({ title, back }: { title: string; back?: Tab }) => <><Hero title={title} back={back} /><Empty icon="team" title="Pick a league first" action={<button class="btn primary" onClick={() => go('home', 'leagues')}>Choose a league</button>}>This works from your roster, so it needs a Sleeper league you play in.</Empty></>;
