import { computed, effect, signal } from '@preact/signals';
import { analyze, pickName, type TeamReport } from './lib/analysis';
import { meta, picks, players, recent, type Game } from './lib/data';
import { customLeague, type League, type Pick } from './lib/league';
import { compile } from './lib/scoring';
import { simulate, type Odds, type SeasonInput } from './lib/season';
import { bracket, findUser, loadLeague, matchups, nflState, seasonMatchups, userLeagues, type BracketGame, type Matchup, type User } from './lib/sleeper';
import { carryOver, playoffWeeks, runs, type Run } from './lib/playoffs';
import { defenses, live, projector, schedule, type Projector } from './lib/week';
import type { Move } from './lib/tradefinder';
import { defaultHorizon, leagueValues, type LeagueValues } from './lib/values';

function stored<T>(key: string, initial: T) {
  let v = initial;
  try { const s = localStorage.getItem(key); if (s) v = JSON.parse(s) as T; } catch { /* private mode or bad data */ }
  const sig = signal<T>(v);
  effect(() => { const x = JSON.stringify(sig.value); try { localStorage.setItem(key, x); } catch { /* storage full */ } });
  return sig;
}

/* ---------- navigation ---------- */
export type Tab = 'home' | 'trade' | 'team' | 'stats' | 'players' | 'ask';
const TABS: Tab[] = ['home', 'trade', 'team', 'stats', 'players', 'ask'];
const fromHash = () => { const [, t, s] = location.hash.split('/'); return { tab: TABS.includes(t as Tab) ? (t as Tab) : 'home', sub: s ?? '' }; };
const route = signal(fromHash());
export const tab = computed(() => route.value.tab);
/** Section within a tab, such as #/team/waivers. Empty means the tab's first section. */
export const sub = computed(() => route.value.sub);
addEventListener('hashchange', () => { route.value = fromHash(); openPlayer.value = null; scrollTo(0, 0); });
export const go = (t: Tab, s = '') => { location.hash = `/${t}${s ? `/${s}` : ''}`; };
/** Sleeper id, or an nflverse id for players Sleeper does not list. */
export const openPlayer = signal<string | null>(null);
/** The full page for one player, at #/players/p-<id>. */
export const goPlayer = (id: string) => { openPlayer.value = null; go('players', `p-${id}`); };

/* ---------- leagues ---------- */
export const user = stored<User | null>('user', null);
export const leagues = stored<League[]>('leagues', []);
export const custom = stored<League>('custom', customLeague());
export const activeId = stored<string>('active', 'custom');
const horizons = stored<Record<string, number>>('horizons', {});
export const syncing = signal(false);
export const syncError = signal('');

export const league = computed<League>(() => leagues.value.find((l) => l.id === activeId.value) ?? custom.value);
export const horizon = computed(() => horizons.value[league.value.id] ?? defaultHorizon(league.value));
export const setHorizon = (h: number) => { horizons.value = { ...horizons.value, [league.value.id]: h }; };
export function selectLeague(id: string) { activeId.value = id; clearTrade(); finding.value = null; teamView.value = null; }

const memo = new WeakMap<League, { h: number; built: string; v: LeagueValues; r: TeamReport[] }>();
export function evaluate(l: League, h = horizons.value[l.id] ?? defaultHorizon(l)) {
  const built = meta.value!.built;
  const hit = memo.get(l);
  if (hit && hit.h === h && hit.built === built) return hit;
  const v = leagueValues(l, recent.value, h, picks.value, players.value);
  const out = { h, built, v, r: l.rosters.length ? analyze(l, v) : [] };
  memo.set(l, out);
  return out;
}
export const values = computed(() => evaluate(league.value, horizon.value).v);
export const reports = computed(() => evaluate(league.value, horizon.value).r);
export const rule = computed(() => compile(league.value.scoring));
export const myReport = computed(() => reports.value.find((r) => r.team.id === league.value.myTeam));
export const teamView = signal<number | null>(null);

export async function connect(name: string) {
  syncing.value = true; syncError.value = '';
  try { user.value = await findUser(name); leagues.value = []; await sync(); } catch (e) { syncError.value = (e as Error).message; }
  syncing.value = false;
}
export async function sync() {
  const u = user.value;
  if (!u) return;
  syncing.value = true; syncError.value = '';
  try {
    const season = Number((await nflState()).league_season);
    let list = await userLeagues(u.user_id, season);
    if (!list.length) list = await userLeagues(u.user_id, season - 1);
    if (!list.length) throw new Error(`${u.display_name} has no NFL leagues on Sleeper for ${season}.`);
    const old = new Map(leagues.value.map((l) => [l.id, l]));
    const done: League[] = list.map((l) => old.get(l.id) ?? l);
    const queue = list.map((l, i) => [l, i] as const);
    const failed: string[] = [];
    await Promise.all([0, 1, 2].map(async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [l, i] = next;
        try { done[i] = await loadLeague(l, u.user_id); } catch { failed.push(l.name); }
      }
    }));
    leagues.value = done;
    if (!done.some((l) => l.id === activeId.value)) selectLeague(done[0].id);
    if (failed.length) throw new Error(`Could not refresh ${failed.join(', ')}. Showing the last copy.`);
  } catch (e) { syncError.value = (e as Error).message; }
  syncing.value = false;
}
export function syncIfOld() {
  const oldest = Math.min(...leagues.value.map((l) => l.synced ?? 0));
  // Copies saved by the first version have no season structure, so refresh those right away.
  if (user.value && !syncing.value && (Date.now() - oldest > 5 * 60e3 || leagues.value.some((l) => !l.playoffs))) void sync();
}
export function disconnect() { user.value = null; leagues.value = []; selectLeague('custom'); }

/* ---------- trade ---------- */
/** Asset ids each side RECEIVES: Sleeper player ids, or pick ids like "pick:2027:1:4". */
export const partnerId = signal<number | null>(null);
export const iGet = signal<string[]>([]);
export const iGive = signal<string[]>([]);
export function clearTrade() { iGet.value = []; iGive.value = []; partnerId.value = null; threeTeams.value = null; threeMoves.value = []; }
/** The player or pick the trade finder is built around: someone to land, or one of mine to shop. */
export const finding = signal<{ id: string; mine: boolean } | null>(null);
export const threeTeams = signal<number[] | null>(null);
export const threeMoves = signal<Move[]>([]);

/** In a custom league there are no owned picks, so ids carry the tier: "pick:2027:1:Early". */
export function genericPicks(): Pick[] {
  const first = (meta.value?.season ?? new Date().getFullYear()) + 1;
  return [first, first + 1, first + 2].flatMap((season, k) => [1, 2, 3, 4].flatMap((round) =>
    (k ? (['Mid'] as const) : (['Early', 'Mid', 'Late'] as const)).map((tier) => ({ id: `pick:${season}:${round}:${tier}`, season, round, from: -1, tier }))));
}
export interface AssetView { id: string; name: string; sub: string; value: number; pos: string; pick: boolean }
export function asset(id: string): AssetView | null {
  if (id.startsWith('pick:')) {
    const p = league.value.rosters.flatMap((t) => t.picks).find((x) => x.id === id) ?? genericPicks().find((x) => x.id === id);
    return p ? { id, name: pickName(p, league.value), sub: 'Draft pick', value: values.value.pick(p), pos: 'PICK', pick: true } : null;
  }
  const v = values.value.byId.get(id);
  return v ? { id, name: v.player.n, sub: [v.player.t || 'Free agent', `${v.form.proj.toFixed(1)} pts/g`].join(', '), value: v.value, pos: v.pos, pick: false } : null;
}

/* ---------- this week ---------- */
/** The next regular-season week. Fantasy has nothing to play for in the NFL playoffs, so none after week 18. */
export const week = computed(() => (meta.value?.nextWeek && meta.value.nextWeek <= 18 ? meta.value.nextWeek : null));
const weekMemo = new WeakMap<LeagueValues, Map<number, Projector>>();
export function weekly(l: League, w: number): Projector {
  const { v } = evaluate(l);
  let m = weekMemo.get(v); if (!m) weekMemo.set(v, (m = new Map()));
  let p = m.get(w); if (!p) m.set(w, (p = projector(v, schedule(recent.value[0].games, w), defenses(recent.value[0], l))));
  return p;
}
const runMemo = new WeakMap<LeagueValues, Map<string, Map<string, Run>>>();
/** Everyone's games in this league's playoff weeks that are still to come. `next` holds next season's games instead. */
export function playoffRuns(l: League, next?: Game[]): { weeks: number[]; runs: Map<string, Run> } {
  const { v } = evaluate(l); const from = next ? 1 : week.value ?? 99; const weeks = playoffWeeks(l).filter((w) => w >= from);
  let m = runMemo.get(v); if (!m) runMemo.set(v, (m = new Map()));
  const key = `${next ? 'next' : 'now'}${weeks.join()}`; let r = m.get(key);
  if (!r) { const def = defenses(recent.value[0], l); m.set(key, (r = runs(v, next ?? recent.value[0].games, weeks, next ? carryOver(def) : def))); }
  return { weeks, runs: r };
}
export const scores = signal<Record<string, Matchup[]>>({});
export async function pullScores(ls: League[]) {
  const w = week.value; if (!w) return;
  await Promise.all(ls.filter((l) => l.rosters.length).map((l) => matchups(l.id, w).then((m) => { if (m) scores.value = { ...scores.value, [l.id]: m }; }, () => {})));
}
export const setLineup = (l: League) => {
  const now = scores.value[l.id]?.find((m) => m.roster_id === l.myTeam)?.starters;
  return now?.length ? now : l.rosters.find((t) => t.id === l.myTeam)?.starters ?? [];
};

/* ---------- season odds ---------- */
const seasons = new Map<string, Promise<{ weeks: Matchup[][]; bracket: BracketGame[] | null }>>();
export function seasonOf(l: League) {
  const key = `${l.id}|${l.synced}`;
  if (!seasons.has(key)) {
    const p = Promise.all([seasonMatchups(l.id, Math.max(week.value ?? 1, (l.playoffs?.start ?? 15) - 1)), bracket(l.id)]).then(([weeks, b]) => ({ weeks, bracket: b }));
    p.catch(() => seasons.delete(key)); seasons.set(key, p);
  }
  return seasons.get(key)!;
}
/** Odds for everyone, optionally as if some teams' lineups had changed by a number of points. */
export function odds(l: League, data: { weeks: Matchup[][]; bracket: BracketGame[] | null }, change: Map<number, number> = new Map()): Map<number, Odds> {
  const w = week.value!; const p = weekly(l, w);
  const now = data.weeks[w - 1] ?? [];
  const input: SeasonInput = {
    league: l, ...data, week: w, strength: new Map(evaluate(l).r.map((r) => [r.team.id, r.points + (change.get(r.team.id) ?? 0)])),
    live: new Map(now.filter((m) => m.starters?.length).map((m) => { const x = live(m, p); return [m.roster_id, { projected: x.projected + (change.get(m.roster_id) ?? 0), variance: x.variance }]; })),
  };
  return simulate(input);
}
