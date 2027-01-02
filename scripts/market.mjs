/**
 * What managers really pay. Collects completed trades from a fixed set of public Sleeper dynasty leagues and learns how
 * far each player and pick trades above or below its listed price.
 *
 * trades.json lists the leagues to check and, separately, trades as date, format and what changed hands. A trade is never
 * tied to its league, team or manager.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const API = 'https://api.sleeper.app/v1';
const SITE = 'https://titusk30.github.io/Fantasy/data/trades.json';
const KEEP_DAYS = 200;
export const FLOOR = 200; // every rostered player is worth a little, and listed prices undersell depth
export const STAR = 1.3; // the same premium the calculator uses, see packageValue in src/lib/analysis.ts
const HALF_LIFE = 45; // days
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];
const POSITIONS = ['QB', 'RB', 'WR', 'TE'];

/** Sleeper allows 1,000 calls a minute. This stays near 700. */
function caller() {
  let next = 0;
  return async (path) => {
    for (let i = 0; i < 3; i++) {
      const at = Math.max(Date.now(), next); next = at + 85;
      await new Promise((r) => setTimeout(r, at - Date.now()));
      try {
        const r = await fetch(API + path, { signal: AbortSignal.timeout(20000) });
        if (r.ok) return await r.json();
        if (r.status === 404) return null;
        if (r.status === 429) next = Date.now() + 30000;
      } catch { /* try again */ }
    }
    return null;
  };
}
const inBatches = async (list, n, f) => { const queue = [...list]; await Promise.all(Array.from({ length: n }, async () => { for (let x = queue.shift(); x !== undefined; x = queue.shift()) await f(x); })); };
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

/** One trade as [date, superflex, TE premium, side A, side B], or null if it holds something with no market price. */
export function slim(t, [sf, te]) {
  if (t.type !== 'trade' || t.status !== 'complete' || t.roster_ids?.length !== 2 || t.waiver_budget?.length) return null;
  const sides = t.roster_ids.map((r) => [...Object.entries(t.adds ?? {}).filter(([, to]) => to === r).map(([id]) => id), ...(t.draft_picks ?? []).filter((p) => p.owner_id === r).map((p) => `${p.season}:${p.round}`)]);
  return sides.every((s) => s.length && s.length <= 7) ? [day(t.created), sf, te, ...sides] : null;
}

async function collect(out, seedPath) {
  const path = join(out, 'trades.json');
  const seed = () => JSON.parse(gunzipSync(readFileSync(seedPath)).toString());
  const options = [];
  if (existsSync(path)) options.push(JSON.parse(readFileSync(path, 'utf8')));
  try { const r = await fetch(SITE, { signal: AbortSignal.timeout(60000) }); if (r.ok) options.push(await r.json()); } catch { /* the seed is enough to start from */ }
  options.push(seed());
  const state = options.sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''))[0];
  const today = day(Date.now());
  // Only the daily deploy collects. Checks and local builds use what is already saved.
  if (process.env.COLLECT_TRADES && state.day !== today) {
    const get = caller();
    const now = await get('/state/nfl');
    if (!now) throw new Error('Sleeper did not answer');
    const season = Number(now.league_season);
    // Leagues get a new id every season, which only their managers' league lists reveal.
    const old = Object.entries(state.leagues).filter(([, l]) => l[2] < season && !l[3]);
    await inBatches(old.slice(0, 250), 6, async ([id, l]) => {
      l[3] = 1;
      const manager = (await get(`/league/${id}/users`))?.[0]?.user_id;
      for (const x of (manager && (await get(`/user/${manager}/leagues/nfl/${season}`))) || []) if (x.settings?.type === 2 && !x.settings.best_ball && x.total_rosters >= 8 && x.scoring_settings?.pass_yd) state.leagues[x.league_id] ??= [x.roster_positions.filter((s) => s === 'QB' || s === 'SUPER_FLEX').length > 1 ? 1 : 0, x.scoring_settings.bonus_rec_te ?? 0, season];
    });
    const leg = Math.max(1, now.leg || now.week || 1); const weeks = leg > 1 ? [leg - 1, leg] : [1];
    const known = new Set(state.trades.map((t) => JSON.stringify(t)));
    await inBatches(Object.entries(state.leagues).filter(([, l]) => l[2] === season), 6, async ([id, l]) => {
      for (const w of weeks) for (const t of (await get(`/league/${id}/transactions/${w}`)) ?? []) { const s = slim(t, l); if (s) { const k = JSON.stringify(s); if (!known.has(k)) { known.add(k); state.trades.push(s); } } }
    });
    state.day = today;
  }
  const first = day(Date.now() - KEEP_DAYS * 864e5);
  state.trades = state.trades.filter((t) => t[0] >= first).sort((a, b) => a[0].localeCompare(b[0]));
  writeFileSync(path, JSON.stringify(state));
  return state.trades;
}

const pickNames = (year, round) => [year, year - 1, year + 1, year - 2].flatMap((y) => [`${y} Mid ${ORD[Math.min(5, round)]}`, `${y} ${ORD[Math.min(5, round)]}`, `${y} Pick ${round}.06`]);

/**
 * Finds the corrections that make completed trades balance: one per position, one for TE premium, one per pick round and
 * year, and one per player. Players with few trades stay close to their listed price.
 */
export function learn(trades, history, players, today = day(Date.now())) {
  const names = []; const index = new Map(); const pull = [];
  const param = (k, w) => { if (!index.has(k)) { index.set(k, names.length); names.push(k); pull.push(w); } return index.get(k); };
  const at = (d) => { let w = history.weeks.length - 1; while (w > 0 && history.weeks[w] > d) w--; return w; };
  const rows = [];
  for (const [d, sf, te, a, b] of trades) {
    const age = (Date.parse(today) - Date.parse(d)) / 864e5;
    if (age < 0 || age > KEEP_DAYS) continue;
    const w = at(d); let ok = true;
    const side = (ids) => ids.map((id) => {
      let price = 0; const on = [];
      if (id.includes(':')) {
        const [year, round] = id.split(':').map(Number); const r = Math.min(4, round); const ahead = draftsAway(year, d);
        for (const n of pickNames(year, round)) { price = history.picks[n]?.[sf][w] ?? 0; if (price) break; }
        on.push([param(`pick|${sf}|${r}`, 10), 1], [param(`year|${r}|${ahead}`, 10), 1], [param(`asset|${r}+${ahead}|${sf}`, 3), 1]);
      } else {
        const pos = players[id]?.p; if (!POSITIONS.includes(pos)) { ok = false; return null; }
        price = history.players[id]?.[sf][w] ?? 0;
        if (pos !== 'WR') on.push([param(`pos|${sf}|${pos}`, 10), 1]);
        if (pos === 'TE' && te) on.push([param('te', 10), te]);
        on.push([param(`asset|${id}|${sf}`, 3), 1]);
      }
      return { x: Math.log(Math.max(price, 30) + FLOOR), price, on };
    });
    const s = [side(a), side(b)];
    if (ok && s.every((y) => y.reduce((t, z) => t + z.price, 0) > 250)) rows.push({ s, w: 0.5 ** (age / HALF_LIFE) });
  }
  // Adam on a smoothed absolute error, so a few lopsided trades cannot drag a player far.
  const n = names.length; const q = new Float64Array(n); const m = new Float64Array(n); const v = new Float64Array(n);
  const STEPS = 900;
  for (let step = 1; step <= STEPS; step++) {
    const g = new Float64Array(n);
    for (let i = 0; i < n; i++) g[i] = 2 * pull[i] * q[i];
    for (const r of rows) {
      const u = r.s.map((y) => y.map((z) => { let x = z.x; for (const [i, k] of z.on) x += q[i] * k; return Math.exp(STAR * x); }));
      const total = u.map((y) => y.reduce((t, z) => t + z, 0));
      const gap = Math.log(total[0] / total[1]) / STAR; const slope = (r.w * gap) / Math.sqrt(gap * gap + 0.0225);
      for (const k of [0, 1]) r.s[k].forEach((z, j) => { const share = (slope * (k ? -1 : 1) * u[k][j]) / total[k]; for (const [i, c] of z.on) g[i] += share * c; });
    }
    const rate = step < STEPS * 0.6 ? 0.03 : step < STEPS * 0.85 ? 0.008 : 0.002;
    for (let i = 0; i < n; i++) { m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i]; q[i] -= (rate * (m[i] / (1 - 0.9 ** step))) / (Math.sqrt(v[i] / (1 - 0.999 ** step)) + 1e-9); }
  }
  return { get: (k) => (index.has(k) ? q[index.get(k)] : 0), used: rows.length };
}

/** Drafts between a date and the one a pick belongs to: 0 for the next draft, -1 for one just held. Rookie drafts are in May. */
export const draftsAway = (year, date) => Math.min(3, Math.max(-1, year - Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) > 5 ? 1 : 0)));

/** A listed price turned into what the player or pick really trades for. */
export const lift = (price, x) => (price > 0 ? (price + FLOOR * Math.min(1, price / 60)) * Math.exp(x) : 0);

/**
 * Listed prices put an early first at more than three times a late one. Managers pay about 1.2 times during the season,
 * when the order is a guess, and 2.2 times once it is known (4,600 trades matched to final standings).
 */
export const SPREAD = { guess: 0.2, known: 0.6 };

/** An earlier pick can never cost less than a later one. Where the two estimates cross, they meet in the middle. */
export function inOrder(picks) {
  for (const year of new Set(Object.keys(picks).map((k) => k.slice(0, 4)))) {
    const line = [1, 2, 3, 4, 5].flatMap((r) => ['Early', 'Mid', 'Late'].map((t) => picks[`${year} ${t} ${ORD[r]}`])).filter(Boolean);
    for (const sf of [0, 1]) for (let pass = 0; pass < 20; pass++) for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (b[sf] > a[sf] * 0.96) { const mid = Math.sqrt(a[sf] * b[sf]); a[sf] = mid * 1.025; b[sf] = mid / 1.025; }
    }
  }
}

export async function buildMarket(out, history, players, picks, seedPath, orderKnown) {
  const trades = await collect(out, seedPath);
  const fit = learn(trades, history, players);
  if (fit.used < 500) throw new Error(`only ${fit.used} usable trades`);
  const next = { players: {}, picks: {}, te: 0 };
  for (const [id, p] of Object.entries(players)) if (POSITIONS.includes(p.p) && (p.v1 || p.v2)) next.players[id] = [0, 1].map((sf) => lift((sf ? p.v2 : p.v1) ?? 0, fit.get(`pos|${sf}|${p.p}`) + fit.get(`asset|${id}|${sf}`)));
  for (const [name, v] of Object.entries(picks)) {
    const m = /^(\d{4}) (?:(?:Early|Mid|Late) )?(\d)(?:st|nd|rd|th)$/.exec(name) ?? /^(\d{4}) Pick (\d)\./.exec(name); if (!m) continue;
    const r = Math.min(4, Number(m[2])); const ahead = draftsAway(Number(m[1]), day(Date.now()));
    const mid = picks[name.replace(/Early|Late/, 'Mid')] ?? v; const spread = orderKnown ? SPREAD.known : SPREAD.guess;
    next.picks[name] = [0, 1].map((sf) => (v[sf] && mid[sf] ? (v[sf] / mid[sf]) ** spread : 1) * lift(mid[sf] || v[sf], fit.get(`pick|${sf}|${r}`) + fit.get(`year|${r}|${ahead}`) + fit.get(`asset|${r}+${ahead}|${sf}`)));
  }
  inOrder(next.picks);
  // Same scale as before: the average of the twelve most valuable players does not move.
  for (const sf of [0, 1]) {
    const top = (list) => list.sort((a, b) => b - a).slice(0, 12).reduce((t, x) => t + x, 0);
    const k = top(Object.values(players).map((p) => (sf ? p.v2 : p.v1) ?? 0)) / top(Object.values(next.players).map((x) => x[sf]));
    for (const group of [next.players, next.picks]) for (const x of Object.values(group)) x[sf] = Math.round(x[sf] * k);
  }
  next.te = Math.round(fit.get('te') * 1000) / 1000;
  console.log(`market  ${fit.used} trades since ${trades[0][0]}`);
  return { ...next, trades: fit.used };
}
