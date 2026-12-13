import { getAccessibleName } from './aria';
import { normalizeText } from './dom';
import { isHidden } from './generate';
import { deepElements } from './scope';

/**
 * Finds elements that look like what a broken locator meant, by comparing the words in the
 * locator (ids, classes, attribute values, text) with each element on the page.
 */

export interface Suggestion { element: Element; score: number; reasons: string[] }

const INTERACTIVE = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'LABEL', 'OPTION']);

/** Words and values worth comparing, from a locator in any syntax. */
export function locatorClues(input: string): { tags: Set<string>; words: string[] } {
  const tags = new Set<string>();
  const values: string[] = [];
  for (const m of input.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) values.push(m[2]);
  for (const m of input.matchAll(/[#.]([A-Za-z_][\w-]*)/g)) values.push(m[1]);
  for (const m of input.matchAll(/(?:^|[\s/>(+~,])([a-z][a-z0-9]*)(?=[\[.#:\s>)]|$)/g)) tags.add(m[1]);
  for (const m of input.matchAll(/\/\/?([a-z][a-z0-9]*)/g)) tags.add(m[1]);
  const words = new Set<string>();
  for (const v of values) {
    for (const piece of v.split(/[^A-Za-z0-9]+/)) {
      const w = piece.toLowerCase();
      if (w.length >= 2 && !/^(by|id|css|xpath|text|name|class|contains|normalize|space|div|span|and|or|the|page|driver)$/.test(w)) words.add(w);
    }
  }
  return { tags, words: Array.from(words) };
}

function haystack(el: Element): string {
  const parts = [
    el.id, el.getAttribute('name'), el.getAttribute('class'), el.getAttribute('data-testid'),
    el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title'),
    el.getAttribute('alt'), el.getAttribute('value'), el.getAttribute('href'), el.getAttribute('type'),
    getAccessibleName(el), normalizeText(el.textContent).slice(0, 120),
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function suggestSimilar(doc: Document, input: string, limit = 3): Suggestion[] {
  const { tags, words } = locatorClues(input);
  if (!words.length) return [];
  const scored: Suggestion[] = [];
  for (const el of deepElements(doc)) {
    if (isHidden(el)) continue;
    const hay = haystack(el);
    if (!hay) continue;
    const tokens = new Set(hay.split(/[^a-z0-9]+/));
    // Ids, names, test ids and classes are what locators usually point at, so they weigh more.
    const strong = [el.id, el.getAttribute('name'), el.getAttribute('data-testid'), el.getAttribute('class')]
      .filter(Boolean).join(' ').toLowerCase();
    let score = 0;
    const reasons: string[] = [];
    for (const w of words) {
      if (tokens.has(w)) { score += 3; reasons.push(w); } else if (hay.includes(w)) { score += 1; reasons.push(w); }
      if (strong.includes(w)) score += 2;
    }
    if (!score) continue;
    const tag = el.tagName.toLowerCase();
    if (tags.has(tag)) score += 2;
    if (INTERACTIVE.has(el.tagName)) score += 1;
    // Prefer the element itself over wrappers that only contain matching text.
    score -= Math.min(2, el.querySelectorAll('*').length / 20);
    scored.push({ element: el, score, reasons });
  }
  scored.sort((a, b) => b.score - a.score);
  // Keep only suggestions that are nearly as good as the best one.
  const floor = scored.length ? scored[0].score * 0.6 : 0;
  // Drop ancestors of better suggestions.
  const out: Suggestion[] = [];
  for (const s of scored) {
    if (s.score < floor) break;
    if (out.some((o) => s.element.contains(o.element) || o.element.contains(s.element))) continue;
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}
