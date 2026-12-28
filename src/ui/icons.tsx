/** One stroke style for every icon, on a 24px grid. */
const PATHS = {
  home: 'M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5',
  team: 'M8 4L3.5 7.5 6 11l2-1v10h8V10l2 1 2.5-3.5L16 4c-.8 1.6-2.2 2.4-4 2.4S8.8 5.6 8 4z',
  trade: 'M4 8.5h14.5M14.5 4.5l4 4-4 4M20 15.5H5.5M9.5 11.5l-4 4 4 4',
  players: 'M9 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c.4-3.6 3-5.5 6.5-5.5s6.1 1.9 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c2 .7 3.2 2.5 3.5 5.2',
  stats: 'M5 20v-6M12 20V4M19 20V10',
  ask: 'M12 4c5 0 8.5 3 8.5 7s-3.5 7-8.5 7c-1 0-2-.1-2.9-.4L4.5 20l1-3.8C4.2 14.9 3.5 13 3.5 11c0-4 3.5-7 8.5-7z',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l4.5 4.5',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5.5M12 7.6v.1',
  sliders: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 10a2 2 0 100-4 2 2 0 000 4zM9 18a2 2 0 100-4 2 2 0 000 4z',
  bolt: 'M13 3L5 13.5h6L10.5 21 19 10.5h-6z',
  wand: 'M5 19L15 9M17.5 3v4M15.5 5h4M19 11v3M17.5 12.5h3M8 4v3M6.5 5.5h3',
  three: 'M12 7.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM5.5 20a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18.5 20a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM10.5 7.5l-3.7 7.3M13.5 7.5l3.7 7.3M8.5 17.5h7',
  market: 'M3.5 17l5.5-6 4 3.5L20.5 6M15.5 6h5v5',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5.5l3.5 2',
  lineup: 'M9 6h11M9 12h11M9 18h11M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17',
  add: 'M10 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3.5 20c.4-3.6 3-5.5 6.5-5.5 1.4 0 2.7.3 3.7.9M18 14v6M15 17h6',
  outlook: 'M4 20h16M6 20V11M12 20V5l6 3-6 3M18 20v-5',
  cards: 'M4 8.5h11V20H4zM8 8.5V4h12v12h-5',
  draft: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  play: 'M7 4.5v15l12-7.5z',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  trophy: 'M7.5 4h9v5a4.5 4.5 0 01-9 0zM7.5 5.5H4c0 3 1.2 4.8 3.7 5M16.5 5.5H20c0 3-1.2 4.8-3.7 5M12 13.5V17M8.5 20h7M9.5 20c0-1.8 1-3 2.5-3s2.5 1.2 2.5 3',
  shield: 'M12 3.5l7.5 2.8v5.2c0 4.6-3 7.6-7.5 9.5-4.5-1.9-7.5-4.9-7.5-9.5V6.3zM12 8.5v7M8.5 12h7',
  refresh: 'M19.5 12a7.5 7.5 0 11-2.3-5.4L20 9M20 4v5h-5',
  filter: 'M4 6h16M7 12h10M10 18h4',
  columns: 'M4 5h16v14H4zM9.5 5v14M14.5 5v14',
  save: 'M6 4h12v16l-6-4.5L6 20z',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9',
  bars: 'M4 6h13M4 12h16M4 18h8',
  scatter: 'M4 4v16h16M9 14.5v.1M12.5 9.5v.1M16 12.5v.1M18 6.5v.1',
  trend: 'M4 4v16h16M7.5 15l3.5-4.5 3 2.5L19 7',
  spread: 'M4 20h16M6 20v-4M10 20V9M14 20V6M18 20v-6',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5', share: 'M12 15V4M8 7.5L12 3.5l4 4M5.5 12v8h13v-8', send: 'M12 20V5M6 11l6-6 6 6', trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 13h8.4L17 7', undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3', out: 'M9 5H5v14h14v-4M13 4h7v7M20 4l-9 9', ticket: 'M3.5 7h17v3.5a1.5 1.5 0 000 3V17h-17v-3.5a1.5 1.5 0 000-3zM14.5 7.5v9', alert: 'M12 4L2.8 19.5h18.4zM12 10v4.5M12 17v.1', gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ n, size = 22 }: { n: IconName; size?: number }) => <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[n]} /></svg>;
export const Ball = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size * 0.64} viewBox="0 0 50 32" aria-hidden="true"><path d="M1 16C8 5 17 1 25 1s17 4 24 15c-7 11-16 15-24 15S8 27 1 16z" fill="#a4491f" /><path d="M9 7.5C6 10 3.5 12.5 1 16c2.5 3.5 5 6 8 8.5 1.5-5.5 1.5-11.5 0-17zM41 7.5c3 2.5 5.5 5 8 8.5-2.5 3.5-5 6-8 8.5-1.5-5.5-1.5-11.5 0-17z" fill="#7c3212" /><path d="M16 15h18M20 11.5v7M25 11.5v7M30 11.5v7" stroke="#fff" stroke-width="2.2" stroke-linecap="round" /></svg>
);
