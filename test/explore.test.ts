import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Plays, SeasonStats } from '../src/lib/data';
import { aggregate, fromPlays, newQuery, noSituation, STATS, type Query } from '../src/lib/explore';
import { compile, preset } from '../src/lib/scoring';

it('has unique stat ids', () => expect(new Set(STATS.map((s) => s.id)).size).toBe(STATS.length));

const f = (n: string) => `public/data/${n}-2025.json`;
describe.skipIf(!existsSync(f('stats')))('plays rebuild the official weekly stats', () => {
  const stats = JSON.parse(readFileSync(f('stats'), 'utf8')) as SeasonStats; const plays = JSON.parse(readFileSync(f('plays'), 'utf8')) as Plays;
  const table = (sit: Query['sit']) => fromPlays(plays, stats, sit);
  const ctx = { rule: compile(preset(1)) };
  const q = { ...newQuery(2025), minGames: 1 };
  const all = aggregate([table(noSituation())], q, ctx, true);
  const official = new Map(aggregate([{ ...table(noSituation()), players: stats.players, n: stats.cols.player.length, col: (c: string) => stats.cols[c] as number[], player: stats.cols.player, week: stats.cols.week, team: stats.cols.team, opp: stats.cols.opp, post: stats.cols.post }], q, ctx, false).map((r) => [r.id, r]));
  it.each(['targets', 'receptions', 'receiving_yards', 'carries', 'rushing_yards', 'attempts', 'passing_yards', 'passing_tds', 'rushing_tds', 'rz_targets', 'sacks_suffered'])('%s', (s) => {
    let a = 0; let b = 0; let off = 0;
    for (const r of all) { const o = official.get(r.id); if (!o) continue; a += r.value(s); b += o.value(s); if (Math.abs(r.value(s) - o.value(s)) > 0.5) off++; }
    expect(b).toBeGreaterThan(0);
    expect(Math.abs(a - b) / b).toBeLessThan(0.005);
    expect(off / all.length).toBeLessThan(0.05);
  });
  it('splits downs without losing or doubling plays', () => {
    const sum = (downs: number[]) => aggregate([table({ ...noSituation(), downs })], q, ctx, true).reduce((t, r) => t + r.value('targets'), 0);
    expect(sum([1]) + sum([2]) + sum([3]) + sum([4]) + sum([0])).toBe(sum([]));
  });
});
