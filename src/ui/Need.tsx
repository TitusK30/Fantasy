import { go } from '../state';
export const NeedTeam = ({ title }: { title: string }) => <><h1>{title}</h1><section class="card"><p>This works from your roster, so it needs a Sleeper league you play in.</p><button class="btn primary" onClick={() => go('home', 'leagues')}>Choose a league</button></section></>;
