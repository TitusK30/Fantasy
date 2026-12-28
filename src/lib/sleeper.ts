import type { League, Pick, Team } from './league';

const API = 'https://api.sleeper.app/v1';
async function get<T>(path: string): Promise<T> {
  let r: Response;
  try { r = await fetch(API + path); } catch { throw new Error('Could not reach Sleeper. Check your connection and try again.'); }
  if (r.status === 429) throw new Error('Sleeper is busy. Wait a minute and try again.');
  if (!r.ok && r.status !== 404) throw new Error(`Sleeper returned an error (${r.status}).`);
  return r.status === 404 ? (null as T) : ((await r.json()) as T);
}

export interface User { user_id: string; username: string; display_name: string; avatar: string | null }
interface RawLeague { league_id: string; name: string; season: string; status: string; total_rosters: number; roster_positions: string[]; scoring_settings: Record<string, number>; settings: Record<string, number>; avatar: string | null; previous_league_id?: string | null }
interface RawRoster { roster_id: number; owner_id: string | null; co_owners?: string[] | null; players: string[] | null; starters?: string[] | null; reserve: string[] | null; taxi: string[] | null; settings: Record<string, number> }
interface RawUser { user_id: string; display_name: string; avatar: string | null; metadata?: { team_name?: string } | null }
interface RawPick { season: string; round: number; roster_id: number; owner_id: number }
export interface Matchup { roster_id: number; matchup_id: number | null; points: number; starters: string[] | null; players_points?: Record<string, number> }

export async function findUser(name: string): Promise<User> {
  const u = await get<User | null>(`/user/${encodeURIComponent(name.trim())}`);
  if (!u?.user_id) throw new Error(`No Sleeper account named “${name.trim()}”. Use the username, not the display name.`);
  return u;
}
export const nflState = () => get<{ season: string; league_season: string; week: number; display_week: number; season_type: string }>('/state/nfl');
export const matchups = (league: string, week: number) => get<Matchup[] | null>(`/league/${league}/matchups/${week}`);

export async function userLeagues(user: string, season: number): Promise<League[]> {
  const raw = (await get<RawLeague[] | null>(`/user/${user}/leagues/nfl/${season}`)) ?? [];
  return raw.map(shape);
}
export function shape(r: RawLeague): League {
  const s = r.settings ?? {};
  return {
    id: r.league_id, name: r.name, season: Number(r.season), status: r.status, teams: r.total_rosters, type: s.type === 2 ? 'dynasty' : s.type === 1 ? 'keeper' : 'redraft',
    bestBall: !!s.best_ball, slots: r.roster_positions ?? [], scoring: r.scoring_settings ?? {}, rosters: [], draftRounds: s.draft_rounds || 4,
    playoffs: { start: s.playoff_week_start || 15, teams: s.playoff_teams || 6, roundType: s.playoff_round_type || 0 }, median: !!s.league_average_match, divisions: s.divisions || 0,
    deadline: s.trade_deadline, previous: r.previous_league_id && r.previous_league_id !== '0' ? r.previous_league_id : undefined,
  };
}

export async function loadLeague(base: League, userId?: string): Promise<League> {
  const [raw, rosters, users, traded] = await Promise.all([
    get<RawLeague>(`/league/${base.id}`), get<RawRoster[]>(`/league/${base.id}/rosters`), get<RawUser[]>(`/league/${base.id}/users`), get<RawPick[] | null>(`/league/${base.id}/traded_picks`),
  ]);
  if (!raw) throw new Error('Sleeper no longer has that league.');
  return assemble(shape(raw), rosters ?? [], users ?? [], traded ?? [], userId);
}

export function assemble(l: League, rosters: RawRoster[], users: RawUser[], traded: RawPick[], userId?: string): League {
  const byId = new Map(users.map((u) => [u.user_id, u]));
  const teams: Team[] = rosters.map((r) => {
    const u = r.owner_id ? byId.get(r.owner_id) : undefined;
    const s = r.settings ?? {};
    return {
      id: r.roster_id, userId: r.owner_id ?? undefined, name: u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`, owner: u?.display_name, avatar: u?.avatar ?? undefined,
      players: (r.players ?? []).filter((p) => p !== '0'), taxi: r.taxi ?? [], reserve: r.reserve ?? [], picks: [], starters: r.starters ?? undefined, division: s.division,
      wins: s.wins ?? 0, losses: s.losses ?? 0, ties: s.ties ?? 0, pf: (s.fpts ?? 0) + (s.fpts_decimal ?? 0) / 100,
    };
  });
  const mine = rosters.find((r) => userId && (r.owner_id === userId || r.co_owners?.includes(userId)));
  givePicks(l, teams, traded);
  return { ...l, rosters: teams, myTeam: mine?.roster_id, synced: Date.now() };
}

/** Every team starts with its own picks for three drafts; trades then move them. */
function givePicks(l: League, teams: Team[], traded: RawPick[]) {
  if (l.type === 'redraft' && !traded.length) return;
  const first = l.status === 'pre_draft' || l.status === 'drafting' ? l.season : l.season + 1;
  const upcoming = traded.filter((p) => Number(p.season) >= first);
  if (l.type !== 'dynasty' && !upcoming.length) return;
  const seasons = l.type === 'dynasty' ? [first, first + 1, first + 2] : [...new Set(upcoming.map((p) => Number(p.season)))];
  // Worse teams pick earlier.
  const order = [...teams].sort((a, b) => a.wins + a.ties / 2 - b.wins - b.ties / 2 || a.pf - b.pf).map((t) => t.id);
  for (const season of seasons) for (let round = 1; round <= l.draftRounds; round++) for (const t of teams) {
    const owner = upcoming.find((p) => Number(p.season) === season && p.round === round && p.roster_id === t.id)?.owner_id ?? t.id;
    const place = order.indexOf(t.id) / teams.length;
    const tier: Pick['tier'] = season !== first ? 'Mid' : place < 1 / 3 ? 'Early' : place < 2 / 3 ? 'Mid' : 'Late';
    teams.find((x) => x.id === owner)?.picks.push({ id: `pick:${season}:${round}:${t.id}`, season, round, from: t.id, tier });
  }
}

/* ---------- fetched only when a screen needs them ---------- */
export interface BracketGame { r: number; m: number; t1: number | null; t2: number | null; w: number | null; l: number | null; p?: number; t1_from?: { w?: number; l?: number }; t2_from?: { w?: number; l?: number } }
export const bracket = (league: string) => get<BracketGame[] | null>(`/league/${league}/winners_bracket`);
export const seasonMatchups = (league: string, weeks: number) => Promise.all(Array.from({ length: weeks }, (_, i) => matchups(league, i + 1).then((m) => m ?? [])));
export const trending = () => get<{ player_id: string; count: number }[] | null>('/players/nfl/trending/add?limit=100');

export interface TradePiece { player?: string; pick?: { season: number; round: number; from: number; became?: string }; faab?: number }
export interface PastTrade { id: string; season: number; week: number; date: number; sides: { roster: number; user?: string; name: string; got: TradePiece[] }[] }
interface RawTransaction { transaction_id: string; type: string; status: string; created: number; leg: number; adds: Record<string, number> | null; roster_ids: number[]; draft_picks: { season: string; round: number; roster_id: number; owner_id: number }[]; waiver_budget: { sender: number; receiver: number; amount: number }[] }
interface RawDraft { draft_id: string; season: string; status: string; type: string }
interface RawDraftPick { round: number; draft_slot: number; player_id: string }

/** Every completed trade in this league and up to two seasons before it. */
export async function pastTrades(l: League): Promise<PastTrade[]> {
  const out: PastTrade[] = [];
  const became = new Map<string, string>();
  let id: string | undefined = l.id;
  for (let back = 0; id && back < 3; back++) {
    const league: string = id;
    const [raw, rosters, users, drafts, ...weeks] = await Promise.all([
      get<RawLeague | null>(`/league/${league}`), get<RawRoster[] | null>(`/league/${league}/rosters`), get<RawUser[] | null>(`/league/${league}/users`), get<RawDraft[] | null>(`/league/${league}/drafts`),
      ...Array.from({ length: 18 }, (_, i) => get<RawTransaction[] | null>(`/league/${league}/transactions/${i + 1}`)),
    ]);
    if (!raw) break;
    const byUser = new Map((users ?? []).map((u) => [u.user_id, u.metadata?.team_name || u.display_name]));
    const owner = new Map((rosters ?? []).map((r) => [r.roster_id, r.owner_id ?? undefined]));
    // A traded pick is worth whoever it turned into, once that draft is done.
    await Promise.all((drafts ?? []).filter((d) => d.status === 'complete' && d.type !== 'auction').map(async (d) => {
      const [full, made] = await Promise.all([get<{ slot_to_roster_id?: Record<string, number> | null }>(`/draft/${d.draft_id}`), get<RawDraftPick[] | null>(`/draft/${d.draft_id}/picks`)]);
      for (const p of made ?? []) { const from = full?.slot_to_roster_id?.[p.draft_slot]; if (from) became.set(`${d.season}:${p.round}:${from}`, p.player_id); }
    }));
    for (const t of weeks.flatMap((w) => w ?? [])) {
      if (t.type !== 'trade' || t.status !== 'complete') continue;
      out.push({
        id: t.transaction_id, season: Number(raw.season), week: t.leg, date: t.created,
        sides: t.roster_ids.map((r) => { const user = owner.get(r); return {
          roster: r, user, name: (user && byUser.get(user)) || `Team ${r}`,
          got: [...Object.entries(t.adds ?? {}).filter(([, to]) => to === r).map(([player]) => ({ player })),
            ...t.draft_picks.filter((p) => p.owner_id === r).map((p) => ({ pick: { season: Number(p.season), round: p.round, from: p.roster_id } })),
            ...(t.waiver_budget ?? []).filter((w) => w.receiver === r).map((w) => ({ faab: w.amount }))],
        }; }),
      });
    }
    id = raw.previous_league_id && raw.previous_league_id !== '0' ? raw.previous_league_id : undefined;
  }
  for (const t of out) for (const s of t.sides) for (const g of s.got) if (g.pick) g.pick.became = became.get(`${g.pick.season}:${g.pick.round}:${g.pick.from}`);
  return out.sort((a, b) => b.date - a.date);
}
