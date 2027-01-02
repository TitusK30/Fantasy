/**
 * Weekly dynasty prices for the last three seasons, read from the DynastyProcess repository's
 * own history. Finished weeks never change, so only new ones are fetched.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { splitRecord } from './csv.mjs';

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];
const TIERS = { Early: [0, 1 / 3], Mid: [1 / 3, 2 / 3], Late: [2 / 3, 1], '': [0, 1] };
/**
 * On January 1 DynastyProcess swaps the coming draft's "2027 Early 1st" for exact slots, "2027 Pick 1.01", until the
 * draft. The app and the trade market think in early, mid and late, so those carry on from their last price and move
 * with the slots. Without a last price they start at the average of their third of the round.
 */
export function keepTiers(history) {
  const years = new Set(Object.keys(history.picks).map((k) => k.slice(0, 4)));
  for (const year of years) for (let r = 1; r <= 5; r++) {
    const slots = Object.keys(history.picks).filter((k) => k.startsWith(`${year} Pick ${r}.`)).sort().map((k) => history.picks[k]);
    if (!slots.length) continue;
    const before = (w, sf) => (w < 0 ? 0 : slots.reduce((t, s) => t + s[sf][w], 0));
    for (const [tier, [from, to]] of Object.entries(TIERS)) {
      const line = (history.picks[[year, tier, ORD[r]].filter(Boolean).join(' ')] ??= [history.weeks.map(() => 0), history.weeks.map(() => 0)]);
      for (const sf of [0, 1]) for (let w = 0; w < history.weeks.length; w++) {
        const now = before(w, sf); if (line[sf][w] || !now) continue;
        const then = before(w - 1, sf); const last = w ? line[sf][w - 1] : 0;
        const third = slots.slice(Math.round(slots.length * from), Math.round(slots.length * to));
        line[sf][w] = Math.round(last ? last * (then ? now / then : 1) : third.reduce((t, s) => t + s[sf][w], 0) / (third.length || 1));
      }
    }
  }
  return history;
}

export async function buildHistory(out, season, fpToSleeper, players) {
  const path = join(out, 'history.json');
  const old = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { weeks: [], players: {}, picks: {} };
  const dir = mkdtempSync(join(tmpdir(), 'dp-'));
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
  execFileSync('git', ['clone', '-q', '--filter=blob:none', '--no-checkout', '--single-branch', 'https://github.com/dynastyprocess/data', dir], { stdio: 'ignore' });
  const seen = new Set();
  const commits = git('log', '--format=%H %cs', `--since=${season - 2}-03-01`, '--', 'files/values.csv').trim().split('\n').map((l) => l.split(' ')).filter(([, day]) => !seen.has(day) && seen.add(day)).reverse();
  const weeks = commits.map((c) => c[1]);
  const next = { weeks, players: {}, picks: {} };
  const blank = () => weeks.map(() => 0);
  commits.forEach(([sha, day], w) => {
    const had = old.weeks.indexOf(day);
    if (had >= 0) {
      for (const kind of ['players', 'picks']) for (const [id, cols] of Object.entries(old[kind])) { const to = (next[kind][id] ??= [blank(), blank()]); to[0][w] = cols[0][had]; to[1][w] = cols[1][had]; }
      return;
    }
    const lines = git('show', `${sha}:files/values.csv`).trim().split('\n');
    const head = splitRecord(lines[0]); const at = (r, c) => r[head.indexOf(c)];
    for (const line of lines.slice(1)) {
      const r = splitRecord(line);
      const pick = at(r, 'pos') === 'PICK';
      const id = pick ? at(r, 'player') : fpToSleeper.get(at(r, 'fp_id'));
      const v = [Number(at(r, 'value_1qb')) || 0, Number(at(r, 'value_2qb')) || 0];
      if (!id || (!pick && !players[id]) || Math.max(...v) < 25) continue;
      const to = (next[pick ? 'picks' : 'players'][id] ??= [blank(), blank()]);
      to[0][w] = v[0]; to[1][w] = v[1];
    }
  });
  keepTiers(next);
  writeFileSync(path, JSON.stringify(next));
  console.log(`history.json  ${weeks.length} weeks, ${Object.keys(next.players).length} players`);
  return next;
}
