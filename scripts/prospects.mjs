/**
 * Next year's draft-eligible college players, ranked by how much production like theirs has
 * mattered to NFL teams. The weights come from the 2019 to 2026 drafts (docs/fit_prospects.py).
 * College data: cfbfastR-data by SportsDataverse, CC BY 4.0.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './csv.mjs';

const MODEL = JSON.parse(readFileSync(new URL('./prospects-model.json', import.meta.url), 'utf8'));
const RAW = 'https://raw.githubusercontent.com/sportsdataverse/cfbfastR-data/main';
const POWER = new Set(['SEC', 'Big Ten', 'ACC', 'Big 12']);
const TOP_DIVISION = new Set([...POWER, 'American Athletic', 'American', 'Mountain West', 'Sun Belt', 'Mid-American', 'Conference USA', 'Pac-12', 'FBS Independents']);
const n = (s) => Number(s) || 0;

/** Same features, in the same order, as the fitted model. */
export function features(pos, c, games, teamYards, weight, height, year, conf) {
  const base = [1, POWER.has(conf) ? 1 : 0, year === 3 ? 1 : 0, (weight || { QB: 215, RB: 205, WR: 195, TE: 245 }[pos]) / 10, height || 73];
  const att = Math.max(1, c.att); const share = c.recyd / Math.max(1, teamYards);
  return [...base, ...{
    QB: [c.payd / games, c.payd / att, c.patd / att, c.int / att, c.ruyd / games, c.cmp / att],
    RB: [c.ruyd / games, c.ruyd / Math.max(1, c.car), c.rutd / games, c.rec / games, c.recyd / games],
    WR: [c.recyd / games, share, c.rec / games, c.rectd / games, c.recyd / Math.max(1, c.rec)],
    TE: [c.recyd / games, share, c.rec / games, c.rectd / games],
  }[pos]];
}
export const predict = (pos, f) => { const m = MODEL[pos]; return f.reduce((t, x, i) => t + ((x - m.m[i]) / m.s[i]) * m.b[i], 0); };

export async function buildProspects(out, season, download) {
  const roster = new Map();
  await readCsv(await download(`${RAW}/rosters/csv/cfb_rosters_${season}.csv`), (g) => roster.set(g('athlete_id'), { pos: g('position') === 'FB' ? 'RB' : g('position'), year: n(g('year')), w: n(g('weight')), h: n(g('height')) }));
  const people = new Map(); const teams = new Map();
  const add = (id, name, team, conf, game, stats) => {
    if (!id) return;
    let p = people.get(id);
    if (!p) people.set(id, (p = { name, team, conf, games: new Set(), c: { att: 0, cmp: 0, payd: 0, patd: 0, int: 0, car: 0, ruyd: 0, rutd: 0, rec: 0, recyd: 0, rectd: 0 } }));
    p.games.add(game);
    for (const [k, v] of Object.entries(stats)) p.c[k] += v;
  };
  await readCsv(await download(`${RAW}/player_stats/csv/player_stats_${season}.csv`), (g) => {
    const team = g('team'); const game = g('game_id'); const conf = g('conference');
    let t = teams.get(team); if (!t) teams.set(team, (t = { games: new Set(), recyd: 0 })); t.games.add(game);
    const who = (role) => [g(`${role}_player_id`), g(`${role}_player`), team, conf, game];
    const td = g('touchdown_player_id'); const catcher = g('reception_player_id'); const passer = g('completion_player_id'); const rusher = g('rush_player_id');
    if (catcher) { const yd = n(g('reception_yds')); const s = td && (td === catcher || td === passer) ? 1 : 0; t.recyd += yd; add(...who('reception'), { rec: 1, recyd: yd, rectd: s }); if (passer) add(...who('completion'), { patd: s }); }
    if (passer) add(...who('completion'), { cmp: 1, att: 1, payd: n(g('completion_yds')) });
    add(...who('incompletion'), { att: 1 }); add(...who('interception_thrown'), { att: 1, int: 1 });
    if (rusher) add(...who('rush'), { car: 1, ruyd: n(g('rush_yds')), rutd: td === rusher ? 1 : 0 });
  });
  // Big numbers against lower-division defenses rarely turn into early picks.
  const list = [];
  for (const [id, p] of people) {
    const r = roster.get(id); const t = teams.get(p.team); const tg = t.games.size; const c = p.c; const gp = p.games.size;
    // Only juniors and seniors can enter the draft.
    if (!r || !MODEL[r.pos] || tg < 6 || gp < 4 || (r.year < 3 && r.year > 0)) continue;
    if ({ QB: c.att / tg < 12, RB: c.car / tg < 5, WR: c.recyd / tg < 20, TE: c.recyd / tg < 12 }[r.pos]) continue;
    const year = r.year > 4 ? 4 : r.year;
    list.push({ id, n: p.name, p: r.pos, school: p.team, year, h: r.h, w: r.w, gp, x: predict(r.pos, features(r.pos, c, gp, t.recyd, r.w, r.h, year, p.conf)) - (TOP_DIVISION.has(p.conf) ? 0 : 0.7), s: Object.fromEntries(Object.entries(c).filter(([, v]) => v)) });
  }
  if (list.length < 100) throw new Error(`only ${list.length} found`);
  // Scores are percentiles within the position, so 99 is the strongest production in the class.
  const kept = [];
  for (const [pos, keep] of [['QB', 25], ['RB', 40], ['WR', 60], ['TE', 25]]) {
    const g = list.filter((p) => p.p === pos).sort((a, b) => b.x - a.x);
    g.slice(0, keep).forEach(({ x, ...p }, i) => kept.push({ ...p, score: Math.max(1, Math.round(99 * (1 - i / g.length))), pick: Math.round(Math.exp(-x)) }));
  }
  writeFileSync(join(out, 'prospects.json'), JSON.stringify({ year: season + 1, players: kept.sort((a, b) => a.pick - b.pick) }));
  console.log(`prospects.json  ${kept.length} players`);
}
