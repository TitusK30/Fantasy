/** Turns a Sleeper scoring_settings object into a points function over stat rows. */
export type Scoring = Record<string, number>;
export type Row = (col: string) => number;
export type Rule = (s: Row, pos: string) => number;

const SKILL = new Set(['QB', 'RB', 'WR', 'TE']);
const IDP = new Set(['DL', 'LB', 'DB']);
const sum = (...cols: string[]): Rule => (s) => cols.reduce((t, c) => t + s(c), 0);
const forPos = (test: (p: string) => boolean, r: Rule): Rule => (s, p) => (test(p) ? r(s, p) : 0);
const def = (...cols: string[]) => forPos((p) => p === 'DEF', sum(...cols));
const idp = (...cols: string[]) => forPos((p) => IDP.has(p), sum(...cols));
const player = (...cols: string[]) => forPos((p) => p !== 'DEF', sum(...cols));
const between = (cols: string[], lo: number, hi = Infinity, test: (p: string) => boolean = () => true): Rule =>
  forPos(test, (s) => { const v = cols.reduce((t, c) => t + s(c), 0); return v >= lo && v < hi ? 1 : 0; });
const isDef = (p: string) => p === 'DEF';
const allowed = (lo: number, hi?: number) => between(['points_allowed'], lo, hi, isDef);
const yards = (lo: number, hi?: number) => between(['yards_allowed'], lo, hi, isDef);
// nflverse counts fumble-return touchdowns apart from other defensive ones.
const defTd: Rule = (s) => s('def_tds') + (s('fumble_recovery_opp') || s('st_fum_rec') ? s('fumble_recovery_tds') : 0);
const solo = ['def_tackles_solo', 'def_tackles_with_assist'];

export const RULES: Record<string, Rule> = {
  pass_yd: sum('passing_yards'), pass_td: sum('passing_tds'), pass_int: sum('passing_interceptions'), pass_2pt: sum('passing_2pt_conversions'),
  pass_att: sum('attempts'), pass_cmp: sum('completions'), pass_inc: (s) => s('attempts') - s('completions'), pass_fd: sum('passing_first_downs'),
  pass_sack: sum('sacks_suffered'), pass_cmp_40p: sum('passing_40'), pass_td_40p: sum('pass_td_40p'), pass_td_50p: sum('pass_td_50p'), pass_int_td: sum('pick_six'),
  rush_yd: sum('rushing_yards'), rush_td: sum('rushing_tds'), rush_2pt: sum('rushing_2pt_conversions'), rush_att: sum('carries'), rush_fd: sum('rushing_first_downs'),
  rush_40p: sum('rushing_40'), rush_td_40p: sum('rush_td_40p'), rush_td_50p: sum('rush_td_50p'),
  rec: sum('receptions'), rec_yd: sum('receiving_yards'), rec_td: sum('receiving_tds'), rec_2pt: sum('receiving_2pt_conversions'), rec_fd: sum('receiving_first_downs'),
  rec_0_4: sum('rec_0_4'), rec_5_9: sum('rec_5_9'), rec_10_19: sum('rec_10_19'), rec_20_29: sum('rec_20_29'), rec_30_39: sum('rec_30_39'), rec_40p: sum('rec_40p'),
  rec_td_40p: sum('rec_td_40p'), rec_td_50p: sum('rec_td_50p'),
  bonus_rec_qb: forPos((p) => p === 'QB', sum('receptions')), bonus_rec_rb: forPos((p) => p === 'RB', sum('receptions')),
  bonus_rec_wr: forPos((p) => p === 'WR', sum('receptions')), bonus_rec_te: forPos((p) => p === 'TE', sum('receptions')),
  bonus_fd_qb: forPos((p) => p === 'QB', sum('rushing_first_downs', 'receiving_first_downs')), bonus_fd_rb: forPos((p) => p === 'RB', sum('rushing_first_downs', 'receiving_first_downs')),
  bonus_fd_wr: forPos((p) => p === 'WR', sum('rushing_first_downs', 'receiving_first_downs')), bonus_fd_te: forPos((p) => p === 'TE', sum('rushing_first_downs', 'receiving_first_downs')),
  bonus_pass_yd_300: between(['passing_yards'], 300, 400), bonus_pass_yd_400: between(['passing_yards'], 400), bonus_pass_cmp_25: between(['completions'], 25),
  bonus_rush_yd_100: between(['rushing_yards'], 100, 200), bonus_rush_yd_200: between(['rushing_yards'], 200), bonus_rush_att_20: between(['carries'], 20),
  bonus_rec_yd_100: between(['receiving_yards'], 100, 200), bonus_rec_yd_200: between(['receiving_yards'], 200),
  bonus_rush_rec_yd_100: between(['rushing_yards', 'receiving_yards'], 100, 200), bonus_rush_rec_yd_200: between(['rushing_yards', 'receiving_yards'], 200),
  fum: player('fumbles_total'), fum_lost: player('fumbles_lost_total'), fum_rec_td: player('fumble_recovery_tds'),
  st_td: player('special_teams_tds'), kr_yd: player('kickoff_return_yards'), pr_yd: player('punt_return_yards'),
  def_kr_yd: def('kickoff_return_yards'), def_pr_yd: def('punt_return_yards'),
  st_fum_rec: player('st_fum_rec'), st_ff: player('st_ff'), def_st_fum_rec: def('st_fum_rec'), def_st_ff: def('st_ff'),
  fgm: sum('fg_made'), fgm_0_19: sum('fg_made_0_19'), fgm_20_29: sum('fg_made_20_29'), fgm_30_39: sum('fg_made_30_39'), fgm_40_49: sum('fg_made_40_49'),
  fgm_50_59: sum('fg_made_50_59'), fgm_60p: sum('fg_made_60_'), fgm_50p: sum('fg_made_50_59', 'fg_made_60_'), fgm_yds: sum('fg_made_distance'),
  fgmiss: (s) => s('fg_att') - s('fg_made'), fgmiss_0_19: sum('fg_missed_0_19'), fgmiss_20_29: sum('fg_missed_20_29'), fgmiss_30_39: sum('fg_missed_30_39'),
  fgmiss_40_49: sum('fg_missed_40_49'), fgmiss_50p: sum('fg_missed_50_59', 'fg_missed_60_'), fgmiss_50_59: sum('fg_missed_50_59'), fgmiss_60p: sum('fg_missed_60_'),
  xpm: sum('pat_made'), xpmiss: (s) => s('pat_att') - s('pat_made'),
  // Team defense
  sack: def('def_sacks'), sack_yd: forPos(isDef, (s) => Math.abs(s('def_sack_yards'))), int: def('def_interceptions'), int_ret_yd: def('def_interception_yards'),
  fum_rec: def('fumble_recovery_opp'), fum_ret_yd: def('fumble_recovery_yards_opp'), ff: def('def_fumbles_forced'), safe: def('def_safeties'), blk_kick: def('blocked_kicks'),
  def_td: forPos(isDef, defTd), def_st_td: def('special_teams_tds'), def_pass_def: def('def_pass_defended'), tkl_loss: def('def_tackles_for_loss'), qb_hit: def('def_qb_hits'),
  tkl_solo: def(...solo), tkl_ast: def('def_tackle_assists'), tkl: def(...solo, 'def_tackle_assists'),
  pts_allow: def('points_allowed'), yds_allow: def('yards_allowed'),
  pts_allow_0: allowed(0, 1), pts_allow_1_6: allowed(1, 7), pts_allow_7_13: allowed(7, 14), pts_allow_14_20: allowed(14, 21), pts_allow_21_27: allowed(21, 28), pts_allow_28_34: allowed(28, 35), pts_allow_35p: allowed(35),
  yds_allow_0_100: yards(-Infinity, 100), yds_allow_100_199: yards(100, 200), yds_allow_200_299: yards(200, 300), yds_allow_300_349: yards(300, 350), yds_allow_350_399: yards(350, 400),
  yds_allow_400_449: yards(400, 450), yds_allow_450_499: yards(450, 500), yds_allow_500_549: yards(500, 550), yds_allow_550p: yards(550),
  // Individual defenders
  idp_tkl_solo: idp(...solo), idp_tkl_ast: idp('def_tackle_assists'), idp_tkl: idp(...solo, 'def_tackle_assists'), idp_tkl_loss: idp('def_tackles_for_loss'),
  idp_sack: idp('def_sacks'), idp_sack_yd: forPos((p) => IDP.has(p), (s) => Math.abs(s('def_sack_yards'))), idp_qb_hit: idp('def_qb_hits'), idp_int: idp('def_interceptions'),
  idp_int_ret_yd: idp('def_interception_yards'), idp_pass_def: idp('def_pass_defended'), idp_pass_def_3p: between(['def_pass_defended'], 3, Infinity, (p) => IDP.has(p)),
  idp_ff: idp('def_fumbles_forced'), idp_fum_rec: idp('fumble_recovery_opp'), idp_fum_ret_yd: idp('fumble_recovery_yards_opp'), idp_def_td: forPos((p) => IDP.has(p), defTd),
  idp_safe: idp('def_safeties'), idp_blk_kick: idp('blocked_kicks'), bonus_tkl_10p: between([...solo, 'def_tackle_assists'], 10, Infinity, (p) => IDP.has(p)), bonus_sack_2p: between(['def_sacks'], 2),
};

/** Sleeper settings we have no source stat for. Shown to the user rather than silently ignored. */
export function unsupported(scoring: Scoring): string[] {
  return Object.keys(scoring).filter((k) => scoring[k] && !RULES[k]);
}

export function compile(scoring: Scoring): Rule {
  const rules = Object.entries(scoring).filter(([k, v]) => v && RULES[k]).map(([k, v]) => [RULES[k], v] as const);
  return (s, pos) => { let t = 0; for (const [r, w] of rules) t += r(s, pos) * w; return t; };
}

/** The same rules over season totals. Single-game bonuses use the counts of games that earned them. */
export function compileSeason(scoring: Scoring): Rule {
  const single = /^bonus_(pass_yd|pass_cmp|rush_yd|rush_att|rec_yd|rush_rec_yd)_/;
  const rest = compile(Object.fromEntries(Object.entries(scoring).filter(([k]) => !single.test(k))));
  const counted = Object.entries(scoring).filter(([k, v]) => v && single.test(k));
  return (s, pos) => counted.reduce((t, [k, w]) => t + s(k) * w, rest(s, pos));
}

const BASE: Scoring = {
  pass_yd: 0.04, pass_td: 4, pass_int: -1, pass_2pt: 2, rush_yd: 0.1, rush_td: 6, rush_2pt: 2, rec_yd: 0.1, rec_td: 6, rec_2pt: 2, fum_lost: -2, fum_rec_td: 6, st_td: 6,
  fgm_0_19: 3, fgm_20_29: 3, fgm_30_39: 3, fgm_40_49: 4, fgm_50p: 5, fgmiss: -1, xpm: 1, xpmiss: -1,
  sack: 1, int: 2, fum_rec: 2, safe: 2, def_td: 6, def_st_td: 6, blk_kick: 2, ff: 1,
  pts_allow_0: 10, pts_allow_1_6: 7, pts_allow_7_13: 4, pts_allow_14_20: 1, pts_allow_28_34: -1, pts_allow_35p: -4,
  idp_tkl_solo: 1, idp_tkl_ast: 0.5, idp_tkl_loss: 1, idp_sack: 4, idp_qb_hit: 1, idp_int: 5, idp_pass_def: 2, idp_ff: 3, idp_fum_rec: 3, idp_def_td: 6, idp_safe: 2,
};
export const preset = (rec: number, over: Scoring = {}): Scoring => ({ ...BASE, rec, ...over });
export const isSkill = (p: string) => SKILL.has(p);
export const isIdp = (p: string) => IDP.has(p);

/** Swaps results for what an average player would have produced from the same chances. */
const EXPECTED: Record<string, string> = {
  receptions: 'x_rec', receiving_yards: 'x_rec_yd', receiving_tds: 'x_rec_td', receiving_first_downs: 'x_rec_fd', rushing_yards: 'x_rush_yd', rushing_tds: 'x_rush_td', rushing_first_downs: 'x_rush_fd',
  completions: 'x_cmp', passing_yards: 'x_pass_yd', passing_tds: 'x_pass_td', passing_first_downs: 'x_pass_fd', passing_interceptions: 'x_pass_int',
};
export const expectedRow = (s: Row): Row => (c) => s(EXPECTED[c] ?? c);
