/** Waiver targets, buy-low and sell-high calls, and the contend-or-rebuild outlook. */
import curves from './curves.json';
import { lineupOf, type TeamReport } from './analysis';
import type { History } from './data';
import type { League, Team } from './league';
import { bestLineup, total, type Candidate } from './lineup';
import type { LeagueValues, Valued } from './values';
import type { Projector } from './week';

/* ---------- waivers ---------- */
export interface Claim { v: Valued; gain: number; weekGain: number; weekPts: number; score: number; adds: number; drop?: Valued }
export function waivers(l: League, me: Team, report: TeamReport, v: LeagueValues, week: Projector, adds: Map<string, number>): { claims: Claim[]; open: number } {
  const owned = new Set(l.rosters.flatMap((t) => t.players));
  const free = v.list.filter((x) => !owned.has(x.id) && x.player.t && x.player.st !== 'RES' && (x.value > 0 || x.form.proj > 0));
  const base = lineupOf(me.players, v, l.slots); const basePts = total(base);
  const mine: Candidate[] = me.players.map((id) => week(id)).filter((x) => !!x).map((x) => ({ id: x.id, pos: x.v.eligible, pts: x.pts }));
  const weekBase = total(bestLineup(mine, l.slots));
  const using = new Set([...base.map((x) => x.id), ...me.taxi, ...me.reserve]);
  const bench = me.players.filter((id) => !using.has(id)).map((id) => v.byId.get(id)).filter((x) => !!x).sort((a, b) => a.value - b.value);
  const limit = l.slots.filter((s) => s !== 'IR' && s !== 'TAXI').length;
  const open = limit - me.players.filter((id) => !me.taxi.includes(id) && !me.reserve.includes(id)).length;
  const weak = new Map(report.positions.map((p) => [p.pos, Math.max(0, -p.z)]));
  const top = new Set([...free.slice(0, 60), ...[...free].sort((a, b) => b.form.proj - a.form.proj).slice(0, 80), ...[...free].sort((a, b) => (week(b.id)?.pts ?? 0) - (week(a.id)?.pts ?? 0)).slice(0, 60)]);
  const claims = [...top].map((x) => {
    const gain = total(lineupOf([...me.players, x.id], v, l.slots)) - basePts;
    const weekPts = week(x.id)?.pts ?? 0;
    const weekGain = total(bestLineup([...mine, { id: x.id, pos: x.eligible, pts: weekPts }], l.slots)) - weekBase;
    const drop = open > 0 ? undefined : bench.find((b) => b.id !== x.id);
    return { v: x, gain, weekGain, weekPts, adds: adds.get(x.id) ?? 0, drop, score: gain * (x.pos === 'K' || x.pos === 'DEF' ? 120 : 500) + x.value * (1 + 0.3 * (weak.get(x.pos) ?? 0)) };
  });
  return { claims, open };
}

/* ---------- buy low, sell high ---------- */
export interface Signal { v: Valued; kind: 'buy' | 'sell'; strength: number; pts: number; exp: number; games: number; trend?: number; reasons: string[] }
const WINDOW = 6;
/**
 * Points over expected mostly fade, so the gap over the last six games is the signal.
 * Half of a player's longer-run gap is kept, because the best players do beat average ones.
 */
export function luck(v: Valued): { gap: number; pts: number; exp: number; games: number } | null {
  const now = v.form.log.filter((g) => g.season === 0).slice(0, WINDOW);
  if (now.length < 4) return null;
  const older = v.form.log.filter((g) => !now.includes(g)); const avg = (a: typeof now, k: 'pts' | 'exp') => a.reduce((t, g) => t + g[k], 0) / a.length;
  const pts = avg(now, 'pts'); const exp = avg(now, 'exp');
  const usual = older.length > 5 ? 0.5 * (avg(older, 'pts') - avg(older, 'exp')) : 0;
  return { gap: pts - exp - usual, pts, exp, games: now.length };
}
export function priceTrend(id: string, h: History | null, sf: boolean, weeks = 4): number | undefined {
  const p = h?.players[id]?.[sf ? 1 : 0]; if (!p) return undefined;
  const a = p.at(-1); const b = p.at(-1 - weeks);
  return a && b && Math.max(a, b) > 400 ? a / b - 1 : undefined;
}
const CLIFF: Record<string, number> = { RB: 26.5, WR: 29, TE: 30.5, QB: 35 };
export function signals(v: LeagueValues, history: History | null, longTerm: boolean): Signal[] {
  const out: Signal[] = [];
  for (const x of v.list) {
    if (!CLIFF[x.pos] || !x.player.t || x.player.st === 'RES' || x.value < 300) continue;
    const k = luck(x); if (!k) continue;
    const rep = v.replacement[x.pos] ?? 0;
    if (k.exp < rep * 0.75 && k.pts < rep * 0.9) continue;
    const trend = longTerm ? priceTrend(x.id, history, v.superflex) : undefined;
    const age = x.player.b ? (Date.now() - Date.parse(x.player.b)) / 31557600000 : 0;
    const old = longTerm && age >= CLIFF[x.pos];
    const pct = trend === undefined ? 0 : Math.round(Math.abs(trend) * 100);
    const usage = `Usage is worth ${k.exp.toFixed(1)} points a game, but the results are ${k.pts.toFixed(1)}`;
    let buy = -k.gap; let sell = k.gap;
    if (trend !== undefined) { buy -= trend * 6; sell += trend * 6; }
    if (old) { sell += 1; buy -= 1.5; }
    if (k.gap <= -1.5 && buy >= 2.5 && k.exp >= rep * 0.75) out.push({ v: x, kind: 'buy', strength: buy, ...k, trend, reasons: [usage, ...(trend !== undefined && trend < -0.05 ? [`Price is down ${pct}% in a month`] : [])] });
    else if (k.gap >= 1.5 && sell >= 3) out.push({ v: x, kind: 'sell', strength: sell, ...k, trend, reasons: [usage, ...(trend !== undefined && trend > 0.05 ? [`Price is up ${pct}% in a month`] : []), ...(old ? [`At ${Math.floor(age)}, scoring usually drops from here`] : [])] });
  }
  return out.sort((a, b) => b.strength - a.strength);
}

/* ---------- timeline ---------- */
const typical = 0.857; // an average year of a prime career, so prime players hold steady
export function ageFactor(pos: string, age: number, years: number): number {
  const c = (curves as Record<string, Record<string, number>>)[pos]; if (!c) return 1;
  let f = 1; for (let i = 0; i < years; i++) f *= c[Math.min(40, Math.max(21, Math.floor(age + i)))] / typical;
  return Math.min(1.12, f);
}
/** Expected points a game some seasons from now. The market's view of a player counts for more the further out it is. */
export function futurePts(x: Valued, years: number): number {
  if (!years) return x.form.proj;
  const age = x.player.b ? (Date.now() - Date.parse(x.player.b)) / 31557600000 : 26;
  const w = Math.min(0.7, 0.3 * years);
  return ((1 - w) * x.form.proj + w * Math.max(x.form.implied, 0)) * ageFactor(x.pos, age, years);
}
export interface Outlook { ranks: number[]; points: number[]; verdict: string; plan: string; sell: Valued[]; keep: Valued[] }
export function timeline(l: League, v: LeagueValues): Map<number, Outlook> {
  // A pick plays like the rookies and youngsters who cost the same.
  const priced = v.list.filter((x) => (x.pos === 'WR' || x.pos === 'RB') && x.dynasty > 50).map((x) => [x.dynasty, x.form.implied] as const).sort((a, b) => a[0] - b[0]);
  const ptsFor = (price: number) => { const i = priced.findIndex((p) => p[0] >= price); const near = priced.slice(Math.max(0, i - 4), i + 5); return near.length ? near.reduce((t, p) => t + p[1], 0) / near.length : 0; };
  const first = Math.min(...l.rosters.flatMap((t) => t.picks.map((p) => p.season)));
  const years = [0, 1, 2];
  const pts = l.rosters.map((t) => years.map((y) => {
    const c: Candidate[] = t.players.map((id) => v.byId.get(id)).filter((x) => !!x).map((x) => ({ id: x.id, pos: x.eligible, pts: y || x.player.st !== 'RES' ? futurePts(x, y) : 0 }));
    for (const p of t.picks) { const seasonsIn = y - (p.season - first + 1); if (seasonsIn >= 0) c.push({ id: p.id, pos: ['RB', 'WR'], pts: ptsFor(v.pick(p) / (v.horizon + (1 - v.horizon) * 0.35)) * (seasonsIn ? 0.9 : 0.75) }); }
    return total(bestLineup(c, l.slots));
  }));
  const n = l.rosters.length;
  const ranks = pts.map((mine) => years.map((y) => 1 + pts.filter((o) => o[y] > mine[y] + 1e-9).length));
  return new Map(l.rosters.map((t, i) => {
    const pct = ranks[i].map((r) => (r - 1) / Math.max(1, n - 1)); const [now, , later] = pct;
    const [verdict, plan] = now <= 0.34
      ? later <= 0.5 ? ['Contend, with time to spare', 'You’re strong now and in two years. Use picks to fix your weakest starting spot, but keep your young core.'] : ['Go all in now', 'This lineup is at its peak and falls off soon. Trade future picks for starters who help this season.']
      : now >= 0.6
        ? later <= 0.45 ? ['Stay patient', 'Your young players and picks should carry you up the table. Don’t trade them for short-term help.'] : ['Rebuild', 'You’re behind now and later. Move older players while they still have value, and collect picks and youth.']
        : later < now - 0.1 ? ['Build for next year', 'You’re average now and improving. Trade aging starters for players near their prime.'] : ['Pick a direction', 'The middle is the hardest place to win from. Push for a title this year or start selling older players.'];
    const mine = t.players.map((id) => v.byId.get(id)).filter((x) => !!x && x.dynasty > 150).map((x) => x!);
    const age = (x: Valued) => (x.player.b ? (Date.now() - Date.parse(x.player.b)) / 31557600000 : 0);
    return [t.id, { ranks: ranks[i], points: pts[i], verdict, plan, sell: mine.filter((x) => CLIFF[x.pos] && age(x) >= CLIFF[x.pos] - 0.5).sort((a, b) => b.dynasty - a.dynasty).slice(0, 5), keep: mine.filter((x) => CLIFF[x.pos] && age(x) < 25.5).sort((a, b) => b.dynasty - a.dynasty).slice(0, 5) }];
  }));
}
