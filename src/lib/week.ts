/** One week at a time: projections, live scores, and the best lineup you can still set. */
import type { Game, SeasonStats } from './data';
import type { League, Team } from './league';
import { bestLineup, SLOTS, starters, type Filled } from './lineup';
import type { Matchup } from './sleeper';
import type { LeagueValues, Valued } from './values';
import { compile } from './scoring';

export interface WeekGame { opp: string; home: boolean; kickoff: number; final: boolean; implied: number | null; oppImplied: number | null }
export interface WeekLine { id: string; v: Valued; pts: number; low: number; high: number; game?: WeekGame; oppRank?: number; out: boolean; why: string }

/** nflverse lists kickoffs in Eastern time; the season never crosses into summer time after early November. */
export function kickoff(date: string, time: string): number {
  const guess = Date.parse(`${date}T${time || '13:00'}:00Z`);
  const shown = new Date(guess).toLocaleString('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const [, mo, d, y, h, mi] = /(\d+)\/(\d+)\/(\d+), (\d+):(\d+)/.exec(shown)!;
  return guess + (guess - Date.UTC(+y, +mo - 1, +d, +h % 24, +mi));
}
export function schedule(games: Game[], week: number): Map<string, WeekGame> {
  const out = new Map<string, WeekGame>();
  for (const g of games) {
    if (g.week !== week) continue;
    const half = g.total === null ? null : g.total / 2; const edge = (g.spread ?? 0) / 2;
    const h = half === null ? null : half + edge; const a = half === null ? null : half - edge;
    const shared = { kickoff: kickoff(g.date, g.time), final: g.hs !== null };
    out.set(g.home, { ...shared, opp: g.away, home: true, implied: h, oppImplied: a });
    out.set(g.away, { ...shared, opp: g.home, home: false, implied: a, oppImplied: h });
  }
  return out;
}

export interface Defense { factor: number; rank: number }
/** How many points each defense gives up to a position, against the league average. rank 1 gives up the most. */
export function defenses(season: SeasonStats, l: League): Map<string, Defense> {
  const rule = compile(l.scoring); const c = season.cols;
  const sum = new Map<string, number>(); const weeks = new Map<string, Set<number>>();
  let i = 0; const get = (col: string) => ((c[col] as number[] | undefined)?.[i] ?? 0);
  for (i = 0; i < c.player.length; i++) {
    if (c.post[i]) continue;
    const pos = season.players[c.player[i]].p; const k = `${c.opp[i]}|${pos}`;
    sum.set(k, (sum.get(k) ?? 0) + rule(get, pos));
    let w = weeks.get(c.opp[i]); if (!w) weeks.set(c.opp[i], (w = new Set())); w.add(c.week[i]);
  }
  const out = new Map<string, Defense>();
  const byPos = new Map<string, [string, number, number][]>();
  for (const [k, t] of sum) { const [opp, pos] = k.split('|'); const n = weeks.get(opp)!.size; const a = byPos.get(pos) ?? []; a.push([opp, t / n, n]); byPos.set(pos, a); }
  for (const [pos, rows] of byPos) {
    const avg = rows.reduce((t, r) => t + r[1], 0) / rows.length || 1;
    rows.sort((a, b) => b[1] - a[1]).forEach(([opp, x, n], r) => out.set(`${opp}|${pos}`, { rank: r + 1, factor: Math.min(1.2, Math.max(0.8, 1 + (x / avg - 1) * (n / (n + 10)))) }));
  }
  return out;
}

const OUT = /^(Out|IR|PUP|Sus|DNR|COV|NFI|NA)/i;
export const playChance = (v: Valued) => (v.player.st === 'RES' || v.player.st === 'SUS' || OUT.test(v.player.inj ?? '') ? 0 : /^Doubtful/i.test(v.player.inj ?? '') ? 0.1 : /^Questionable/i.test(v.player.inj ?? '') ? 0.85 : 1);

/** How a game bends a player's usual points: the defense, and how much their team is expected to score. */
export function bend(x: Valued, game: WeekGame, def: Map<string, Defense>): number {
  // A team expected to score 27 lifts its players a little; a defense wants its opponent held down.
  const total = x.pos === 'DEF' ? (game.oppImplied ? 45 - game.oppImplied : null) : game.implied;
  return (def.get(`${game.opp}|${x.pos}`)?.factor ?? 1) * (total ? Math.min(1.15, Math.max(0.85, (total / 22.5) ** 0.4)) : 1);
}

export type Projector = (id: string) => WeekLine | undefined;
/** Our own estimate: recent form, bent by the matchup, the betting line and the injury report. */
export function projector(v: LeagueValues, games: Map<string, WeekGame>, def: Map<string, Defense>): Projector {
  const memo = new Map<string, WeekLine | undefined>();
  return (id) => {
    if (memo.has(id)) return memo.get(id);
    const x = v.byId.get(id);
    let line: WeekLine | undefined;
    if (x) {
      const game = games.get(x.player.t ?? ''); const chance = playChance(x);
      const d = game && def.get(`${game.opp}|${x.pos}`);
      const played = !game || game.final ? 1 : chance;
      const pts = game && chance ? x.form.proj * bend(x, game, def) * played : 0;
      line = { id, v: x, pts, low: Math.max(0, pts - 0.84 * x.form.sd), high: pts ? pts + 0.84 * x.form.sd : 0, game, oppRank: d?.rank, out: !game || chance < 0.5, why: !x.player.t ? 'No team' : !game ? 'Bye' : chance < 1 ? x.player.inj ?? 'Out' : '' };
    }
    memo.set(id, line);
    return line;
  };
}

/** How much of a game is still to come, 1 before kickoff and 0 once final. */
export const remaining = (g: WeekGame | undefined, now = Date.now()) => (!g || g.final ? 0 : Math.min(1, Math.max(0.02, 1 - (now - g.kickoff) / 11.4e6)));
export const locked = (g: WeekGame | undefined, now = Date.now()) => !!g && (g.final || g.kickoff <= now);

export interface Live { score: number; projected: number; variance: number; left: number }
/** Points so far plus what the starters who are still playing should add. */
export function live(m: Matchup, p: Projector, now = Date.now()): Live {
  let projected = m.points ?? 0; let variance = 0; let left = 0;
  for (const id of m.starters ?? []) {
    const x = p(id); if (!x?.game) continue;
    const share = remaining(x.game, now);
    if (!share || !x.pts) continue;
    projected += x.pts * share; variance += x.v.form.sd ** 2 * share; left++;
  }
  return { score: m.points ?? 0, projected, variance, left };
}
/** Chance a beats b, treating what is left as a bell curve. */
export function winChance(a: Live, b: Live): number {
  const sd = Math.sqrt(a.variance + b.variance); const gap = a.projected - b.projected;
  return sd < 0.01 ? (gap > 0 ? 1 : gap < 0 ? 0 : 0.5) : phi(gap / sd);
}
export function phi(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const p = 0.3989423 * Math.exp((-z * z) / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

export interface Seat { slot: string; current?: string; best?: string }
export interface Advice { seats: Seat[]; gain: number; current: number; best: number; swaps: { in: string; out?: string; gain: number }[]; problems: { id?: string; slot: string; why: string }[] }
/** Compares the lineup that is set with the best one still possible. Players who have kicked off stay where they are. */
export function advise(l: League, team: Team, set: string[], p: Projector, now = Date.now()): Advice {
  const slots = starters(l.slots);
  const current = slots.map((_, i) => (set[i] && set[i] !== '0' ? set[i] : undefined));
  const isLocked = (id?: string) => !!id && locked(p(id)?.game, now);
  const open = slots.map((_, i) => i).filter((i) => !isLocked(current[i]));
  const usable = team.players.filter((id) => !isLocked(id) && !team.taxi.includes(id) && !team.reserve.includes(id));
  // Tiny bonus for the player already in the lineup, so ties do not cause pointless swaps.
  const pool = usable.map((id) => ({ id, line: p(id) })).filter((x) => !!x.line).map((x) => ({ id: x.id, pos: x.line!.v.eligible, pts: x.line!.pts + (current.includes(x.id) ? 0.05 : 0) }));
  const filled: Filled[] = bestLineup(pool, open.map((i) => slots[i]));
  const seats: Seat[] = slots.map((slot, i) => ({ slot, current: current[i], best: isLocked(current[i]) ? current[i] : undefined }));
  const rest = [...filled];
  // Leave players in the seat they already hold when it is an equal choice.
  const place = (test: (i: number, f: Filled) => boolean) => { for (const i of open) { if (seats[i].best) continue; const k = rest.findIndex((f) => f.slot === slots[i] && test(i, f)); if (k >= 0) seats[i].best = rest.splice(k, 1)[0].id; } };
  place((i, f) => f.id === current[i]); place(() => true);
  const pts = (id?: string) => (id ? p(id)?.pts ?? 0 : 0);
  const nowIn = new Set(current.filter(Boolean)); const bestIn = new Set(seats.map((s) => s.best).filter(Boolean));
  const inn = [...bestIn].filter((id) => !nowIn.has(id)).sort((a, b) => pts(b) - pts(a)); const out = [...nowIn].filter((id) => !bestIn.has(id)).sort((a, b) => pts(a) - pts(b));
  const total = (ids: (string | undefined)[]) => ids.reduce((t, id) => t + pts(id), 0);
  const cur = total(current); const best = total(seats.map((s) => s.best));
  const problems = seats.flatMap((s) => { const x = s.current ? p(s.current) : undefined; if (!s.current) return [{ slot: s.slot, why: 'Empty spot' }]; return x && x.out && !isLocked(s.current) ? [{ id: s.current, slot: s.slot, why: x.why }] : []; });
  return { seats, gain: best - cur, current: cur, best, problems, swaps: inn.map((id, k) => ({ in: id!, out: out[k], gain: pts(id) - pts(out[k]) })) };
}
export const canPlay = (slot: string, v: Valued) => v.eligible.some((x) => SLOTS[slot]?.includes(x));
