import { computed, effect, signal } from '@preact/signals';
import { analyze, pickName, type TeamReport } from './lib/analysis';
import { meta, picks, players, recent } from './lib/data';
import { customLeague, type League, type Pick } from './lib/league';
import { compile } from './lib/scoring';
import { findUser, loadLeague, nflState, userLeagues, type User } from './lib/sleeper';
import { defaultHorizon, leagueValues, type LeagueValues } from './lib/values';

function stored<T>(key: string, initial: T) {
  let v = initial;
  try { const s = localStorage.getItem(key); if (s) v = JSON.parse(s) as T; } catch { /* private mode or bad data */ }
  const sig = signal<T>(v);
  effect(() => { const x = JSON.stringify(sig.value); try { localStorage.setItem(key, x); } catch { /* storage full */ } });
  return sig;
}

/* ---------- navigation ---------- */
export type Tab = 'leagues' | 'trade' | 'team' | 'stats' | 'players';
const TABS: Tab[] = ['leagues', 'trade', 'team', 'stats', 'players'];
const fromHash = () => { const h = location.hash.slice(2) as Tab; return TABS.includes(h) ? h : 'leagues'; };
export const tab = signal<Tab>(fromHash());
addEventListener('hashchange', () => { tab.value = fromHash(); scrollTo(0, 0); });
export const go = (t: Tab) => { location.hash = `/${t}`; };
/** Sleeper id, or an nflverse id for players Sleeper does not list. */
export const openPlayer = signal<string | null>(null);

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
export function selectLeague(id: string) { activeId.value = id; clearTrade(); teamView.value = null; }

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
  if (user.value && !syncing.value && Date.now() - oldest > 5 * 60e3) void sync();
}
export function disconnect() { user.value = null; leagues.value = []; selectLeague('custom'); }

/* ---------- trade ---------- */
/** Asset ids each side RECEIVES: Sleeper player ids, or pick ids like "pick:2027:1:4". */
export const partnerId = signal<number | null>(null);
export const iGet = signal<string[]>([]);
export const iGive = signal<string[]>([]);
export function clearTrade() { iGet.value = []; iGive.value = []; partnerId.value = null; }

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
