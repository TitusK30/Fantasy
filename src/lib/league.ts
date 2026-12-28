import type { Scoring } from './scoring';
import { preset } from './scoring';
import { SLOTS, starters } from './lineup';

export type LeagueType = 'redraft' | 'keeper' | 'dynasty';
export interface Pick { id: string; season: number; round: number; from: number; tier: 'Early' | 'Mid' | 'Late' }
export interface Team { id: number; userId?: string; name: string; owner?: string; avatar?: string; players: string[]; taxi: string[]; reserve: string[]; picks: Pick[]; wins: number; losses: number; ties: number; pf: number; starters?: string[]; division?: number }
export interface League {
  id: string; name: string; avatar?: string; season: number; status?: string; teams: number; type: LeagueType; bestBall: boolean;
  slots: string[]; scoring: Scoring; rosters: Team[]; myTeam?: number; draftRounds: number; synced?: number;
  /** Season structure. Absent on custom leagues and on copies saved by older versions of the app. */
  playoffs?: { start: number; teams: number; roundType: number }; median?: boolean; divisions?: number; deadline?: number; previous?: string;
}

export function customLeague(over: Partial<League> = {}): League {
  return {
    id: 'custom', name: 'Custom league', season: new Date().getFullYear(), teams: 12, type: 'dynasty', bestBall: false,
    slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', ...Array(12).fill('BN')], scoring: preset(1), rosters: [], draftRounds: 4, ...over,
  };
}

/** Two-quarterback formats, where the superflex market applies. */
export const isSuperflex = (l: Pick2) => l.slots.filter((s) => s === 'QB' || s === 'SUPER_FLEX').length > 1;
type Pick2 = { slots: string[] };

export function describe(l: League): string[] {
  const rec = l.scoring.rec ?? 0;
  const tep = l.scoring.bonus_rec_te ?? 0;
  const out = [`${l.teams} teams`, l.type[0].toUpperCase() + l.type.slice(1), isSuperflex(l) ? 'Superflex' : '1QB'];
  out.push(rec === 1 ? 'PPR' : rec === 0.5 ? 'Half PPR' : rec === 0 ? 'Standard' : `${rec} PPR`);
  if (tep) out.push(`TE premium +${tep}`);
  if (starters(l.slots).some((s) => SLOTS[s].some((p) => ['DL', 'LB', 'DB'].includes(p)))) out.push('IDP');
  if (l.scoring.pass_td && l.scoring.pass_td !== 4) out.push(`${l.scoring.pass_td}-pt pass TD`);
  if (l.scoring.rush_fd || l.scoring.rec_fd) out.push('First down points');
  if (l.bestBall) out.push('Best ball');
  out.push(`Start ${starters(l.slots).length}`);
  return out;
}
