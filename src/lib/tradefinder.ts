/** Offers built around one player, and three-team trades. */
import { impact, judge, packageValue, type TeamReport } from './analysis';
import type { League, Team } from './league';
import type { LeagueValues } from './values';

const combos = <T,>(xs: T[], max: number): T[][] => {
  const out: T[][] = [];
  const go = (from: number, got: T[]) => { if (got.length) out.push(got); if (got.length < max) for (let i = from; i < xs.length; i++) go(i + 1, [...got, xs[i]]); };
  go(0, []); return out;
};
interface Piece { id: string; value: number; pos: string; pick: boolean }
const pieces = (t: Team, v: LeagueValues, n: number): Piece[] => [
  ...t.players.map((id) => v.byId.get(id)).filter((x) => !!x && x.pos !== 'K' && x.pos !== 'DEF').map((x) => ({ id: x!.id, value: x!.value, pos: x!.pos, pick: false })),
  ...t.picks.map((p) => ({ id: p.id, value: v.pick(p), pos: 'PICK', pick: true })),
].filter((x) => x.value >= 200).sort((a, b) => b.value - a.value).slice(0, n);
const real = (ids: string[]) => ids.filter((x) => !x.startsWith('pick:'));

/** `give` leaves `from`, `get` comes back from `to`. Gains are starting lineup points a game. */
export interface Offer { partner: Team; give: string[]; get: string[]; mine: number; theirs: number; fairness: number; why: string }
const why = (theirs: number, give: Piece[], r?: TeamReport) => {
  const weak = r?.positions.filter((p) => p.z < -0.3).map((p) => p.pos) ?? []; const helps = give.find((g) => weak.includes(g.pos));
  if (helps) return `They’re thin at ${helps.pos}`;
  if (give.some((g) => g.pick) && r && /rebuild/i.test(r.outlook)) return 'They’re rebuilding, and this brings picks';
  return theirs > 0.3 ? 'Their lineup gets better' : give.length === 1 ? 'A simple one-for-one' : 'The values line up';
};

/** Fair packages from `me` that could land one player or pick from `partner`. */
export function offersFor(target: string, me: Team, partner: Team, l: League, v: LeagueValues, reports: TeamReport[], n = 8): Offer[] {
  const price = target.startsWith('pick:') ? v.pick(partner.picks.find((p) => p.id === target)!) : v.byId.get(target)?.value ?? 0;
  if (!price) return [];
  const r = reports.find((x) => x.team.id === partner.id); const rebuilding = !!r && /rebuild/i.test(r.outlook);
  const found = combos(pieces(me, v, 20), 3).map((give) => ({ give, worth: packageValue(give.map((x) => x.value), v.star) }))
    // The other manager has to like it, so offers start at even and can run a little over.
    .filter((x) => x.worth >= price * 0.97 && x.worth <= price * 1.12);
  const need = new Map(r?.positions.map((p) => [p.pos, Math.max(-1, Math.min(1.5, -p.z))]) ?? []);
  const cheap = (x: (typeof found)[number]) => x.give.reduce((t, g) => t + (g.pick ? (rebuilding ? 0.5 : -0.1) : need.get(g.pos) ?? 0) * (g.value / x.worth), 0) - 0.12 * x.give.length - 3 * Math.abs(x.worth / price - 1.03);
  const short = found.sort((a, b) => cheap(b) - cheap(a)).slice(0, 220).map((x): Offer & { score: number } => {
    const give = x.give.map((g) => g.id);
    const mine = impact(me, real(give), real([target]), l, v).delta; const theirs = impact(partner, real([target]), real(give), l, v).delta;
    return { partner, give, get: [target], mine, theirs, fairness: x.worth / price - 1, why: why(theirs, x.give, r), score: cheap(x) + 0.12 * mine + 0.2 * theirs };
  }).sort((a, b) => b.score - a.score);
  // Different ideas, not ten versions of the same one.
  const used = new Map<string, number>(); const out: Offer[] = [];
  for (const o of short) { const head = o.give[0]; if ((used.get(head) ?? 0) >= 2) continue; used.set(head, (used.get(head) ?? 0) + 1); out.push(o); if (out.length === n) break; }
  return out;
}

/** What one of my own players could bring back, from any team. */
export function returnsFor(mine: string, me: Team, l: League, v: LeagueValues, reports: TeamReport[], n = 10): Offer[] {
  const price = v.byId.get(mine)?.value ?? v.pick(me.picks.find((p) => p.id === mine)!) ?? 0; const pos = v.byId.get(mine)?.pos ?? 'PICK';
  if (!price) return [];
  const all = l.rosters.filter((t) => t.id !== me.id && t.players.length).flatMap((partner) => {
    const r = reports.find((x) => x.team.id === partner.id); const need = Math.max(-1, Math.min(1.5, -(r?.positions.find((p) => p.pos === pos)?.z ?? 0)));
    return combos(pieces(partner, v, 14), 2).map((get) => ({ get, worth: packageValue(get.map((x) => x.value), v.star) })).filter((x) => x.worth >= price * 0.9 && x.worth <= price * 1.04).map((x): Offer & { score: number } => {
      const get = x.get.map((g) => g.id); const m = impact(me, real([mine]), real(get), l, v).delta; const t = impact(partner, real(get), real([mine]), l, v).delta;
      return { partner, give: [mine], get, mine: m, theirs: t, fairness: price / x.worth - 1, why: need > 0.3 && pos !== 'PICK' ? `They’re thin at ${pos}` : t > 0.3 ? 'Their lineup gets better' : 'The values line up', score: 0.2 * m + 0.15 * t + 0.6 * need - 0.1 * x.get.length };
    }).sort((a, b) => b.score - a.score).slice(0, 3);
  });
  return all.sort((a, b) => b.score - a.score).slice(0, n);
}

/* ---------- three teams ---------- */
export interface Move { id: string; from: number; to: number }
export interface Side3 { team: number; gets: string[]; gives: string[]; in: number; out: number; delta: number; roster: number; limit: number }
export function threeWay(teams: number[], moves: Move[], l: League, v: LeagueValues, worth: (id: string) => number): Side3[] {
  return teams.map((team) => {
    const gets = moves.filter((m) => m.to === team).map((m) => m.id); const gives = moves.filter((m) => m.from === team).map((m) => m.id);
    const j = judge(gets.map(worth), gives.map(worth), v.star); const t = l.rosters.find((x) => x.id === team);
    const i = t ? impact(t, real(gives), real(gets), l, v) : null;
    return { team, gets, gives, in: j.a, out: j.b, delta: i?.delta ?? 0, roster: i?.roster ?? 0, limit: i?.limit ?? 0 };
  });
}
/** Deals where three teams pass one player around a circle and every starting lineup gets better. */
export function threeWayIdeas(me: Team, l: League, v: LeagueValues, n = 8): { moves: Move[]; gains: [number, number, number]; teams: [Team, Team, Team] }[] {
  const pool = (t: Team) => t.players.map((id) => v.byId.get(id)).filter((x) => !!x && x.value > 500 && x.pos !== 'K' && x.pos !== 'DEF').map((x) => x!).sort((a, b) => b.value - a.value).slice(0, 12);
  const teams = l.rosters.filter((t) => t.players.length); const pools = new Map(teams.map((t) => [t.id, pool(t)]));
  const memo = new Map<string, number>();
  const gain = (t: Team, out: string, inn: string) => { const k = `${t.id}|${out}|${inn}`; let g = memo.get(k); if (g === undefined) memo.set(k, (g = impact(t, [out], [inn], l, v).delta)); return g; };
  const close = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b) <= 0.09;
  const found: { moves: Move[]; gains: [number, number, number]; teams: [Team, Team, Team]; score: number }[] = [];
  for (const b of teams) for (const c of teams) {
    if (b.id === me.id || c.id === me.id || b.id === c.id) continue;
    for (const x of pools.get(b.id)!) for (const z of pools.get(me.id)!) {
      if (!close(x.value, z.value)) continue;
      const g1 = gain(me, z.id, x.id); if (g1 < 0.3) continue;
      for (const y of pools.get(c.id)!) {
        if (!close(y.value, x.value) || !close(z.value, y.value)) continue;
        const g2 = gain(b, x.id, y.id); if (g2 < 0.2) continue;
        const g3 = gain(c, y.id, z.id); if (g3 < 0.2) continue;
        // If two of them could simply trade with each other, the third team is not needed.
        const direct = gain(b, x.id, z.id) >= 0.2;
        found.push({ moves: [{ id: x.id, from: b.id, to: me.id }, { id: y.id, from: c.id, to: b.id }, { id: z.id, from: me.id, to: c.id }], gains: [g1, g2, g3], teams: [me, b, c], score: Math.min(g1, g2 * 1.4, g3 * 1.4) - (direct ? 0.8 : 0) });
      }
    }
  }
  found.sort((a, b) => b.score - a.score);
  const used = new Map<string, number>();
  return found.filter((f) => { const k = f.moves[0].id; const u = used.get(k) ?? 0; used.set(k, u + 1); return u < 2; }).slice(0, n);
}
