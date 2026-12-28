# Fantasy

A phone-first web app for Sleeper leagues of any format: trade calculator, team grades, rankings and a stats explorer. It installs to the Home Screen and has no server.

## How it works

- **Data feed** (`scripts/build-data.mjs`): turns nflverse stats and play-by-play, DynastyProcess values and Dynasty Dealer values into JSON files. GitHub Actions runs it hourly on game days and four times a day otherwise, then publishes the site to the `gh-pages` branch.
- **Leagues** (`src/lib/sleeper.ts`): the browser reads leagues straight from Sleeper's public API.
- **Values** (`src/lib/values.ts`): scores two seasons of games under the league's own rules, finds replacement level for its lineup slots, and adjusts market prices to match. This season's value comes from projected points (recent games, last season, experts' rest-of-season ranks) and the share of games a player should still play.
- **Trade market** (`scripts/market.mjs`): learns from completed trades in public Sleeper dynasty leagues how far each player and pick really goes above or below its listed price. The deploy collects new trades once a day into `trades.json`, which holds the ids of the leagues it checks and, separately, each trade’s date, format and what changed hands. Trades are not tied to a league or manager. `market-seed.json.gz` is the starting set.
- **Playoff schedule** (`src/lib/playoffs.ts`) and **backup plan** (`src/lib/cover.ts`, using nflverse depth charts).
- **This week** (`src/lib/week.ts`): projections, live scores and lineup advice. **Season odds** (`src/lib/season.ts`): simulations. **Waivers, buy/sell, timeline** (`src/lib/advice.ts`). **Trade history** (`src/lib/tradehistory.ts`).
- **Trade finder and three-team trades** (`src/lib/tradefinder.ts`), **draft room and mock drafts** (`src/lib/draft.ts`), **player pages** (`src/lib/career.ts`, fed by `scripts/careers.mjs`).
- **Ask** (`src/lib/gemini.ts`, `src/ui/agent.ts`): each person pastes their own free Gemini key in the app. It is kept in that browser's storage and sent only to Google, so there is no key in this repo or in the published site; never add one. Gemini can only read the app's data. Free keys often have no Google Search, so it falls back to opening news pages.
- **Once a year**: `node scripts/fit.mjs` refreshes expected points and aging curves; `docs/fit_prospects.py` refits the college prospect model.
- **Grades and trades** (`src/lib/analysis.ts`), **lineups** (`src/lib/lineup.ts`), **scoring rules** (`src/lib/scoring.ts`), **stats explorer** (`src/lib/explore.ts`).

## Screens

- **Frame** (`src/main.tsx`, `src/style.css`): a green field header, five tabs, and calm cards below. Tools inside a tab open from its icon row and have a back button.
- **Shared pieces** (`src/ui/bits.tsx`): start every page with `Hero`, put small print in its `info`, use `Card`, `Row` (players and picks), `More` (long lists), `Sheet` (pop-ups) and `Segmented`. Icons are in `src/ui/icons.tsx`.
- Player and team pictures load from Sleeper and fall back to initials.

## Development

```
npm install
npm run data   # downloads about 11 seasons, then keeps finished ones
npm run dev
npm test
```

## Data credits

[nflverse](https://nflverse.nflverse.com), [DynastyProcess](https://dynastyprocess.com), [cfbfastR](https://github.com/sportsdataverse/cfbfastR-data) (CC BY 4.0), [Values by Dynasty Dealer](https://www.dynastydealer.com) and [Sleeper](https://docs.sleeper.com). Sleeper's API is free for non-commercial use only. Dynasty Dealer requires a visible link wherever its values appear. KeepTradeCut does not allow its values in other tools, so they are not used.
