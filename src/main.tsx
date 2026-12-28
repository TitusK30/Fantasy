import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { boot, loadError, meta, refreshIfStale } from './lib/data';
import { go, league, openPlayer, sub, syncIfOld, tab, user, values, type Tab } from './state';
import { AskPage } from './ui/Ask';
import { Badge, Sheet } from './ui/bits';
import { HomePage } from './ui/Home';
import { Ball, Icon, type IconName } from './ui/icons';
import { LeagueSheet } from './ui/Leagues';
import { PlayerSheet } from './ui/PlayerSheet';
import { PlayersPage } from './ui/Players';
import { StatsPage } from './ui/Stats';
import { TeamPage } from './ui/Team';
import { TradePage } from './ui/Trade';

const TABS: [Tab & IconName, string][] = [['home', 'Home'], ['team', 'Team'], ['trade', 'Trade'], ['players', 'Players'], ['stats', 'Stats']];
const PAGES = { home: HomePage, trade: TradePage, team: TeamPage, stats: StatsPage, players: PlayersPage, ask: AskPage };

function TopBar() {
  const [open, setOpen] = useState(false); const l = league.value;
  return (
    <div class="bar"><div>
      {tab.value === 'home' ? <b>Fantasy</b> : <button class="switcher" aria-label={`League: ${l.name}. Change league`} onClick={() => setOpen(true)}><Badge size="sm" name={l.name} avatar={l.avatar} /><span>{l.name}</span><Icon n="down" size={18} /></button>}
      <button class="askme" aria-current={tab.value === 'ask' ? 'page' : undefined} onClick={() => go('ask')}><Icon n="ask" size={20} />Ask</button>
    </div>{open && <LeagueSheet onClose={() => setOpen(false)} />}</div>
  );
}
function Sources() {
  const [open, setOpen] = useState(false); const m = meta.value!; const dealer = values.value.superflex && m.dealer;
  return (
    <footer>{dealer && <><a href="https://www.dynastydealer.com" target="_blank" rel="noopener">Values by Dynasty Dealer</a> · </>}<button class="link" onClick={() => setOpen(true)}>Updated {new Date(m.built).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</button>
      {open && <Sheet fit title="Where this comes from" onClose={() => setOpen(false)}><div class="prose"><p>Stats run through week {m.week} of {m.season}.</p><p><b>Stats:</b> <a href="https://nflverse.nflverse.com" target="_blank" rel="noopener">nflverse</a></p><p><b>Leagues and photos:</b> <a href="https://sleeper.com" target="_blank" rel="noopener">Sleeper</a></p><p><b>Prices:</b> <a href="https://dynastyprocess.com" target="_blank" rel="noopener">DynastyProcess</a> ({m.valueDate}){dealer && <> and <a href="https://www.dynastydealer.com" target="_blank" rel="noopener">Values by Dynasty Dealer</a></>}{m.trades ? `, corrected by ${m.trades.toLocaleString('en-US')} completed Sleeper trades` : ''} and adjusted to each league</p></div></Sheet>}
    </footer>
  );
}
function App() {
  useEffect(() => {
    void boot().then(syncIfOld);
    const back = () => { if (!document.hidden) { void refreshIfStale(); syncIfOld(); } };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  if (!meta.value) return <div class="boot">{loadError.value ? <><h1>Can’t load the app</h1><p role="alert">{loadError.value}. Check your connection.</p><button class="btn" onClick={() => boot()}>Try again</button></> : <><Ball size={64} /><p role="status">Getting the latest stats</p></>}</div>;
  const Page = PAGES[tab.value]; const setup = tab.value === 'home' && !user.value;
  return (
    <>
      <TopBar />
      <main key={`${tab.value}/${sub.value}`}><Page />{!setup && <Sources />}</main>
      <nav aria-label="Main">{TABS.map(([t, name]) => <button key={t} aria-current={tab.value === t ? 'page' : undefined} onClick={() => { if (tab.value === t && !sub.value) scrollTo({ top: 0, behavior: 'smooth' }); else go(t); }}><span><Icon n={t} /></span>{name}</button>)}</nav>
      {openPlayer.value && <PlayerSheet key={openPlayer.value} id={openPlayer.value} />}
    </>
  );
}
render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js'); });
