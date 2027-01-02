/**
 * Builds the JSON the app reads, from public sources:
 *   nflverse        weekly stats, snaps, play-by-play, rosters, injuries, schedule
 *   Sleeper         completed dynasty trades, once a day (scripts/market.mjs)
 *   DynastyProcess  1QB and superflex dynasty values, pick values, player id map
 *   Dynasty Dealer  trade-based values (optional: the build carries on without it)
 *   Sleeper         player names for ids nobody else maps (optional, once a day)
 *
 * Usage: node scripts/build-data.mjs [outDir] [firstSeason]
 * Finished seasons are kept if their files already exist in outDir.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCsv } from './csv.mjs';
import { passBucket, runBucket } from './expected.mjs';
import { buildCareers } from './careers.mjs';
import { buildHistory, keepTiers } from './history.mjs';
import { buildMarket } from './market.mjs';
import { buildProspects } from './prospects.mjs';

const EXPECTED = JSON.parse(readFileSync(new URL('./expected.json', import.meta.url), 'utf8'));

const OUT = process.argv[2] ?? 'public/data';
const FIRST = Number(process.argv[3] ?? 2016);
const NFLVERSE = 'https://github.com/nflverse/nflverse-data/releases/download';
const DP = 'https://raw.githubusercontent.com/dynastyprocess/data/master/files';
const DP_LOCAL = process.env.DP_DIR; // local checkout, for development
const SCHEMA = 5; // bump when the shape of season files changes

mkdirSync(OUT, { recursive: true });
const tmp = await mkdtemp(join(tmpdir(), 'fantasy-'));
const warnings = [];

async function get(url, attempts = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180000) });
      if (r.ok) return r;
      if (r.status === 404) throw Object.assign(new Error(`404 ${url}`), { missing: true });
      throw new Error(`${r.status} ${url}`);
    } catch (e) {
      if (e.missing || i === attempts) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
}
async function download(url) {
  const path = join(tmp, url.split('/').slice(-2).join('_'));
  if (existsSync(path)) return path;
  writeFileSync(path, Buffer.from(await (await get(url)).arrayBuffer()));
  return path;
}
const dpFile = (name) => (DP_LOCAL ? join(DP_LOCAL, name) : download(`${DP}/${name}`));
const write = (name, data) => {
  const s = JSON.stringify(data);
  writeFileSync(join(OUT, name), s);
  console.log(`${name}  ${(s.length / 1e6).toFixed(2)} MB`);
};
const num = (s) => (s === '' ? 0 : Number(s) || 0);
const round = (n, d = 2) => { const k = 10 ** d; return Math.round(n * k) / k; };

// Team codes: one spelling everywhere, the current Sleeper one.
const TEAM = { LA: 'LAR', STL: 'LAR', SD: 'LAC', OAK: 'LV', LVR: 'LV', JAC: 'JAX', GBP: 'GB', KCC: 'KC', NEP: 'NE', NOS: 'NO', SFO: 'SF', TBB: 'TB', FA: '', 'FA*': '' };
const team = (t) => TEAM[t] ?? t;

const POS = { FB: 'RB', HB: 'RB', CB: 'DB', SAF: 'DB', FS: 'DB', SS: 'DB', S: 'DB', DB: 'DB', DE: 'DL', DT: 'DL', NT: 'DL', DL: 'DL', OLB: 'LB', ILB: 'LB', MLB: 'LB', LB: 'LB', PK: 'K', DEF: 'DEF' };
const FANTASY = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB']);
const pos = (p) => POS[p] ?? p;

/* ---------- reference tables ---------- */
const people = new Map(); // gsis -> person
const pfrToGsis = new Map();
await readCsv(await download(`${NFLVERSE}/players/players.csv`), (g) => {
  const id = g('gsis_id');
  if (!id) return;
  people.set(id, { n: g('display_name'), p: pos(g('position')), b: g('birth_date'), y: num(g('rookie_season')) });
  if (g('pfr_id')) pfrToGsis.set(g('pfr_id'), id);
});

const games = [];
await readCsv(await download(`${NFLVERSE}/schedules/games.csv`), (g) => {
  const season = num(g('season'));
  if (season < FIRST) return;
  const score = (c) => (g(c) === '' ? null : num(g(c)));
  games.push({
    season, week: num(g('week')), type: g('game_type'), date: g('gameday'), time: g('gametime'),
    home: team(g('home_team')), away: team(g('away_team')), hs: score('home_score'), as: score('away_score'),
    spread: g('spread_line') === '' ? null : num(g('spread_line')), total: g('total_line') === '' ? null : num(g('total_line')),
    roof: g('roof'), surface: g('surface').trim(), temp: g('temp') === '' ? null : num(g('temp')), wind: g('wind') === '' ? null : num(g('wind')),
  });
});
const current = Math.max(...games.filter((g) => g.hs !== null).map((g) => g.season));
const upcoming = games.filter((g) => g.season === current && g.hs === null).map((g) => g.week);

/* ---------- season files ---------- */
// Summable weekly columns copied straight from nflverse.
const COPY = ['completions', 'attempts', 'passing_yards', 'passing_tds', 'passing_interceptions', 'sacks_suffered', 'sack_yards_lost', 'passing_air_yards', 'passing_first_downs', 'passing_epa', 'passing_2pt_conversions', 'passing_20', 'passing_40', 'carries', 'rushing_yards', 'rushing_tds', 'rushing_first_downs', 'rushing_epa', 'rushing_2pt_conversions', 'rushing_10', 'rushing_20', 'rushing_40', 'receptions', 'targets', 'receiving_yards', 'receiving_tds', 'receiving_air_yards', 'receiving_yards_after_catch', 'receiving_first_downs', 'receiving_epa', 'receiving_2pt_conversions', 'receiving_20', 'receiving_40', 'special_teams_tds', 'fumbles_total', 'fumbles_lost_total', 'fumble_recovery_own', 'fumble_recovery_opp', 'fumble_recovery_yards_opp', 'fumble_recovery_tds', 'def_tackles_solo', 'def_tackles_with_assist', 'def_tackle_assists', 'def_tackles_for_loss', 'def_fumbles_forced', 'def_sacks', 'def_sack_yards', 'def_qb_hits', 'def_interceptions', 'def_interception_yards', 'def_pass_defended', 'def_tds', 'def_safeties', 'punt_returns', 'punt_return_yards', 'kickoff_returns', 'kickoff_return_yards', 'fg_made', 'fg_att', 'fg_made_0_19', 'fg_made_20_29', 'fg_made_30_39', 'fg_made_40_49', 'fg_made_50_59', 'fg_made_60_', 'fg_missed_0_19', 'fg_missed_20_29', 'fg_missed_30_39', 'fg_missed_40_49', 'fg_missed_50_59', 'fg_missed_60_', 'fg_made_distance', 'pat_made', 'pat_att'];
// Counted from play-by-play or joined from other tables.
const EXTRA = ['blocked_kicks', 'st_fum_rec', 'st_ff', 'offense_snaps', 'team_snaps', 'defense_snaps', 'team_def_snaps', 'team_targets', 'team_carries', 'team_air_yards', 'rec_0_4', 'rec_5_9', 'rec_10_19', 'rec_20_29', 'rec_30_39', 'rec_40p', 'pass_td_40p', 'pass_td_50p', 'rush_td_40p', 'rush_td_50p', 'rec_td_40p', 'rec_td_50p', 'pick_six', 'rz_targets', 'rz_carries', 'rz_attempts', 'gl_carries', 'ez_targets', 'deep_targets', 'points_allowed', 'yards_allowed',
  // What an average player would have done with the same targets, throws and carries.
  'x_rec', 'x_rec_yd', 'x_rec_td', 'x_rec_fd', 'x_rush_yd', 'x_rush_td', 'x_rush_fd', 'x_cmp', 'x_pass_yd', 'x_pass_td', 'x_pass_fd', 'x_pass_int'];

async function buildSeason(season) {
  const ids = [];
  const idIndex = new Map();
  const pid = (id, make) => {
    if (!idIndex.has(id)) { idIndex.set(id, ids.length); ids.push(make()); }
    return idIndex.get(id);
  };
  const rows = [];
  const byKey = new Map();
  const teamWeek = new Map();
  const url = (group, file) => download(`${NFLVERSE}/${group}/${file}`);

  await readCsv(await url('stats_player', `stats_player_week_${season}.csv`), (g) => {
    const id = g('player_id');
    const p = pos(g('position'));
    if (!id || !FANTASY.has(p)) return;
    const person = people.get(id);
    const row = {
      player: pid(id, () => ({ id, n: g('player_display_name') || g('player_name'), p, b: person?.b || undefined, y: person?.y || undefined })),
      week: num(g('week')), team: team(g('team')), opp: team(g('opponent_team')), post: g('season_type') === 'POST' ? 1 : 0, s: {},
    };
    for (const c of COPY) { const v = num(g(c)); if (v) row.s[c] = round(v); }
    const blocks = num(g('def_punt_blocks')) + num(g('def_pat_blocks')) + num(g('def_fg_blocks'));
    if (blocks) row.s.blocked_kicks = blocks;
    // Leagues score a blocked field goal as a miss from that distance.
    for (const d of g('fg_blocked_list').split(';').map(Number)) if (d) { const c = d >= 60 ? 'fg_missed_60_' : d >= 50 ? 'fg_missed_50_59' : d >= 40 ? 'fg_missed_40_49' : d >= 30 ? 'fg_missed_30_39' : d >= 20 ? 'fg_missed_20_29' : 'fg_missed_0_19'; row.s[c] = (row.s[c] ?? 0) + 1; }
    rows.push(row);
    byKey.set(`${id}|${row.week}`, row);
  });

  // Team defenses, scored as one player per team.
  const teams = new Map();
  await readCsv(await url('stats_team', `stats_team_week_${season}.csv`), (g) => {
    const s = {};
    for (const c of COPY) { const v = num(g(c)); if (v) s[c] = round(v); }
    s.blocked_kicks = num(g('def_punt_blocks')) + num(g('def_pat_blocks')) + num(g('def_fg_blocks'));
    teams.set(`${team(g('team'))}|${num(g('week'))}`, { s, opp: team(g('opponent_team')), post: g('season_type') === 'POST' ? 1 : 0 });
  });
  const allowed = new Map();
  for (const g of games) if (g.season === season && g.hs !== null) {
    allowed.set(`${g.home}|${g.week}`, g.as);
    allowed.set(`${g.away}|${g.week}`, g.hs);
  }
  for (const [key, t] of teams) {
    const [abbr, w] = key.split('|');
    const opp = teams.get(`${t.opp}|${w}`);
    const s = {};
    for (const c of ['def_sacks', 'def_sack_yards', 'def_interceptions', 'def_interception_yards', 'fumble_recovery_opp', 'fumble_recovery_yards_opp', 'def_fumbles_forced', 'def_safeties', 'def_tds', 'special_teams_tds', 'def_pass_defended', 'def_tackles_for_loss', 'def_qb_hits', 'def_tackles_solo', 'def_tackle_assists', 'def_tackles_with_assist', 'blocked_kicks', 'fumble_recovery_tds', 'punt_return_yards', 'kickoff_return_yards']) if (t.s[c]) s[c] = t.s[c];
    s.points_allowed = allowed.get(key) ?? 0;
    // Sack yards are negative in nflverse, so they reduce net yards.
    s.yards_allowed = opp ? (opp.s.passing_yards ?? 0) + (opp.s.rushing_yards ?? 0) - Math.abs(opp.s.sack_yards_lost ?? 0) : 0;
    rows.push({ player: pid(abbr, () => ({ id: abbr, n: `${abbr} Defense`, p: 'DEF' })), week: +w, team: abbr, opp: t.opp, post: t.post, s });
    teamWeek.set(key, { targets: t.s.targets ?? 0, carries: t.s.carries ?? 0, air: t.s.receiving_air_yards ?? 0 });
  }

  try {
    await readCsv(await url('snap_counts', `snap_counts_${season}.csv`), (g) => {
      const row = byKey.get(`${pfrToGsis.get(g('pfr_player_id'))}|${num(g('week'))}`);
      if (!row) return;
      const off = num(g('offense_snaps')); const op = num(g('offense_pct'));
      const def = num(g('defense_snaps')); const dp = num(g('defense_pct'));
      if (off && op) { row.s.offense_snaps = off; row.s.team_snaps = Math.round(off / op); }
      if (def && dp) { row.s.defense_snaps = def; row.s.team_def_snaps = Math.round(def / dp); }
    });
  } catch (e) { warnings.push(`snaps ${season}: ${e.message}`); }

  // Play-by-play: situational splits, plus stats nflverse does not total.
  const plays = { week: [], team: [], opp: [], qtr: [], down: [], dist: [], yl: [], diff: [], secs: [], flags: [], type: [], passer: [], rusher: [], target: [], air: [], yac: [], yards: [], epa: [], loc: [], gap: [] };
  const pIds = []; const pIndex = new Map();
  const ref = (id) => {
    if (!id) return -1;
    if (!pIndex.has(id)) { pIndex.set(id, pIds.length); pIds.push(id); }
    return pIndex.get(id);
  };
  const LOC = { left: 1, middle: 2, right: 3 };
  const GAP = { end: 1, guard: 2, tackle: 3 };
  // Sleeper's team defense rules, checked against its own 2026 totals: sacks count even when no single player gets one,
  // special teams fumbles are separate, and points the other side's defense scored are not held against this one.
  const defense = new Map();
  for (const r of rows) if (ids[r.player].p === 'DEF') { defense.set(`${r.team}|${r.week}`, r.s); for (const c of ['def_sacks', 'fumble_recovery_opp', 'def_fumbles_forced']) r.s[c] = 0; }
  const teamPlay = (g) => {
    if (g('play_deleted') === '1') return;
    const week = num(g('week')); const has = team(g('posteam')); const other = team(g('defteam')); const kick = ['kickoff', 'punt', 'field_goal', 'extra_point'].includes(g('play_type')) || g('special') === '1';
    const add = (t, c, n = 1) => { const s = defense.get(`${t}|${week}`); if (s) s[c] = (s[c] ?? 0) + n; };
    if (num(g('sack'))) add(other, 'def_sacks');
    if (num(g('safety'))) add(has, 'points_allowed', -2);
    const scored = team(g('td_team'));
    // On a kickoff the receiving team has the ball, so a kicking team touchdown is a fumble return.
    if (num(g('touchdown')) && scored && scored !== has && g('play_type') !== 'no_play' && (!kick || g('play_type') === 'kickoff')) add(has, 'points_allowed', -6);
    for (const i of [1, 2]) {
      const lost = team(g(`fumbled_${i}_team`)); const got = team(g(`fumble_recovery_${i}_team`)); const forced = team(g(`forced_fumble_player_${i}_team`));
      if (lost && got && lost !== got) { add(got, kick ? 'st_fum_rec' : 'fumble_recovery_opp'); const r = kick && byKey.get(`${g(`fumble_recovery_${i}_player_id`)}|${week}`); if (r) r.s.st_fum_rec = (r.s.st_fum_rec ?? 0) + 1; }
      if (forced) { add(forced, kick ? 'st_ff' : 'def_fumbles_forced'); const r = kick && byKey.get(`${g(`forced_fumble_player_${i}_player_id`)}|${week}`); if (r) r.s.st_ff = (r.s.st_ff ?? 0) + 1; }
    }
  };
  await readCsv(await url('pbp', `play_by_play_${season}.csv.gz`), (g) => {
    teamPlay(g);
    // Official totals count spikes as attempts and kneel-downs as carries.
    const type = { pass: 'pass', qb_spike: 'pass', run: 'run', qb_kneel: 'run' }[g('play_type')];
    if (!type || num(g('two_point_attempt')) || g('play_deleted') === '1') return;
    const week = num(g('week'));
    const passer = g('passer_player_id'); const rusher = g('rusher_player_id'); const target = g('receiver_player_id');
    const complete = num(g('complete_pass')); const td = num(g('touchdown'));
    const passTd = num(g('pass_touchdown')); const rushTd = num(g('rush_touchdown'));
    const intr = num(g('interception')); const sack = num(g('sack'));
    const yl = num(g('yardline_100')); const air = num(g('air_yards'));
    const recYds = num(g('receiving_yards')); const rushYds = num(g('rushing_yards'));
    const add = (id, c) => { const r = byKey.get(`${id}|${week}`); if (r) r.s[c] = (r.s[c] ?? 0) + 1; };
    const expect = (id, cols, bucket) => { const r = byKey.get(`${id}|${week}`); const e = EXPECTED[bucket]; if (r && e) cols.forEach((c, i) => { if (c) r.s[c] = (r.s[c] ?? 0) + e[i]; }); };
    if (type === 'pass' && !sack) {
      if (yl <= 20 && passer) add(passer, 'rz_attempts');
      if (intr && td && !passTd) add(passer, 'pick_six');
      expect(passer, ['x_cmp', 'x_pass_yd', 'x_pass_td', 'x_pass_fd', 'x_pass_int'], passBucket(air, yl));
      if (target) {
        expect(target, ['x_rec', 'x_rec_yd', 'x_rec_td', 'x_rec_fd'], passBucket(air, yl));
        if (yl <= 20) add(target, 'rz_targets');
        if (air >= yl) add(target, 'ez_targets');
        if (air >= 20) add(target, 'deep_targets');
        if (complete) {
          add(target, recYds >= 40 ? 'rec_40p' : recYds >= 30 ? 'rec_30_39' : recYds >= 20 ? 'rec_20_29' : recYds >= 10 ? 'rec_10_19' : recYds >= 5 ? 'rec_5_9' : 'rec_0_4');
          // After a lateral the touchdown belongs to whoever ran it in, and the passer gets the whole play.
          const scorer = g('td_player_id') || target; const own = scorer === target ? recYds : num(g('lateral_receiving_yards')); const whole = num(g('passing_yards')) || recYds;
          for (const d of [40, 50]) { if (passTd && own >= d) add(scorer, `rec_td_${d}p`); if (passTd && whole >= d) add(passer, `pass_td_${d}p`); }
        }
      }
    } else if (rusher) {
      expect(rusher, [null, 'x_rush_yd', 'x_rush_td', 'x_rush_fd'], runBucket(yl, num(g('qb_scramble'))));
      if (yl <= 20) add(rusher, 'rz_carries');
      if (yl <= 5) add(rusher, 'gl_carries');
      if (rushTd && rushYds >= 40) add(rusher, 'rush_td_40p');
      if (rushTd && rushYds >= 50) add(rusher, 'rush_td_50p');
    }
    if (!passer && !rusher && !target) return;
    plays.week.push(week);
    plays.team.push(team(g('posteam'))); plays.opp.push(team(g('defteam')));
    plays.qtr.push(num(g('qtr'))); plays.down.push(num(g('down'))); plays.dist.push(num(g('ydstogo'))); plays.yl.push(yl);
    plays.diff.push(num(g('score_differential'))); plays.secs.push(num(g('half_seconds_remaining')));
    plays.type.push(sack ? 2 : type === 'pass' ? 0 : 1);
    plays.flags.push(num(g('shotgun')) | (num(g('no_huddle')) << 1) | (complete << 2) | (passTd << 3) | (rushTd << 4) | (intr << 5) | (num(g('first_down')) << 6) | (num(g('qb_hit')) << 7) | (num(g('success')) << 8) | (num(g('fumble_lost')) << 9) | (num(g('qb_scramble')) << 10));
    plays.passer.push(ref(passer)); plays.rusher.push(ref(rusher)); plays.target.push(ref(target));
    plays.air.push(air); plays.yac.push(num(g('yards_after_catch')));
    plays.yards.push(type === 'pass' && !sack ? num(g('passing_yards')) : sack ? num(g('yards_gained')) : rushYds);
    plays.epa.push(round(num(g('epa'))));
    plays.loc.push(LOC[g('pass_location')] ?? LOC[g('run_location')] ?? 0); plays.gap.push(GAP[g('run_gap')] ?? 0);
  });

  const cols = { player: [], week: [], team: [], opp: [], post: [] };
  const stats = [...COPY, ...EXTRA];
  for (const c of stats) cols[c] = [];
  for (const r of rows) {
    const tw = teamWeek.get(`${r.team}|${r.week}`);
    if (tw && ids[r.player].p !== 'DEF' && (r.s.targets || r.s.carries || r.s.offense_snaps)) {
      r.s.team_targets = tw.targets; r.s.team_carries = tw.carries; r.s.team_air_yards = tw.air;
    }
    for (const c of ['player', 'week', 'team', 'opp', 'post']) cols[c].push(r[c]);
    for (const c of stats) cols[c].push(c.startsWith('x_') ? round(r.s[c] ?? 0) : r.s[c] ?? 0);
  }
  for (const c of stats) if (!cols[c].some(Boolean)) delete cols[c];
  if (!rows.length) throw new Error(`No rows for ${season}`);

  const seasonGames = games.filter((g) => g.season === season).map(({ season: _, ...g }) => g);
  write(`stats-${season}.json`, { schema: SCHEMA, season, players: ids, cols, games: seasonGames });
  const nameOf = (id) => { const p = people.get(id); return { id, n: p?.n ?? id, p: p?.p ?? '', b: p?.b || undefined, y: p?.y || undefined }; };
  write(`plays-${season}.json`, { schema: SCHEMA, season, players: pIds.map(nameOf), cols: plays });
  return Math.max(...rows.map((r) => r.week));
}

const seasons = [];
let lastWeek = 0;
for (let s = current; s >= FIRST; s--) {
  const path = join(OUT, `stats-${s}.json`);
  // Last season is rebuilt too until it is well over, since stats get corrected.
  if (s < current && existsSync(path) && existsSync(join(OUT, `plays-${s}.json`)) && readFileSync(path, 'utf8').slice(0, 40).includes(`"schema":${SCHEMA},`)) { seasons.push(s); continue; }
  try {
    const w = await buildSeason(s);
    if (s === current) lastWeek = w;
    seasons.push(s);
  } catch (e) {
    if (s === current) throw e;
    warnings.push(`season ${s}: ${e.message}`);
  }
}

/* ---------- players, keyed by Sleeper id ---------- */
const players = {};
const fpToSleeper = new Map();
await readCsv(await dpFile('db_playerids.csv'), (g) => {
  const id = g('sleeper_id');
  if (!id) return;
  if (g('fantasypros_id')) fpToSleeper.set(g('fantasypros_id'), id);
  const p = pos(g('position'));
  if (!FANTASY.has(p)) return;
  players[id] = { n: g('name'), p, t: team(g('team')), b: g('birthdate') || undefined, y: num(g('draft_year')) || undefined, g: g('gsis_id') || undefined, d: num(g('draft_ovr')) || undefined };
});
const gsisToSleeper = new Map();
const unlinked = [];
await readCsv(await download(`${NFLVERSE}/rosters/roster_${current}.csv`), (g) => {
  const gs = g('gsis_id');
  const p = pos(g('position'));
  let id = g('sleeper_id');
  if (!FANTASY.has(p)) return;
  if (!id && gs) id = Object.keys(players).find((k) => players[k].g === gs) ?? '';
  if (!id) { if (gs) unlinked.push({ gs, n: g('full_name'), p, t: team(g('team')), b: g('birth_date') || undefined, y: num(g('rookie_year')) || undefined, st: g('status') || undefined }); return; }
  players[id] = { ...players[id], n: g('full_name'), p: players[id]?.p ?? p, t: team(g('team')), b: g('birth_date') || players[id]?.b, y: num(g('rookie_year')) || players[id]?.y, g: gs || players[id]?.g, st: g('status') || undefined };
});
for (const [id, p] of Object.entries(players)) if (p.g) gsisToSleeper.set(p.g, id);
for (const t of new Set(games.filter((g) => g.season === current).flatMap((g) => [g.home, g.away]))) players[t] = { n: `${t} Defense`, p: 'DEF', t, g: t };

try {
  await readCsv(await download(`${NFLVERSE}/injuries/injuries_${current}.csv`), (g) => {
    const id = gsisToSleeper.get(g('gsis_id'));
    if (!id || num(g('week')) < Math.min(...(upcoming.length ? upcoming : [99]))) return;
    if (g('report_status')) players[id].inj = [g('report_status'), g('report_primary_injury')].filter(Boolean).join(', ');
  });
} catch (e) { warnings.push(`injuries: ${e.message}`); }

// Depth charts: o is a player's place in line at their position, 0 for the starter. The file holds every day of the
// season, newest first, so its first part is enough.
try {
  const r = await fetch(`${NFLVERSE}/depth_charts/depth_charts_${current}.csv`, { headers: { range: 'bytes=0-1999999' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${r.status}`);
  const part = join(tmp, 'depth.csv'); const text = await r.text(); writeFileSync(part, text.slice(0, text.lastIndexOf('\n')));
  const line = new Map(); let newest = '';
  await readCsv(part, (g) => {
    newest ||= g('dt'); const id = gsisToSleeper.get(g('gsis_id')); const p = pos(g('pos_abb'));
    if (g('dt') !== newest || g('pos_abb') === 'FB' || !players[id] || players[id].p !== p || !['QB', 'RB', 'WR', 'TE'].includes(p)) return;
    const k = `${g('team')}|${p}`; line.set(k, [...(line.get(k) ?? []), [num(g('pos_rank')) + num(g('pos_slot')) / 100, id]]);
  });
  if (line.size < 100) throw new Error(`only ${line.size} position groups`);
  for (const list of line.values()) [...new Set(list.sort((a, b) => a[0] - b[0]).map((x) => x[1]))].forEach((id, i) => { players[id].o = i; });
} catch (e) { warnings.push(`depth charts: ${e.message}`); }

// Sleeper asks for this list to be fetched at most once a day, so it is kept on disk.
try {
  const path = join(OUT, 'sleeper-names.json');
  const today = new Date().toISOString().slice(0, 10);
  if (!existsSync(path) || JSON.parse(readFileSync(path, 'utf8')).day !== today) {
    const all = await (await get('https://api.sleeper.app/v1/players/nfl', 2)).json();
    const slim = {};
    for (const [id, p] of Object.entries(all)) {
      const ps = pos(p.position ?? p.fantasy_positions?.[0] ?? '');
      if (FANTASY.has(ps) && p.full_name) slim[id] = [p.full_name, ps, team(p.team ?? ''), p.injury_status || '', p.active ? 1 : 0, (p.fantasy_positions ?? []).map(pos).join('/')];
    }
    writeFileSync(path, JSON.stringify({ day: today, players: slim }));
  }
  for (const [id, [n, p, t, inj, active, fp]] of Object.entries(JSON.parse(readFileSync(path, 'utf8')).players)) {
    if (!players[id]) { if (active) players[id] = { n, p, t }; else continue; }
    if (inj && !players[id].inj) players[id].inj = inj;
    const multi = [...new Set(fp.split('/').filter((x) => FANTASY.has(x)))];
    if (multi.length > 1) players[id].fp = multi;
  }
} catch (e) { warnings.push(`Sleeper player list: ${e.message}`); }

// Undrafted rookies often have no Sleeper id in the roster file. Position, team, surname and first initial find them,
// but only when exactly one player fits.
{
  const key = (n, p, t) => { const w = n.toLowerCase().replace(/[^a-z ]/g, '').replace(/ (jr|sr|ii|iii|iv|v)$/, '').split(' '); return `${w[0][0]}|${w.slice(1).join('')}|${p}|${t}`; };
  const open = new Map();
  for (const [id, x] of Object.entries(players)) if (!x.g && x.t && x.p !== 'DEF') { const k = key(x.n, x.p, x.t); open.set(k, [...(open.get(k) ?? []), id]); }
  for (const r of unlinked) {
    const ids = open.get(key(r.n, r.p, r.t)) ?? [];
    if (ids.length !== 1 || players[ids[0]].g) continue;
    Object.assign(players[ids[0]], { g: r.gs, b: players[ids[0]].b ?? r.b, y: players[ids[0]].y ?? r.y, st: r.st });
    gsisToSleeper.set(r.gs, ids[0]);
  }
}

/* ---------- market values ---------- */
let valueDate = '';
await readCsv(await dpFile('values-players.csv'), (g) => {
  const id = fpToSleeper.get(g('fp_id'));
  valueDate = g('scrape_date');
  if (id && players[id]) { players[id].v1 = num(g('value_1qb')); players[id].v2 = num(g('value_2qb')); }
});
const picks = {};
await readCsv(await dpFile('values.csv'), (g) => {
  if (g('pos') === 'PICK') picks[g('player')] = [num(g('value_1qb')), num(g('value_2qb'))];
});
if (Object.values(players).filter((p) => p.v1).length < 200) throw new Error('Too few player values matched');

// Experts' rest-of-season order within each position, 0 for the best. They leave out players who are done for the year.
try {
  const ranks = {}; let newest = '';
  await readCsv(await dpFile('db_fpecr_latest.csv'), (g) => {
    if (g('page_type') !== 'redraft-overall') return;
    const id = fpToSleeper.get(g('id')); const e = Number(g('ecr')); newest = g('scrape_date');
    if (id && players[id] && e) (ranks[players[id].p] ??= []).push([e, id]);
  });
  for (const list of Object.values(ranks)) list.sort((a, b) => a[0] - b[0]).forEach(([, id], i) => { players[id].r = i; });
  if (Object.values(ranks).flat().length < 150) throw new Error(`only ${Object.values(ranks).flat().length} players ranked on ${newest}`);
} catch (e) { warnings.push(`rest-of-season ranks: ${e.message}`); }

// From January to the draft the source lists the coming picks by slot only. Early, mid and late come from the history.
let past = keepTiers({ weeks: [valueDate], players: {}, picks: Object.fromEntries(Object.entries(picks).map(([k, v]) => [k, v.map((x) => [x])])) });
try { past = await buildHistory(OUT, current, fpToSleeper, players); } catch (e) { warnings.push(`value history: ${e.message}`); }
for (const [k, v] of Object.entries(past.picks)) if (!picks[k] && v[0].at(-1) && v[1].at(-1)) picks[k] = v.map((x) => x.at(-1));

const listed = structuredClone(picks); // the trade market is learned against prices without Dynasty Dealer's
let dealer = false;
try {
  const j = await (await get('https://www.dynastydealer.com/api/player-values', 2)).json();
  // Its dynasty prices are superflex whatever the options say, and fall off far more slowly than
  // DynastyProcess's. Matching rank for rank puts both on one scale before they are averaged.
  const scale = Object.values(players).map((p) => p.v2 ?? 0).filter(Boolean).sort((a, b) => b - a);
  const price = (p) => Number(p.current_value ?? p.base_value) || 0;
  const ranked = (j.players ?? []).filter((p) => p.position !== 'PICK' && price(p) > 0).sort((a, b) => price(b) - price(a));
  const onScale = (i) => scale[i] ?? 1;
  let n = 0;
  ranked.forEach((p, i) => {
    const to = players[p.sleeper_id];
    // Tight ends are priced for a half-point premium, which the app adds itself when a league has one.
    if (to) { to.dd = Math.round(onScale(i) * (p.position === 'TE' ? 0.85 : 1)); n++; }
  });
  const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];
  for (const p of j.players ?? []) {
    const m = /^pick_(\d{4})_(\d)_(early|mid|late)$/.exec(p.sleeper_id ?? '');
    if (!m) continue;
    const [, year, round, tier] = m;
    const name = (y) => [`${y} ${tier[0].toUpperCase()}${tier.slice(1)} ${ORD[round]}`, `${y} ${ORD[round]}`];
    const known = name(year).map((k) => picks[k]).find(Boolean);
    const before = name(year - 1).map((k) => picks[k]).find(Boolean);
    const base = known ?? before?.map((v) => v * 0.9);
    if (!base) continue;
    const dd = onScale(ranked.filter((x) => price(x) > price(p)).length);
    picks[name(year)[0]] = [Math.round(base[0]), Math.round(base[1] ** 0.7 * dd ** 0.3)];
  }
  dealer = n > 100;
  if (!dealer) warnings.push(`Dynasty Dealer: only ${n} players matched`);
} catch (e) { warnings.push(`Dynasty Dealer: ${e.message}`); }

// Drop long-retired players nobody can roster, to keep the file small.
const recent = new Set();
for (const s of seasons.filter((x) => x >= current - 1)) for (const p of JSON.parse(readFileSync(join(OUT, `stats-${s}.json`), 'utf8')).players) recent.add(p.id);
for (const [id, p] of Object.entries(players)) if (!p.v1 && !p.dd && !p.st && !recent.has(p.g) && !(p.y >= current - 1) && !p.t) delete players[id];

let trades = 0;
try {
  const m = await buildMarket(OUT, JSON.parse(readFileSync(join(OUT, 'history.json'), 'utf8')), players, { ...picks, ...listed }, fileURLToPath(new URL('market-seed.json.gz', import.meta.url)), !upcoming.length || Math.min(...upcoming) > 14);
  for (const [id, v] of Object.entries(m.players)) players[id].m = v;
  Object.assign(picks, m.picks);
  trades = m.trades;
} catch (e) { warnings.push(`trade market: ${e.message}`); }
try { warnings.push(...await buildCareers(OUT, seasons, current, (group, file) => download(`${NFLVERSE}/${group}/${file}`))); } catch (e) { warnings.push(`careers: ${e.message}`); }
try { await buildProspects(OUT, current, download); } catch (e) { warnings.push(`prospects: ${e.message}`); }
// Next season's schedule, empty until the league publishes it in May.
write('next.json', { season: current + 1, games: games.filter((g) => g.season === current + 1).map(({ season: _, ...g }) => g) });
write('players.json', { players, picks });
write('meta.json', { built: new Date().toISOString(), season: current, week: lastWeek, nextWeek: upcoming.length ? Math.min(...upcoming) : null, seasons: seasons.sort((a, b) => b - a), valueDate, dealer, trades, warnings });
rmSync(tmp, { recursive: true, force: true });
for (const w of warnings) console.warn('warning:', w);
console.log(`Built through ${current} week ${lastWeek}. ${Object.keys(players).length} players, ${Object.values(players).filter((p) => p.v1).length} with market values.`, statSync(join(OUT, 'players.json')).size);
