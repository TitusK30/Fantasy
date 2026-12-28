import type { League, Pick, Team } from './league';
import { bestLineup, SLOTS, starters, total, type Filled } from './lineup';
import type { LeagueValues } from './values';

export interface PosStrength { pos: string; pts: number; z: number; rank: number; depth: number }
export interface TeamReport {
  team: Team; lineup: Filled[]; points: number; value: number; pickValue: number; depth: number; avgAge: number;
  score: number; grade: string; ranks: { points: number; value: number; depth: number; overall: number }; positions: PosStrength[]; outlook: string;
}
export const pickName = (p: Pick, l?: League) => {
  const from = l?.rosters.find((t) => t.id === p.from);
  const ord = ['', '1st', '2nd', '3rd'][p.round] ?? `${p.round}th`;
  return `${p.season} ${p.tier === 'Mid' ? '' : `${p.tier.toLowerCase()} `}${ord}${from ? ` (${from.name})` : ''}`;
};

export function lineupOf(ids: string[], v: LeagueValues, slots: string[]): Filled[] {
  return bestLineup(ids.map((id) => v.byId.get(id)).filter((x) => !!x).map((x) => ({ id: x.id, pos: x.eligible, pts: available(x.player.st) ? x.form.proj : 0 })), slots);
}
// Players on injured reserve or suspended cannot help this week.
const available = (status?: string) => status !== 'RES' && status !== 'SUS';

const GRADES: [number, string][] = [[1.25, 'A+'], [0.85, 'A'], [0.55, 'A-'], [0.3, 'B+'], [0.05, 'B'], [-0.2, 'B-'], [-0.45, 'C+'], [-0.7, 'C'], [-0.95, 'C-'], [-1.3, 'D']];
export const gradeOf = (z: number) => GRADES.find(([min]) => z >= min)?.[1] ?? 'F';

const zs = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length || 1)) || 1;
  return xs.map((x) => (x - m) / sd);
};
const rankOf = (xs: number[]) => xs.map((x) => 1 + xs.filter((y) => y > x + 1e-9).length);

export function analyze(l: League, v: LeagueValues): TeamReport[] {
  const positions = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'].filter((p) => starters(l.slots).some((s) => SLOTS[s].includes(p)));
  const base = l.rosters.map((team) => {
    const vals = team.players.map((id) => v.byId.get(id)).filter((x) => !!x);
    const lineup = lineupOf(team.players, v, l.slots);
    const used = new Set(lineup.map((x) => x.id));
    const bench = vals.filter((x) => !used.has(x.id)).sort((a, b) => b.form.proj - a.form.proj);
    const over = (x: (typeof vals)[number]) => Math.max(0, x.form.proj - 0.7 * (v.replacement[x.pos] ?? x.form.proj));
    const depth = bench.slice(0, 6).reduce((t, x) => t + over(x), 0);
    const byPos = positions.map((pos) => {
      const start = lineup.filter((x) => v.byId.get(x.id)!.pos === pos).reduce((t, x) => t + x.pts, 0);
      const backups = bench.filter((x) => x.pos === pos).slice(0, 2);
      return { pos, pts: start, depth: backups.reduce((t, x) => t + x.form.proj, 0) };
    });
    const skill = vals.filter((x) => x.value > 0 && x.player.b);
    const w = skill.reduce((t, x) => t + x.value, 0) || 1;
    const avgAge = skill.reduce((t, x) => t + (x.value * (Date.now() - Date.parse(x.player.b!))) / 31557600000, 0) / w;
    const pickValue = team.picks.reduce((t, p) => t + v.pick(p), 0);
    return { team, lineup, points: total(lineup), value: vals.reduce((t, x) => t + x.value, 0) + pickValue, pickValue, depth, avgAge, byPos };
  });
  const zp = zs(base.map((b) => b.points)); const zv = zs(base.map((b) => b.value)); const zd = zs(base.map((b) => b.depth)); const za = zs(base.map((b) => b.avgAge));
  const longTerm = v.horizon * 0.5;
  const score = base.map((_, i) => zp[i] * (0.85 - longTerm) + zv[i] * longTerm + zd[i] * 0.15);
  const rp = rankOf(base.map((b) => b.points)); const rv = rankOf(base.map((b) => b.value)); const rd = rankOf(base.map((b) => b.depth)); const ro = rankOf(score);
  // A position's strength is what it adds to the lineup, plus a little for cover behind it.
  const pos = positions.map((_, k) => { const s = base.map((b) => b.byPos[k].pts + 0.2 * b.byPos[k].depth); return { z: zs(s), r: rankOf(s) }; });
  return base.map((b, i) => ({
    team: b.team, lineup: b.lineup, points: b.points, value: b.value, pickValue: b.pickValue, depth: b.depth, avgAge: b.avgAge, score: score[i], grade: gradeOf(score[i]),
    ranks: { points: rp[i], value: rv[i], depth: rd[i], overall: ro[i] },
    positions: b.byPos.map((p, k) => ({ ...p, z: pos[k].z[i], rank: pos[k].r[i] })),
    outlook: l.type === 'redraft' ? (zp[i] > 0.4 ? 'Contender' : zp[i] > -0.5 ? 'In the mix' : 'Needs help')
      : zp[i] > 0.4 ? (za[i] > 0.6 ? 'Contending now, aging' : 'Contender') : zp[i] < -0.4 ? (zv[i] > 0.2 || za[i] < -0.5 ? 'Rebuilding well' : 'Rebuild') : za[i] < 0 ? 'On the rise' : 'Stuck in the middle',
  }));
}

/* ---------- trades ---------- */
export interface Asset { id: string; name: string; value: number; pos: string }

/**
 * Two good players do not equal one great one, because the great one takes a single lineup spot.
 * A p-norm prices that in: at 1.3, two 5,000s come to about 8,500, not 10,000. `star` comes from LeagueValues.
 */
const PACKAGE = 1.3;
export const packageValue = (vals: number[], star = PACKAGE) => vals.reduce((t, x) => t + Math.max(0, x) ** star, 0) ** (1 / star);
/** The single asset that, added to the light side, evens a trade. */
export const evenOut = (a: number[], b: number[], star = PACKAGE) => {
  const gap = Math.abs(packageValue(a, star) ** star - packageValue(b, star) ** star);
  return gap ** (1 / star);
};
export interface Verdict { a: number; b: number; share: number; winner: 'a' | 'b' | null; label: string; needed: number }
/** a and b are what each side RECEIVES. */
export function judge(a: number[], b: number[], star = PACKAGE): Verdict {
  const x = packageValue(a, star); const y = packageValue(b, star);
  const diff = (x - y) / (Math.max(x, y) || 1);
  const size = Math.abs(diff);
  return {
    a: Math.round(x), b: Math.round(y), share: x + y ? x / (x + y) : 0.5, winner: size < 0.05 ? null : diff > 0 ? 'a' : 'b',
    label: size < 0.05 ? 'Fair trade' : size < 0.12 ? 'Slight edge' : size < 0.25 ? 'Clear edge' : 'Lopsided', needed: Math.round(evenOut(a, b, star)),
  };
}

export interface Impact { before: Filled[]; after: Filled[]; delta: number; roster: number; limit: number }
export function impact(team: Team, out: string[], inn: string[], l: League, v: LeagueValues): Impact {
  const gone = new Set(out);
  const next = [...team.players.filter((p) => !gone.has(p)), ...inn];
  const before = lineupOf(team.players, v, l.slots); const after = lineupOf(next, v, l.slots);
  const stashed = new Set([...team.taxi, ...team.reserve]);
  return { before, after, delta: total(after) - total(before), roster: next.filter((p) => !stashed.has(p)).length, limit: l.slots.filter((s) => s !== 'IR' && s !== 'TAXI').length };
}

export interface Idea { partner: Team; give: string[]; get: string[]; mine: number; theirs: number; fairness: number }
/** Fair trades that raise both starting lineups. */
export function tradeIdeas(me: Team, l: League, v: LeagueValues, limit = 12): Idea[] {
  const pool = (t: Team) => t.players.map((id) => v.byId.get(id)).filter((x) => !!x && x.value > 300 && x.pos !== 'K' && x.pos !== 'DEF').slice().sort((a, b) => b!.value - a!.value).slice(0, 14).map((x) => x!);
  const pairs = <T,>(xs: T[]) => xs.flatMap((x, i) => xs.slice(i + 1).map((y) => [x, y]));
  const lineupPts = (ids: string[]) => total(lineupOf(ids, v, l.slots));
  const mine = pool(me); const myBase = lineupPts(me.players);
  const mySets = [...mine.map((x) => [x]), ...pairs(mine)];
  const ideas: Idea[] = [];
  for (const partner of l.rosters) {
    if (partner.id === me.id || !partner.players.length) continue;
    const theirs = pool(partner); const theirBase = lineupPts(partner.players);
    const found: Idea[] = [];
    for (const get of [...theirs.map((x) => [x]), ...pairs(theirs)]) {
      const gv = packageValue(get.map((x) => x.value), v.star);
      for (const give of mySets) {
        if (give.length === 2 && get.length === 2) continue;
        const pv = packageValue(give.map((x) => x.value), v.star);
        const fairness = (gv - pv) / Math.max(gv, pv);
        if (Math.abs(fairness) > 0.07) continue;
        const swap = (roster: string[], out: typeof give, inn: typeof give) => lineupPts([...roster.filter((id) => !out.some((o) => o.id === id)), ...inn.map((x) => x.id)]);
        const mg = swap(me.players, give, get) - myBase;
        if (mg < 0.4) continue;
        const tg = swap(partner.players, get, give) - theirBase;
        if (tg < 0.2) continue;
        found.push({ partner, give: give.map((x) => x.id), get: get.map((x) => x.id), mine: mg, theirs: tg, fairness });
      }
    }
    // A few per partner, and not the same headliner over and over.
    found.sort((a, b) => Math.min(b.mine, b.theirs * 1.5) - Math.min(a.mine, a.theirs * 1.5));
    const seen = new Set<string>();
    for (const f of found) { if (seen.has(f.get[0]) || seen.size >= 3) continue; seen.add(f.get[0]); ideas.push(f); }
  }
  return ideas.sort((a, b) => Math.min(b.mine, b.theirs * 1.5) - Math.min(a.mine, a.theirs * 1.5)).slice(0, limit);
}
