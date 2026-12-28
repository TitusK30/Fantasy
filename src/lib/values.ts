/**
 * What every player is worth in one particular league.
 *
 * 1. Score two seasons of real games under the league's rules -> projected points per game.
 * 2. Seat the best players in every starting slot in the league -> replacement level by position.
 *    Points above replacement is the win-now value.
 * 3. Take the dynasty market price (1QB or superflex) and correct it by how much more, or less,
 *    the player stands out here than in the 12-team PPR league those prices assume.
 * 4. Blend the two by horizon: 0 is this season only, 1 is long-term only.
 */
import { players as allPlayers, type Player, type SeasonStats } from './data';
import { isSuperflex, type League, type Pick } from './league';
import { bestLineup, SLOTS, starters, type Candidate } from './lineup';
import { compile, expectedRow, isIdp, preset, type Scoring } from './scoring';

/** One regular-season game: points scored, and points an average player gets from the same chances. season 0 is this one. */
export interface GameLine { season: number; week: number; pts: number; exp: number }
/** implied is what players at this market price tend to score; sd is the week-to-week spread. */
export interface Form { proj: number; ppg: number; games: number; lastPpg: number; lastGames: number; implied: number; sd: number; log: GameLine[] }
export interface Valued { id: string; player: Player; pos: string; eligible: string[]; form: Form; value: number; dynasty: number; season: number; adj: number; rank: number; posRank: number }
export interface LeagueValues { list: Valued[]; byId: Map<string, Valued>; pick: (p: Pick) => number; replacement: Record<string, number>; superflex: boolean; horizon: number }

export const defaultHorizon = (l: League) => (l.type === 'dynasty' ? 0.85 : l.type === 'keeper' ? 0.5 : 0);
export const eligible = (p: Player) => p.fp ?? [p.p];
const NO_FORM: Form = { proj: 0, ppg: 0, games: 0, lastPpg: 0, lastGames: 0, implied: 0, sd: 0, log: [] };
const DECAY = 0.93; // each game back counts 7% less
const LAST_SEASON = 0.35;
const PRIOR_GAMES = 3;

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
    raw.set(id, { w, wp, f: { proj: 0, ppg: now.a, games: now.n, lastPpg: last.a, lastGames: last.n, implied: 0, sd, log: g } });
  }
  // Small samples lean on the market: the 10th-priced receiver is expected to score like a 10th-best receiver.
  const out = new Map<string, Form>();
  const byPos = new Map<string, { id: string; p: Player }[]>();
  for (const [id, p] of Object.entries(pool)) { const a = byPos.get(p.p) ?? []; a.push({ id, p }); byPos.set(p.p, a); }
  for (const group of byPos.values()) {
    const avgs = group.map(({ p }) => raw.get(p.g ?? '')).filter((x) => x && x.f.games >= 4).map((x) => x!.wp / x!.w).sort((a, b) => b - a);
    const market = group.filter(({ p }) => p.v1).sort((a, b) => b.p.v1! - a.p.v1!);
    const rank = new Map(market.map((m, i) => [m.id, i]));
    const floor = (avgs[Math.floor(avgs.length * 0.75)] ?? 0) * 0.6;
    for (const { id, p } of group) {
      const r = raw.get(p.g ?? '');
      const mr = rank.get(id);
      const prior = mr === undefined ? floor : (avgs[mr] ?? floor) * 0.85;
      if (!r && mr === undefined) { out.set(id, NO_FORM); continue; }
      out.set(id, { ...(r?.f ?? { ...NO_FORM, sd: prior * 0.5 }), implied: prior, proj: Math.max(0, ((r?.wp ?? 0) + PRIOR_GAMES * prior) / ((r?.w ?? 0) + PRIOR_GAMES)) });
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

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const baseline = (sf: boolean) => ({ scoring: preset(1), slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', ...(sf ? ['SUPER_FLEX'] : [])], teams: 12 });

/** One long-term price per player: DynastyProcess, averaged with Dynasty Dealer in superflex, the only format its dynasty prices cover. */
export function marketPrice(p: Player, sf: boolean): number {
  const v = sf ? p.v2 : p.v1;
  if (sf && p.dd) return v ? (v + p.dd) / 2 : p.dd * 0.8;
  return v ?? 0;
}

export function leagueValues(l: League, recent: SeasonStats[], horizon: number, pickPrices: Record<string, [number, number]>, pool = allPlayers.value): LeagueValues {
  const sf = isSuperflex(l);
  const teams = Math.max(2, l.teams);
  const base = baseline(sf);
  const f = forms(l.scoring, recent, pool);
  const here = aboveReplacement(f, pool, l.slots, teams);
  const there = aboveReplacement(forms(base.scoring, recent, pool), pool, base.slots, base.teams);
  const C = 0.35; // keeps small differences from swinging prices
  const stand = (id: string) => (here.vorp.get(id)! / here.unit + C) / (there.vorp.get(id)! / there.unit + C);

  // Prospects have no games to compare yet, so half the correction comes from their position.
  const posAdj: Record<string, number> = {};
  for (const pos of ['QB', 'RB', 'WR', 'TE']) {
    let w = 0; let t = 0;
    for (const [id, p] of Object.entries(pool)) if (p.p === pos) { const k = marketPrice(p, sf); w += k; t += k * stand(id); }
    posAdj[pos] = w ? t / w : 1;
  }
  const maxVorp = Math.max(...here.vorp.values(), 1);

  const list: Valued[] = Object.entries(pool).map(([id, p]) => {
    const pos = p.p;
    const form = f.get(id)!;
    const elig = eligible(p);
    const usable = elig.some((x) => here.usable.has(x));
    const rep = here.replacement[pos] || 1;
    let season = usable ? 10000 * (here.vorp.get(id)! / maxVorp) + 250 * clamp(form.proj / rep, 0, 1) ** 2 : 0;
    // Weekly kicker and defense scoring is mostly noise, and the waiver wire replaces it.
    if (pos === 'K' || pos === 'DEF') season *= 0.25;
    if (p.st === 'RES') season *= 0.35;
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
  return { list, byId: new Map(list.map((v) => [v.id, v])), pick, replacement: here.replacement, superflex: sf, horizon };
}
