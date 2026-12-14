import type { OptionGroup } from '../engine/options';
import type { PageModel } from '../engine/pageobject';
import { getAccessibleName } from '../engine/aria';
import { cleanName, normalizeText } from '../engine/dom';
import type { LocatorSet } from '../engine/types';

/** What a frame reports about the element under the mouse or the pinned element. */
export interface Selection {
  agentId: string;
  describe: string;
  set: LocatorSet;
  /** CSS selectors of the iframes to enter, outermost first. Empty for the top page. */
  frames: string[];
  pinned: boolean;
  /** Trimmed outer HTML, for the AI helper. */
  snippet: string;
  /** Dropdown, radio group or button row the element belongs to, with one locator for all options. */
  group?: OptionGroup | null;
  /** Page Object model for the pinned element's container. */
  page?: PageModel;
}

export type Command =
  | { cmd: 'unpin' }
  | { cmd: 'stop' }
  | { cmd: 'pinned'; owner: string };

/** Messages between frames. They are tagged so other postMessage traffic is ignored. */
export type FrameMessage =
  | { __lp: 'sel'; sel: Selection }
  | { __lp: 'esc' }
  | { __lp: 'cmd'; command: Command };

export function isFrameMessage(data: unknown): data is FrameMessage {
  return typeof data === 'object' && data !== null && typeof (data as { __lp?: unknown }).__lp === 'string';
}

const KIND: Record<string, string> = {
  a: 'link', button: 'button', select: 'dropdown', textarea: 'text area', img: 'image', form: 'form',
  label: 'label', li: 'list item', ul: 'list', ol: 'list', table: 'table', tr: 'table row', td: 'table cell',
  th: 'table header', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading',
  iframe: 'iframe', option: 'option', nav: 'navigation', p: 'paragraph', span: 'text', div: 'block',
};

const INPUT_KIND: Record<string, string> = {
  checkbox: 'checkbox', radio: 'radio button', submit: 'button', button: 'button', reset: 'button',
  password: 'password field', email: 'email field', number: 'number field', search: 'search field',
  date: 'date field', file: 'file upload', range: 'slider', tel: 'phone field',
};

/**
 * Plain description of an element, e.g. 'text field "First name"' or 'button "Sign in"'.
 * It deliberately does not look like a CSS selector, so nobody mistakes it for a locator.
 */
export function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const kind = tag === 'input'
    ? INPUT_KIND[(el.getAttribute('type') || 'text').toLowerCase()] ?? 'text field'
    : KIND[tag] ?? `<${tag}>`;
  if (tag === 'html' || tag === 'body') return 'whole page';
  // Visible text only (innerText skips <style> and <script>), and only when it is short enough to be a name.
  const raw = normalizeText((el as HTMLElement).innerText ?? el.textContent);
  const text = raw.length <= 60 ? raw : '';
  const name = cleanName(getAccessibleName(el) || el.getAttribute('placeholder') || text);
  return name && name.length <= 80 ? `${kind} "${name.length > 40 ? name.slice(0, 40) + '...' : name}"` : kind;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {}, children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) el.append(c);
  return el;
}
