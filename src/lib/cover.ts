/** Who gains when a starter goes down, and what a team can do about it. */
import type { SeasonStats } from './data';
import type { League, Team } from './league';
import { lineupOf } from './analysis';
import { total } from './lineup';
import type { LeagueValues, Valued } from './values';
import { playChance } from './week';

/**
 * Points a teammate scores in games the starter misses: `own` times their usual points plus a share of the starter's,
 * by place in line. Fitted on 1,182 games from 2021 to 2024 in which a regular was out.
 */
const STEP_UP: Record<string, { own: number; share: number[] }> = {
  QB: { own: 1.63, share: [0.59, 0.22] },
  RB: { own: 0.93, share: [0.31, 0.25, 0.24, 0.18] },
  WR: { own: 0.67, share: [0.19, 0.26, 0.23, 0.21] },
  TE: { own: 0.87, share: [0.29, 0.19, 0.12] },
};
const REGULAR = { QB: 12, RB: 8, WR: 8, TE: 8 } as Record<string, number>;

export interface Heir { v: Valued; now: number; then: number; gain: number }
/** Points a game over the team's last six games, with a zero for games missed. */
function usual(x: Valued, weeks: number[]): number {
  if (!weeks.length) return x.form.proj;
  const by = new Map(x.form.log.filter((g) => g.season === 0).map((g) => [g.week, g.pts]));
  return Math.max(0, weeks.reduce((t, w) => t + (by.get(w) ?? 0), 0) / weeks.length);
}

/** Healthy teammates at the same position, most points without the starter first. */
export function heirs(v: LeagueValues, season: SeasonStats | undefined): (starter: Valued) => Heir[] {
  const line = new Map<string, Valued[]>();
  for (const x of v.list) if (x.player.t && STEP_UP[x.pos]) { const k = `${x.player.t}|${x.pos}`; line.set(k, [...(line.get(k) ?? []), x]); }
  const played = new Map<string, number[]>();
  for (const g of season?.games ?? []) if (g.type === 'REG' && g.hs !== null) for (const t of [g.home, g.away]) played.set(t, [...(played.get(t) ?? []), g.week]);
  return (star) => {
    const k = STEP_UP[star.pos]; if (!k || !star.player.t) return [];
    const weeks = [...(played.get(star.player.t) ?? [])].sort((a, b) => b - a);
    // Judge teammates on games the starter played in, so an absence does not count as their usual work.
    const inn = new Set(star.form.log.filter((g) => g.season === 0).map((g) => g.week)); const both = weeks.filter((w) => inn.has(w)).slice(0, 6);
    const mates = (line.get(`${star.player.t}|${star.pos}`) ?? []).filter((x) => x.id !== star.id && playChance(x) > 0.5).map((x) => ({ x, base: usual(x, both.length ? both : weeks.slice(0, 6)) }));
    mates.sort((a, b) => (a.x.player.o ?? 9) - (b.x.player.o ?? 9) || b.base - a.base);
    return mates.slice(0, k.share.length).map(({ x, base }, i) => { const then = k.own * base + k.share[i] * star.form.proj; return { v: x, now: base, then, gain: then - base }; })
      .filter((h) => h.gain >= 1).sort((a, b) => b.then - a.then);
  };
}
export const isRegular = (x: Valued) => x.form.proj >= (REGULAR[x.pos] ?? Infinity);

/** hurt is the injury status, if any; loss is what the best lineup drops by without them. owner is who has their backup. */
export interface Risk { v: Valued; loss: number; heir?: Heir; owner?: Team; free: boolean; fill?: Valued; hurt?: string; down: boolean }
/** Every regular in one team's best lineup, the costliest to lose first. */
export function risks(l: League, me: Team, v: LeagueValues, next: (x: Valued) => Heir[]): Risk[] {
  const owner = new Map(l.rosters.flatMap((t) => t.players.map((p) => [p, t] as const)));
  const base = total(lineupOf(me.players, v, l.slots));
  const free = v.list.filter((x) => !owner.has(x.id) && x.player.t && playChance(x) > 0.5).sort((a, b) => b.form.proj - a.form.proj);
  const starters = lineupOf(me.players, v, l.slots).map((x) => v.byId.get(x.id)!);
  const injured = me.players.map((id) => v.byId.get(id)).filter((x): x is Valued => !!x && isRegular(x) && playChance(x) < 0.5 && !starters.includes(x));
  return [...starters, ...injured].filter((x) => STEP_UP[x.pos]).map((x) => {
    const rest = me.players.filter((p) => p !== x.id); const down = playChance(x) < 0.5;
    const heir = next(x)[0]; const t = heir && owner.get(heir.v.id);
    return { v: x, loss: Math.max(0, base - total(lineupOf(rest, v, l.slots))), heir, owner: t, free: !!heir && !t, fill: free.find((f) => f.eligible.some((p) => x.eligible.includes(p))), hurt: x.player.inj, down };
  }).sort((a, b) => Number(b.down) - Number(a.down) || b.loss - a.loss);
}

/** Out for three team games or more: the backup's own numbers already show it. */
const longGone = (x: Valued, season: SeasonStats | undefined) => {
  const last = Math.max(0, ...x.form.log.filter((g) => g.season === 0).map((g) => g.week));
  return (season?.games ?? []).filter((g) => g.type === 'REG' && g.hs !== null && g.week > last && (g.home === x.player.t || g.away === x.player.t)).length >= 3;
};
export interface Stash { heir: Heir; star: Valued; owner?: Team; down: boolean }
/** Backups nobody owns who would matter most if the player ahead of them went down. Ones whose chance is already here come first. */
export function stashes(l: League, v: LeagueValues, next: (x: Valued) => Heir[], season: SeasonStats | undefined): Stash[] {
  const owner = new Map(l.rosters.flatMap((t) => t.players.map((p) => [p, t] as const)));
  const out = new Map<string, Stash>();
  for (const star of v.list) {
    if (!isRegular(star) || !star.player.t || (playChance(star) < 0.5 && longGone(star, season))) continue;
    for (const heir of next(star)) {
      if (owner.has(heir.v.id) || !heir.v.eligible.some((p) => v.replacement[p] !== undefined)) continue;
      const s = { heir, star, owner: owner.get(star.id), down: playChance(star) < 0.5 }; const had = out.get(heir.v.id);
      if (!had || Number(s.down) - Number(had.down) > 0 || (s.down === had.down && heir.then > had.heir.then)) out.set(heir.v.id, s);
    }
  }
  const over = (s: Stash) => s.heir.then - (v.replacement[s.heir.v.pos] ?? 0);
  return [...out.values()].filter((s) => over(s) > -3).sort((a, b) => Number(b.down) - Number(a.down) || over(b) - over(a));
}
