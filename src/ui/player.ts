import { computed } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { players, recent } from '../lib/data';
import { rule, values } from '../state';

type Get = (c: string) => number;
export interface LogRow { week: number; opp: string; pts: number; post: boolean; g: Get }
/** Explorer rows carry nflverse ids; everything else uses Sleeper ids. */
const byStatId = computed(() => new Map(Object.entries(players.value).filter(([, p]) => p.g).map(([k, p]) => [p.g!, k])));
export const sleeperId = (id: string) => (players.value[id] ? id : byStatId.value.get(id));
export function usePlayer(id: string) {
  const sid = sleeperId(id); const v = sid ? values.value.byId.get(sid) : undefined; const gsis = sid ? players.value[sid].g : id;
  const log = useMemo(() => recent.value.map((s) => {
    const k = s.players.findIndex((p) => p.id === gsis); const c = s.cols; const rows: LogRow[] = [];
    if (k >= 0) for (let i = 0; i < c.player.length; i++) if (c.player[i] === k) { const g: Get = (col) => ((c[col] as number[] | undefined)?.[i] ?? 0); rows.push({ week: c.week[i], opp: c.opp[i], pts: rule.value(g, s.players[k].p), post: !!c.post[i], g }); }
    return { season: s.season, name: s.players[k]?.n, pos: s.players[k]?.p, rows: rows.sort((a, b) => a.week - b.week) };
  }), [gsis, rule.value, recent.value]);
  const seen = log.find((s) => s.rows.length);
  return { sid, gsis, v, log, seen, pos: v?.pos ?? seen?.pos ?? '', name: v?.player.n ?? seen?.name };
}
export type StatCol = [string, (g: Get) => number];
const sum = (...c: string[]) => (g: Get) => c.reduce((t, x) => t + g(x), 0);
export const statCols = (pos: string): StatCol[] => (pos === 'QB' ? [['Pass yd', sum('passing_yards')], ['Pass TD', sum('passing_tds')], ['Int', sum('passing_interceptions')], ['Rush yd', sum('rushing_yards')]]
  : pos === 'RB' ? [['Car', sum('carries')], ['Rush yd', sum('rushing_yards')], ['Rec', sum('receptions')], ['TD', sum('rushing_tds', 'receiving_tds')]]
    : pos === 'WR' || pos === 'TE' ? [['Tgt', sum('targets')], ['Rec', sum('receptions')], ['Yds', sum('receiving_yards')], ['TD', sum('rushing_tds', 'receiving_tds')]]
      : pos === 'K' ? [['FG', sum('fg_made')], ['FGA', sum('fg_att')], ['XP', sum('pat_made')]]
        : pos === 'DEF' ? [['Pts alw', sum('points_allowed')], ['Sacks', sum('def_sacks')], ['Int', sum('def_interceptions')]]
          : [['Solo', sum('def_tackles_solo', 'def_tackles_with_assist')], ['Ast', sum('def_tackle_assists')], ['Sacks', sum('def_sacks')], ['Int', sum('def_interceptions')]]);
