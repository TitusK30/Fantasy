import { signal } from '@preact/signals';

export interface Meta { built: string; season: number; week: number; nextWeek: number | null; seasons: number[]; valueDate: string; dealer: boolean; trades?: number; warnings: string[] }
/** n name, p position, t team, b birth date, y rookie year, g nflverse id, v1/v2 1QB/superflex market value, dd Dynasty Dealer value, m [1QB, superflex] price in completed trades, r experts' rest-of-season rank at the position from 0, d overall draft pick, o place in line on the depth chart from 0 */
export interface Player { n: string; p: string; t?: string; b?: string; y?: number; g?: string; st?: string; inj?: string; d?: number; fp?: string[]; v1?: number; v2?: number; dd?: number; m?: [number, number]; r?: number; o?: number }
export interface StatPlayer { id: string; n: string; p: string; b?: string; y?: number }
export interface Game { week: number; type: string; date: string; time: string; home: string; away: string; hs: number | null; as: number | null; spread: number | null; total: number | null; roof: string; surface: string; temp: number | null; wind: number | null }
export interface SeasonStats { season: number; players: StatPlayer[]; cols: { player: number[]; week: number[]; team: string[]; opp: string[]; post: number[] } & Record<string, number[] | string[]>; games: Game[] }
export interface Plays { season: number; players: StatPlayer[]; cols: { team: string[]; opp: string[] } & Record<string, number[]> }

const cache = new Map<string, Promise<unknown>>();
export function load<T>(name: string): Promise<T> {
  if (!cache.has(name)) {
    const p = fetch(`./data/${name}.json`).then((r) => { if (!r.ok) throw new Error(`Could not load ${name}`); return r.json(); });
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return cache.get(name) as Promise<T>;
}
export const loadStats = (s: number) => load<SeasonStats>(`stats-${s}`);
export const loadPlays = (s: number) => load<Plays>(`plays-${s}`);

/** Weekly market prices, [1QB, superflex] per id, lined up with `weeks`. 0 means unpriced. */
export interface History { weeks: string[]; players: Record<string, [number[], number[]]>; picks: Record<string, [number[], number[]]> }
export interface Prospect { id: string; n: string; p: string; school: string; year: number; h: number; w: number; gp: number; s: Record<string, number>; score: number; pick: number }
export interface Careers { players: StatPlayer[]; cols: { player: number[]; season: number[]; team: string[]; games: number[] } & Record<string, number[] | string[]>; missed: Record<string, [season: number, from: number, to: number, games: number, why: string][]>; missedSeasons: number[] }
/** Next season's games. Empty until the schedule comes out. */
export const loadNext = () => load<{ season: number; games: Game[] }>('next');
export const loadCareers = () => load<Careers>('careers');
export const loadHistory = () => load<History>('history');
export const loadProspects = () => load<{ year: number; players: Prospect[] }>('prospects');

export const meta = signal<Meta | null>(null);
export const players = signal<Record<string, Player>>({});
export const picks = signal<Record<string, [number, number]>>({});
export const recent = signal<SeasonStats[]>([]);
export const loadError = signal('');

export async function boot() {
  loadError.value = '';
  try {
    const m = await load<Meta>('meta');
    const [p, ...s] = await Promise.all([
      load<{ players: Record<string, Player>; picks: Record<string, [number, number]> }>('players'),
      ...m.seasons.slice(0, 2).map(loadStats),
    ]);
    players.value = p.players; picks.value = p.picks; recent.value = s; meta.value = m;
  } catch (e) { loadError.value = (e as Error).message; }
}
/** Pick up a newer build when the app is reopened after sitting in the background. */
export async function refreshIfStale() {
  try {
    const m = (await (await fetch('./data/meta.json', { cache: 'no-cache' })).json()) as Meta;
    if (meta.value && m.built !== meta.value.built) { cache.clear(); await boot(); }
  } catch { /* offline: keep what we have */ }
}
export const age = (b?: string) => (b ? (Date.now() - Date.parse(b)) / 31557600000 : undefined);
