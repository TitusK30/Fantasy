/** The stats explorer's engine: filter weekly rows (or single plays), group them, and compute any stat. */
import { loadPlays, loadStats, type Game, type Plays, type SeasonStats, type StatPlayer } from './data';
import { expectedRow, type Rule } from './scoring';

/* ---------- stat catalog ---------- */
type Sum = (col: string) => number;
export interface Stat { id: string; label: string; short: string; group: string; dec: number; rate: boolean; pct?: boolean; deps: string[]; fn: (s: Sum) => number }
export const STATS: Stat[] = [];
const div = (a: number, b: number) => (b ? a / b : NaN);
let group = '';
const count = (id: string, label: string, short: string, deps: string[] = [id], dec = 0) => STATS.push({ id, label, short, group, dec, rate: false, deps, fn: (s) => deps.reduce((t, d) => t + s(d), 0) });
const rate = (id: string, label: string, short: string, num: string[], den: string[], dec = 1, pct = false) =>
  STATS.push({ id, label, short, group, dec, rate: true, pct, deps: [...num, ...den], fn: (s) => div(num.reduce((t, d) => t + s(d), 0), den.reduce((t, d) => t + s(d), 0)) * (pct ? 100 : 1) });

group = 'Fantasy';
count('fpts', 'Fantasy points', 'FPTS', ['fpts'], 1);
STATS.push({ id: 'fppg', label: 'Fantasy points per game', short: 'FP/G', group, dec: 1, rate: true, deps: ['fpts', 'games'], fn: (s) => div(s('fpts'), s('games')) });
STATS.push({ id: 'fp_sd', label: 'Week-to-week swing (std. dev.)', short: 'SWING', group, dec: 1, rate: true, deps: ['fpts', 'fpts_sq', 'games'], fn: (s) => (s('games') > 1 ? Math.sqrt(Math.max(0, s('fpts_sq') / s('games') - (s('fpts') / s('games')) ** 2)) : NaN) });
STATS.push({ id: 'fp_max', label: 'Best game', short: 'BEST', group, dec: 1, rate: true, deps: ['fpts_max'], fn: (s) => s('fpts_max') });
rate('boom', 'Games with 20+ points', '20+ %', ['boom'], ['games'], 0, true);
rate('bust', 'Games under 8 points', '<8 %', ['bust'], ['games'], 0, true);
STATS.push({ id: 'fp_opp', label: 'Fantasy points per opportunity', short: 'FP/OPP', group, dec: 2, rate: true, deps: ['fpts', 'targets', 'carries', 'attempts'], fn: (s) => div(s('fpts'), s('targets') + s('carries') + s('attempts')) });
STATS.push({ id: 'xfppg', label: 'Expected points per game, from usage', short: 'XFP/G', group, dec: 1, rate: true, deps: ['xfpts', 'games'], fn: (s) => div(s('xfpts'), s('games')) });
STATS.push({ id: 'fpoe', label: 'Points over expected per game', short: 'FPOE/G', group, dec: 1, rate: true, deps: ['fpts', 'xfpts', 'games'], fn: (s) => div(s('fpts') - s('xfpts'), s('games')) });
STATS.push({ id: 'games', label: 'Games', short: 'G', group, dec: 0, rate: true, deps: ['games'], fn: (s) => s('games') });
group = 'Usage';
rate('snap_pct', 'Offensive snap share', 'SNAP %', ['offense_snaps'], ['team_snaps'], 0, true);
count('offense_snaps', 'Offensive snaps', 'SNAPS');
rate('target_share', 'Target share', 'TGT %', ['targets'], ['team_targets'], 1, true);
rate('carry_share', 'Carry share', 'CAR %', ['carries'], ['team_carries'], 1, true);
rate('air_share', 'Air yards share', 'AIR %', ['receiving_air_yards'], ['team_air_yards'], 1, true);
STATS.push({ id: 'wopr', label: 'Weighted opportunity (WOPR)', short: 'WOPR', group, dec: 2, rate: true, deps: ['targets', 'team_targets', 'receiving_air_yards', 'team_air_yards'], fn: (s) => 1.5 * div(s('targets'), s('team_targets')) + 0.7 * div(s('receiving_air_yards'), s('team_air_yards')) });
count('touches', 'Touches', 'TCH', ['carries', 'receptions']);
count('opps', 'Carries + targets', 'OPP', ['carries', 'targets']);
count('scrimmage', 'Scrimmage yards', 'SCRIM', ['rushing_yards', 'receiving_yards']);
count('total_tds', 'Rush + receiving TDs', 'TD', ['rushing_tds', 'receiving_tds']);
rate('td_rate', 'TDs per touch', 'TD/TCH %', ['rushing_tds', 'receiving_tds'], ['carries', 'receptions'], 1, true);
group = 'Red zone';
count('rz_targets', 'Red zone targets', 'RZ TGT'); count('rz_carries', 'Red zone carries', 'RZ CAR'); count('gl_carries', 'Carries inside the 5', 'GL CAR');
count('ez_targets', 'End zone targets', 'EZ TGT'); count('rz_attempts', 'Red zone pass attempts', 'RZ ATT'); count('rz_opps', 'Red zone opportunities', 'RZ OPP', ['rz_targets', 'rz_carries']);
group = 'Receiving';
count('targets', 'Targets', 'TGT'); count('receptions', 'Receptions', 'REC'); count('receiving_yards', 'Receiving yards', 'REC YD'); count('receiving_tds', 'Receiving TDs', 'REC TD');
rate('catch_rate', 'Catch rate', 'CATCH %', ['receptions'], ['targets'], 1, true); rate('ypr', 'Yards per catch', 'Y/REC', ['receiving_yards'], ['receptions']); rate('ypt', 'Yards per target', 'Y/TGT', ['receiving_yards'], ['targets']);
rate('adot', 'Average depth of target', 'ADOT', ['receiving_air_yards'], ['targets']); count('receiving_air_yards', 'Receiving air yards', 'AIR YD'); count('receiving_yards_after_catch', 'Yards after catch', 'YAC');
rate('yac_rec', 'YAC per catch', 'YAC/R', ['receiving_yards_after_catch'], ['receptions']); count('deep_targets', 'Deep targets (20+ yds)', 'DEEP'); count('receiving_20', 'Catches of 20+ yards', '20+ REC'); count('receiving_first_downs', 'Receiving first downs', 'REC 1D');
count('receiving_epa', 'Receiving EPA', 'REC EPA', ['receiving_epa'], 1); rate('epa_tgt', 'EPA per target', 'EPA/TGT', ['receiving_epa'], ['targets'], 2); rate('racr', 'Receiving yards per air yard', 'RACR', ['receiving_yards'], ['receiving_air_yards'], 2);
group = 'Rushing';
count('carries', 'Carries', 'CAR'); count('rushing_yards', 'Rushing yards', 'RUSH YD'); count('rushing_tds', 'Rushing TDs', 'RUSH TD'); rate('ypc', 'Yards per carry', 'Y/CAR', ['rushing_yards'], ['carries']);
count('rushing_10', 'Runs of 10+ yards', '10+ RUN'); count('rushing_20', 'Runs of 20+ yards', '20+ RUN'); rate('explosive_run', 'Runs of 10+ yards, rate', '10+ %', ['rushing_10'], ['carries'], 1, true); count('rushing_first_downs', 'Rushing first downs', 'RUSH 1D');
count('rushing_epa', 'Rushing EPA', 'RUSH EPA', ['rushing_epa'], 1); rate('epa_car', 'EPA per carry', 'EPA/CAR', ['rushing_epa'], ['carries'], 2);
group = 'Passing';
count('attempts', 'Pass attempts', 'ATT'); count('completions', 'Completions', 'CMP'); count('passing_yards', 'Passing yards', 'PASS YD'); count('passing_tds', 'Passing TDs', 'PASS TD'); count('passing_interceptions', 'Interceptions thrown', 'INT');
rate('cmp_pct', 'Completion rate', 'CMP %', ['completions'], ['attempts'], 1, true); rate('ypa', 'Yards per attempt', 'Y/ATT', ['passing_yards'], ['attempts']); rate('pass_td_rate', 'TD rate', 'TD %', ['passing_tds'], ['attempts'], 1, true); rate('int_rate', 'Interception rate', 'INT %', ['passing_interceptions'], ['attempts'], 1, true);
rate('pass_adot', 'Average throw depth', 'THROW', ['passing_air_yards'], ['attempts']); count('passing_20', 'Completions of 20+ yards', '20+ CMP'); count('sacks_suffered', 'Sacks taken', 'SACKED'); count('passing_first_downs', 'Passing first downs', 'PASS 1D');
count('passing_epa', 'Passing EPA', 'PASS EPA', ['passing_epa'], 1); rate('epa_drop', 'EPA per dropback', 'EPA/DB', ['passing_epa'], ['attempts', 'sacks_suffered'], 2);
group = 'Kicking and returns';
count('fg_made', 'Field goals made', 'FGM'); count('fg_att', 'Field goals tried', 'FGA'); rate('fg_pct', 'Field goal rate', 'FG %', ['fg_made'], ['fg_att'], 1, true); count('fg_50', 'Field goals of 50+', '50+ FG', ['fg_made_50_59', 'fg_made_60_']); count('pat_made', 'Extra points made', 'XPM');
count('kickoff_return_yards', 'Kick return yards', 'KR YD'); count('punt_return_yards', 'Punt return yards', 'PR YD'); count('special_teams_tds', 'Return TDs', 'RET TD'); count('fumbles_lost_total', 'Fumbles lost', 'FUM L');
group = 'Defense';
count('tackles', 'Total tackles', 'TKL', ['def_tackles_solo', 'def_tackles_with_assist', 'def_tackle_assists']); count('solo', 'Solo tackles', 'SOLO', ['def_tackles_solo', 'def_tackles_with_assist']); count('def_tackles_for_loss', 'Tackles for loss', 'TFL'); count('def_sacks', 'Sacks', 'SACK', ['def_sacks'], 1);
count('def_qb_hits', 'QB hits', 'QB HIT'); count('def_interceptions', 'Interceptions', 'DEF INT'); count('def_pass_defended', 'Passes defended', 'PD'); count('def_fumbles_forced', 'Forced fumbles', 'FF'); rate('def_snap_pct', 'Defensive snap share', 'DSNAP %', ['defense_snaps'], ['team_def_snaps'], 0, true);
count('points_allowed', 'Points allowed (team defense)', 'PTS ALW'); count('yards_allowed', 'Yards allowed (team defense)', 'YDS ALW');

export const statById = new Map(STATS.map((s) => [s.id, s]));
export const GROUPS = [...new Set(STATS.map((s) => s.group))];
export const DEFAULT_COLS: Record<string, string[]> = {
  ALL: ['games', 'fpts', 'fppg', 'opps', 'scrimmage', 'total_tds'], QB: ['games', 'fpts', 'fppg', 'passing_yards', 'passing_tds', 'passing_interceptions', 'epa_drop', 'rushing_yards'],
  RB: ['games', 'fpts', 'fppg', 'snap_pct', 'carries', 'rushing_yards', 'ypc', 'targets', 'rz_opps'], WR: ['games', 'fpts', 'fppg', 'targets', 'target_share', 'receptions', 'receiving_yards', 'adot', 'receiving_tds'],
  TE: ['games', 'fpts', 'fppg', 'targets', 'target_share', 'receptions', 'receiving_yards', 'receiving_tds'], K: ['games', 'fpts', 'fppg', 'fg_made', 'fg_att', 'fg_pct', 'fg_50'], DEF: ['games', 'fpts', 'fppg', 'def_sacks', 'def_interceptions', 'points_allowed', 'yards_allowed'],
  DL: ['games', 'fpts', 'fppg', 'tackles', 'def_sacks', 'def_qb_hits', 'def_snap_pct'], LB: ['games', 'fpts', 'fppg', 'tackles', 'solo', 'def_sacks', 'def_snap_pct'], DB: ['games', 'fpts', 'fppg', 'tackles', 'solo', 'def_interceptions', 'def_pass_defended'],
};

/* ---------- query ---------- */
export type Unit = 'season' | 'range' | 'game' | 'team' | 'against';
export interface Situation { downs: number[]; qtrs: number[]; distMin?: number; distMax?: number; zone: '' | 'rz' | 'gl' | 'own' | 'mid'; score: '' | 'lead' | 'trail' | 'close'; formation: '' | 'gun' | 'under'; tempo: '' | 'yes' | 'no'; twoMin: boolean; loc: number[]; depthMin?: number; depthMax?: number; gap: number[] }
export interface StatFilter { stat: string; op: '>=' | '<='; value: number }
export interface Query {
  unit: Unit; seasonFrom: number; seasonTo: number; weekFrom: number; weekTo: number; games: 'reg' | 'post' | 'all';
  pos: string[]; teams: string[]; opps: string[]; venue: '' | 'home' | 'away'; roof: '' | 'indoor' | 'outdoor'; result: '' | 'win' | 'loss'; line: '' | 'fav' | 'dog'; cold: boolean; windy: boolean;
  names: string[]; roster: string; rookies: boolean; ageMin?: number; ageMax?: number; minGames: number; stats: StatFilter[]; per: 'total' | 'game'; sit: Situation;
}
export const noSituation = (): Situation => ({ downs: [], qtrs: [], zone: '', score: '', formation: '', tempo: '', twoMin: false, loc: [], gap: [] });
export const newQuery = (season: number): Query => ({
  unit: 'season', seasonFrom: season, seasonTo: season, weekFrom: 1, weekTo: 22, games: 'reg', pos: ['QB', 'RB', 'WR', 'TE'], teams: [], opps: [], venue: '', roof: '', result: '', line: '', cold: false, windy: false,
  names: [], roster: '', rookies: false, minGames: 1, stats: [], per: 'total', sit: noSituation(),
});
export const hasSituation = (s: Situation) => JSON.stringify(s) !== JSON.stringify(noSituation());
export interface Result { key: string; id: string; name: string; pos: string; team: string; season: number; week?: number; opp?: string; sum: Sum; value: (stat: string) => number; games: number }

/** Stats that single plays can answer. The rest show as blank while a play filter is on. */
const PLAY_COLS = new Set(['games', 'fpts', 'fpts_sq', 'fpts_max', 'boom', 'bust', 'completions', 'attempts', 'passing_yards', 'passing_tds', 'passing_interceptions', 'sacks_suffered', 'passing_air_yards', 'passing_first_downs', 'passing_epa', 'passing_20', 'passing_40', 'carries', 'rushing_yards', 'rushing_tds', 'rushing_first_downs', 'rushing_epa', 'rushing_10', 'rushing_20', 'rushing_40', 'receptions', 'targets', 'receiving_yards', 'receiving_tds', 'receiving_air_yards', 'receiving_yards_after_catch', 'receiving_first_downs', 'receiving_epa', 'receiving_20', 'receiving_40', 'rz_targets', 'rz_carries', 'rz_attempts', 'gl_carries', 'ez_targets', 'deep_targets', 'team_targets', 'team_carries', 'team_air_yards', 'fumbles_lost_total']);

interface Table { season: number; players: StatPlayer[]; n: number; col: (c: string) => ArrayLike<number> | undefined; player: number[]; week: number[]; team: string[]; opp: string[]; post: ArrayLike<number>; games: Map<string, GameInfo> }
interface GameInfo { home: boolean; margin: number | null; indoor: boolean; temp: number | null; wind: number | null; spread: number | null }
function gameInfo(games: Game[]) {
  const m = new Map<string, GameInfo>();
  for (const g of games) {
    const margin = g.hs === null || g.as === null ? null : g.hs - g.as;
    const shared = { indoor: g.roof === 'dome' || g.roof === 'closed', temp: g.temp, wind: g.wind };
    m.set(`${g.home}|${g.week}`, { ...shared, home: true, margin, spread: g.spread });
    m.set(`${g.away}|${g.week}`, { ...shared, home: false, margin: margin === null ? null : -margin, spread: g.spread === null ? null : -g.spread });
  }
  return m;
}
const fromStats = (s: SeasonStats): Table => ({ season: s.season, players: s.players, n: s.cols.player.length, col: (c) => s.cols[c] as number[] | undefined, player: s.cols.player, week: s.cols.week, team: s.cols.team, opp: s.cols.opp, post: s.cols.post, games: gameInfo(s.games) });

export function playMatches(c: Plays['cols'], i: number, s: Situation): boolean {
  if (s.downs.length && !s.downs.includes(c.down[i])) return false;
  if (s.qtrs.length && !s.qtrs.includes(c.qtr[i])) return false;
  if (s.distMin !== undefined && c.dist[i] < s.distMin) return false;
  if (s.distMax !== undefined && c.dist[i] > s.distMax) return false;
  const yl = c.yl[i];
  if (s.zone === 'rz' && yl > 20) return false;
  if (s.zone === 'gl' && yl > 5) return false;
  if (s.zone === 'mid' && (yl <= 20 || yl > 50)) return false;
  if (s.zone === 'own' && yl <= 50) return false;
  const d = c.diff[i];
  if (s.score === 'lead' && d <= 0) return false;
  if (s.score === 'trail' && d >= 0) return false;
  if (s.score === 'close' && Math.abs(d) > 8) return false;
  const f = c.flags[i];
  if (s.formation && (f & 1 ? 'gun' : 'under') !== s.formation) return false;
  if (s.tempo && (f & 2 ? 'yes' : 'no') !== s.tempo) return false;
  if (s.twoMin && c.secs[i] > 120) return false;
  if (s.loc.length && !s.loc.includes(c.loc[i])) return false;
  // Throw depth only describes passes, and gaps only describe runs.
  if (s.depthMin !== undefined && (c.type[i] !== 0 || c.air[i] < s.depthMin)) return false;
  if (s.depthMax !== undefined && (c.type[i] !== 0 || c.air[i] > s.depthMax)) return false;
  if (s.gap.length && (c.type[i] !== 1 || !s.gap.includes(c.gap[i]))) return false;
  return true;
}

/** Rebuild weekly rows from only the plays that match, in the same shape as the weekly table. */
export function fromPlays(p: Plays, full: SeasonStats, sit: Situation): Table {
  const c = p.cols;
  const keys = new Map<string, number>();
  const player: number[] = []; const week: number[] = []; const team: string[] = []; const opp: string[] = [];
  const cols = new Map<string, number[]>();
  const teamTotals = new Map<string, [number, number, number]>();
  const at = (who: number, i: number) => {
    const k = `${who}|${c.week[i]}`;
    let r = keys.get(k);
    if (r === undefined) { r = player.length; keys.set(k, r); player.push(who); week.push(c.week[i]); team.push(c.team[i]); opp.push(c.opp[i]); }
    return r;
  };
  const add = (r: number, col: string, v: number) => { if (!v) return; let a = cols.get(col); if (!a) cols.set(col, (a = [])); a[r] = (a[r] ?? 0) + v; };
  for (let i = 0; i < c.week.length; i++) {
    if (!playMatches(c, i, sit)) continue;
    const f = c.flags[i]; const yl = c.yl[i]; const yd = c.yards[i]; const air = c.air[i];
    const done = f & 4 ? 1 : 0; const ptd = f & 8 ? 1 : 0; const rtd = f & 16 ? 1 : 0; const first = f & 64 ? 1 : 0;
    const tk = `${c.team[i]}|${c.week[i]}`;
    const tt = teamTotals.get(tk) ?? [0, 0, 0]; teamTotals.set(tk, tt);
    if (c.type[i] === 1) {
      if (c.rusher[i] < 0) continue;
      const r = at(c.rusher[i], i); tt[1]++;
      add(r, 'carries', 1); add(r, 'rushing_yards', yd); add(r, 'rushing_tds', rtd); add(r, 'rushing_first_downs', first); add(r, 'rushing_epa', c.epa[i]);
      add(r, 'rushing_10', +(yd >= 10)); add(r, 'rushing_20', +(yd >= 20)); add(r, 'rushing_40', +(yd >= 40)); add(r, 'rz_carries', +(yl <= 20)); add(r, 'gl_carries', +(yl <= 5)); add(r, 'fumbles_lost_total', f & 512 ? 1 : 0);
      continue;
    }
    if (c.passer[i] >= 0) {
      const q = at(c.passer[i], i);
      add(q, 'passing_epa', c.epa[i]);
      if (c.type[i] === 2) { add(q, 'sacks_suffered', 1); add(q, 'fumbles_lost_total', f & 512 ? 1 : 0); continue; }
      add(q, 'attempts', 1); add(q, 'completions', done); add(q, 'passing_yards', done * yd); add(q, 'passing_tds', ptd); add(q, 'passing_interceptions', f & 32 ? 1 : 0); add(q, 'passing_air_yards', air); add(q, 'passing_first_downs', done && first ? 1 : 0);
      add(q, 'passing_20', +(done && yd >= 20)); add(q, 'passing_40', +(done && yd >= 40)); add(q, 'rz_attempts', +(yl <= 20));
    }
    if (c.target[i] >= 0) {
      const r = at(c.target[i], i); tt[0]++; tt[2] += air;
      add(r, 'targets', 1); add(r, 'receptions', done); add(r, 'receiving_yards', done * yd); add(r, 'receiving_tds', ptd); add(r, 'receiving_air_yards', air); add(r, 'receiving_yards_after_catch', done * c.yac[i]);
      add(r, 'receiving_first_downs', done && first ? 1 : 0); add(r, 'receiving_epa', c.epa[i]); add(r, 'receiving_20', +(done && yd >= 20)); add(r, 'receiving_40', +(done && yd >= 40));
      add(r, 'rz_targets', +(yl <= 20)); add(r, 'ez_targets', +(air >= yl)); add(r, 'deep_targets', +(air >= 20)); add(r, 'fumbles_lost_total', done && f & 512 ? 1 : 0);
    }
  }
  ['team_targets', 'team_carries', 'team_air_yards'].forEach((name, k) => cols.set(name, player.map((_, r) => teamTotals.get(`${team[r]}|${week[r]}`)![k])));
  const type = new Map(full.games.map((g) => [`${g.home}|${g.week}`, g.type]));
  for (const g of full.games) type.set(`${g.away}|${g.week}`, g.type);
  const dense = new Map<string, Float64Array>();
  for (const [k, a] of cols) { const d = new Float64Array(player.length); a.forEach((v, r) => { d[r] = v; }); dense.set(k, d); }
  return { season: p.season, players: p.players, n: player.length, col: (k) => dense.get(k), player, week, team, opp, post: week.map((w, r) => (type.get(`${team[r]}|${w}`) === 'REG' ? 0 : 1)), games: gameInfo(full.games) };
}

export interface Context { rule: Rule; rosterIds?: Set<string> | null; excludeIds?: Set<string> | null }

export function aggregate(tables: Table[], q: Query, ctx: Context, playMode: boolean): Result[] {
  const names = q.names.map((n) => n.toLowerCase());
  const groups = new Map<string, { sums: Map<string, number>; r: Omit<Result, 'sum' | 'value' | 'games'>; weeks: Set<string>; last: number }>();
  // Only add up columns some stat uses.
  const need = [...new Set(STATS.flatMap((s) => s.deps))].filter((d) => !['games', 'fpts', 'xfpts', 'fpts_sq', 'fpts_max', 'boom', 'bust'].includes(d));
  const teamUnit = q.unit === 'team' || q.unit === 'against';
  for (const t of tables) {
    let i = 0;
    const get: Sum = (c) => t.col(c)?.[i] ?? 0;
    const chances = expectedRow(get);
    const cols = need.map((c) => [c, t.col(c)] as const).filter((x) => x[1]);
    const okPlayer = t.players.map((p) => {
      if (q.pos.length && !q.pos.includes(p.p)) return false;
      if (names.length && !names.some((n) => p.n.toLowerCase().includes(n))) return false;
      if (q.rookies && p.y !== t.season) return false;
      if (q.ageMin !== undefined || q.ageMax !== undefined) {
        if (!p.b) return false;
        const a = (Date.UTC(t.season, 8, 1) - Date.parse(p.b)) / 31557600000;
        if ((q.ageMin !== undefined && a < q.ageMin) || (q.ageMax !== undefined && a >= q.ageMax + 1)) return false;
      }
      if (ctx.rosterIds && !ctx.rosterIds.has(p.id)) return false;
      if (ctx.excludeIds?.has(p.id)) return false;
      return true;
    });
    for (i = 0; i < t.n; i++) {
      if (!okPlayer[t.player[i]]) continue;
      const w = t.week[i];
      if (w < q.weekFrom || w > q.weekTo) continue;
      if (q.games !== 'all' && (q.games === 'post') !== !!t.post[i]) continue;
      const team = t.team[i]; const opp = t.opp[i];
      if (q.teams.length && !q.teams.includes(team)) continue;
      if (q.opps.length && !q.opps.includes(opp)) continue;
      if (q.venue || q.roof || q.result || q.line || q.cold || q.windy) {
        const g = t.games.get(`${team}|${w}`);
        if (!g) continue;
        if (q.venue && g.home !== (q.venue === 'home')) continue;
        if (q.roof && g.indoor !== (q.roof === 'indoor')) continue;
        if (q.result && (g.margin === null || g.margin === 0 || g.margin > 0 !== (q.result === 'win'))) continue;
        if (q.line && (!g.spread || g.spread > 0 !== (q.line === 'fav'))) continue;
        if (q.cold && (g.indoor || g.temp === null || g.temp > 40)) continue;
        if (q.windy && (g.indoor || g.wind === null || g.wind < 15)) continue;
      }
      const p = t.players[t.player[i]];
      const key = q.unit === 'range' ? p.id : q.unit === 'season' ? `${p.id}|${t.season}` : q.unit === 'game' ? `${p.id}|${t.season}|${w}` : `${q.unit === 'team' ? team : opp}|${t.season}`;
      let g = groups.get(key);
      if (!g) {
        const label = q.unit === 'team' ? team : opp;
        g = { sums: new Map(), weeks: new Set(), last: -1, r: teamUnit ? { key, id: label, name: q.unit === 'team' ? label : `vs ${label}`, pos: '', team: label, season: t.season } : { key, id: p.id, name: p.n, pos: p.p, team, season: t.season, ...(q.unit === 'game' ? { week: w, opp } : {}) } };
        groups.set(key, g);
      }
      const order = t.season * 100 + w;
      if (!teamUnit && order > g.last) { g.last = order; g.r.team = team; g.r.season = t.season; }
      g.weeks.add(`${t.season}|${w}`);
      const add = (c: string, v: number) => { if (v) g.sums.set(c, (g.sums.get(c) ?? 0) + v); };
      for (const [c, a] of cols) add(c, a![i]);
      const pts = ctx.rule(get, p.p);
      add('fpts', pts); add('xfpts', ctx.rule(chances, p.p)); add('fpts_sq', pts * pts); add('boom', +(pts >= 20)); add('bust', +(pts < 8));
      g.sums.set('fpts_max', Math.max(g.sums.get('fpts_max') ?? -Infinity, pts));
    }
  }
  const out: Result[] = [];
  for (const g of groups.values()) {
    const games = g.weeks.size;
    if (games < q.minGames && q.unit !== 'game') continue;
    g.sums.set('games', games);
    const sum: Sum = (c) => g.sums.get(c) ?? 0;
    const value = (id: string) => {
      const s = statById.get(id);
      if (!s || (playMode && s.deps.some((d) => !PLAY_COLS.has(d)))) return NaN;
      const v = s.fn(sum);
      return !s.rate && q.per === 'game' ? v / games : v;
    };
    const r = { ...g.r, sum, value, games };
    if (q.stats.every((f) => { const v = value(f.stat); return Number.isFinite(v) && (f.op === '>=' ? v >= f.value : v <= f.value); })) out.push(r);
  }
  return out;
}

export async function run(q: Query, ctx: Context): Promise<Result[]> {
  const seasons: number[] = [];
  for (let s = Math.min(q.seasonFrom, q.seasonTo); s <= Math.max(q.seasonFrom, q.seasonTo); s++) seasons.push(s);
  const plays = hasSituation(q.sit);
  const tables = await Promise.all(seasons.map(async (s) => {
    const full = await loadStats(s);
    return plays ? fromPlays(await loadPlays(s), full, q.sit) : fromStats(full);
  }));
  return aggregate(tables, q, ctx, plays);
}
export const formatStat = (id: string, v: number, perGame = false) => {
  const s = statById.get(id);
  if (!s || !Number.isFinite(v)) return '–';
  const d = !s.rate && perGame ? Math.max(1, s.dec) : s.dec;
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + (s.pct ? '%' : '');
};
