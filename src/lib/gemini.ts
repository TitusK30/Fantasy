/**
 * Talks to Gemini with the person's own free key, the same way as the Fitness and Bible apps.
 * The key stays in this browser and goes only to Google. It is never in the repository or the site.
 */
const KEY = 'gemini-key'; const RESTING = 'gemini-resting'; const NO_SEARCH = 'gemini-no-search';
/** Google counts free uses per model, so when one runs out the next one answers. */
export const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'];
/** Free keys only get Google Search on this older model. Newer ones refuse it without billing. */
const SEARCH_MODEL = 'gemini-2.5-flash-lite';
const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const write = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } };

export const getKey = () => read(KEY);
export function setKey(k: string) { write(KEY, k.trim()); write(RESTING, ''); write(NO_SEARCH, ''); }
/** Titus's other apps live at the same address, so in a normal browser tab their saved key can be offered here. */
export function siblingKey(): { app: string; key: string } | null {
  const fit = read('fitness-chat-key'); if (fit) return { app: 'Fitness', key: fit };
  try { const b = (JSON.parse(read('chatKey') || '{}') as { gemini?: string }).gemini; if (b) return { app: 'Bible', key: b }; } catch { /* not that app's format */ }
  return null;
}

export interface Part { text?: string; thought?: boolean; functionCall?: { name: string; args?: Record<string, unknown>; id?: string }; functionResponse?: { name: string; id?: string; response: unknown }; [k: string]: unknown }
export interface Content { role: 'user' | 'model'; parts: Part[] }
interface Reply { candidates?: { content?: Content; finishReason?: string; groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[]; searchEntryPoint?: { renderedContent?: string } }; urlContextMetadata?: { urlMetadata?: { retrievedUrl?: string; urlRetrievalStatus?: string }[] } }[] }
interface Problem { status: number; final?: string; limit?: boolean; today?: boolean; none?: boolean; wait?: number; busy?: boolean }
export class GeminiError extends Error { constructor(message: string, readonly problem?: Problem) { super(message); } }

async function call(model: string, body: unknown): Promise<Reply> {
  let r: Response;
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': getKey() }, body: JSON.stringify(body) });
  } catch { throw new GeminiError('Could not reach Google. Check your connection and try again.', { status: 0, final: 'offline' }); }
  if (r.ok) return (await r.json()) as Reply;
  throw new GeminiError('', await problemOf(r));
}
async function problemOf(r: Response): Promise<Problem> {
  const e = ((await r.json().catch(() => null)) as { error?: { message?: string; details?: { violations?: { quotaId?: string }[]; retryDelay?: string }[] } } | null)?.error ?? {};
  const message = String(e.message ?? ''); const status = r.status;
  if (status === 429) {
    const today = !!e.details?.some((d) => d.violations?.some((v) => /PerDay/i.test(v.quotaId ?? '')));
    return { status, limit: true, today, none: /limit: 0\b/.test(message), wait: today ? untilReset() : Math.ceil(parseFloat(e.details?.find((d) => d.retryDelay)?.retryDelay ?? '')) || 60 };
  }
  if (status >= 500) return { status, busy: true };
  if (status === 404) return { status, wait: 86400 }; // the model was retired
  if (status === 401 || status === 403 || /api key/i.test(message)) return { status, final: 'Google didn’t accept that key. Remove it below and paste it again.' };
  return { status, final: `Gemini couldn’t answer that (${status}). ${message.split('\n')[0].slice(0, 160)}`.trim() };
}
/** Google's day starts over at midnight in California. */
function untilReset() { const [h, m, s] = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Los_Angeles' }).split(':').map(Number); return 86400 - (h * 3600 + m * 60 + s); }
const resting = (): Record<string, number> => { try { return JSON.parse(read(RESTING) || '{}') as Record<string, number>; } catch { return {}; } };
const rest = (m: string, seconds: number) => write(RESTING, JSON.stringify({ ...resting(), [m]: Date.now() + seconds * 1000 }));
function order() { const r = resting(); const asleep = (m: string) => (r[m] ?? 0) > Date.now(); return [...MODELS.filter((m) => !asleep(m)), ...MODELS.filter(asleep)]; }
function explain(ps: Problem[]): string {
  const limits = ps.filter((p) => p.limit);
  if (!limits.length || (limits.length < ps.length && ps.some((p) => p.busy))) return 'Google is busy right now. Try again in a minute.';
  if (limits.every((p) => p.none)) return 'Google gives this key no free uses. Make a new key at aistudio.google.com/apikey.';
  const s = Math.min(...limits.map((p) => p.wait ?? 60));
  if (!limits.every((p) => p.today)) return `That was a lot in one minute for a free key. Try again in ${s < 90 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`}.`;
  return `Today’s free uses are gone on every model. They start over at ${new Date(Date.now() + s * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.`;
}
/** Runs a whole job on one model, moving to the next only if that one is out of uses or busy. */
async function withModels<T>(job: (model: string) => Promise<T>): Promise<T> {
  const problems: Problem[] = [];
  for (const model of order()) {
    try { return await job(model); } catch (e) {
      if (!(e instanceof GeminiError) || !e.problem) throw e;
      if (e.problem.final) throw new GeminiError(e.problem.final === 'offline' ? e.message : e.problem.final);
      if (e.problem.wait) rest(model, e.problem.wait);
      problems.push(e.problem);
    }
  }
  throw new GeminiError(explain(problems));
}
const textOf = (c?: Content) => (c?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();

/* ---------- the conversation ---------- */
export interface Tool { name: string; description: string; parameters: Record<string, unknown>; run: (args: Record<string, unknown>) => Promise<unknown> | unknown }
const ROUNDS = 7;
/** Lets the model call tools until it has an answer. Results are kept, so a switch of model does not repeat the work. */
export async function converse(system: string, history: { role: 'user' | 'assistant'; text: string }[], tools: Tool[], onStep: (name: string) => void = () => {}): Promise<string> {
  const done = new Map<string, unknown>();
  return withModels(async (model) => {
    const contents: Content[] = history.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
    for (let round = 0; round <= ROUNDS; round++) {
      const r = await call(model, {
        systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 6000 },
        tools: [{ functionDeclarations: tools.map(({ name, description, parameters }) => ({ name, description, parameters })) }],
        // On the last round it has to answer with what it has.
        toolConfig: { functionCallingConfig: { mode: round === ROUNDS ? 'NONE' : 'AUTO' } },
      });
      const c = r.candidates?.[0]?.content; const calls = (c?.parts ?? []).flatMap((p) => (p.functionCall ? [p.functionCall] : []));
      if (!calls.length) { const t = textOf(c); if (t) return t; throw new GeminiError('Gemini sent back an empty answer. Try asking another way.'); }
      contents.push(c!); // exactly as it came, because it carries signatures Google checks
      const parts = await Promise.all(calls.map(async (f): Promise<Part> => {
        const key = `${f.name}|${JSON.stringify(f.args ?? {})}`;
        if (!done.has(key)) {
          onStep(f.name); const tool = tools.find((t) => t.name === f.name);
          try { done.set(key, tool ? await tool.run(f.args ?? {}) : { error: 'No such tool.' }); } catch (e) { done.set(key, { error: (e as Error).message }); }
        }
        return { functionResponse: { name: f.name, ...(f.id ? { id: f.id } : {}), response: { result: done.get(key) } } };
      }));
      contents.push({ role: 'user', parts });
    }
    throw new GeminiError('That took too many steps. Try a narrower question.');
  });
}

/* ---------- the internet ---------- */
export interface Source { title: string; url: string }
export interface WebAnswer { text: string; sources: Source[]; suggestions?: string; via: 'search' | 'pages' }
const web = (u?: string) => !!u && /^https?:\/\//.test(u);
/** Google Search if this key has it, otherwise news pages opened one at a time, which Google lets free keys do. */
export async function lookUp(query: string): Promise<WebAnswer | null> {
  const ask = `Today is ${new Date().toDateString()}. Find current information for a fantasy football question: ${query}\nReport only what the sources say, with dates. If they don't answer it, say so.`;
  if (Number(read(NO_SEARCH) || 0) < Date.now()) {
    try {
      const r = await call(SEARCH_MODEL, { contents: [{ role: 'user', parts: [{ text: ask }] }], tools: [{ google_search: {} }] });
      const c = r.candidates?.[0]; const g = c?.groundingMetadata; const sources = (g?.groundingChunks ?? []).flatMap((x) => (web(x.web?.uri) ? [{ title: x.web!.title || 'Source', url: x.web!.uri! }] : []));
      if (sources.length && textOf(c?.content)) return { text: textOf(c!.content), sources, suggestions: g?.searchEntryPoint?.renderedContent, via: 'search' };
    } catch (e) {
      const p = e instanceof GeminiError ? e.problem : undefined;
      if (p?.final === 'offline') throw e;
      if (p && !p.busy) write(NO_SEARCH, String(Date.now() + Math.max(p.wait ?? 0, p.none || p.status !== 429 ? 7 * 86400 : 60) * 1000));
    }
  }
  const q = encodeURIComponent(query);
  return readPages([`https://news.google.com/rss/search?q=${q}+when:30d&hl=en-US&gl=US&ceid=US:en`, `https://www.bing.com/news/search?q=${q}&format=rss`, `https://html.duckduckgo.com/html/?q=${q}`], ask);
}
/** Null unless Google says it really opened a page, so nothing gets answered from memory and passed off as news. */
export async function readPages(urls: string[], ask: string): Promise<WebAnswer | null> {
  const r = await withModels((m) => call(m, { contents: [{ role: 'user', parts: [{ text: `${ask}\n\nOpen these pages and use only what is on them:\n${urls.join('\n')}` }] }], tools: [{ url_context: {} }] }));
  const c = r.candidates?.[0]; const opened = (c?.urlContextMetadata?.urlMetadata ?? []).filter((x) => /SUCCESS/.test(x.urlRetrievalStatus ?? '') && web(x.retrievedUrl));
  const text = textOf(c?.content);
  return opened.length && text ? { text, sources: opened.map((x) => ({ title: new URL(x.retrievedUrl!).hostname.replace(/^www\./, ''), url: x.retrievedUrl! })), via: 'pages' } : null;
}
