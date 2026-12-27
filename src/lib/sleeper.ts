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
interface RawLeague { league_id: string; name: string; season: string; status: string; total_rosters: number; roster_positions: string[]; scoring_settings: Record<string, number>; settings: Record<string, number>; avatar: string | null }
interface RawRoster { roster_id: number; owner_id: string | null; co_owners?: string[] | null; players: string[] | null; reserve: string[] | null; taxi: string[] | null; settings: Record<string, number> }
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
      players: (r.players ?? []).filter((p) => p !== '0'), taxi: r.taxi ?? [], reserve: r.reserve ?? [], picks: [],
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
