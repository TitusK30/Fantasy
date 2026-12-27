import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';

/** Split one complete CSV record into fields. */
export function splitRecord(line) {
  if (!line.includes('"')) return line.split(',');
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') cur += c;
      else if (line[i + 1] === '"') { cur += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const quoteCount = (s) => {
  let n = 0;
  for (let i = s.indexOf('"'); i !== -1; i = s.indexOf('"', i + 1)) n++;
  return n;
};

/**
 * Stream a CSV file (gzipped if it ends in .gz) and call onRow(get) per record,
 * where get(column) returns the raw string. Quoted newlines are supported.
 */
export async function readCsv(path, onRow) {
  let stream = createReadStream(path);
  if (path.endsWith('.gz')) stream = stream.pipe(createGunzip());
  stream.setEncoding('utf8');
  let header = null;
  let index = null;
  let pending = '';
  let tail = '';
  const handle = (raw) => {
    const line = pending ? `${pending}\n${raw}` : raw;
    if (quoteCount(line) % 2 === 1) { pending = line; return; }
    pending = '';
    const rec = splitRecord(line.endsWith('\r') ? line.slice(0, -1) : line);
    if (!header) {
      header = rec;
      index = new Map(rec.map((h, i) => [h, i]));
      return;
    }
    if (rec.length === 1 && rec[0] === '') return;
    onRow((col) => {
      const v = rec[index.get(col)];
      return v === undefined || v === 'NA' ? '' : v;
    });
  };
  for await (const chunk of stream) {
    const lines = (tail + chunk).split('\n');
    tail = lines.pop();
    for (const l of lines) handle(l);
  }
  if (tail) handle(tail);
  return header ?? [];
}
