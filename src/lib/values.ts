/**
 * What every player is worth in one particular league.
 *
 * 1. Score two seasons of real games under the league's rules -> projected points per game.
 * 2. Seat the best players in every starting slot in the league -> replacement level by position.
 *    Points above replacement, times the share of remaining games they should play, is the win-now value.
 * 3. Take the dynasty market price (what completed trades pay, 1QB or superflex) and correct it by how much more, or less,
 *    the player stands out here than in the 12-team PPR league those prices assume.
 * 4. Blend the two by horizon: 0 is this season only, 1 is long-term only.
 */
import { players as allPlayers, type Player, type SeasonStats } from './data';
import { isSuperflex, type League, type Pick } from './league';
import { bestLineup, SLOTS, starters, type Candidate } from './lineup';
import { compile, expectedRow, isIdp, preset, type Scoring } from './scoring';

/** One regular-season game: points scored, and points an average player gets from the same chances. season 0 is this one. */
export interface GameLine { season: number; week: number; pts: number; exp: number }
/** implied is what players at this market price tend to score; sd is the week-to-week spread; plays is the share of remaining games they should play. */
export interface Form { proj: number; ppg: number; games: number; lastPpg: number; lastGames: number; implied: number; sd: number; plays: number; log: GameLine[] }
export interface Valued { id: string; player: Player; pos: string; eligible: string[]; form: Form; value: number; dynasty: number; season: number; adj: number; rank: number; posRank: number }
export interface LeagueValues { list: Valued[]; byId: Map<string, Valued>; pick: (p: Pick) => number; replacement: Record<string, number>; superflex: boolean; horizon: number; /** How much one great player beats two good ones, see packageValue. */ star: number }

export const defaultHorizon = (l: League) => (l.type === 'dynasty' ? 0.85 : l.type === 'keeper' ? 0.5 : 0);
export const eligible = (p: Player) => p.fp ?? [p.p];
const NO_FORM: Form = { proj: 0, ppg: 0, games: 0, lastPpg: 0, lastGames: 0, implied: 0, sd: 0, plays: 1, log: [] };
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const DECAY = 0.93; // each game back counts 7% less
const LAST_SEASON = 0.35;
const PRIOR_GAMES = 3;

/**
 * How to project a player's points per game for the rest of the season, fitted on 2021-23 and checked on 2024-26.
 * decay: weight kept per game back. pts: share of actual over expected points. last: weight of last season's games.
 * prior: games' worth of outside opinion, of which `experts` is the rest-of-season rank and the rest the dynasty price.
 * scale: turns each rank, and a dynasty rank the experts left out, into points.
 */
const PROJECTION: Record<string, { decay: number; pts: number; last: number; prior: number; experts: number; scale: [experts: number, dynasty: number, unranked: number] }> = {
  QB: { decay: 0.9, pts: 0.57, last: 0.26, prior: 8.34, experts: 0.63, scale: [1.07, 0.6, 0.7] },
  RB: { decay: 0.85, pts: 0.64, last: 0.1, prior: 7.75, experts: 0.72, scale: [0.88, 1.05, 0.2] },
  WR: { decay: 0.85, pts: 0.76, last: 0.23, prior: 8.35, experts: 0.65, scale: [1.01, 0.65, 0.7] },
  TE: { decay: 0.85, pts: 0.51, last: 0.82, prior: 14.64, experts: 0.67, scale: [1.06, 0.91, 0.7] },
};
/** Log-odds of playing a remaining game: [base, unranked, rank against form, games missed of last 3, missed last week, week, unranked x missed]. */
const PLAYS: Record<string, number[]> = {
  QB: [1.28, -1.01, 0.28, -0.31, -0.25, 0.26, -1.48],
  RB: [1.25, -0.83, 0.68, -0.23, -0.37, 0.21, -1.78],
  WR: [1.51, -1.46, 0.29, -0.3, -0.38, 0.18, -1.1],
  TE: [1.34, -0.71, 0.9, -0.11, -0.51, 0.16, -1.42],
};

function forms(scoring: Scoring, recent: SeasonStats[], pool: Record<string, Player>): Map<string, Form> {
  const rule = compile(scoring);
  const games = new Map<string, GameLine[]>();
  recent.forEach((s, si) => {
    const c = s.cols;
    let i = 0;
    const get = (col: string) => ((c[col] as number[] | undefined)?.[i] ?? 0);
    const chances = expectedRow(get);
    for (i = 0; i < c.player.length; i++) {
      if (c.post[i]) continue;
      const p = s.players[c.player[i]];
      const pts = rule(get, p.p);
      let g = games.get(p.id);
      if (!g) games.set(p.id, (g = []));
      g.push({ pts, exp: rule(chances, p.p), season: si, week: c.week[i] });
    }
  });
  const raw = new Map<string, { w: number; wp: number; f: Form }>();
  for (const [id, g] of games) {
    g.sort((a, b) => a.season - b.season || b.week - a.week);
    let w = 0; let wp = 0;
    g.forEach((x, i) => { const k = DECAY ** i * (x.season ? LAST_SEASON : 1); w += k; wp += k * x.pts; });
    const avg = (si: number) => { const x = g.filter((y) => y.season === si); return { n: x.length, a: x.length ? x.reduce((t, y) => t + y.pts, 0) / x.length : 0 }; };
    const now = avg(0); const last = avg(1);
    const mean = g.reduce((t, x) => t + x.pts, 0) / g.length;
    // Few games say little about spread, so start from a typical 45% of the average.
    const sd = Math.sqrt((g.reduce((t, x) => t + (x.pts - mean) ** 2, 0) + 4 * (0.45 * mean) ** 2) / (g.length + 4));
    raw.set(id, { w, wp, f: { proj: 0, ppg: now.a, games: now.n, lastPpg: last.a, lastGames: last.n, implied: 0, sd, plays: 1, log: g } });
  }
  // Small samples lean on the market: the 10th-priced receiver is expected to score like a 10th-best receiver.
  const left = recent[0]?.games.some((g) => g.type === 'REG' && g.hs === null) ?? false;
  const week = Math.max(0, ...(recent[0]?.cols.week ?? []).filter((_, i) => !recent[0].cols.post[i]));
  const out = new Map<string, Form>();
  const byPos = new Map<string, { id: string; p: Player }[]>();
  for (const [id, p] of Object.entries(pool)) { const a = byPos.get(p.p) ?? []; a.push({ id, p }); byPos.set(p.p, a); }
  for (const group of byPos.values()) {
    const avgs = group.map(({ p }) => raw.get(p.g ?? '')).filter((x) => x && x.f.games >= 4).map((x) => x!.wp / x!.w).sort((a, b) => b - a);
    const market = group.filter(({ p }) => p.v1).sort((a, b) => b.p.v1! - a.p.v1!);
    const rank = new Map(market.map((m, i) => [m.id, i]));
    const floor = (avgs[Math.floor(avgs.length * 0.75)] ?? 0) * 0.6;
    const ranked = group.some(({ p }) => p.r !== undefined);
    for (const { id, p } of group) {
      const r = raw.get(p.g ?? '');
      const mr = rank.get(id);
      const prior = mr === undefined ? floor : (avgs[mr] ?? floor) * 0.85;
      if (!r && mr === undefined) { out.set(id, NO_FORM); continue; }
      const form = { ...(r?.f ?? { ...NO_FORM, sd: prior * 0.5 }), implied: prior };
      const k = PROJECTION[p.p];
      if (!k) { out.set(id, { ...form, proj: Math.max(0, ((r?.wp ?? 0) + PRIOR_GAMES * prior) / ((r?.w ?? 0) + PRIOR_GAMES)) }); continue; }
      // Once the season is over, its games count as last season's.
      let w = 0; let wp = 0; let i = 0; let j = 0;
      for (const g of r?.f.log ?? []) {
        const x = !g.season && left ? k.decay ** i++ : k.last * DECAY ** j++;
        w += x; wp += x * (k.pts * g.pts + (1 - k.pts) * g.exp);
      }
      const dynasty = mr === undefined ? floor : avgs[mr] ?? floor;
      const experts = p.r === undefined ? undefined : avgs[p.r] ?? floor;
      const outside = !ranked ? dynasty * 0.85 : experts === undefined ? k.scale[2] * dynasty : k.experts * k.scale[0] * experts + (1 - k.experts) * k.scale[1] * dynasty;
      const proj = Math.max(0, (wp + k.prior * outside) / (w + k.prior));
      let plays = 1;
      if (left && ranked) {
        const played = new Set((r?.f.log ?? []).filter((g) => !g.season).map((g) => g.week));
        const missed = (n: number) => { let m = 0; for (let x = Math.max(1, week - n + 1); x <= week; x++) if (!played.has(x)) m++; return m; };
        const q = PLAYS[p.p]; const un = experts === undefined ? 1 : 0;
        const z = q[0] + q[1] * un + (un ? 0 : q[2] * Math.log(clamp(experts! / Math.max(1, proj), 0.2, 2))) + q[3] * missed(3) + q[4] * missed(1) + q[5] * Math.min(1, week / 13) + q[6] * un * missed(3);
        plays = 1 / (1 + Math.exp(-z));
      }
      out.set(id, { ...form, proj, plays });
    }
  }
  return out;
}

function aboveReplacement(f: Map<string, Form>, pool: Record<string, Player>, slots: string[], teams: number) {
  const cands: Candidate[] = Object.entries(pool).map(([id, p]) => ({ id, pos: eligible(p), pts: f.get(id)?.proj ?? 0 }));
  const started = new Set(bestLineup(cands, slots, teams).map((x) => x.id));
  const replacement: Record<string, number> = {};
  const usable = new Set(starters(slots).flatMap((s) => SLOTS[s]));
  for (const pos of usable) {
    const next = cands.filter((c) => c.pos.includes(pos) && !started.has(c.id)).sort((a, b) => b.pts - a.pts).slice(0, 3);
    replacement[pos] = next.length ? next.reduce((t, c) => t + c.pts, 0) / next.length : 0;
  }
  const vorp = new Map<string, number>();
  for (const c of cands) {
    const base = Math.min(...c.pos.map((p) => replacement[p] ?? Infinity));
    vorp.set(c.id, base === Infinity ? 0 : Math.max(0, c.pts - base));
  }
  const top = [...vorp.values()].sort((a, b) => b - a).slice(0, 24);
  return { vorp, replacement, usable, unit: top.reduce((a, b) => a + b, 0) / top.length || 1 };
}

const baseline = (sf: boolean) => ({ scoring: preset(1), slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', ...(sf ? ['SUPER_FLEX'] : [])], teams: 12 });

/**
 * One long-term price per player: what they go for in completed trades, or the DynastyProcess price without enough of them.
 * Superflex mixes in 30% Dynasty Dealer, whose dynasty prices cover no other format.
 */
export function marketPrice(p: Player, sf: boolean): number {
  const v = p.m?.[sf ? 1 : 0] || (sf ? p.v2 : p.v1);
  if (sf && p.dd) return v ? v ** 0.7 * (p.dd + (p.m ? 200 : 0)) ** 0.3 : p.dd * 0.8;
  return v ?? 0;
}

export function leagueValues(l: League, recent: SeasonStats[], horizon: number, pickPrices: Record<string, [number, number]>, pool = allPlayers.value): LeagueValues {
  const sf = isSuperflex(l);
  const teams = Math.max(2, l.teams);
  const base = baseline(sf);
  const f = forms(l.scoring, recent, pool);
  const here = aboveReplacement(f, pool, l.slots, teams);
  const f0 = forms(base.scoring, recent, pool);
  const there = aboveReplacement(f0, pool, base.slots, base.teams);
  const C = 0.35; // keeps small differences from swinging prices
  const stand = (id: string) => (here.vorp.get(id)! / here.unit + C) / (there.vorp.get(id)! / there.unit + C);

  // Prospects have no games to compare yet, so half the correction comes from their position.
  const posAdj: Record<string, number> = {};
  for (const pos of ['QB', 'RB', 'WR', 'TE']) {
    let w = 0; let t = 0;
    for (const [id, p] of Object.entries(pool)) if (p.p === pos) { const k = marketPrice(p, sf); w += k; t += k * stand(id); }
    posAdj[pos] = w ? t / w : 1;
  }
  // Projections miss, so a player near replacement level is worth holding for the chance they beat it. The width was
  // picked on real rest-of-season results from 2021-23, and completed redraft trades agree.
  const points = (id: string) => f.get(id)?.proj ?? 0;
  const usual = [...f0.values()].map((x) => x.proj).sort((a, b) => b - a).slice(0, 100);
  const mine = Object.keys(pool).map(points).sort((a, b) => b - a).slice(0, 100);
  const miss = 2.5 * (mine.reduce((a, b) => a + b, 0) / (usual.reduce((a, b) => a + b, 0) || 1) || 1);
  const upside = (d: number) => miss * Math.log1p(Math.exp(Math.min(50, d / miss)));
  const over = new Map(Object.entries(pool).map(([id, p]) => { const r = Math.min(...eligible(p).map((x) => here.replacement[x] ?? Infinity)); return [id, r === Infinity ? 0 : upside(points(id) - r) * (p.st === 'RES' ? Math.min(0.35, f.get(id)!.plays) : f.get(id)!.plays)]; }));
  const most = Math.max(...over.values(), 1);

  const list: Valued[] = Object.entries(pool).map(([id, p]) => {
    const pos = p.p;
    const form = f.get(id)!;
    const elig = eligible(p);
    const usable = elig.some((x) => here.usable.has(x));
    const rep = here.replacement[pos] || 1;
    let season = usable ? 10000 * (over.get(id)! / most) + 250 * clamp(form.proj / rep, 0, 1) ** 2 : 0;
    // Weekly kicker and defense scoring is mostly noise, and the waiver wire replaces it.
    if (pos === 'K' || pos === 'DEF') season *= 0.25;
    if (!p.t) season *= 0.15;
    const adj = usable ? clamp(0.5 * stand(id) + 0.5 * (posAdj[pos] ?? 1), 0.5, 2) : 0;
    const years = p.b ? (Date.now() - Date.parse(p.b)) / 31557600000 : 27;
    const dynasty = isIdp(pos) ? season * 0.4 * clamp(1.6 - (years - 22) * 0.08, 0.3, 1.5) : pos === 'K' || pos === 'DEF' ? season * 0.3 : marketPrice(p, sf) * adj;
    return { id, player: p, pos, eligible: elig, form, season, dynasty, adj, value: 0, rank: 0, posRank: 0 };
  });
  for (const v of list) v.value = Math.round(horizon * v.dynasty + (1 - horizon) * v.season);
  list.sort((a, b) => b.value - a.value || b.form.proj - a.form.proj);
  const counts: Record<string, number> = {};
  list.forEach((v, i) => { v.rank = i + 1; v.posRank = counts[v.pos] = (counts[v.pos] ?? 0) + 1; });

  const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];
  const pick = (p: Pick) => {
    const col = sf ? 1 : 0;
    const known = Object.keys(pickPrices).map((k) => Number(k.slice(0, 4)));
    const lastYear = Math.max(...known);
    const year = Math.min(p.season, lastYear);
    const name = ORD[Math.min(p.round, 5)];
    const price = pickPrices[`${year} ${p.tier} ${name}`] ?? pickPrices[`${year} ${name}`] ?? pickPrices[`${lastYear} ${name}`] ?? [0, 0];
    // Picks do nothing for this season, but a contender can still flip them.
    return Math.round(price[col] * 0.9 ** Math.max(0, p.season - lastYear) * (horizon + (1 - horizon) * 0.35));
  };
  return { list, byId: new Map(list.map((v) => [v.id, v])), pick, replacement: here.replacement, superflex: sf, horizon, star: 1.5 - 0.2 * Math.min(1, horizon / 0.85) };
}
