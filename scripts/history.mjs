/**
 * Weekly dynasty prices for the last three seasons, read from the DynastyProcess repository's
 * own history. Finished weeks never change, so only new ones are fetched.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { splitRecord } from './csv.mjs';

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
  writeFileSync(path, JSON.stringify(next));
  console.log(`history.json  ${weeks.length} weeks, ${Object.keys(next.players).length} players`);
}
