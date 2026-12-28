/** Season-by-season careers, and past players whose season looked most like this one. */
import type { Careers } from './data';
import type { Rule, Row } from './scoring';

export interface Season { id: string; name: string; pos: string; season: number; team: string; games: number; age?: number; pts: number; ppg: number; rank: number; get: Row }
export interface CareerBook { list: Season[]; byId: Map<string, Season[]>; missed: Careers['missed']; seasons: number[] }

export function careerBook(c: Careers, rule: Rule): CareerBook {
  const list = c.cols.player.map((p, i): Season => {
    const who = c.players[p]; const get: Row = (col) => (c.cols[col] as number[] | undefined)?.[i] ?? 0;
    const pts = rule(get, who.p); const season = c.cols.season[i]; const games = c.cols.games[i];
    return { id: who.id, name: who.n, pos: who.p, season, team: c.cols.team[i], games, age: who.b ? (Date.UTC(season, 8, 1) - Date.parse(who.b)) / 31557600000 : undefined, pts, ppg: pts / games, rank: 0, get };
  });
  const groups = new Map<string, Season[]>(); const byId = new Map<string, Season[]>();
  for (const s of list) { const k = `${s.pos}|${s.season}`; const g = groups.get(k); if (g) g.push(s); else groups.set(k, [s]); const b = byId.get(s.id); if (b) b.push(s); else byId.set(s.id, [s]); }
  for (const g of groups.values()) g.sort((a, b) => b.pts - a.pts).forEach((s, i) => { s.rank = i + 1; });
  for (const b of byId.values()) b.sort((x, y) => y.season - x.season);
  return { list, byId, missed: c.missed, seasons: [...new Set(c.cols.season)].sort((a, b) => a - b) };
}

/** What makes two seasons alike, per game, with how much each counts. */
const per = (...cols: string[]) => (s: Season) => cols.reduce((t, c) => t + s.get(c), 0) / s.games;
const share = (a: string, b: string) => (s: Season) => s.get(a) / Math.max(1, s.get(b));
const TRAITS: Record<string, [number, (s: Season) => number][]> = {
  QB: [[2, (s) => s.ppg], [1, per('passing_yards')], [1, per('passing_tds')], [1.5, per('rushing_yards')], [0.7, share('passing_interceptions', 'attempts')], [0.7, share('passing_yards', 'attempts')]],
  RB: [[2, (s) => s.ppg], [1.3, per('carries')], [1.3, per('targets')], [0.8, share('rushing_yards', 'carries')], [0.8, share('offense_snaps', 'team_snaps')]],
  WR: [[2, (s) => s.ppg], [1.3, share('targets', 'team_targets')], [1, share('receiving_air_yards', 'targets')], [0.8, share('receiving_yards', 'targets')], [0.8, share('offense_snaps', 'team_snaps')]],
  TE: [[2, (s) => s.ppg], [1.3, share('targets', 'team_targets')], [0.8, share('receiving_yards', 'targets')], [0.8, share('offense_snaps', 'team_snaps')]],
};
const AGE_WEIGHT = 1.6; const LAST_WEIGHT = 1; const MIN_GAMES = 6;

export interface Match { season: Season; distance: number; next?: Season }
export interface Similar { base: Season; matches: Match[]; returned: number; next: number; change: number; better: number }
/** The closest past seasons at this position, and what those players did the year after. */
export function similar(book: CareerBook, id: string, asOf = Infinity, n = 10): Similar | null {
  const mine = book.byId.get(id)?.filter((s) => s.season <= asOf && s.games >= MIN_GAMES);
  const base = mine?.[0]; if (!base || base.age === undefined || !TRAITS[base.pos]) return null;
  const last = Math.min(asOf, book.seasons.at(-1)!);
  const before = (s: Season) => book.byId.get(s.id)!.find((x) => x.season === s.season - 1 && x.games >= 4)?.ppg;
  // The following season has to be finished, or its numbers would shift every week.
  const pool = book.list.filter((s) => s.pos === base.pos && s.season < last - (last === book.seasons.at(-1) ? 1 : 0) && s.games >= MIN_GAMES && s.id !== base.id && s.age !== undefined && Math.abs(s.age - base.age!) <= 2.5);
  if (pool.length < n * 2) return null;
  const traits = TRAITS[base.pos];
  const useful = book.list.filter((s) => s.pos === base.pos && s.games >= MIN_GAMES && s.ppg > 4);
  const spread = traits.map(([, f]) => { const v = useful.map(f); const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1; });
  const mineNow = traits.map(([, f]) => f(base)); const mineLast = before(base);
  const matches = pool.map((s): Match => {
    let d = AGE_WEIGHT * ((s.age! - base.age!) / 2) ** 2;
    traits.forEach(([w, f], i) => { d += w * ((f(s) - mineNow[i]) / spread[i]) ** 2; });
    const l = before(s);
    d += LAST_WEIGHT * (l !== undefined && mineLast !== undefined ? ((l - mineLast) / spread[0]) ** 2 : l === mineLast ? 0 : 1);
    return { season: s, distance: Math.sqrt(d) };
  }).sort((a, b) => a.distance - b.distance);
  // One season per player, so a steady veteran does not fill the list alone.
  const seen = new Set<string>();
  const top = matches.filter((m) => !seen.has(m.season.id) && seen.add(m.season.id)).slice(0, n);
  for (const m of top) m.next = book.byId.get(m.season.id)!.find((x) => x.season === m.season.season + 1);
  const back = top.filter((m) => m.next && m.next.games >= 4);
  const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
  return { base, matches: top, returned: back.length, next: avg(back.map((m) => m.next!.ppg)), change: avg(back.map((m) => m.next!.ppg - m.season.ppg)), better: back.filter((m) => m.next!.ppg > m.season.ppg).length };
}
