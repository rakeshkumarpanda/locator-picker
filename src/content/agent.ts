import { generateLocators, bestCss } from '../engine/generate';
import { detectOptionGroup } from '../engine/options';
import { buildPageModel } from '../engine/pageobject';
import { deepElementFromPoint, scopeOf } from '../engine/scope';
import { describe, h, isFrameMessage, type Command, type FrameMessage, type Selection } from './messages';
import { BOX_STYLES } from './styles';

const CONTAINER_MIN_FIELDS = 2;
const FIELD_SELECTOR = 'input:not([type=hidden]),textarea,select,button,a[href],[role=button],[role=link]';

/** The pinned element if it holds form fields, otherwise the closest ancestor that does. */
function pageContainer(el: Element): Element {
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    if (cur.querySelectorAll(FIELD_SELECTOR).length >= CONTAINER_MIN_FIELDS) return cur;
    if (cur.tagName === 'BODY') return cur;
  }
  return el.ownerDocument.body;
}

function snippetOf(el: Element): string {
  const html = el.outerHTML.replace(/\s+/g, ' ');
  return html.length > 1500 ? html.slice(0, 1500) + ' ...' : html;
}

/**
 * Runs in every frame. Tracks the mouse, draws the outline, builds locators, and reports up
 * to the top frame. The top frame shows the panel.
 */
export class Agent {
  readonly id = Math.random().toString(36).slice(2);
  readonly isTop = window.top === window;
  host = document.createElement('locator-picker-root');
  // Closed, so locator counts and the tester never see the picker's own UI.
  shadow = this.host.attachShadow({ mode: 'closed' });
  private box = h('div', { className: 'box' });
  private tag = h('div', { className: 'tag' });
  private matchLayer = h('div');
  private current: Element | null = null;
  private pinned = false;
  private ownsPin = false;
  private frame = 0;
  private timer = 0;
  private point = { x: 0, y: 0 };

  /** Top frame only: receives selections and Esc presses. */
  onSelection: (sel: Selection) => void = () => {};
  onEscape: () => void = () => {};
  onStop: () => void = () => {};

  start(): void {
    // Inline !important beats any page rule that targets every element.
    this.host.style.setProperty('all', 'initial', 'important');
    this.shadow.append(h('style', { textContent: BOX_STYLES }), this.box, this.tag, this.matchLayer);
    document.documentElement.append(this.host);
    window.addEventListener('mousemove', this.onMove, true);
    window.addEventListener('click', this.onClick, true);
    for (const t of BLOCKED) window.addEventListener(t, this.onBlock, true);
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('scroll', this.redraw, true);
    window.addEventListener('resize', this.redraw, true);
    window.addEventListener('message', this.onMessage);
    document.addEventListener('mouseleave', this.onLeave);
  }

  stop(): void {
    window.removeEventListener('mousemove', this.onMove, true);
    window.removeEventListener('click', this.onClick, true);
    for (const t of BLOCKED) window.removeEventListener(t, this.onBlock, true);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('scroll', this.redraw, true);
    window.removeEventListener('resize', this.redraw, true);
    window.removeEventListener('message', this.onMessage);
    document.removeEventListener('mouseleave', this.onLeave);
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.host.remove();
    this.onStop();
  }

  /** Apply a command here and pass it down to child frames. */
  command(command: Command): void {
    if (command.cmd === 'stop') {
      this.broadcast(command);
      this.stop();
      return;
    }
    if (command.cmd === 'unpin') {
      this.pinned = false;
      this.ownsPin = false;
      this.box.classList.remove('pinned');
    } else if (command.cmd === 'pinned') {
      this.pinned = true;
      this.ownsPin = command.owner === this.id;
      if (!this.ownsPin) this.hideBox();
    }
    this.broadcast(command);
  }

  /** Outline every element that a tested locator matches (top frame only). */
  showMatches(elements: Element[]): void {
    this.matchLayer.replaceChildren();
    for (const el of elements.slice(0, 50)) {
      const r = el.getBoundingClientRect();
      this.matchLayer.append(h('div', { className: 'match' }));
      Object.assign((this.matchLayer.lastChild as HTMLElement).style, {
        left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      });
    }
    this.lastMatches = elements;
  }
  private lastMatches: Element[] = [];

  // ------------------------------------------------------------- internals

  private isOwn(target: EventTarget | null): boolean {
    return target === this.host;
  }

  private select(el: Element, pin: boolean): void {
    if (el === this.current && !pin) return;
    this.current = el;
    this.drawBox();
    clearTimeout(this.timer);
    // Build locators after the mouse settles so fast movement stays smooth.
    this.timer = window.setTimeout(() => {
      if (this.current !== el) return;
      const sel: Selection = {
        agentId: this.id,
        describe: describe(el),
        set: generateLocators(el),
        frames: [],
        pinned: pin,
        snippet: snippetOf(el),
        group: detectOptionGroup(el),
      };
      if (pin) {
        const container = pageContainer(el);
        sel.page = buildPageModel(container, container.getAttribute('aria-label') || document.title || 'My');
      }
      this.report(sel);
    }, pin ? 0 : 80);
  }

  private report(sel: Selection): void {
    if (this.isTop) this.onSelection(sel);
    else this.post(window.parent, { __lp: 'sel', sel });
  }

  private post(target: Window, msg: FrameMessage): void {
    target.postMessage(msg, '*');
  }

  private broadcast(command: Command): void {
    for (const f of Array.from(document.querySelectorAll('iframe, frame')) as HTMLIFrameElement[]) {
      if (f.contentWindow) this.post(f.contentWindow, { __lp: 'cmd', command });
    }
  }

  private hideBox(): void {
    this.box.style.display = 'none';
    this.tag.style.display = 'none';
  }

  private drawBox(): void {
    const el = this.current;
    if (!el || !el.isConnected) return this.hideBox();
    const r = el.getBoundingClientRect();
    Object.assign(this.box.style, {
      display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    });
    this.box.classList.toggle('pinned', this.pinned && this.ownsPin);
    this.tag.textContent = `${describe(el)}  ${Math.round(r.width)}×${Math.round(r.height)}`;
    const tagTop = r.top > 22 ? r.top - 22 : r.bottom + 4;
    Object.assign(this.tag.style, { display: 'block', left: `${Math.max(0, r.left)}px`, top: `${tagTop}px` });
  }

  /** Where the hovered element is, so the panel can stay out of its way. */
  currentRect(): DOMRect | null {
    return this.current?.isConnected ? this.current.getBoundingClientRect() : null;
  }

  private redraw = (): void => {
    if (this.pinned && !this.ownsPin) return;
    this.drawBox();
    if (this.lastMatches.length) this.showMatches(this.lastMatches);
  };

  private onMove = (e: MouseEvent): void => {
    this.point = { x: e.clientX, y: e.clientY };
    if (this.pinned || this.isOwn(e.target)) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const el = deepElementFromPoint(document, this.point.x, this.point.y);
      if (el && el !== this.host) this.select(el, false);
    });
  };

  private onLeave = (): void => {
    if (!this.pinned) {
      this.hideBox();
      this.current = null;
    }
  };

  /** Stop the page from reacting to clicks while picking. */
  private onBlock = (e: Event): void => {
    if (this.isOwn(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  private onClick = (e: MouseEvent): void => {
    if (this.isOwn(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const el = deepElementFromPoint(document, e.clientX, e.clientY);
    if (!el || el === this.host) return;
    this.pinned = true;
    this.ownsPin = true;
    this.select(el, true);
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (this.isTop) this.onEscape();
    else this.post(window.parent, { __lp: 'esc' });
  };

  private onMessage = (e: MessageEvent): void => {
    if (!isFrameMessage(e.data)) return;
    const msg = e.data;
    if (msg.__lp === 'cmd') {
      // Commands only come down from the parent frame.
      if (e.source === window.parent && window.parent !== window) this.command(msg.command);
      return;
    }
    // Selections and Esc only come up from our own child frames.
    const frameEl = (Array.from(document.querySelectorAll('iframe, frame')) as HTMLIFrameElement[])
      .find((f) => f.contentWindow === e.source);
    if (!frameEl) return;
    if (msg.__lp === 'esc') {
      if (this.isTop) this.onEscape();
      else this.post(window.parent, msg);
      return;
    }
    const sel = msg.sel;
    if (!sel || !sel.set || !Array.isArray(sel.frames)) return;
    sel.frames.unshift(bestCss(frameEl, scopeOf(frameEl).root));
    // The child frame draws its own outline, so hide ours over the iframe.
    if (!this.pinned || !this.ownsPin) {
      this.hideBox();
      this.current = null;
    }
    this.report(sel);
  };
}

const BLOCKED = ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'auxclick'];
