/** Plays out the rest of the fantasy season thousands of times. */
import type { League } from './league';
import type { BracketGame, Matchup } from './sleeper';

export interface Odds { playoffs: number; bye: number; title: number; wins: number; seed: number }
export interface SeasonInput {
  league: League; weeks: Matchup[][]; bracket: BracketGame[] | null;
  /** First week that is not finished. */ week: number;
  /** Projected points a game by roster, on any scale. */ strength: Map<number, number>;
  /** For the week under way: expected final score and remaining variance. */ live?: Map<number, { projected: number; variance: number }>;
}
export const SIMS = 4000;

function rng(seed: number) {
  let a = seed;
  const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(6.283185307 * u());
}

/** Turns lineup projections into scores that match what this league's teams really put up. */
export function scoreModel(i: SeasonInput) {
  const played = i.weeks.slice(0, Math.max(0, i.week - 1)).flat().filter((m) => m.points > 0);
  const byTeam = new Map<number, number[]>();
  for (const m of played) { const a = byTeam.get(m.roster_id) ?? []; a.push(m.points); byTeam.set(m.roster_id, a); }
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const s = [...i.strength.values()]; const mid = s.length ? avg(s) : 1;
  const level = played.length ? avg(played.map((m) => m.points)) : mid;
  const spread: number[] = []; for (const a of byTeam.values()) if (a.length > 2) { const m = avg(a); spread.push(a.reduce((t, x) => t + (x - m) ** 2, 0) / (a.length - 1)); }
  const sd = spread.length ? Math.sqrt(avg(spread)) : level * 0.18;
  const mean = new Map<number, number>();
  for (const [id, x] of i.strength) {
    const mine = byTeam.get(id);
    const projected = level * (x / (mid || 1));
    // Results so far carry some weight, for things a projection misses, such as lineup habits.
    mean.set(id, mine && mine.length > 3 ? 0.7 * projected + 0.3 * avg(mine) : projected);
  }
  return { mean, sd, level };
}

/** Seeds in bracket order, so that 1 can only meet 2 in the final. 0 is a bye. */
export function seedOrder(n: number): number[] {
  let order = [1]; const size = 2 ** Math.ceil(Math.log2(Math.max(2, n)));
  while (order.length < size) { const k = order.length * 2 + 1; order = order.flatMap((s) => [s, k - s]); }
  return order.map((s) => (s > n ? 0 : s));
}

export function simulate(i: SeasonInput, sims = SIMS): Map<number, Odds> {
  const { league: l } = i; const { mean, sd } = scoreModel(i);
  const ids = l.rosters.map((t) => t.id); const idx = new Map(ids.map((id, k) => [id, k])); const n = ids.length;
  const po = l.playoffs ?? { start: 15, teams: Math.min(6, n), roundType: 0 };
  const normal = rng(20260101);
  const out = new Map<number, Odds>(ids.map((id) => [id, { playoffs: 0, bye: 0, title: 0, wins: 0, seed: 0 }]));
  const roll = (id: number, isLive: boolean) => { const z = normal(); const now = isLive ? i.live?.get(id) : undefined; return now ? now.projected + z * Math.sqrt(now.variance) : (mean.get(id) ?? 0) + z * sd; };

  const inPlayoffs = i.week >= po.start && i.bracket?.length;
  if (inPlayoffs) {
    const games = [...i.bracket!].sort((a, b) => a.r - b.r || a.m - b.m);
    const final = games.find((g) => g.p === 1) ?? games.at(-1)!;
    const seeds = new Set(games.filter((g) => !g.p || g.p === 1).flatMap((g) => [g.t1, g.t2]).filter((x): x is number => !!x));
    for (let s = 0; s < sims; s++) {
      const won = new Map<number, number>(); const lost = new Map<number, number>();
      for (const g of games) {
        const a = g.t1 ?? (g.t1_from?.w ? won.get(g.t1_from.w) : lost.get(g.t1_from?.l ?? -1)); const b = g.t2 ?? (g.t2_from?.w ? won.get(g.t2_from.w) : lost.get(g.t2_from?.l ?? -1));
        if (!a || !b) { if (a ?? b) won.set(g.m, (a ?? b)!); continue; }
        // Two-week rounds have no single live week to lean on.
        const isLive = po.roundType === 0 && po.start + g.r - 1 === i.week;
        const w = g.w ?? (roll(a, isLive) >= roll(b, isLive) ? a : b);
        won.set(g.m, w); lost.set(g.m, w === a ? b : a);
      }
      const champ = won.get(final.m); if (champ) out.get(champ)!.title++;
    }
    for (const t of l.rosters) { const o = out.get(t.id)!; o.playoffs = seeds.has(t.id) ? 1 : 0; o.title /= sims; o.wins = t.wins; }
    return out;
  }

  const wins0 = l.rosters.map((t) => t.wins + t.ties / 2); const pf0 = l.rosters.map((t) => t.pf);
  const left = i.weeks.map((w, k) => ({ w, week: k + 1 })).filter((x) => x.week >= i.week && x.week < po.start && x.w.length).map(({ w, week }) => {
    const pairs = new Map<number, number[]>();
    for (const m of w) if (m.matchup_id) { const a = pairs.get(m.matchup_id) ?? []; a.push(idx.get(m.roster_id)!); pairs.set(m.matchup_id, a); }
    return { week, pairs: [...pairs.values()].filter((p) => p.length === 2) };
  });
  const order = seedOrder(po.teams); const byes = order.filter((s) => !s).length;
  const wins = new Float64Array(n); const pf = new Float64Array(n); const pts = new Float64Array(n);
  for (let s = 0; s < sims; s++) {
    wins.set(wins0); pf.set(pf0);
    for (const g of left) {
      for (let k = 0; k < n; k++) { pts[k] = roll(ids[k], g.week === i.week); pf[k] += pts[k]; }
      for (const [a, b] of g.pairs) wins[pts[a] >= pts[b] ? a : b]++;
      if (l.median) { const cut = [...pts].sort((a, b) => b - a)[Math.floor(n / 2) - 1]; for (let k = 0; k < n; k++) if (pts[k] >= cut) wins[k]++; }
    }
    let table = ids.map((_, k) => k).sort((a, b) => wins[b] - wins[a] || pf[b] - pf[a]);
    if (l.divisions) { const seen = new Set<number>(); const first = table.filter((k) => { const d = l.rosters[k].division ?? 0; if (!d || seen.has(d)) return false; seen.add(d); return true; }); table = [...first, ...table.filter((k) => !first.includes(k))]; }
    table.forEach((k, r) => { const o = out.get(ids[k])!; o.wins += wins[k]; o.seed += r + 1; if (r < po.teams) o.playoffs++; if (r < byes) o.bye++; });
    let round = order.map((x) => (x ? ids[table[x - 1]] : 0));
    while (round.length > 1) { const next: number[] = []; for (let k = 0; k < round.length; k += 2) { const [a, b] = [round[k], round[k + 1]]; next.push(!a ? b : !b ? a : roll(a, false) >= roll(b, false) ? a : b); } round = next; }
    if (round[0]) out.get(round[0])!.title++;
  }
  for (const o of out.values()) { o.playoffs /= sims; o.bye /= sims; o.title /= sims; o.wins /= sims; o.seed /= sims; }
  return out;
}
