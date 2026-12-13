// AI helper page, shown inside the panel. It uses Chrome's built-in model (Gemini Nano) through
// the Prompt API, so it runs on the user's computer with no API key and no server.
import type { AiContext } from '../content/panel';

interface LMSession {
  promptStreaming(input: string, opts?: { signal?: AbortSignal }): ReadableStream<string>;
  destroy(): void;
}
interface LMStatic {
  availability(opts?: object): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create(opts?: object): Promise<LMSession>;
}
declare const LanguageModel: LMStatic | undefined;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $('status');
const progress = $<HTMLProgressElement>('progress');
const out = $('out');
const buttons = { download: $<HTMLButtonElement>('download'), explain: $<HTMLButtonElement>('explain'), review: $<HTMLButtonElement>('review'), ask: $<HTMLButtonElement>('ask') };
const question = $<HTMLTextAreaElement>('question');

const OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

const SYSTEM = [
  'You are a senior QA automation engineer who helps testers choose robust Selenium and Playwright locators.',
  'Prefer, in order: test ids, ids that do not look generated, ARIA role with accessible name, labels, name attributes, short text, then CSS, then XPath.',
  'Positional and absolute XPath, nth-of-type, and generated ids or class names are fragile.',
  'Answer in plain short sentences. Use at most 6 sentences unless asked for code. Put code on its own line.',
].join(' ');

let ctx: AiContext | null = null;
let session: LMSession | null = null;
let ready = false;
let busy: AbortController | null = null;

function setStatus(text: string, warn = false): void {
  statusEl.textContent = text;
  statusEl.classList.toggle('warn', warn);
}

function refreshButtons(): void {
  buttons.explain.disabled = !ready || !ctx?.selection;
  buttons.review.disabled = !ready || !ctx?.test;
  buttons.ask.disabled = !ready;
}

async function check(): Promise<void> {
  if (typeof LanguageModel === 'undefined') {
    setStatus("Chrome's built-in AI is not available in this browser. It needs Chrome 138 or newer on Windows, macOS, Linux or a Chromebook Plus. Everything else in Locator Picker works without it.", true);
    return;
  }
  let state: string;
  try {
    state = await LanguageModel.availability(OPTIONS);
  } catch {
    state = 'unavailable';
  }
  if (state === 'unavailable') {
    setStatus("This computer cannot run Chrome's built-in AI. It needs about 22 GB of free disk space and either a GPU with more than 4 GB of memory or 16 GB of RAM. Everything else in Locator Picker works without it.", true);
  } else if (state === 'downloadable') {
    setStatus("Chrome's built-in AI is ready to download. It is a one-time download over Wi-Fi. After that it works offline.");
    buttons.download.hidden = false;
  } else if (state === 'downloading') {
    setStatus('The AI model is downloading. You can keep using the picker meanwhile.');
    void createSession();
  } else {
    setStatus('On-device AI is ready.');
    ready = true;
  }
  refreshButtons();
}

async function createSession(): Promise<LMSession | null> {
  if (session) return session;
  if (typeof LanguageModel === 'undefined') return null;
  try {
    session = await LanguageModel.create({
      ...OPTIONS,
      initialPrompts: [{ role: 'system', content: SYSTEM }],
      monitor(m: EventTarget) {
        m.addEventListener('downloadprogress', (e) => {
          const loaded = (e as ProgressEvent).loaded;
          progress.hidden = false;
          progress.value = loaded;
          setStatus(`Downloading the AI model: ${Math.round(loaded * 100)}%`);
        });
      },
    });
    progress.hidden = true;
    ready = true;
    buttons.download.hidden = true;
    setStatus('On-device AI is ready.');
    refreshButtons();
    return session;
  } catch (e) {
    setStatus(`Could not start the AI model: ${(e as Error).message}`, true);
    return null;
  }
}

function describeContext(): string {
  if (!ctx) return '';
  const tool = ctx.framework === 'selenium' ? 'Selenium' : 'Playwright';
  const lang = ctx.lang === 'js' ? 'JavaScript/TypeScript' : ctx.lang === 'java' ? 'Java' : 'Python';
  const lines = [`The tester uses ${tool} with ${lang}.`];
  if (ctx.selection) {
    lines.push(`Selected element HTML: ${ctx.selection.snippet}`);
    if (ctx.selection.frames.length) lines.push(`It is inside iframe(s): ${ctx.selection.frames.join(' > ')}.`);
    lines.push('Candidate locators with how many elements each matches on the page:');
    for (const l of ctx.selection.locators) lines.push(`- ${l.label} (${l.count} match${l.count === 1 ? '' : 'es'}): ${l.code}`);
  }
  return lines.join('\n');
}

async function run(prompt: string): Promise<void> {
  const s = await createSession();
  if (!s) return;
  busy?.abort();
  busy = new AbortController();
  out.textContent = '';
  try {
    const stream = s.promptStreaming(prompt, { signal: busy.signal });
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out.textContent += value;
      out.scrollTop = out.scrollHeight;
    }
  } catch (e) {
    if ((e as Error).name !== 'AbortError') out.textContent = `The AI could not answer: ${(e as Error).message}`;
  }
}

buttons.download.addEventListener('click', () => {
  buttons.download.disabled = true;
  void createSession();
});

buttons.explain.addEventListener('click', () => {
  void run(`${describeContext()}\n\nWhich single locator should the tester use, and why is it the most stable? Mention one locator from the list to avoid and why. Give the chosen code line exactly as listed.`);
});

buttons.review.addEventListener('click', () => {
  const t = ctx?.test;
  if (!t) return;
  const facts = [
    `The tester wrote this locator: ${t.input}`,
    t.error ? `It failed to parse: ${t.error}` : `It was read as ${t.understood} and matches ${t.count} element(s) on the page.`,
  ];
  if (t.suggestions.length) facts.push(`Working locators for similar elements:\n${t.suggestions.join('\n')}`);
  void run(`${describeContext()}\n\n${facts.join('\n')}\n\nReview the tester's locator. If it is not unique or broken, explain why in plain words and give a corrected locator in the same tool and language.`);
});

buttons.ask.addEventListener('click', () => {
  const q = question.value.trim();
  if (q) void run(`${describeContext()}\n\nQuestion: ${q}`);
});

// The panel sends a MessagePort once, then pushes context updates through it.
window.addEventListener('message', (e) => {
  if (e.data?.__lpAi !== 'init' || !e.ports[0]) return;
  e.ports[0].onmessage = (m) => {
    ctx = m.data as AiContext;
    refreshButtons();
  };
});

void check();
