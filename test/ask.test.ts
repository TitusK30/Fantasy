import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { converse, lookUp, MODELS, setKey, type Tool } from '../src/lib/gemini';
// @ts-expect-error plain script without types
import { parseFeed } from '../scripts/news.mjs';

interface Sent { url: string; body: { contents: { role: string; parts: Record<string, unknown>[] }[]; tools: Record<string, unknown>[] }; key: string }
let sent: Sent[]; let replies: ((s: Sent) => [number, unknown])[];
const say = (text: string) => [200, { candidates: [{ content: { role: 'model', parts: [{ text }] } }] }] as [number, unknown];
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  sent = []; replies = []; setKey('test-key');
  vi.stubGlobal('fetch', async (url: string, init: { body: string; headers: Record<string, string> }) => { const s = { url, body: JSON.parse(init.body), key: init.headers['x-goog-api-key'] }; sent.push(s); const [status, body] = replies.shift()!(s); return new Response(JSON.stringify(body), { status }); });
});
afterEach(() => vi.unstubAllGlobals());
const tool = (): Tool & { calls: unknown[] } => { const calls: unknown[] = []; return { calls, name: 'rankings', description: 'x', parameters: {}, run: (a) => { calls.push(a); return ['1. Someone']; } }; };
const wants = () => [200, { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'rankings', args: { limit: 1 }, id: 'f1' }, thoughtSignature: 'sig' }] } }] }] as [number, unknown];
const outOfUses = () => [429, { error: { message: 'quota', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProject' }] }] } }] as [number, unknown];

describe('the Gemini conversation', () => {
  it('runs a tool, hands back the result, and keeps signatures', async () => {
    const t = tool(); replies = [wants, () => say('Someone is first.')];
    expect(await converse('sys', [{ role: 'user', text: 'who?' }], [t])).toBe('Someone is first.');
    expect(t.calls).toEqual([{ limit: 1 }]); const c = sent[1].body.contents;
    expect(c[1].parts[0].thoughtSignature).toBe('sig'); expect(c[2].parts[0].functionResponse).toEqual({ name: 'rankings', id: 'f1', response: { result: ['1. Someone'] } });
    expect(sent[0].key).toBe('test-key'); expect(sent[0].url).not.toContain('test-key');
  });
  it('moves to the next model when one is out of uses, without repeating the work', async () => {
    const t = tool(); replies = [wants, outOfUses, wants, () => say('Done')];
    expect(await converse('sys', [{ role: 'user', text: 'who?' }], [t])).toBe('Done');
    expect(t.calls).toHaveLength(1); expect(sent[1].url).toContain(MODELS[0]); expect(sent[2].url).toContain(MODELS[1]);
  });
  it('says when every model is out for the day, and when a key is wrong', async () => {
    replies = MODELS.map(() => outOfUses); await expect(converse('s', [{ role: 'user', text: 'q' }], [])).rejects.toThrow('Today’s free uses are gone');
    replies = [() => [400, { error: { message: 'API key not valid' } }]]; await expect(converse('s', [{ role: 'user', text: 'q' }], [])).rejects.toThrow('didn’t accept that key');
  });
});
describe('the web', () => {
  it('uses Google Search when the key has it', async () => {
    replies = [() => [200, { candidates: [{ content: { parts: [{ text: 'News' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://a.com/x', title: 'a.com' } }, { web: { uri: 'javascript:alert(1)' } }] } }] }]];
    expect(await lookUp('q')).toMatchObject({ text: 'News', via: 'search', sources: [{ title: 'a.com', url: 'https://a.com/x' }] });
  });
  it('opens news pages when search is refused, and stops asking for search', async () => {
    const page = () => [200, { candidates: [{ content: { parts: [{ text: 'From a page' }] }, urlContextMetadata: { urlMetadata: [{ retrievedUrl: 'https://www.bing.com/news', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } }] }] as [number, unknown];
    replies = [() => [429, { error: { message: 'limit: 0' } }], page, page];
    expect(await lookUp('q')).toMatchObject({ via: 'pages', text: 'From a page' }); await lookUp('again');
    expect(sent.map((s) => Object.keys(s.body.tools[0])[0])).toEqual(['google_search', 'url_context', 'url_context']);
  });
  it('gives nothing rather than an answer from memory when no page opened', async () => {
    replies = [() => [404, {}], () => [200, { candidates: [{ content: { parts: [{ text: 'I think…' }] }, urlContextMetadata: { urlMetadata: [{ retrievedUrl: 'https://x.com', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_ERROR' }] } }] }]];
    expect(await lookUp('q')).toBeNull();
  });
});
it('reads the headlines feed', () => {
  const item = (link: string) => `<item><title><![CDATA[Bills' Moore returns & scores]]></title><description>He&#39;s back</description><link>${link}</link><pubDate>Sat, 26 Dec 2026 01:21:09 EST</pubDate></item>`;
  expect(parseFeed(`<rss><channel><title>ESPN</title>${item('https://www.espn.com/nfl/story/_/id/1/a')}${item('https://evil.example/espn.com/')}</channel></rss>`)).toEqual([{ t: "Bills' Moore returns & scores", d: "He's back", u: 'https://www.espn.com/nfl/story/_/id/1/a', at: Date.UTC(2026, 11, 26, 6, 21, 9) }]);
});
