import type { OptionGroup } from '../engine/options';
import type { PageModel } from '../engine/pageobject';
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

/** Short description like button#login.btn.primary */
export function describe(el: Element): string {
  let s = el.tagName.toLowerCase();
  if (el.id) s += `#${el.id}`;
  const classes = Array.from(el.classList).slice(0, 3);
  if (classes.length) s += '.' + classes.join('.');
  return s;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {}, children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) el.append(c);
  return el;
}
