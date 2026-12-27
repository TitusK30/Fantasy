import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze, evenOut, impact, judge, packageValue, tradeIdeas } from '../src/lib/analysis';
import type { Player, SeasonStats } from '../src/lib/data';
import { customLeague, isSuperflex, type League } from '../src/lib/league';
import { bestLineup, total } from '../src/lib/lineup';
import { compile, preset, unsupported } from '../src/lib/scoring';
import { assemble } from '../src/lib/sleeper';
import { leagueValues } from '../src/lib/values';

const row = (o: Record<string, number>) => (c: string) => o[c] ?? 0;

describe('scoring', () => {
  it('scores skill players, bonuses and TE premium', () => {
    const f = compile(preset(1, { bonus_rec_te: 0.5, bonus_rec_yd_100: 3 }));
    const s = row({ receptions: 8, receiving_yards: 104, receiving_tds: 1, fumbles_lost_total: 1 });
    expect(f(s, 'WR')).toBeCloseTo(8 + 10.4 + 6 - 2 + 3);
    expect(f(s, 'TE')).toBeCloseTo(8 + 10.4 + 6 - 2 + 3 + 4);
  });
  it('keeps the 100 and 200 yard bonuses apart', () => {
    const f = compile({ bonus_rush_yd_100: 2, bonus_rush_yd_200: 5 });
    expect(f(row({ rushing_yards: 150 }), 'RB')).toBe(2);
    expect(f(row({ rushing_yards: 210 }), 'RB')).toBe(5);
  });
  it('scores defenses by points allowed, and never gives players those points', () => {
    const f = compile(preset(1));
    expect(f(row({ points_allowed: 0, def_sacks: 3 }), 'DEF')).toBe(13);
    expect(f(row({}), 'WR')).toBe(0);
  });
  it('reports settings it cannot score', () => expect(unsupported({ rec: 1, def_3_and_out: 1, kr_td: 0 })).toEqual(['def_3_and_out']));
});

describe('lineups', () => {
  const c = (id: string, pos: string, pts: number) => ({ id, pos: [pos], pts });
  it('is optimal with overlapping flex slots (checked against brute force)', () => {
    const slots = ['WR', 'WRRB_FLEX', 'REC_FLEX', 'SUPER_FLEX'];
    const elig: Record<string, string[]> = { WR: ['WR'], WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 200; n++) {
      const ps = Array.from({ length: 7 }, (_, i) => c(String(i), ['QB', 'RB', 'WR', 'TE'][Math.floor(rnd() * 4)], 1 + Math.floor(rnd() * 20)));
      const brute = (i: number, used: Set<string>): number => (i === slots.length ? 0 : Math.max(brute(i + 1, used), ...ps.filter((p) => !used.has(p.id) && elig[slots[i]].includes(p.pos[0])).map((p) => p.pts + brute(i + 1, new Set([...used, p.id])))));
      expect(total(bestLineup(ps, slots))).toBe(brute(0, new Set()));
    }
  });
  it('ignores bench and IR slots', () => expect(bestLineup([c('a', 'QB', 9), c('b', 'QB', 8)], ['QB', 'BN', 'IR'])).toHaveLength(1));
});

describe('trades', () => {
  it('prices one star above two halves', () => expect(packageValue([5000, 5000])).toBeLessThan(9000));
  it('calls equal sides fair', () => expect(judge([5000], [5000]).winner).toBeNull());
  it('the even-out piece really evens it', () => {
    const need = evenOut([8000], [5000]);
    expect(packageValue([5000, need])).toBeCloseTo(8000, 3);
  });
});

describe('Sleeper leagues', () => {
  const base = customLeague({ id: '1', season: 2026, status: 'in_season', draftRounds: 2 });
  const roster = (roster_id: number, wins: number) => ({ roster_id, owner_id: `u${roster_id}`, players: ['0', '9'], reserve: null, taxi: null, settings: { wins, losses: 0, fpts: 100, fpts_decimal: 5 } });
  const l = assemble(base, [roster(1, 9), roster(2, 1), roster(3, 5)], [{ user_id: 'u1', display_name: 'Me', avatar: null, metadata: { team_name: 'Squad' } }], [{ season: '2027', round: 1, roster_id: 2, owner_id: 1 }, { season: '2026', round: 1, roster_id: 3, owner_id: 1 }], 'u1');
  it('finds my team and moves traded picks', () => {
    expect(l.myTeam).toBe(1);
    expect(l.rosters[0].name).toBe('Squad');
    expect(l.rosters[0].players).toEqual(['9']);
    const firsts = l.rosters[0].picks.filter((p) => p.season === 2027 && p.round === 1);
    expect(firsts.map((p) => [p.from, p.tier])).toEqual([[1, 'Late'], [2, 'Early']]);
    expect(l.rosters.flatMap((t) => t.picks)).toHaveLength(3 * 3 * 2);
  });
});

/* Checks against the real data files, when they have been built. */
const DIR = 'public/data';
describe.skipIf(!existsSync(`${DIR}/meta.json`))('real data', () => {
  const read = (f: string) => JSON.parse(readFileSync(`${DIR}/${f}.json`, 'utf8'));
  const meta = read('meta'); const { players, picks } = read('players') as { players: Record<string, Player>; picks: Record<string, [number, number]> };
  const recent: SeasonStats[] = [read(`stats-${meta.season}`), read(`stats-${meta.season - 1}`)];
  const val = (l: League, h: number) => leagueValues(l, recent, h, picks, players);
  const sf = customLeague();
  const oneQb = customLeague({ slots: sf.slots.filter((s) => s !== 'SUPER_FLEX') });
  const best = (l: League, h: number, pos: string) => val(l, h).list.find((x) => x.pos === pos)!;

  it('detects superflex', () => { expect(isSuperflex(sf)).toBe(true); expect(isSuperflex(oneQb)).toBe(false); });
  it('makes quarterbacks worth more in superflex', () => { for (const h of [0, 1]) expect(best(sf, h, 'QB').value).toBeGreaterThan(best(oneQb, h, 'QB').value); });
  it('makes tight ends worth more with a TE premium', () => {
    const tep = { ...oneQb, scoring: preset(1, { bonus_rec_te: 1 }) };
    for (const h of [0, 1]) expect(best(tep, h, 'TE').value).toBeGreaterThan(best(oneQb, h, 'TE').value);
  });
  it('gives defenders value only in IDP leagues', () => {
    expect(best(oneQb, 0, 'LB').value).toBe(0);
    expect(best({ ...oneQb, slots: [...oneQb.slots, 'LB', 'IDP_FLEX'] }, 0, 'LB').value).toBeGreaterThan(500);
  });
  it('prices earlier picks higher', () => {
    const v = val(sf, 1); const p = (season: number, round: number, tier: 'Early' | 'Late') => v.pick({ id: '', season, round, from: 1, tier });
    expect(p(meta.season + 1, 1, 'Early')).toBeGreaterThan(p(meta.season + 1, 1, 'Late'));
    expect(p(meta.season + 1, 1, 'Late')).toBeGreaterThan(p(meta.season + 1, 2, 'Early'));
    expect(p(meta.season + 3, 1, 'Early')).toBeGreaterThan(0);
  });
  it('grades a full league and finds fair trades', () => {
    const v = val(sf, 0.85);
    const pool = v.list.filter((x) => ['QB', 'RB', 'WR', 'TE'].includes(x.pos)).slice(0, 12 * 20);
    const rosters = Array.from({ length: 12 }, (_, t) => ({ id: t + 1, name: `T${t + 1}`, players: pool.filter((_, i) => (Math.floor(i / 12) % 2 ? 11 - (i % 12) : i % 12) === t).map((x) => x.id), taxi: [], reserve: [], picks: [], wins: 0, losses: 0, ties: 0, pf: 0 }));
    const l = { ...sf, rosters };
    const r = analyze(l, v);
    expect(new Set(r.map((x) => x.ranks.overall)).size).toBe(12);
    const t0 = Date.now();
    const ideas = tradeIdeas(rosters[0], l, v);
    console.log('trade ideas', ideas.length, `${Date.now() - t0}ms`, r.map((x) => x.grade).join(' '));
    expect(ideas.length).toBeGreaterThan(0);
    for (const i of ideas) { expect(impact(rosters[0], i.give, i.get, l, v).delta).toBeCloseTo(i.mine); expect(i.theirs).toBeGreaterThan(0); }
    console.log('SF dynasty', v.list.slice(0, 25).map((x) => `${x.player.n} ${x.value}`).join(', '));
    console.log('1QB season', val(oneQb, 0).list.slice(0, 25).map((x) => `${x.player.n} ${x.value} (${x.form.proj.toFixed(1)})`).join(', '));
    console.log('repl', v.replacement);
  });
});
