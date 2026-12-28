/** What the fantasy playoffs look like: who each player faces in the weeks this league plays them. */
import type { Game } from './data';
import type { League } from './league';
import { bestLineup, total } from './lineup';
import type { LeagueValues, Valued } from './values';
import { bend, schedule, type Defense, type WeekGame } from './week';

/** The league's own playoff weeks. Sleeper's round types: 0 one week each, 1 a two-week final, 2 two weeks each. */
export function playoffWeeks(l: League): number[] {
  const { start, teams, roundType } = l.playoffs ?? { start: 15, teams: 6, roundType: 0 };
  const rounds = Math.ceil(Math.log2(Math.max(2, teams)));
  const n = roundType === 2 ? rounds * 2 : rounds + (roundType === 1 ? 1 : 0);
  return Array.from({ length: n }, (_, i) => start + i).filter((w) => w <= 18);
}

export interface Matchup { week: number; game?: WeekGame; pts: number; factor: number; rank?: number }
/** boost is how much the schedule adds to the player's usual points, 0.05 for 5%. */
export interface Run { v: Valued; weeks: Matchup[]; pts: number; boost: number }

/** Last season's defenses say about half as much about next season's. */
export const carryOver = (def: Map<string, Defense>) => new Map([...def].map(([k, d]) => [k, { ...d, factor: 1 + (d.factor - 1) / 2 }]));

export function runs(v: LeagueValues, games: Game[], weeks: number[], def: Map<string, Defense>): Map<string, Run> {
  const byWeek = weeks.map((w) => schedule(games, w));
  const out = new Map<string, Run>();
  for (const x of v.list) {
    if (!x.player.t || x.form.proj <= 0) continue;
    const ms = weeks.map((week, i): Matchup => {
      const game = byWeek[i].get(x.player.t!);
      if (!game) return { week, pts: 0, factor: 0 };
      const factor = bend(x, game, def);
      return { week, game, factor, pts: x.form.proj * factor, rank: def.get(`${game.opp}|${x.pos}`)?.rank };
    });
    const pts = ms.reduce((t, m) => t + m.pts, 0) / (ms.length || 1);
    out.set(x.id, { v: x, weeks: ms, pts, boost: pts / x.form.proj - 1 });
  }
  return out;
}

const gone = (x: Valued) => x.player.st === 'RES' || x.player.st === 'SUS';
export interface TeamWeek { week: number; pts: number; rank: number }
/** One team's best lineup in each week, and where that ranks in the league. Players on injured reserve sit out. */
export function teamWeeks(l: League, id: number, r: Map<string, Run>, weeks: number[], healthy = false): TeamWeek[] {
  return weeks.map((week, i) => {
    const pts = l.rosters.map((t) => total(bestLineup(t.players.map((p) => r.get(p)).filter((x) => !!x).map((x) => ({ id: x.v.id, pos: x.v.eligible, pts: !healthy && gone(x.v) ? 0 : x.weeks[i].pts })), l.slots)));
    const mine = pts[l.rosters.findIndex((t) => t.id === id)] ?? 0;
    return { week, pts: mine, rank: 1 + pts.filter((p) => p > mine + 1e-9).length };
  });
}
