/**
 * Recomputes the two sets of averages the app relies on, from built season files:
 *   scripts/expected.json  what an average player does with each kind of target, throw and carry
 *   src/lib/curves.json    how scoring changes with age, by position
 * Run by hand about once a year: npm run data && node scripts/fit.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { passBucket, runBucket } from './expected.mjs';

const read = (f) => JSON.parse(readFileSync(`public/data/${f}.json`, 'utf8'));
const { season, seasons } = read('meta');

const sums = {};
const add = (k, vals) => { const a = (sums[k] ??= [0, 0, 0, 0, 0, 0]); a[0]++; vals.forEach((v, i) => { a[i + 1] += v; }); };
for (const s of seasons.filter((x) => x < season && x >= season - 5)) {
  const c = read(`plays-${s}`).cols;
  for (let i = 0; i < c.week.length; i++) {
    const f = c.flags[i]; const fd = f & 64 ? 1 : 0;
    if (c.type[i] === 0) add(passBucket(c.air[i], c.yl[i]), [f & 4 ? 1 : 0, f & 4 ? c.yards[i] : 0, f & 8 ? 1 : 0, f & 4 ? fd : 0, f & 32 ? 1 : 0]);
    else if (c.type[i] === 1) add(runBucket(c.yl[i], f & 1024), [0, c.yards[i], f & 16 ? 1 : 0, fd, 0]);
  }
}
// Order: catches, yards, touchdowns, first downs, interceptions.
writeFileSync('scripts/expected.json', `${JSON.stringify(Object.fromEntries(Object.entries(sums).sort().map(([k, [n, ...v]]) => [k, v.map((x) => +(x / n).toFixed(4))])), null, 1)}\n`);

// Age curves: PPR points per game this year against last year, for players who mattered last year.
// Someone who drops out of the league counts as zero, so old ages are not flattered by survivors.
const years = {};
for (const s of seasons) {
  const t = read(`stats-${s}`); const c = t.cols; const m = (years[s] = new Map());
  for (let i = 0; i < c.player.length; i++) {
    const p = t.players[c.player[i]];
    if (c.post[i] || !p.b || !['QB', 'RB', 'WR', 'TE'].includes(p.p)) continue;
    const g = (k) => c[k]?.[i] ?? 0;
    const e = m.get(p.id) ?? { p: p.p, age: (Date.UTC(s, 8, 1) - Date.parse(p.b)) / 31557600000, pts: 0, n: 0 };
    e.pts += g('passing_yards') * 0.04 + g('passing_tds') * 4 - g('passing_interceptions') + (g('rushing_yards') + g('receiving_yards')) * 0.1 + (g('rushing_tds') + g('receiving_tds')) * 6 + g('receptions'); e.n++;
    m.set(p.id, e);
  }
}
const curves = {};
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  const byAge = {};
  for (const s of seasons.filter((x) => x < season)) {
    const next = years[s + 1];
    if (!next) continue;
    for (const [id, e] of years[s]) {
      if (e.p !== pos || e.n < 6 || e.pts / e.n < (pos === 'QB' ? 12 : 7)) continue;
      const n = next.get(id); const a = Math.floor(e.age);
      (byAge[a] ??= []).push([e.pts / e.n, n && n.n >= 3 ? n.pts / n.n : 0]);
    }
  }
  // Lean on a neutral -10% where samples are thin, then allow only decline with age:
  // neighboring ages that rise are averaged together until the curve never does.
  const k = 15; const blocks = [];
  for (let a = 21; a <= 40; a++) {
    const rows = byAge[a] ?? [];
    const b = rows.reduce((t, r) => t + r[0], 0); const f = rows.reduce((t, r) => t + r[1], 0);
    const mean = rows.length ? b / rows.length : 10;
    blocks.push({ from: a, to: a, w: rows.length + k, v: (f + k * mean * 0.9) / (b + k * mean) });
    while (blocks.length > 1 && blocks.at(-1).v > blocks.at(-2).v) {
      const y = blocks.pop(); const x = blocks.pop();
      blocks.push({ from: x.from, to: y.to, w: x.w + y.w, v: (x.v * x.w + y.v * y.w) / (x.w + y.w) });
    }
  }
  curves[pos] = {};
  for (const x of blocks) for (let a = x.from; a <= x.to; a++) curves[pos][a] = +x.v.toFixed(3);
}
writeFileSync('src/lib/curves.json', `${JSON.stringify(curves, null, 1)}\n`);
console.log(curves);
