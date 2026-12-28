import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/lib/analysis';
import { careerBook, similar } from '../src/lib/career';
import type { Careers, Player, SeasonStats } from '../src/lib/data';
import { auctionPrices, cpuPick, gradeDraft, openSpots, pickPricer, playerPool, rng, slotAt, suggest, type Entry, type Order } from '../src/lib/draft';
import { customLeague } from '../src/lib/league';
import { compileSeason, preset } from '../src/lib/scoring';
import { draftId, draftLeague, type Draft } from '../src/lib/sleeper';
import { offersFor, returnsFor, threeWay, threeWayIdeas } from '../src/lib/tradefinder';
import { leagueValues } from '../src/lib/values';
import { packageValue } from '../src/lib/analysis';

describe('draft order', () => {
  const o: Order = { teams: 4, rounds: 4, type: 'snake', reversal: 0 }; const run = (x: Order) => Array.from({ length: 16 }, (_, i) => slotAt(i, x)).join('');
  it('snakes', () => expect(run(o)).toBe('0123321001233210'));
  it('reverses the third round when asked', () => expect(run({ ...o, reversal: 3 })).toBe('0123321032100123'));
  it('repeats in a linear draft', () => expect(run({ ...o, type: 'linear' })).toBe('0123012301230123'));
});
it('reads Sleeper draft links', () => { expect(draftId('https://sleeper.com/draft/nfl/289646328508579840')).toBe('289646328508579840'); expect(draftId('nope')).toBeNull(); });
it('rebuilds league settings from a draft', () => {
  const l = draftLeague({ draft_id: '1', season: '2026', settings: { teams: 10, rounds: 15, slots_qb: 1, slots_rb: 2, slots_wr: 2, slots_te: 1, slots_flex: 2, slots_bn: 6 }, metadata: { scoring_type: 'dynasty_2qb' } } as unknown as Draft);
  expect(l.type).toBe('dynasty'); expect(l.teams).toBe(10); expect(l.slots).toContain('SUPER_FLEX'); expect(l.slots.filter((s) => s === 'FLEX')).toHaveLength(2);
});
it('splits auction money without spending more than there is', () => {
  const pool = Array.from({ length: 40 }, (_, i) => ({ id: String(i), value: 1000 - i * 20 }) as Entry); const p = [...auctionPrices(pool, 400, 20).values()];
  expect(Math.abs(p.reduce((a, b) => a + b, 0) - 400)).toBeLessThan(12); expect(Math.min(...p)).toBe(1); expect(p[0]).toBeGreaterThan(p[5]);
});
it('counts single-game bonuses in season totals', () => expect(compileSeason({ rec_yd: 0.1, bonus_rec_yd_100: 3 })((c) => ({ receiving_yards: 1400, bonus_rec_yd_100: 5 })[c] ?? 0, 'WR')).toBeCloseTo(155));
it('prices rookie picks in order', () => { const f = pickPricer({ '2026 Pick 1.02': [10, 20], '2026 Pick 1.01': [15, 30], '2025 Pick 1.01': [99, 99] }, true); expect([f(0), f(1)]).toEqual([30, 20]); expect(f(2)).toBeLessThan(20); });

const have = ['stats-2025', 'players'].every((f) => existsSync(`public/data/${f}.json`));
describe.skipIf(!have)('with real players', () => {
  const read = <T,>(f: string) => JSON.parse(readFileSync(`public/data/${f}.json`, 'utf8')) as T;
  const { players, picks } = have ? read<{ players: Record<string, Player>; picks: Record<string, [number, number]> }>('players') : { players: {}, picks: {} };
  const stats = have ? [read<SeasonStats>('stats-2025')] : [];
  const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', ...Array<string>(6).fill('BN')];
  const league = customLeague({ teams: 12, type: 'redraft', slots }); const v = leagueValues(league, stats, 0, picks, players);
  const order: Order = { teams: 12, rounds: slots.length, type: 'snake', reversal: 0 };
  /** One team follows the top suggestion; the rest are computer managers. */
  const mock = (me: number, seed: number) => {
    const random = rng(seed); let pool = playerPool(v, new Set()); const rosters: Entry[][] = Array.from({ length: 12 }, () => []);
    for (let i = 0; i < 12 * order.rounds; i++) {
      const s = slotAt(i, order); const round = Math.floor(i / 12) + 1; const ctx = { slots, kind: 'redraft' as const, round, rounds: order.rounds }; const left = order.rounds - round + 1;
      let gap = 0; for (let k = i + 1; k < 180 && slotAt(k, order) !== s; k++) gap++;
      const e = s === me ? suggest(pool, rosters[s], ctx, gap, left)[0].entry : cpuPick(pool, rosters[s], ctx, left, random);
      rosters[s].push(e); pool = pool.filter((x) => x.id !== e.id);
    }
    return rosters;
  };
  const drafts = [0, 5, 11].flatMap((me) => [1, 2].map((seed) => ({ me, r: mock(me, seed) })));
  it('gives everyone a legal lineup and nobody twice', () => {
    for (const { r } of drafts) { const ids = r.flat().map((e) => e.id); expect(new Set(ids).size).toBe(180); for (const team of r) expect(openSpots(team, slots)).toEqual([]); }
  });
  it('drafts better than the computer when suggestions are followed', () => {
    const ranks = drafts.map(({ me, r }) => gradeDraft(r, slots, 'redraft')[me].rank);
    expect(ranks.reduce((a, b) => a + b, 0) / ranks.length).toBeLessThan(4);
  });
  it('replays the same way from the same seed', () => expect(mock(3, 9).flat().map((e) => e.id)).toEqual(mock(3, 9).flat().map((e) => e.id)));

  const teams = drafts[0].r.map((r, i) => ({ id: i + 1, name: `T${i + 1}`, players: r.map((e) => e.id), taxi: [], reserve: [], picks: [], wins: 0, losses: 0, ties: 0, pf: 0 }));
  const l = { ...league, rosters: teams, myTeam: 1 }; const reports = analyze(l, v);
  it('finds fair offers for one player', () => {
    const target = teams[4].players[1]; const price = v.byId.get(target)!.value; const o = offersFor(target, teams[0], teams[4], l, v, reports);
    expect(o.length).toBeGreaterThan(0);
    for (const x of o) { const w = packageValue(x.give.map((id) => v.byId.get(id)!.value), v.star); expect(w / price).toBeGreaterThan(0.96); expect(w / price).toBeLessThan(1.13); expect(x.give.every((id) => teams[0].players.includes(id))).toBe(true); }
    expect(returnsFor(teams[0].players[1], teams[0], l, v, reports).every((x) => x.partner.players.includes(x.get[0]))).toBe(true);
  });
  it('balances three-team trades', () => {
    const ideas = threeWayIdeas(teams[0], l, v);
    for (const i of ideas) { expect(Math.min(...i.gains)).toBeGreaterThan(0.19); const s = threeWay(i.teams.map((t) => t.id), i.moves, l, v, (id) => v.byId.get(id)!.value); expect(s.every((x) => x.gets.length === 1 && x.gives.length === 1 && Math.abs(x.in - x.out) / Math.max(x.in, x.out) < 0.1)).toBe(true); s.forEach((x, k) => expect(x.delta).toBeCloseTo(i.gains[k])); }
  });
});
describe.skipIf(!existsSync('public/data/careers.json'))('careers', () => {
  it('matches players of the same position and age, one season each', () => {
    const c = JSON.parse(readFileSync('public/data/careers.json', 'utf8')) as Careers; const book = careerBook(c, compileSeason(preset(1)));
    const wr = book.list.filter((s) => s.pos === 'WR' && s.season === Math.max(...book.seasons) && s.games > 8).sort((a, b) => a.rank - b.rank)[0]; const s = similar(book, wr.id);
    if (!s) return; // the short build used for checks has too few seasons
    expect(new Set(s.matches.map((m) => m.season.id)).size).toBe(s.matches.length);
    for (const m of s.matches) { expect(m.season.pos).toBe('WR'); expect(Math.abs(m.season.age! - s.base.age!)).toBeLessThanOrEqual(2.5); expect(m.season.id).not.toBe(wr.id); }
  });
});
