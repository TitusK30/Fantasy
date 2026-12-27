/** Lineup slots and the best possible lineup for any combination of them. */
export const SLOTS: Record<string, string[]> = {
  QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], K: ['K'], DEF: ['DEF'], DL: ['DL'], LB: ['LB'], DB: ['DB'],
  FLEX: ['RB', 'WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], IDP_FLEX: ['DL', 'LB', 'DB'],
};
export const SLOT_NAMES: Record<string, string> = { FLEX: 'Flex', WRRB_FLEX: 'RB/WR flex', REC_FLEX: 'WR/TE flex', SUPER_FLEX: 'Superflex', IDP_FLEX: 'IDP flex', BN: 'Bench', IR: 'IR', TAXI: 'Taxi' };
export const starters = (slots: string[]) => slots.filter((s) => SLOTS[s]);

export interface Candidate { id: string; pos: string[]; pts: number }
export interface Filled { slot: string; id: string; pts: number }

/**
 * Highest-scoring legal lineup. Taking players from best to worst and seating each one
 * whenever a chain of slot moves can make room is optimal, even when flex slots overlap.
 * `copies` fills that many teams at once, which gives league-wide starter demand.
 */
export function bestLineup(players: Candidate[], slots: string[], copies = 1): Filled[] {
  const types = [...new Set(starters(slots))];
  const cap = types.map((t) => slots.filter((s) => s === t).length * copies);
  const seated: Candidate[][] = types.map(() => []);
  let open = cap.reduce((a, b) => a + b, 0);
  const fits = (p: Candidate, t: number) => p.pos.some((x) => SLOTS[types[t]].includes(x));

  const seat = (p: Candidate, seen: boolean[]): boolean => {
    for (let t = 0; t < types.length; t++) if (!seen[t] && fits(p, t) && seated[t].length < cap[t]) { seated[t].push(p); return true; }
    for (let t = 0; t < types.length; t++) {
      if (seen[t] || !fits(p, t)) continue;
      seen[t] = true;
      // One player per position mix is enough to try: the rest would move the same way.
      const tried = new Set<string>();
      for (let i = 0; i < seated[t].length; i++) {
        const other = seated[t][i];
        const key = other.pos.join();
        if (tried.has(key)) continue;
        tried.add(key);
        if (seat(other, seen)) { seated[t][i] = p; return true; }
      }
    }
    return false;
  };
  const full = new Set<string>();
  for (const p of [...players].sort((a, b) => b.pts - a.pts)) {
    if (!open) break;
    if (p.pts <= 0) break;
    const key = p.pos.join();
    if (full.has(key)) continue;
    if (seat(p, types.map(() => false))) open--;
    else full.add(key);
  }
  const order = starters(slots);
  return types.flatMap((slot, t) => seated[t].map((p) => ({ slot, id: p.id, pts: p.pts })))
    .sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot) || b.pts - a.pts);
}
export const total = (l: Filled[]) => l.reduce((t, x) => t + x.pts, 0);
