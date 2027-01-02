import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/lib/analysis';
import { luck, priceTrend, signals, timeline, waivers } from '../src/lib/advice';
import type { History, Player, SeasonStats } from '../src/lib/data';
import { customLeague, type League } from '../src/lib/league';
import { pitch } from '../src/lib/pitch';
import { seedOrder, simulate } from '../src/lib/season';
import type { Matchup, PastTrade } from '../src/lib/sleeper';
import { dropUndone, gradeTrades, habits, priceOn } from '../src/lib/tradehistory';
import { compile } from '../src/lib/scoring';
import { leagueValues } from '../src/lib/values';
import { advise, defenses, kickoff, live, phi, projector, remaining, schedule, winChance, type WeekGame } from '../src/lib/week';

describe('kickoffs', () => {
  it('reads Eastern time in and out of daylight saving', () => {
    expect(new Date(kickoff('2026-12-27', '16:25')).toISOString()).toBe('2026-12-27T21:25:00.000Z');
    expect(new Date(kickoff('2026-09-13', '13:00')).toISOString()).toBe('2026-09-13T17:00:00.000Z');
  });
  it('counts down a game', () => {
    const g = { kickoff: 1000, final: false } as WeekGame;
    expect(remaining(g, 0)).toBe(1); expect(remaining(g, 1000 + 5.7e6)).toBeCloseTo(0.5); expect(remaining({ ...g, final: true }, 0)).toBe(0);
  });
});
it('knows the bell curve', () => { expect(phi(0)).toBeCloseTo(0.5, 5); expect(phi(1.96)).toBeCloseTo(0.975, 3); expect(phi(-1)).toBeCloseTo(0.1587, 3); });

describe('season odds', () => {
  it('orders seeds so 1 and 2 meet last', () => { expect(seedOrder(4)).toEqual([1, 4, 2, 3]); expect(seedOrder(6)).toEqual([1, 0, 4, 5, 2, 0, 3, 6]); });
  const team = (id: number, wins: number) => ({ id, name: `T${id}`, players: [], taxi: [], reserve: [], picks: [], wins, losses: 10 - wins, ties: 0, pf: 1000 + wins });
  const league = (over: Partial<League> = {}): League => customLeague({ teams: 8, playoffs: { start: 13, teams: 4, roundType: 0 }, rosters: [8, 7, 6, 5, 5, 4, 3, 2].map((w, i) => team(i + 1, w)), ...over });
  let k = 0;
  const week = (): Matchup[] => Array.from({ length: 8 }, (_, i) => ({ roster_id: i + 1, matchup_id: (i >> 1) + 1, points: 100 + ((k++ * 37) % 50) - 25, starters: [] }));
  const even = new Map(Array.from({ length: 8 }, (_, i) => [i + 1, 100]));
  const run = (strength = even, l = league()) => simulate({ league: l, weeks: [...Array(10).fill(null).map(week), week(), week()], bracket: null, week: 11, strength });
  it('hands out exactly the right number of places', () => {
    const o = [...run().values()]; const sum = (k: 'playoffs' | 'title') => o.reduce((t, x) => t + x[k], 0);
    expect(sum('playoffs')).toBeCloseTo(4); expect(sum('title')).toBeCloseTo(1); expect(o[0].playoffs).toBeGreaterThan(0.95); expect(o[7].playoffs).toBe(0);
  });
  it('gives a stronger team better odds', () => { const up = new Map(even).set(5, 125); expect(run(up).get(5)!.title).toBeGreaterThan(run().get(5)!.title + 0.05); });
  it('puts division winners in first', () => {
    const l = league({ divisions: 2 }); l.rosters.forEach((t, i) => { t.division = i < 5 ? 1 : 2; });
    expect(run(even, l).get(6)!.playoffs).toBeGreaterThan(0.5);
  });
  it('plays out a bracket under way, without the losers', () => {
    const bracket = [{ r: 1, m: 1, t1: 1, t2: 4, w: 4, l: 1 }, { r: 1, m: 2, t1: 2, t2: 3, w: null, l: null }, { r: 2, m: 3, t1: 4, t2: null, w: null, l: null, p: 1, t2_from: { w: 2 } }, { r: 2, m: 4, t1: 1, t2: null, w: null, l: null, p: 3, t2_from: { l: 2 } }];
    const o = simulate({ league: league(), weeks: Array(12).fill(null).map(week), bracket, week: 13, strength: even, live: new Map([[2, { projected: 150, variance: 0 }], [3, { projected: 90, variance: 0 }]]) });
    expect(o.get(1)!.title).toBe(0); expect(o.get(3)!.title).toBe(0); expect(o.get(4)!.title + o.get(2)!.title).toBeCloseTo(1); expect(o.get(4)!.title).toBeCloseTo(0.5, 1);
  });
});

describe('pitch', () => {
  const f = { to: 'Sam', give: ['A'], get: ['B', 'C'], theirGain: 2, theirNeed: 'running back', iGiveNeed: true, fairness: 0, myNeed: 'wide receiver' };
  it('says only what is true', () => {
    expect(pitch(f, 'friendly')).toContain('running back'); expect(pitch({ ...f, iGiveNeed: false, theirGain: -1 }, 'friendly')).not.toMatch(/running back|going up/);
    expect(pitch({ ...f, fairness: 0.2 }, 'direct')).not.toMatch(/even|ahead/);
  });
});

const DIR = 'public/data';
describe.skipIf(!existsSync(`${DIR}/history.json`))('real data', () => {
  const read = (f: string) => JSON.parse(readFileSync(`${DIR}/${f}.json`, 'utf8'));
  const meta = read('meta'); const { players, picks } = read('players') as { players: Record<string, Player>; picks: Record<string, [number, number]> };
  const recent: SeasonStats[] = [read(`stats-${meta.season}`), read(`stats-${meta.season - 1}`)]; const history = read('history') as History;
  const base = customLeague({ season: meta.season });
  const v = leagueValues(base, recent, 0.85, picks, players);
  const pool = v.list.filter((x) => ['QB', 'RB', 'WR', 'TE'].includes(x.pos)).slice(0, 240);
  const rosters = Array.from({ length: 12 }, (_, t) => ({ id: t + 1, name: `T${t + 1}`, players: pool.filter((_, i) => (Math.floor(i / 12) % 2 ? 11 - (i % 12) : i % 12) === t).map((x) => x.id), taxi: [], reserve: [], picks: [], wins: 0, losses: 0, ties: 0, pf: 0 }));
  const l = { ...base, rosters }; const reports = analyze(l, v);
  // Always a regular-season week that looks unplayed, so these hold in January and over the summer too.
  const week = Math.min(meta.nextWeek ?? 18, 18); const p = projector(v, schedule(recent[0].games.map((g) => ({ ...g, hs: null })), week), defenses(recent[0], l));

  it('projects a sensible week', () => {
    const top = pool.map((x) => p(x.id)!).filter((x) => !x.out).sort((a, b) => b.pts - a.pts);
    expect(top[0].pts).toBeGreaterThan(15); expect(top[0].pts).toBeLessThan(40);
    for (const x of top) expect(x.low).toBeLessThanOrEqual(x.high);
  });
  it('fixes a bad lineup but never moves a player who has kicked off', () => {
    const team = rosters[0]; const before = Math.min(...recent[0].games.filter((g) => g.week === week).map((g) => kickoff(g.date, g.time))) - 1;
    const bad = advise(l, team, Array(9).fill('0'), p, before);
    expect(bad.problems).toHaveLength(9); expect(bad.best).toBeGreaterThan(0); expect(bad.gain).toBeCloseTo(bad.best, 5);
    const good = advise(l, team, bad.seats.map((s) => s.best ?? '0'), p, before);
    expect(good.gain).toBeCloseTo(0, 5); expect(good.swaps).toHaveLength(0);
    expect(advise(l, team, bad.seats.map((s) => s.best ?? '0').reverse(), p, 9e15).swaps).toHaveLength(0);
  });
  it('tracks a live matchup', () => {
    const m = (r: number, points: number) => ({ roster_id: r, matchup_id: 1, points, starters: rosters[r - 1].players.slice(0, 9) });
    const done = live(m(1, 120), p, 9e15); const chance = winChance(live(m(1, 120), p, 0), live(m(2, 60), p, 0));
    expect(done.score).toBe(120); expect(chance).toBeGreaterThan(0.5); expect(chance).toBeLessThanOrEqual(1);
  });
  it('ranks waiver claims by what they add', () => {
    const w = waivers(l, rosters[0], reports[0], v, p, new Map());
    expect(w.claims.length).toBeGreaterThan(20); expect(w.claims.every((c) => c.gain >= -1e-6 && c.weekGain >= -1e-6)).toBe(true);
    expect(w.claims.some((c) => rosters.some((t) => t.players.includes(c.v.id)))).toBe(false);
  });
  it('buys below usage, sells above it', () => {
    const s = signals(v, history, true); const show = (k: string) => s.filter((x) => x.kind === k).slice(0, 8).map((x) => `${x.v.player.n} ${x.pts.toFixed(1)}/${x.exp.toFixed(1)} ${x.trend?.toFixed(2)}`).join(', ');
    console.log('BUY', show('buy'), '\nSELL', show('sell'));
    expect(s.filter((x) => x.kind === 'buy').every((x) => x.exp > x.pts)).toBe(true); expect(s.some((x) => x.kind === 'sell')).toBe(true);
  });
  it('luck really does fade, checked on past seasons', () => {
    // Stand at several points in last season and see what happened next.
    const change = { buy: [] as number[], sell: [] as number[] };
    for (const x of v.list) for (const at of [7, 10, 13]) {
      const log = x.form.log.filter((g) => g.season === 1).sort((a, b) => b.week - a.week); const past = log.filter((g) => g.week <= at); const next = log.filter((g) => g.week > at).slice(-5);
      if (next.length < 3 || !['QB', 'RB', 'WR', 'TE'].includes(x.pos)) continue;
      const k = luck({ ...x, form: { ...x.form, log: past.map((g) => ({ ...g, season: 0 })) } }); if (!k || k.exp < 8) continue;
      const after = next.reduce((t, g) => t + g.pts, 0) / next.length - k.pts;
      if (k.gap < -2) change.buy.push(after); if (k.gap > 2) change.sell.push(after);
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    console.log('after buy', avg(change.buy).toFixed(2), change.buy.length, 'after sell', avg(change.sell).toFixed(2), change.sell.length);
    expect(avg(change.buy)).toBeGreaterThan(0.5); expect(avg(change.sell)).toBeLessThan(-0.5);
  });
  it('grades trades and reads habits', () => {
    const [a, b, c] = pool; const day = Date.parse('2025-10-10');
    const t = (id: string, x: string, y: string): PastTrade => ({ id, season: meta.season - 1, week: 6, date: day, sides: [{ roster: 1, user: 'u1', name: 'One', got: [{ player: x }] }, { roster: 2, user: 'u2', name: 'Two', got: [{ player: y }, { pick: { season: meta.season + 1, round: 1, from: 2 } }] }] });
    const g = gradeTrades([t('1', a.id, pool[150].id), t('2', b.id, pool[160].id), t('3', c.id, pool[170].id)], l, v, history, recent, (id) => players[id]?.g);
    expect(g[0].sides[0].grade).toMatch(/A/); expect(g[0].sides[1].grade).toMatch(/D|F/); expect(g[0].sides[0].pts).toBeGreaterThan(0);
    expect(priceOn({ player: a.id }, day, history, true)).toBeGreaterThan(0); expect(priceOn({ pick: { season: 2027, round: 1, from: 2 } }, day, history, true)).toBeGreaterThan(500);
    const h = habits(g, (id) => players[id]?.p); expect(h.map((x) => x.user).sort()).toEqual(['u1', 'u2']); expect(h[0].user).toBe('u2');
  });
  it('looks ahead', () => {
    const o = timeline(l, v); expect(o.size).toBe(12); console.log([...o.values()].map((x) => `${x.ranks.join('>')} ${x.verdict}`).join(' | '));
    expect(priceTrend(pool[0].id, history, true)).toBeDefined();
  });
});

describe('trades that were undone', () => {
  const t = (id: string, day: number, one: string[], two: string[]): PastTrade => ({ id, season: 2026, week: 1, date: day * 864e5, sides: [{ roster: 1, name: 'A', got: one.map((player) => ({ player })) }, { roster: 2, name: 'B', got: two.map((player) => ({ player })) }] });
  it('drops a trade and its reversal, and keeps the rest', () => {
    const list = [t('a', 1, ['x'], []), t('b', 1.5, [], ['x']), t('c', 2, ['x'], ['y']), t('d', 30, ['y'], ['x'])];
    expect(dropUndone(list).map((x) => x.id)).toEqual(['c', 'd']);
  });
});

it('scores special teams fumbles and blocked kicks as Sleeper does', () => {
  const f = compile({ def_st_fum_rec: 2, def_st_ff: 1, fum_rec: 2, def_td: 6, st_fum_rec: 1, fgmiss_30_39: -1 });
  const row = (s: Record<string, number>) => (c: string) => s[c] ?? 0;
  expect(f(row({ st_fum_rec: 1, st_ff: 1, fumble_recovery_tds: 1 }), 'DEF')).toBe(9);
  expect(f(row({ st_fum_rec: 1 }), 'WR')).toBe(1);
  expect(f(row({ fg_missed_30_39: 1 }), 'K')).toBe(-1);
});
