import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { boot, loadError, meta, refreshIfStale } from './lib/data';
import { go, league, leagues, openPlayer, selectLeague, syncIfOld, tab, type Tab } from './state';
import { AskPage } from './ui/Ask';
import { HomePage } from './ui/Home';
import { PlayerSheet } from './ui/PlayerSheet';
import { PlayersPage } from './ui/Players';
import { StatsPage } from './ui/Stats';
import { TeamPage } from './ui/Team';
import { TradePage } from './ui/Trade';

const ICONS: Record<Tab, string> = {
  home: 'M4 20V9l8-5 8 5v11h-5v-6H9v6z', trade: 'M4 8h13l-4-4M20 16H7l4 4', team: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z', stats: 'M5 20v-7M12 20V4M19 20v-11', players: 'M5 6h14M5 12h14M5 18h9', ask: 'M4 5h16v11H11l-5 4v-4H4z',
};
const NAMES: Record<Tab, string> = { home: 'Home', trade: 'Trade', team: 'Team', stats: 'Stats', players: 'Rankings', ask: 'Ask' };
const PAGES = { home: HomePage, trade: TradePage, team: TeamPage, stats: StatsPage, players: PlayersPage, ask: AskPage };

function App() {
  useEffect(() => {
    void boot().then(syncIfOld);
    const back = () => { if (!document.hidden) { void refreshIfStale(); syncIfOld(); } };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  const m = meta.value;
  if (!m) return <main class="boot">{loadError.value ? <><p class="error" role="alert">{loadError.value}. Check your connection.</p><button class="btn" onClick={() => boot()}>Try again</button></> : <p>Loading stats and values…</p>}</main>;
  const Page = PAGES[tab.value];
  const built = new Date(m.built).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <>
      {tab.value !== 'home' && <div class="top"><select aria-label="League" value={league.value.id} onChange={(e) => selectLeague(e.currentTarget.value)}>{leagues.value.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="custom">Custom league</option></select></div>}
      <main key={tab.value}><Page />
        <footer>Stats through week {m.week}, {m.season}. Updated {built}. Stats from <a href="https://nflverse.nflverse.com" target="_blank" rel="noopener">nflverse</a>, leagues from Sleeper.</footer></main>
      <nav aria-label="Main">{(Object.keys(NAMES) as Tab[]).map((t) => <button key={t} aria-current={tab.value === t ? 'page' : undefined} onClick={() => go(t)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[t]} /></svg>{NAMES[t]}</button>)}</nav>
      {openPlayer.value && <PlayerSheet key={openPlayer.value} id={openPlayer.value} />}
    </>
  );
}
render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js'); });
