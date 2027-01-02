import { describe, expect, it } from 'vitest';
import { heirs, risks, stashes } from '../src/lib/cover';
import type { Player, SeasonStats } from '../src/lib/data';
import { customLeague, type Team } from '../src/lib/league';
import { playoffWeeks, runs } from '../src/lib/playoffs';
import { leagueValues } from '../src/lib/values';
// @ts-expect-error plain JavaScript
import { keepTiers } from '../scripts/history.mjs';
// @ts-expect-error plain JavaScript
import { draftsAway, inOrder, learn, lift, slim } from '../scripts/market.mjs';

describe('trade market', () => {
  const history = { weeks: ['2026-01-01'], players: { a: [[5000], [5000]], b: [[5000], [5000]], c: [[2000], [2000]] }, picks: { '2027 Mid 1st': [[3000], [3000]] } };
  const players = { a: { p: 'WR' }, b: { p: 'WR' }, c: { p: 'WR' } };
  it('raises a player who keeps bringing back more than the listed price', () => {
    const fit = learn(Array.from({ length: 40 }, () => ['2026-12-01', 1, 0, ['a'], ['b', 'c']]), history, players, '2026-12-10');
    expect(fit.used).toBe(40);
    expect(fit.get('asset|a|1')).toBeGreaterThan(0.05); expect(fit.get('asset|b|1')).toBeLessThan(0);
    expect(fit.get('asset|a|0')).toBe(0);
  });
  it('leaves an even market alone', () => expect(Math.abs(learn(Array.from({ length: 40 }, () => ['2026-12-01', 1, 0, ['a'], ['b']]), history, players, '2026-12-10').get('asset|a|1'))).toBeLessThan(0.01));
  it('never prices something that has no listed price', () => { expect(lift(0, 1)).toBe(0); expect(lift(1000, 0)).toBe(1200); });
  it('never prices a later pick above an earlier one', () => { const p = { '2027 Early 1st': [9, 90], '2027 Mid 1st': [8, 40], '2027 Late 1st': [7, 25], '2027 Early 2nd': [6, 31] }; inOrder(p); const x = Object.values(p).map((y) => y[1]); expect([...x].sort((a, b) => b - a)).toEqual(x); expect(p['2027 Mid 1st'][0]).toBe(8); });
  it('counts drafts, not calendar years', () => { expect(draftsAway(2027, '2026-12-31')).toBe(0); expect(draftsAway(2027, '2027-01-01')).toBe(0); expect(draftsAway(2028, '2027-01-01')).toBe(1); expect(draftsAway(2028, '2027-07-01')).toBe(0); });
  it('keeps early, mid and late prices when the source switches to exact slots', () => {
    const slot = (n: number, a: number, b: number) => [`2027 Pick 1.${String(n).padStart(2, '0')}`, [[0, a, b], [0, a, b]]];
    const h = { weeks: ['a', 'b', 'c'], players: {}, picks: { '2027 Early 1st': [[900, 0, 0], [900, 0, 0]], ...Object.fromEntries([slot(1, 600, 1200), slot(2, 300, 600), slot(3, 100, 200)]) } as Record<string, number[][]> };
    keepTiers(h);
    expect(h.picks['2027 Early 1st'][1]).toEqual([900, 900, 1800]); expect(h.picks['2027 Late 1st'][1]).toEqual([0, 100, 200]);
    const once = structuredClone(h); expect(keepTiers(h)).toEqual(once);
  });
  it('keeps what changed hands and nobody’s name', () => {
    const t = { type: 'trade', status: 'complete', created: Date.parse('2026-12-01'), roster_ids: [1, 2], adds: { x: 1, y: 2 }, draft_picks: [{ season: '2027', round: 1, owner_id: 2, roster_id: 1 }], creator: '99' };
    expect(slim(t, [1, 0.5])).toEqual(['2026-12-01', 1, 0.5, ['x'], ['y', '2027:1']]);
    expect(slim({ ...t, status: 'failed' }, [1, 0])).toBeNull();
  });
});

/* A tiny league: RB `s` starts for AAA with `b` behind them. */
const pool: Record<string, Player> = {};
const rows: { id: string; pos: string; team: string; pts: number }[] = [
  { id: 's', pos: 'RB', team: 'AAA', pts: 18 }, { id: 'b', pos: 'RB', team: 'AAA', pts: 3 }, { id: 'z', pos: 'RB', team: 'AAA', pts: 2 },
  { id: 'o', pos: 'RB', team: 'BBB', pts: 12 }, { id: 'p', pos: 'RB', team: 'BBB', pts: 8 }, { id: 'q', pos: 'RB', team: 'CCC', pts: 6 },
];
rows.forEach((r, i) => { pool[r.id] = { n: r.id, p: r.pos, t: r.team, g: `g${r.id}`, st: 'ACT', v1: 5000 - i * 700, o: r.id === 'b' ? 1 : r.id === 'z' ? 2 : 0 }; });
const cols = { player: [] as number[], week: [] as number[], team: [] as string[], opp: [] as string[], post: [] as number[], rushing_yards: [] as number[], x_rush_yd: [] as number[] };
const games = [1, 2, 3, 4, 5, 6, 7].map((week) => ({ week, type: 'REG', date: `2026-10-0${week}`, time: '13:00', home: 'AAA', away: 'BBB', hs: week < 6 ? 20 : null, as: week < 6 ? 10 : null, spread: null, total: null, roof: '', surface: '', temp: null, wind: null }));
for (let w = 1; w < 6; w++) rows.forEach((r, i) => { cols.player.push(i); cols.week.push(w); cols.team.push(r.team); cols.opp.push(r.team === 'AAA' ? 'BBB' : 'AAA'); cols.post.push(0); cols.rushing_yards.push(r.pts * 10); cols.x_rush_yd.push(r.pts * 10); });
const stats: SeasonStats = { season: 2026, players: rows.map((r) => ({ id: `g${r.id}`, n: r.id, p: r.pos })), cols, games };
const team = (id: number, players: string[]): Team => ({ id, name: `T${id}`, players, taxi: [], reserve: [], picks: [], wins: 0, losses: 0, ties: 0, pf: 0 });
const l = customLeague({ type: 'redraft', teams: 2, slots: ['RB', 'BN'], rosters: [team(1, ['s']), team(2, ['o', 'p'])], myTeam: 1, playoffs: { start: 6, teams: 4, roundType: 0 } });
const v = leagueValues(l, [stats], 0, {}, pool);

describe('backup plan', () => {
  const next = heirs(v, stats);
  it('names the next player on the depth chart, and gives them more points', () => { const [h] = next(v.byId.get('s')!); expect(h.v.id).toBe('b'); expect(h.then).toBeGreaterThan(h.now + 2); expect(h.then).toBeLessThan(v.byId.get('s')!.form.proj); });
  it('shows what a team loses, and that the backup is available', () => { const [r] = risks(l, l.rosters[0], v, next); expect(r.v.id).toBe('s'); expect(r.loss).toBeGreaterThan(10); expect(r.free).toBe(true); });
  it('never suggests adding someone who is owned', () => { const ids = stashes(l, v, next, stats).map((s) => s.heir.v.id); expect(ids).toContain('b'); expect(ids).not.toContain('p'); });
  it('passes over a hurt backup', () => { const hurt = leagueValues(l, [stats], 0, {}, { ...pool, b: { ...pool.b, inj: 'Out, Knee' } }); expect(heirs(hurt, stats)(hurt.byId.get('s')!)[0].v.id).toBe('z'); });
});
describe('playoff schedule', () => {
  const at = (start: number, teams: number, roundType: number) => playoffWeeks({ ...l, playoffs: { start, teams, roundType } });
  it('uses the league’s own weeks', () => { expect(at(15, 6, 0)).toEqual([15, 16, 17]); expect(at(16, 4, 0)).toEqual([16, 17]); expect(at(15, 4, 1)).toEqual([15, 16, 17]); expect(at(14, 4, 2)).toEqual([14, 15, 16, 17]); });
  it('counts a bye as zero', () => { const r = runs(v, games, [6, 8], new Map()).get('s')!; expect(r.weeks[0].game!.opp).toBe('BBB'); expect(r.weeks[1].pts).toBe(0); expect(r.boost).toBeCloseTo(-0.5, 5); });
});
