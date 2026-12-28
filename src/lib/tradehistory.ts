/** Grades finished trades and works out what each manager likes to pay up for. */
import type { History, SeasonStats } from './data';
import { isSuperflex, type League } from './league';
import { compile } from './scoring';
import type { PastTrade, TradePiece } from './sleeper';
import { marketPrice, type LeagueValues } from './values';
import { packageValue } from './analysis';

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];
/** Market price on a date: the last weekly price before it. */
export function priceOn(p: TradePiece, date: number, h: History, sf: boolean): number {
  const day = new Date(date).toISOString().slice(0, 10);
  let w = h.weeks.findLastIndex((x) => x <= day); if (w < 0) w = 0;
  const k = sf ? 1 : 0;
  if (p.player) return h.players[p.player]?.[k][w] ?? 0;
  if (!p.pick) return 0;
  const o = ORD[Math.min(5, p.pick.round)]; const years = [p.pick.season, p.pick.season - 1, p.pick.season - 2, p.pick.season + 1];
  for (const y of years) for (const name of [`${y} Mid ${o}`, `${y} ${o}`, `${y} Pick ${p.pick.round}.06`]) { const v = h.picks[name]?.[k][w]; if (v) return v; }
  return 0;
}
/** How far something trades above or below its listed price today, applied to old prices too, since only listed ones go back years. */
function realPrice(p: TradePiece, h: History, v: LeagueValues): number {
  const listed = priceOn(p, Date.now(), h, v.superflex); const x = p.player ? v.byId.get(p.player)?.player : undefined;
  const now = x ? marketPrice(x, v.superflex) : p.pick ? v.pick({ id: '', season: p.pick.season, round: p.pick.round, from: p.pick.from, tier: 'Mid' }) : 0;
  return listed > 0 && now > 0 ? Math.min(6, Math.max(0.3, now / listed)) : 1;
}
/** Leaves out trades that were undone within a week, such as a mistake the commissioner reversed. */
export function dropUndone(trades: PastTrade[]): PastTrade[] {
  const things = (t: PastTrade, roster: number) => t.sides.filter((s) => s.roster === roster).flatMap((s) => s.got.map((g) => g.player ?? (g.pick ? `${g.pick.season}:${g.pick.round}:${g.pick.from}` : `$${g.faab}`))).sort().join();
  const gone = new Set<PastTrade>();
  for (const a of trades) for (const b of trades) {
    if (gone.has(a) || gone.has(b) || a.sides.length !== 2 || b.sides.length !== 2 || b.date <= a.date || b.date - a.date > 7 * 864e5) continue;
    const [x, y] = a.sides.map((s) => s.roster);
    if (things(a, x) === things(b, y) && things(a, y) === things(b, x) && b.sides.some((s) => s.roster === x) && b.sides.some((s) => s.roster === y)) { gone.add(a); gone.add(b); }
  }
  return trades.filter((t) => !gone.has(t));
}
export interface SideResult { name: string; user?: string; got: { piece: TradePiece; then: number; now: number; pts: number }[]; then: number; now: number; pts: number; grade: string; share: number }
export interface GradedTrade { t: PastTrade; sides: SideResult[]; by: 'value' | 'points' }
const letter = (d: number) => (d >= 0.35 ? 'A+' : d >= 0.2 ? 'A' : d >= 0.08 ? 'B+' : d > -0.08 ? 'B' : d > -0.2 ? 'C' : d > -0.35 ? 'D' : 'F');

export function gradeTrades(trades: PastTrade[], l: League, v: LeagueValues, h: History, stats: SeasonStats[], gsis: (id: string) => string | undefined): GradedTrade[] {
  const sf = isSuperflex(l); const rule = compile(l.scoring);
  // Points by player and week, only for players who were traded.
  const wanted = new Set(trades.flatMap((t) => t.sides.flatMap((s) => s.got.map((g) => g.player ?? g.pick?.became))).filter(Boolean).map((id) => gsis(id!)));
  const games = new Map<string, { at: number; season: number; pts: number }[]>();
  for (const s of stats) {
    const c = s.cols; let i = 0; const get = (k: string) => ((c[k] as number[] | undefined)?.[i] ?? 0);
    for (i = 0; i < c.player.length; i++) { const p = s.players[c.player[i]]; if (!wanted.has(p.id) || c.post[i]) continue; const a = games.get(p.id) ?? []; a.push({ at: s.season * 100 + c.week[i], season: s.season, pts: rule(get, p.p) }); games.set(p.id, a); }
  }
  const redraft = l.type === 'redraft';
  return trades.map((t) => {
    const from = t.season * 100 + t.week;
    const sides = t.sides.map((s) => {
      const got = s.got.map((piece) => {
        const id = piece.player ?? piece.pick?.became;
        const pick = piece.pick;
        const now = id ? v.byId.get(id)?.dynasty ?? 0 : pick ? v.pick({ id: '', season: pick.season, round: pick.round, from: pick.from, tier: 'Mid' }) : 0;
        // In redraft, a trade only counts for the season it was made in.
        const pts = id ? (games.get(gsis(id) ?? '') ?? []).filter((g) => g.at >= from && (!redraft || g.season === t.season)).reduce((x, g) => x + g.pts, 0) : 0;
        return { piece, then: priceOn(piece, t.date, h, sf) * realPrice(piece, h, v), now, pts };
      });
      const sum = (k: 'then' | 'now' | 'pts') => got.reduce((x, g) => x + g[k], 0);
      return { name: s.name, user: s.user, got, then: packageValue(got.map((g) => g.then), v.star), now: packageValue(got.map((g) => g.now), v.star), pts: sum('pts'), grade: '', share: 0 };
    });
    const by = redraft ? 'points' as const : 'value' as const;
    const score = (s: SideResult) => (by === 'points' ? s.pts : s.now);
    for (const s of sides) {
      const best = Math.max(...sides.filter((o) => o !== s).map(score), 0); const top = Math.max(best, score(s));
      s.share = top ? (score(s) - best) / top : 0; s.grade = letter(s.share);
    }
    return { t, sides, by };
  });
}

export interface Habit { user: string; name: string; trades: number; paid: number; won: number; likes: string[]; sells: string[]; overpays?: string }
/** What each manager tends to do, from prices on the day of each trade. Those are long-term prices, so redraft counts players instead. */
export function habits(graded: GradedTrade[], posOf: (id: string) => string | undefined): Habit[] {
  const by = new Map<string, { name: string; n: number; got: number; gave: number; won: number; net: Map<string, number>; over: Map<string, number[]> }>();
  for (const g of graded) {
    if (g.sides.length !== 2) continue;
    g.sides.forEach((s, i) => {
      const o = g.sides[1 - i]; const key = s.user ?? s.name;
      const h = by.get(key) ?? { name: s.name, n: 0, got: 0, gave: 0, won: 0, net: new Map(), over: new Map() }; by.set(key, h);
      const count = g.by === 'points'; if (!count && (!s.then || !o.then)) return;
      h.n++; h.got += s.then; h.gave += o.then; if (s.share > 0.08) h.won++;
      const kind = (p: TradePiece) => (p.player ? posOf(p.player) ?? '' : p.pick ? 'Picks' : '');
      for (const [side, sign] of [[s, 1], [o, -1]] as const) for (const x of side.got) { const k = kind(x.piece); if (k) h.net.set(k, (h.net.get(k) ?? 0) + sign * (count ? 500 : x.then)); }
      const main = [...s.got].sort((a, b) => b.then - a.then)[0]; const k = main && kind(main.piece);
      if (k && !count) h.over.set(k, [...(h.over.get(k) ?? []), o.then / s.then - 1]);
    });
  }
  return [...by.entries()].filter(([, h]) => h.n).map(([user, h]) => {
    const net = [...h.net.entries()].filter(([, x]) => Math.abs(x) > 800).sort((a, b) => b[1] - a[1]);
    const over = [...h.over.entries()].map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length, a.length] as const).filter(([, x, c]) => x > 0.08 && c > 1).sort((a, b) => b[1] - a[1])[0];
    return { user, name: h.name, trades: h.n, paid: h.got ? h.gave / h.got - 1 : 0, won: h.won, likes: net.filter((x) => x[1] > 0).slice(0, 2).map((x) => x[0]), sells: net.filter((x) => x[1] < 0).slice(-2).reverse().map((x) => x[0]), overpays: over?.[0] };
  }).sort((a, b) => b.paid - a.paid);
}
