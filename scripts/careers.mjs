/**
 * careers.json: one line per player per season since the first season kept, for career tables and
 * similar-player searches, plus the games each player missed and why.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './csv.mjs';

const SCHEMA = 1;
const POS = new Set(['QB', 'RB', 'WR', 'TE', 'K']);
/** Bonuses that depend on single games cannot be read from season totals, so those games are counted here. */
const GAMES = {
  bonus_pass_yd_300: (s) => s('passing_yards') >= 300 && s('passing_yards') < 400, bonus_pass_yd_400: (s) => s('passing_yards') >= 400, bonus_pass_cmp_25: (s) => s('completions') >= 25,
  bonus_rush_yd_100: (s) => s('rushing_yards') >= 100 && s('rushing_yards') < 200, bonus_rush_yd_200: (s) => s('rushing_yards') >= 200, bonus_rush_att_20: (s) => s('carries') >= 20,
  bonus_rec_yd_100: (s) => s('receiving_yards') >= 100 && s('receiving_yards') < 200, bonus_rec_yd_200: (s) => s('receiving_yards') >= 200,
  bonus_rush_rec_yd_100: (s) => s('rushing_yards') + s('receiving_yards') >= 100 && s('rushing_yards') + s('receiving_yards') < 200, bonus_rush_rec_yd_200: (s) => s('rushing_yards') + s('receiving_yards') >= 200,
};
const SKIP = /^(x_|def_|points_|yards_allowed|passing_epa|rushing_epa|receiving_epa|blocked|punt_returns|kickoff_returns|defense_snaps|team_def|fumble_recovery_o|fumble_recovery_y)/;

/** Games missed in one season, as runs of weeks with the injury that explains them. */
async function missed(season, data, url) {
  const played = new Set(); const info = new Map(data.players.map((p) => [p.id, p.p]));
  data.cols.player.forEach((p, i) => { if (!data.cols.post[i]) played.add(`${data.players[p].id}|${data.cols.week[i]}`); });
  const weeks = new Set(data.games.filter((g) => g.type === 'REG' && g.hs !== null).flatMap((g) => [`${g.home}|${g.week}`, `${g.away}|${g.week}`]));
  const reports = new Map();
  await readCsv(await url('injuries', `injuries_${season}.csv`), (g) => {
    const why = g('report_primary_injury') || g('practice_primary_injury');
    if (!why || /not injury/i.test(why)) return;
    const id = g('gsis_id'); if (!reports.has(id)) reports.set(id, []);
    reports.get(id).push([Number(g('week')), why.replace(/^(right|left) /i, '').replace(/^./, (c) => c.toUpperCase()), g('report_status')]);
  });
  const TEAM = { LA: 'LAR', STL: 'LAR', SD: 'LAC', OAK: 'LV', JAC: 'JAX' };
  const out = new Map();
  await readCsv(await url('weekly_rosters', `roster_weekly_${season}.csv`), (g) => {
    const st = g('status'); const id = g('gsis_id'); const w = Number(g('week'));
    if (!['RES', 'PUP', 'INA', 'SUS'].includes(st) || g('game_type') !== 'REG' || !POS.has(info.get(id) ?? g('position'))) return;
    if (played.has(`${id}|${w}`) || !weeks.has(`${TEAM[g('team')] ?? g('team')}|${w}`)) return;
    // An inactive player with no injury listed that week was a coach's decision.
    if (st === 'INA' && !(reports.get(id) ?? []).some((r) => r[0] === w && r[2])) return;
    if (!out.has(id)) out.set(id, new Map());
    out.get(id).set(w, st === 'SUS');
  });
  return [...out].map(([id, m]) => {
    const runs = [];
    for (const [w, banned] of [...m].sort((a, b) => a[0] - b[0])) {
      const last = runs.at(-1);
      // A bye in the middle does not end an absence.
      if (last && w - last[2] <= 2 && !played.has(`${id}|${w - 1}`) && banned === last[4]) { last[2] = w; last[3]++; } else runs.push([season, w, w, 1, banned]);
    }
    for (const r of runs) {
      // Reports filed during the absence, or on the way back, name the cause. Earlier ones may be about something else.
      const why = (reports.get(id) ?? []).filter((x) => x[0] >= r[1] && x[0] <= r[2] + 1).sort((a, b) => a[0] - b[0])[0]?.[1];
      r[4] = r[4] ? 'Suspended' : why ?? 'Reserve list';
    }
    return [id, runs];
  });
}

export async function buildCareers(out, seasons, current, url) {
  const path = join(out, 'careers.json');
  const old = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  const kept = old?.schema === SCHEMA ? old : { missed: {}, missedSeasons: [] };
  const people = new Map(); const rows = []; const miss = {}; const missedSeasons = []; const warnings = [];
  for (const [id, runs] of Object.entries(kept.missed)) { const r = runs.filter((x) => x[0] < current && seasons.includes(x[0])); if (r.length) miss[id] = r; }
  for (const season of [...seasons].sort((a, b) => a - b)) {
    const data = JSON.parse(readFileSync(join(out, `stats-${season}.json`), 'utf8'));
    const names = Object.keys(data.cols).filter((c) => !['player', 'week', 'team', 'opp', 'post'].includes(c) && !SKIP.test(c));
    const byPlayer = new Map();
    for (let i = 0; i < data.cols.player.length; i++) {
      const p = data.players[data.cols.player[i]];
      if (data.cols.post[i] || !POS.has(p.p)) continue;
      let r = byPlayer.get(p.id);
      if (!r) { byPlayer.set(p.id, (r = { id: p.id, season, team: '', games: 0, week: 0, s: {} })); people.set(p.id, p); }
      const get = (c) => data.cols[c]?.[i] ?? 0;
      r.games++; if (data.cols.week[i] >= r.week) { r.week = data.cols.week[i]; r.team = data.cols.team[i]; }
      for (const c of names) { const v = get(c); if (v) r.s[c] = (r.s[c] ?? 0) + v; }
      for (const [c, f] of Object.entries(GAMES)) if (f(get)) r.s[c] = (r.s[c] ?? 0) + 1;
    }
    rows.push(...byPlayer.values());
    if (season < current && kept.missedSeasons.includes(season)) { missedSeasons.push(season); continue; }
    try {
      for (const [id, runs] of await missed(season, data, url)) (miss[id] ??= []).push(...runs);
      missedSeasons.push(season);
    } catch (e) { warnings.push(`games missed ${season}: ${e.message}`); }
  }
  const ids = [...people.keys()]; const at = new Map(ids.map((id, i) => [id, i]));
  const cols = { player: rows.map((r) => at.get(r.id)), season: rows.map((r) => r.season), team: rows.map((r) => r.team), games: rows.map((r) => r.games) };
  for (const c of new Set(rows.flatMap((r) => Object.keys(r.s)))) cols[c] = rows.map((r) => Math.round((r.s[c] ?? 0) * 100) / 100);
  for (const id of Object.keys(miss)) miss[id].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const text = JSON.stringify({ schema: SCHEMA, players: ids.map((id) => people.get(id)), cols, missed: miss, missedSeasons });
  writeFileSync(path, text);
  console.log(`careers.json  ${(text.length / 1e6).toFixed(2)} MB, ${rows.length} player seasons`);
  return warnings;
}
