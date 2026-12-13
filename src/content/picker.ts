import { formatLocator } from '../engine/format';
import { generateLocators, type LocatorSet } from '../engine/generate';
import { LANG_LABELS, type Framework, type Lang } from '../engine/types';
import { STYLES } from './styles';

interface Prefs { lang: Lang; framework: Framework }
const DEFAULT_PREFS: Prefs = { lang: 'java', framework: 'selenium' };

/** Short description like button#login.btn.primary */
function describe(el: Element): string {
  let s = el.tagName.toLowerCase();
  if (el.id) s += `#${el.id}`;
  const classes = Array.from(el.classList).slice(0, 3);
  if (classes.length) s += '.' + classes.join('.');
  return s;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {}, children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) el.append(c);
  return el;
}

export class Picker {
  private host = document.createElement('locator-picker-root');
  private shadow = this.host.attachShadow({ mode: 'open' });
  private box = h('div', { className: 'box' });
  private tag = h('div', { className: 'tag' });
  private panel = h('div', { className: 'panel right' });
  private statusEl = h('span', { className: 'status' });
  private elInfo = h('div', { className: 'el' });
  private list = h('div', { className: 'list' });
  private pinBtn = h('button', { className: 'pinbtn' });
  private langSelect = h('select', { title: 'Code language' });
  private tabs: Record<Framework, HTMLButtonElement> = {
    selenium: h('button', { className: 'tab', textContent: 'Selenium' }),
    playwright: h('button', { className: 'tab', textContent: 'Playwright' }),
  };

  private prefs: Prefs = { ...DEFAULT_PREFS };
  private current: Element | null = null;
  private locators: LocatorSet | null = null;
  private pinned = false;
  private frame = 0;
  private timer = 0;
  private lastPoint = { x: 0, y: 0 };

  constructor() {
    this.buildUi();
  }

  async start(): Promise<void> {
    try {
      const stored = await chrome.storage.sync.get(DEFAULT_PREFS);
      this.prefs = { ...DEFAULT_PREFS, ...(stored as Partial<Prefs>) };
    } catch {
      // storage is optional, defaults are fine
    }
    this.langSelect.value = this.prefs.lang;
    document.documentElement.append(this.host);
    this.addListeners();
    this.renderTabs();
    this.renderStatus();
    this.renderList();
  }

  stop(): void {
    this.removeListeners();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.host.remove();
  }

  // ------------------------------------------------------------- UI

  private buildUi(): void {
    const style = h('style', { textContent: STYLES });
    for (const [value, label] of Object.entries(LANG_LABELS)) {
      this.langSelect.append(h('option', { value, textContent: label }));
    }
    this.langSelect.addEventListener('change', () => {
      this.prefs.lang = this.langSelect.value as Lang;
      this.savePrefs();
      this.renderList();
    });
    for (const fw of Object.keys(this.tabs) as Framework[]) {
      this.tabs[fw].addEventListener('click', () => {
        this.prefs.framework = fw;
        this.savePrefs();
        this.renderTabs();
        this.renderList();
      });
    }
    this.pinBtn.addEventListener('click', () => this.setPinned(!this.pinned));
    const close = h('button', { className: 'iconbtn', title: 'Close (Esc)', textContent: '×' });
    close.addEventListener('click', () => this.stop());

    this.panel.append(
      h('div', { className: 'head' }, [h('span', { className: 'title', textContent: 'Locator Picker' }), this.statusEl, this.langSelect, close]),
      h('div', { className: 'tabs' }, [this.tabs.selenium, this.tabs.playwright, h('span', { className: 'spacer' }), this.pinBtn]),
      this.elInfo,
      this.list,
      h('div', { className: 'foot' }, [
        'Hover to inspect. Click to pin. ',
        h('kbd', { textContent: 'Esc' }), ' to close. ',
        h('kbd', { textContent: 'Alt+Shift+L' }), ' to toggle.',
      ]),
    );
    this.shadow.append(style, this.box, this.tag, this.panel);
  }

  private renderTabs(): void {
    for (const fw of Object.keys(this.tabs) as Framework[]) {
      this.tabs[fw].classList.toggle('active', fw === this.prefs.framework);
    }
  }

  private renderStatus(): void {
    this.statusEl.textContent = this.pinned ? 'Pinned' : 'Hovering';
    this.pinBtn.textContent = this.pinned ? 'Unpin' : 'Pin';
    this.pinBtn.disabled = !this.current;
    this.box.classList.toggle('pinned', this.pinned);
  }

  private renderList(): void {
    this.list.replaceChildren();
    if (!this.current || !this.locators) {
      this.elInfo.textContent = 'No element selected';
      this.list.append(h('div', { className: 'empty', textContent: 'Move the mouse over any element on the page.' }));
      return;
    }
    this.elInfo.textContent = describe(this.current);
    this.elInfo.title = describe(this.current);
    const items = this.locators[this.prefs.framework];
    if (!items.length) {
      this.list.append(h('div', { className: 'empty', textContent: 'No locators found for this element.' }));
      return;
    }
    for (const loc of items) {
      const code = formatLocator(loc, this.prefs.lang);
      const badge = h('span', {
        className: `badge ${loc.count === 1 ? 'ok' : loc.count === 0 ? 'none' : 'many'}`,
        textContent: loc.count === 1 ? 'unique' : `${loc.count} matches`,
        title: 'How many elements on this page match the locator',
      });
      const copyBtn = h('button', { className: 'copy', textContent: 'Copy' });
      const codeEl = h('code', { textContent: code, title: 'Click to copy' });
      const doCopy = () => this.copy(code, copyBtn);
      copyBtn.addEventListener('click', doCopy);
      codeEl.addEventListener('click', doCopy);
      this.list.append(
        h('div', { className: 'row' }, [
          h('div', { className: 'meta' }, [h('span', { className: 'label', textContent: loc.label }), badge, copyBtn]),
          codeEl,
        ]),
      );
    }
  }

  private async copy(text: string, btn: HTMLButtonElement): Promise<void> {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = h('textarea', { value: text });
      this.shadow.append(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    }
    btn.textContent = ok ? 'Copied' : 'Failed';
    btn.classList.toggle('done', ok);
    setTimeout(() => {
      btn.textContent = 'Copy';
      btn.classList.remove('done');
    }, 1200);
  }

  private savePrefs(): void {
    try {
      void chrome.storage.sync.set(this.prefs);
    } catch {
      // ignore
    }
  }

  // ------------------------------------------------------------- selection

  private isOwn(target: EventTarget | null): boolean {
    return target === this.host;
  }

  private select(el: Element): void {
    if (el === this.current) return;
    this.current = el;
    this.drawBox();
    clearTimeout(this.timer);
    // Generate after the mouse settles so fast movement stays smooth.
    this.timer = window.setTimeout(() => {
      if (this.current !== el) return;
      this.locators = generateLocators(el);
      this.renderList();
      this.renderStatus();
    }, this.pinned ? 0 : 80);
  }

  private setPinned(pinned: boolean): void {
    this.pinned = pinned;
    this.renderStatus();
  }

  private drawBox(): void {
    const el = this.current;
    if (!el || !el.isConnected) {
      this.box.style.display = 'none';
      this.tag.style.display = 'none';
      return;
    }
    const r = el.getBoundingClientRect();
    Object.assign(this.box.style, {
      display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    });
    this.tag.textContent = `${describe(el)}  ${Math.round(r.width)}×${Math.round(r.height)}`;
    const tagTop = r.top > 22 ? r.top - 22 : r.bottom + 4;
    Object.assign(this.tag.style, { display: 'block', left: `${Math.max(0, r.left)}px`, top: `${tagTop}px` });

    // Keep the panel on the side away from the element.
    const onRight = r.left + r.width / 2 > window.innerWidth / 2;
    this.panel.classList.toggle('left', onRight);
    this.panel.classList.toggle('right', !onRight);
  }

  // ------------------------------------------------------------- events

  private onMove = (e: MouseEvent): void => {
    this.lastPoint = { x: e.clientX, y: e.clientY };
    if (this.pinned || this.isOwn(e.target)) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const el = document.elementFromPoint(this.lastPoint.x, this.lastPoint.y);
      if (el && el !== this.host) this.select(el);
    });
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
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && el !== this.host) {
      this.select(el);
      this.setPinned(true);
    }
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.pinned) this.setPinned(false);
      else this.stop();
    }
  };

  private onViewportChange = (): void => this.drawBox();

  private addListeners(): void {
    window.addEventListener('mousemove', this.onMove, true);
    window.addEventListener('click', this.onClick, true);
    for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'auxclick']) {
      window.addEventListener(t, this.onBlock, true);
    }
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange, true);
  }

  private removeListeners(): void {
    window.removeEventListener('mousemove', this.onMove, true);
    window.removeEventListener('click', this.onClick, true);
    for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'auxclick']) {
      window.removeEventListener(t, this.onBlock, true);
    }
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange, true);
  }
}
