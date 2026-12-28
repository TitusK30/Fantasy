/** Draft order, pick suggestions, and computer opponents. The draft room and mock drafts share all of it. */
import type { Prospect } from './data';
import type { League } from './league';
import { bestLineup, SLOTS, starters, total, type Candidate } from './lineup';
import type { LeagueValues } from './values';

export interface Entry { id: string; name: string; pos: string; eligible: string[]; value: number; pts: number; team?: string; note?: string; prospect?: boolean }
/** reversal is the round where a snake turns around twice, as in third-round reversal. 0 means never. */
export interface Order { teams: number; rounds: number; type: 'snake' | 'linear'; reversal: number }

/** Which draft spot, from 0, makes pick number `i`, from 0. */
export function slotAt(i: number, o: Order): number {
  const round = Math.floor(i / o.teams); const k = i % o.teams;
  if (o.type === 'linear') return k;
  const turns = round + (o.reversal > 1 && round + 1 >= o.reversal ? 1 : 0);
  return turns % 2 ? o.teams - 1 - k : k;
}
export const pickLabel = (i: number, teams: number) => `${Math.floor(i / teams) + 1}.${String((i % teams) + 1).padStart(2, '0')}`;
export const maxPicks = (o: Order) => o.teams * o.rounds;

/** Which kind of draft this is changes what matters: lineup holes in redraft, long-term value in a rookie draft. */
export type Kind = 'redraft' | 'startup' | 'rookie';
const NEED: Record<Kind, number> = { redraft: 0.6, startup: 0.3, rookie: 0.12 };

export interface Ctx { slots: string[]; kind: Kind; round: number; rounds: number; need?: Record<string, number> }
const cand = (e: Entry): Candidate => ({ id: e.id, pos: e.eligible, pts: e.pts });
const spots = (slots: string[], pos: string) => starters(slots).filter((s) => SLOTS[s].includes(pos)).length;
const fixed = (slots: string[], pos: string) => slots.filter((s) => s === pos).length;

/** Starting spots nobody on the roster can fill. */
export function openSpots(roster: Entry[], slots: string[]): string[] {
  const left = [...starters(slots)];
  for (const f of bestLineup(roster.map((e) => ({ ...cand(e), pts: Math.max(e.pts, 0.01) })), slots)) left.splice(left.indexOf(f.slot), 1);
  return left;
}

/** How well a player fits a roster: 1 is a full-value starter, lower is a backup. */
function fit(e: Entry, roster: Entry[], base: number, ctx: Ctx): number {
  if (!spots(ctx.slots, e.pos)) return 0;
  const gain = e.pts > 0 ? (total(bestLineup([...roster, e].map(cand), ctx.slots)) - base) / e.pts : 0;
  let k = 1 - NEED[ctx.kind] * (1 - Math.min(1, gain));
  const have = roster.filter((r) => r.pos === e.pos).length;
  if (e.pos === 'K' || e.pos === 'DEF') {
    if (have >= fixed(ctx.slots, e.pos)) return 0;
    // Kickers and defenses can wait: weekly scoring is mostly noise.
    if (ctx.kind !== 'rookie' && ctx.round < ctx.rounds - 2) return 0.02;
  } else if (ctx.kind === 'redraft' && (e.pos === 'QB' || e.pos === 'TE') && have > spots(ctx.slots, e.pos) - (e.pos === 'TE' ? starters(ctx.slots).filter((s) => s !== 'TE' && SLOTS[s].includes('TE')).length : 0)) k *= 0.35;
  return k * (1 + 0.12 * Math.max(-1, Math.min(2, ctx.need?.[e.pos] ?? 0)));
}
/** With only enough picks left to fill the lineup, everything else has to wait. */
function mustFill(roster: Entry[], ctx: Ctx, picksLeft: number): Set<string> | null {
  if (ctx.kind === 'rookie') return null;
  const open = openSpots(roster, ctx.slots);
  return open.length && open.length >= picksLeft ? new Set(open.flatMap((s) => SLOTS[s])) : null;
}

export interface Suggestion { entry: Entry; score: number; reasons: string[]; gone: boolean }
/**
 * Best picks for one roster. `gap` is how many picks other teams make before this one picks again.
 * A player scores for value, for filling a hole, and for how far their position drops off by then.
 */
export function suggest(pool: Entry[], roster: Entry[], ctx: Ctx, gap: number, picksLeft: number, n = 5): Suggestion[] {
  const base = total(bestLineup(roster.map(cand), ctx.slots));
  const force = mustFill(roster, ctx, picksLeft);
  const byValue = [...pool].sort((a, b) => b.value - a.value);
  const usable = byValue.filter((e) => spots(ctx.slots, e.pos) && (!force || e.eligible.some((p) => force.has(p))));
  const open = new Set(openSpots(roster, ctx.slots).flatMap((s) => SLOTS[s]));
  const later = byValue.slice(gap + 1);
  const nextAt = (pos: string) => later.find((e) => e.pos === pos)?.value ?? 0;
  const out = (usable.length ? usable : byValue).slice(0, 80).map((e): Suggestion => {
    const rank = byValue.indexOf(e); const gone = picksLeft > 1 && rank <= gap;
    const drop = picksLeft > 1 ? Math.max(0, e.value - nextAt(e.pos)) : 0;
    const k = fit(e, roster, base, ctx);
    const reasons: string[] = [];
    if (rank === 0) reasons.push('Highest value left');
    if (ctx.kind !== 'rookie' && open.has(e.pos)) reasons.push(`Fills an open starting spot`);
    if ((ctx.need?.[e.pos] ?? 0) > 0.4) reasons.push(`Helps your thin ${e.pos} group`);
    if (gone && drop > e.value * 0.25) reasons.push(`${e.pos} value drops ${Math.round((drop / e.value) * 100)}% by your next pick`);
    else if (picksLeft > 1 && !gone) reasons.push('Could still be there next time');
    return { entry: e, score: k * (e.value + 0.5 * drop) + e.pts * 0.01, reasons, gone };
  });
  return out.sort((a, b) => b.score - a.score).slice(0, n);
}

/** Small repeatable random numbers, so a saved mock draft replays the same way. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A computer manager: mostly value and need, with enough randomness that drafts differ. */
export function cpuPick(pool: Entry[], roster: Entry[], ctx: Ctx, picksLeft: number, random: () => number): Entry {
  const base = total(bestLineup(roster.map(cand), ctx.slots)); const force = mustFill(roster, ctx, picksLeft);
  let best = pool[0]; let top = -Infinity;
  for (const e of [...pool].sort((a, b) => b.value - a.value).filter((x) => !force || x.eligible.some((p) => force.has(p))).slice(0, 30)) {
    const noise = Math.exp(0.16 * (random() + random() + random() - 1.5) * 2);
    const s = (fit(e, roster, base, ctx) * e.value + e.pts * 0.01) * noise;
    if (s > top) { top = s; best = e; }
  }
  return best;
}

/** Suggested price in an auction: the money left, split by value above the last player who will be bought. */
export function auctionPrices(pool: Entry[], money: number, buys: number): Map<string, number> {
  const list = [...pool].sort((a, b) => b.value - a.value).slice(0, Math.max(1, buys)); const last = list.at(-1)?.value ?? 0;
  const sum = list.reduce((t, e) => t + e.value - last, 0) || 1; const spare = Math.max(0, money - list.length);
  return new Map(list.map((e) => [e.id, Math.max(1, Math.round(1 + (spare * (e.value - last)) / sum))]));
}

/* ---------- who can be drafted ---------- */
export function playerPool(v: LeagueValues, taken: Set<string>): Entry[] {
  return v.list.filter((x) => !taken.has(x.id) && x.eligible.some((p) => v.replacement[p] !== undefined) && (x.value > 0 || x.form.proj > 0) && (x.player.t || x.value > 300))
    .map((x) => ({ id: x.id, name: x.player.n, pos: x.pos, eligible: x.eligible, value: x.value, pts: x.player.st === 'RES' ? 0 : x.form.proj, team: x.player.t || 'Free agent' }));
}
/** In a one-quarterback league, quarterbacks go much later than NFL teams take them. */
export const rookieWeight = (l: League, v: LeagueValues): Record<string, number> => ({ QB: v.superflex ? 0.75 : 0.35, RB: 1.25, WR: 1, TE: (l.scoring.bonus_rec_te ?? 0) > 0 ? 0.85 : 0.7 });
/** Market prices for a rookie class once there are any. Before that, college prospects priced like the pick they'd go at. */
export function rookiePool(l: League, v: LeagueValues, year: number, prospects: Prospect[], pickPrice: (n: number) => number): Entry[] {
  const market = v.list.filter((x) => x.player.y === year && x.dynasty > 0);
  if (market.length >= 20) return market.map((x) => ({ id: x.id, name: x.player.n, pos: x.pos, eligible: x.eligible, value: Math.round(x.dynasty), pts: x.form.proj, team: x.player.t, note: x.player.d ? `picked ${x.player.d} overall` : undefined })).sort((a, b) => b.value - a.value);
  const w = rookieWeight(l, v);
  return [...prospects].sort((a, b) => w[b.p] / Math.sqrt(b.pick) - w[a.p] / Math.sqrt(a.pick))
    .map((p, i) => ({ id: p.id, name: p.n, pos: p.p, eligible: [p.p], value: Math.round(pickPrice(i)), pts: 0, team: p.school, prospect: true }));
}
/** What the nth rookie pick, from 0, sells for in this market. */
export function pickPricer(prices: Record<string, [number, number]>, superflex: boolean): (n: number) => number {
  const exact = Object.entries(prices).map(([k, x]) => [/^(\d{4}) Pick (\d+)\.(\d+)$/.exec(k), x[superflex ? 1 : 0]] as const).filter((x) => x[0]);
  const year = Math.max(...exact.map((x) => Number(x[0]![1])));
  const list = exact.filter((x) => Number(x[0]![1]) === year).map((x) => x[1]).sort((a, b) => b - a);
  const base = list.length ? list : [5000, 3000, 2000, 1200, 800];
  return (n) => (n < base.length ? base[n] : base.at(-1)! * 0.96 ** (n - base.length + 1));
}

export interface Grade { slot: number; value: number; points: number; rank: number }
export function gradeDraft(rosters: Entry[][], slots: string[], kind: Kind): Grade[] {
  const g = rosters.map((r, slot) => ({ slot, value: r.reduce((t, e) => t + e.value, 0), points: total(bestLineup(r.map(cand), slots)), rank: 0 }));
  const z = (k: 'value' | 'points') => { const m = g.reduce((t, x) => t + x[k], 0) / g.length; const sd = Math.sqrt(g.reduce((t, x) => t + (x[k] - m) ** 2, 0) / g.length) || 1; return g.map((x) => (x[k] - m) / sd); };
  const zv = z('value'); const zp = z('points'); const w = kind === 'redraft' ? 0.8 : kind === 'startup' ? 0.4 : 0;
  const score = g.map((_, i) => (1 - w) * zv[i] + w * zp[i]);
  g.forEach((x, i) => { x.rank = 1 + score.filter((s) => s > score[i] + 1e-9).length; });
  return g;
}
