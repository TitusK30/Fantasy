import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { converse, getKey, setKey, siblingKey } from '../lib/gemini';
import { clearTrade, go, goPlayer, iGet, iGive, league, partnerId } from '../state';
import { systemPrompt, tools, type Card } from './agent';
import { Card as Panel, cx, Hero, More } from './bits';
import { Icon } from './icons';
import { openView } from './Stats';

interface Message { role: 'user' | 'assistant'; text: string; cards?: Card[]; failed?: boolean }
interface Chat { id: string; at: number; messages: Message[] }
const KEY = 'chats'; const KEPT = 20;
const chats = signal<Chat[]>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Chat[]; } catch { return []; } })());
const save = (list: Chat[]) => { chats.value = list.sort((a, b) => b.at - a.at).slice(0, KEPT); try { localStorage.setItem(KEY, JSON.stringify(chats.value)); } catch { /* storage full: the chat still works until the app closes */ } };
const current = signal<string | null>(null);
const working = signal<string | null>(null); // the chat waiting for an answer
const step = signal('');
const STEPS: Record<string, string> = { query_stats: 'Checking the stats', player_details: 'Looking up the player', rankings: 'Checking the rankings', team_report: 'Looking at teams', judge_trade: 'Weighing the trade', find_offers: 'Finding offers', weekly_help: 'Checking your week', college_prospects: 'Looking at the rookie class', search_web: 'Searching the web', read_page: 'Reading the page' };

async function answer(id: string) {
  const chat = () => chats.value.find((c) => c.id === id)!; const add = (m: Message) => { if (chat()) save([{ ...chat(), at: Date.now(), messages: [...chat().messages, m] }, ...chats.value.filter((c) => c.id !== id)]); };
  working.value = id; step.value = 'Thinking'; const cards: Card[] = [];
  try {
    const same = (a: Card, b: Card) => JSON.stringify(a) === JSON.stringify(b);
    const text = await converse(systemPrompt(), chat().messages.filter((m) => !m.failed).slice(-10).map(({ role, text }) => ({ role, text })), tools((c) => { if (!cards.some((x) => same(x, c))) cards.push(c); }), (name) => { step.value = STEPS[name] ?? 'Working'; });
    add({ role: 'assistant', text, cards: cards.filter((c) => c.kind !== 'player' || cards.filter((x) => x.kind === 'player').length <= 3).slice(0, 6) });
  } catch (e) { add({ role: 'assistant', text: (e as Error).message || 'Something went wrong.', failed: true }); }
  working.value = null;
}
function send(text: string) {
  if (working.value) return;
  const old = chats.value.find((c) => c.id === current.value); const id = old?.id ?? crypto.randomUUID(); current.value = id;
  save([{ id, at: Date.now(), messages: [...(old?.messages ?? []), { role: 'user', text }] }, ...chats.value.filter((c) => c.id !== id)]);
  void answer(id);
}

export function AskPage() {
  const [key, set] = useState(getKey()); const end = useRef<HTMLDivElement>(null); const [text, setText] = useState('');
  const chat = chats.value.find((c) => c.id === current.value); const l = league.value; const mine = !!l.myTeam;
  useEffect(() => { if (chat?.messages.length) end.current?.scrollIntoView({ block: 'end' }); }, [chat?.messages.length, working.value]);
  if (!key) return <KeySetup onSave={(k) => { setKey(k); set(k.trim()); }} />;
  const ideas = [...(mine ? ['Who should I start this week?', 'What’s my biggest weakness, and who could fix it?'] : []), 'Which WRs have the most deep targets since week 10?', 'What’s the latest injury news for the top running backs?', 'Which defenses give up the most points to tight ends?', ...(mine ? [] : ['Who is the most valuable player under 23?'])];
  const submit = () => { const t = text.trim(); if (t && !working.value) { setText(''); send(t); } };
  const busy = working.value !== null; const waiting = busy && working.value === current.value; const last = chat?.messages.at(-1);
  const trust = <><p>Answers come from Google’s Gemini, using this app’s data and the web. They can be wrong.</p><p>Questions go to Google with your free key, along with the league and team details needed to answer them. Google may use them to improve its products.</p></>;
  return (
    <>
      <Hero title={chat ? 'Ask' : 'What do you want to know?'} right={chat ? <button class="pill" onClick={() => { current.value = null; }}><Icon n="plus" size={18} />New chat</button> : undefined}
        info={<>{trust}<button class="btn" onClick={() => { setKey(''); set(''); }}>Remove my key</button></>} />
      {!chat && <><div class="ideas">{ideas.slice(0, 4).map((x) => <button key={x} disabled={busy} onClick={() => send(x)}>{x}<Icon n="next" size={18} /></button>)}</div>
        {chats.value.length > 0 && <Panel flush title="Past chats"><More items={chats.value} first={4}>{(c) => <div key={c.id} class="prow"><button class="line" onClick={() => { current.value = c.id; }}><Icon n="ask" size={20} /><span class="clip">{c.messages[0]?.text}</span></button><button class="x" aria-label="Delete chat" onClick={() => save(chats.value.filter((x) => x.id !== c.id))}><Icon n="trash" size={19} /></button></div>}</More></Panel>}</>}
      {chat && <div class="talk" aria-live="polite">{chat.messages.map((m, i) => <div key={i} class={cx('said', m.role === 'user' && 'me', m.failed && 'failed')}><Text text={m.text} />{m.cards?.map((c, k) => <CardView key={k} c={c} />)}{m.failed && m === last && !busy && <button class="btn small" onClick={() => { save([{ ...chat, messages: chat.messages.slice(0, -1) }, ...chats.value.filter((c) => c.id !== chat.id)]); void answer(chat.id); }}>Try again</button>}</div>)}
        {waiting && <div class="said dots" role="status"><i /><i /><i />{step.value}</div>}<div ref={end} /></div>}
      <form class="ask" onSubmit={(e) => { e.preventDefault(); submit(); }}><div><input value={text} placeholder="Players, trades, news…" aria-label="Your question" enterkeyhint="send" autocomplete="off" onInput={(e) => setText(e.currentTarget.value)} /><button aria-label="Send" disabled={busy || !text.trim()}><Icon n="send" /></button></div></form>
    </>
  );
}
function KeySetup({ onSave }: { onSave: (k: string) => void }) {
  const [k, setK] = useState(''); const other = siblingKey();
  return (
    <>
      <Hero title="Ask anything" sub="Plain English in, answers from your leagues out" />
      <Panel title="Add your free Gemini key">
        {other && <><p>Your {other.app} app has a key saved in this browser.</p><button class="btn primary" onClick={() => onSave(other.key)}>Use the same key</button><p class="hint center">or paste another</p></>}
        <form class="row" onSubmit={(e) => { e.preventDefault(); if (k.trim()) onSave(k); }}><input class="grow" type="password" value={k} placeholder="Gemini key" aria-label="Gemini key" autocomplete="off" autocapitalize="off" spellcheck={false} onInput={(e) => setK(e.currentTarget.value)} /><button class={cx('btn', !other && 'primary')} disabled={!k.trim()}>Save</button></form>
        <a class="btn" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Get a free key<Icon n="out" size={18} /></a>
        <p class="hint">The key stays on this device and is only sent to Google. Your questions go to Google too, with the league and team details needed to answer them. On free keys, Google may use them to improve its products.</p>
      </Panel>
    </>
  );
}
/** Bold, bullets and paragraphs. Everything else shows as typed, so an answer can never add its own markup. */
function Text({ text }: { text: string }) {
  const bold = (s: string) => s.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.split('\n')) { const line = raw.trim(); if (!line) { blocks.push({ list: false, lines: [] }); continue; } const list = /^([-*•]|\d+\.)\s+/.test(line); const last = blocks.at(-1); if (list && last?.list) last.lines.push(line); else blocks.push({ list, lines: [line] }); }
  return <>{blocks.filter((b) => b.lines.length).map((b, i) => (b.list ? <ul key={i}>{b.lines.map((x, k) => <li key={k}>{bold(x.replace(/^([-*•]|\d+\.)\s+/, ''))}</li>)}</ul> : <p key={i}>{bold(b.lines[0].replace(/^#+\s*/, ''))}</p>))}</>;
}
function CardView({ c }: { c: Card }) {
  if (c.kind === 'stats') return <div class="found"><b>{c.title}</b>{c.rows.map(([n, x], i) => <span key={i} class="row between"><span>{i + 1}. {n}</span><b class="val">{x}</b></span>)}<button class="btn small" onClick={() => openView(c.view)}>Open in Stats</button></div>;
  if (c.kind === 'trade') return <div class="found"><b>{c.text}</b><button class="btn small" onClick={() => { clearTrade(); partnerId.value = c.partner; iGet.value = c.get; iGive.value = c.give; go('trade'); }}>Open in the calculator</button></div>;
  if (c.kind === 'player') return <button class="btn small" onClick={() => goPlayer(c.id)}>{c.name}’s page</button>;
  return <div class="found"><b>Sources</b>{c.list.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener">{s.title}</a>)}{c.suggestions && <iframe title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc={`<base target="_blank">${c.suggestions}`} />}</div>;
}
