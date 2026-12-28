# Fantasy

A phone-first web app for Sleeper leagues of any format: trade calculator, team grades, rankings and a stats explorer. It installs to the Home Screen and has no server.

## How it works

- **Data feed** (`scripts/build-data.mjs`): turns nflverse stats and play-by-play, DynastyProcess values and Dynasty Dealer values into JSON files. GitHub Actions runs it hourly on game days and four times a day otherwise, then publishes the site to the `gh-pages` branch.
- **Leagues** (`src/lib/sleeper.ts`): the browser reads leagues straight from Sleeper's public API.
- **Values** (`src/lib/values.ts`): scores two seasons of games under the league's own rules, finds replacement level for its lineup slots, and adjusts market prices to match.
- **This week** (`src/lib/week.ts`): projections, live scores and lineup advice. **Season odds** (`src/lib/season.ts`): simulations. **Waivers, buy/sell, timeline** (`src/lib/advice.ts`). **Trade history** (`src/lib/tradehistory.ts`).
- **Once a year**: `node scripts/fit.mjs` refreshes expected points and aging curves; `docs/fit_prospects.py` refits the college prospect model.
- **Grades and trades** (`src/lib/analysis.ts`), **lineups** (`src/lib/lineup.ts`), **scoring rules** (`src/lib/scoring.ts`), **stats explorer** (`src/lib/explore.ts`).

## Development

```
npm install
npm run data   # downloads about 11 seasons, then keeps finished ones
npm run dev
npm test
```

## Data credits

[nflverse](https://nflverse.nflverse.com), [DynastyProcess](https://dynastyprocess.com), [cfbfastR](https://github.com/sportsdataverse/cfbfastR-data) (CC BY 4.0), [Values by Dynasty Dealer](https://www.dynastydealer.com) and [Sleeper](https://docs.sleeper.com). Sleeper's API is free for non-commercial use only. Dynasty Dealer requires a visible link wherever its values appear. KeepTradeCut does not allow its values in other tools, so they are not used.
