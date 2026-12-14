import { formatLocator } from '../engine/format';
import { suggestSimilar } from '../engine/fixer';
import { generateLocators } from '../engine/generate';
import { optionCode } from '../engine/options';
import { formatPageObject } from '../engine/pageobject';
import { testLocator, type TestResult } from '../engine/tester';
import { LANG_LABELS, type Framework, type Lang, type Locator } from '../engine/types';
import type { Agent } from './agent';
import { describe, h, type Selection } from './messages';
import { PANEL_STYLES } from './styles';

type Tab = Framework | 'test' | 'page' | 'ai';
interface Prefs { lang: Lang; framework: Framework }
const DEFAULT_PREFS: Prefs = { lang: 'java', framework: 'selenium' };

const TAB_LABELS: Record<Tab, string> = {
  selenium: 'Selenium', playwright: 'Playwright', test: 'Test', page: 'POM', ai: 'AI',
};

const TAB_TITLES: Record<Tab, string> = {
  selenium: 'Selenium locators', playwright: 'Playwright locators', test: 'Test your own locator',
  page: 'Page Object Model class for the pinned area', ai: 'On-device AI assist',
};

/** Context sent to the AI helper page. */
export interface AiContext {
  lang: Lang;
  framework: Framework;
  selection: { describe: string; snippet: string; frames: string[]; locators: { label: string; code: string; count: number }[] } | null;
  test: { input: string; understood: string; count: number; error?: string; suggestions: string[] } | null;
}

/** The panel in the top frame: locators, locator tester, Page Object and AI helper. */
export class Panel {
  private panel = h('div', { className: 'panel' });
  private head = h('div', { className: 'head', title: 'Drag to move' });
  private minBtn = h('button', { className: 'iconbtn', title: 'Minimize' });
  /** Position the user dragged the panel to, or null to place it automatically. */
  private dragged: { x: number; y: number } | null = null;
  private minimized = false;
  private targetRect: DOMRect | null = null;
  private statusEl = h('span', { className: 'status' });
  private elInfo = h('div', { className: 'el' });
  private body = h('div', { className: 'list' });
  private pinBtn = h('button', { className: 'pinbtn' });
  private langSelect = h('select', { title: 'Code language' });
  private tabs = {} as Record<Tab, HTMLButtonElement>;
  private tab: Tab = 'selenium';
  private prefs: Prefs = { ...DEFAULT_PREFS };
  private sel: Selection | null = null;
  private chosenOption: string | null = null;

  // Test tab state survives tab switches.
  private testInput = h('textarea', {
    className: 'input', spellcheck: false,
    rows: 2,
    placeholder: 'Type or paste one locator, e.g. By.xpath("//button[text()=\'Login\']") or page.getByRole(\'button\', { name: \'Login\' })',
  });
  private testOut = h('div', { className: 'pane-out' });
  private lastTest: TestResult | null = null;
  private lastSuggestions: string[] = [];
  private testTimer = 0;

  private aiFrame: HTMLIFrameElement | null = null;
  private aiPort: MessagePort | null = null;

  constructor(private agent: Agent) {}

  async start(): Promise<void> {
    try {
      const stored = await chrome.storage.sync.get(DEFAULT_PREFS);
      this.prefs = { ...DEFAULT_PREFS, ...(stored as Partial<Prefs>) };
    } catch {
      // storage is optional
    }
    this.tab = this.prefs.framework;
    this.build();
    this.agent.onSelection = (sel) => this.onSelection(sel);
    this.agent.onEscape = () => this.onEscape();
    this.render();
  }

  // ------------------------------------------------------------- building

  private build(): void {
    for (const [value, label] of Object.entries(LANG_LABELS)) this.langSelect.append(h('option', { value, textContent: label }));
    this.langSelect.value = this.prefs.lang;
    this.langSelect.addEventListener('change', () => {
      this.prefs.lang = this.langSelect.value as Lang;
      this.save();
      this.render();
    });
    const tabRow = h('div', { className: 'tabs' });
    for (const t of Object.keys(TAB_LABELS) as Tab[]) {
      const b = h('button', { className: 'tab', textContent: TAB_LABELS[t], title: TAB_TITLES[t] });
      b.addEventListener('click', () => {
        this.tab = t;
        if (t === 'selenium' || t === 'playwright') {
          this.prefs.framework = t;
          this.save();
        }
        this.render();
      });
      this.tabs[t] = b;
      tabRow.append(b);
    }
    tabRow.append(h('span', { className: 'spacer' }), this.pinBtn);
    this.pinBtn.addEventListener('click', () => {
      if (this.sel?.pinned) this.agent.command({ cmd: 'unpin' });
      if (this.sel) this.sel.pinned = false;
      this.render();
    });
    const close = h('button', { className: 'iconbtn', title: 'Close (Esc)', textContent: '×' });
    close.addEventListener('click', () => this.agent.command({ cmd: 'stop' }));

    // A locator is one line. Long ones wrap visually, but line breaks are never kept.
    this.testInput.addEventListener('input', () => {
      const v = this.testInput.value;
      if (/[\r\n]/.test(v)) {
        const pos = this.testInput.selectionStart;
        const before = v.slice(0, pos).replace(/\s*[\r\n]+\s*/g, ' ').length;
        this.testInput.value = v.replace(/\s*[\r\n]+\s*/g, ' ');
        this.testInput.setSelectionRange(before, before);
      }
      clearTimeout(this.testTimer);
      this.testTimer = window.setTimeout(() => this.runTest(), 300);
    });
    this.testInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      // Enter runs the test at once instead of adding a new line.
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(this.testTimer);
        this.runTest();
      }
    }, true);

    const settings = h('button', { className: 'link', textContent: 'Settings' });
    settings.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'openOptions' }));

    this.minBtn.addEventListener('click', () => {
      this.minimized = !this.minimized;
      this.render();
    });
    this.head.append(h('span', { className: 'title', textContent: 'Locator Picker' }), this.statusEl, this.langSelect, this.minBtn, close);
    this.enableDrag();
    window.addEventListener('resize', () => this.place());
    // Content changes height (test results, tabs), so re-place whenever the panel resizes.
    new ResizeObserver(() => this.place()).observe(this.panel);
    this.panel.append(
      this.head,
      tabRow,
      this.elInfo,
      this.body,
      h('div', { className: 'foot' }, [
        'Hover to inspect. Click to pin. ', h('kbd', { textContent: 'Esc' }), ' unpins or closes. ', settings,
      ]),
    );
    this.agent.shadow.append(h('style', { textContent: PANEL_STYLES }), this.panel);
  }

  private save(): void {
    try { void chrome.storage.sync.set(this.prefs); } catch { /* ignore */ }
  }

  // ------------------------------------------------------------- events

  private onSelection(sel: Selection): void {
    if (this.sel?.pinned && !sel.pinned) return;
    this.sel = sel;
    this.chosenOption = null;
    if (sel.pinned) this.agent.command({ cmd: 'pinned', owner: sel.agentId });
    this.targetRect = this.elementRect(sel);
    if (this.tab === 'test') {
      this.renderHeader();
      this.place();
      return;
    }
    this.render();
  }

  private onEscape(): void {
    if (this.sel?.pinned) {
      this.agent.command({ cmd: 'unpin' });
      this.sel.pinned = false;
      this.render();
    } else {
      this.agent.command({ cmd: 'stop' });
    }
  }

  // ------------------------------------------------------------- rendering

  /** Where the selected element is on screen. For iframes, the outermost iframe stands in for it. */
  private elementRect(sel: Selection): DOMRect | null {
    if (!sel.frames.length) return this.agent.currentRect();
    try {
      return document.querySelector(sel.frames[0])?.getBoundingClientRect() ?? null;
    } catch {
      return null;
    }
  }

  /** Put the panel in the first corner that does not cover the element, unless the user moved it. */
  private place(): void {
    const p = this.panel;
    const w = p.offsetWidth;
    const hgt = p.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const m = 12;
    let x: number;
    let y: number;
    if (this.dragged) {
      x = this.dragged.x;
      y = this.dragged.y;
    } else {
      const corners = [
        { x: vw - w - m, y: vh - hgt - m }, { x: m, y: vh - hgt - m },
        { x: vw - w - m, y: m }, { x: m, y: m },
      ];
      const r = this.targetRect;
      const overlap = (c: { x: number; y: number }) => {
        if (!r) return 0;
        const ox = Math.max(0, Math.min(c.x + w, r.right) - Math.max(c.x, r.left));
        const oy = Math.max(0, Math.min(c.y + hgt, r.bottom) - Math.max(c.y, r.top));
        return ox * oy;
      };
      const best = corners.find((c) => overlap(c) === 0) ?? [...corners].sort((a, b) => overlap(a) - overlap(b))[0];
      x = best.x;
      y = best.y;
    }
    // Always keep the whole panel on screen.
    x = Math.min(Math.max(m, x), Math.max(m, vw - w - m));
    y = Math.min(Math.max(m, y), Math.max(m, vh - hgt - m));
    Object.assign(p.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' });
  }

  private enableDrag(): void {
    let start: { px: number; py: number; x: number; y: number } | null = null;
    this.head.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button, select')) return;
      const r = this.panel.getBoundingClientRect();
      start = { px: e.clientX, py: e.clientY, x: r.left, y: r.top };
      this.head.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    this.head.addEventListener('pointermove', (e) => {
      if (!start) return;
      this.dragged = { x: start.x + e.clientX - start.px, y: start.y + e.clientY - start.py };
      this.place();
    });
    const end = (e: PointerEvent) => {
      if (!start) return;
      start = null;
      this.head.releasePointerCapture(e.pointerId);
    };
    this.head.addEventListener('pointerup', end);
    this.head.addEventListener('pointercancel', end);
    // Double-click the header to let the panel place itself again.
    this.head.addEventListener('dblclick', (e) => {
      if ((e.target as Element).closest('button, select')) return;
      this.dragged = null;
      this.place();
    });
  }

  private renderHeader(): void {
    this.panel.classList.toggle('min', this.minimized);
    this.minBtn.textContent = this.minimized ? '\u25a1' : '\u2013';
    this.minBtn.title = this.minimized ? 'Restore' : 'Minimize';
    for (const t of Object.keys(this.tabs) as Tab[]) this.tabs[t].classList.toggle('active', t === this.tab);
    const pinned = Boolean(this.sel?.pinned);
    this.statusEl.textContent = pinned ? 'Pinned' : 'Hovering';
    this.pinBtn.textContent = 'Unpin';
    this.pinBtn.style.visibility = pinned ? 'visible' : 'hidden';
    const frameNote = this.sel?.frames.length ? `  (inside ${this.sel.frames.length} iframe${this.sel.frames.length > 1 ? 's' : ''})` : '';
    this.elInfo.textContent = this.sel ? this.sel.describe + frameNote : 'No element selected';
    this.elInfo.style.display = this.tab === 'test' ? 'none' : '';
  }

  private render(): void {
    this.renderBody();
    this.place();
  }

  private renderBody(): void {
    this.renderHeader();
    this.body.replaceChildren();
    this.body.className = this.tab === 'selenium' || this.tab === 'playwright' ? 'list' : 'pane';
    if (this.tab !== 'test') this.agent.showMatches([]);
    switch (this.tab) {
      case 'selenium':
      case 'playwright':
        return this.renderLocators(this.tab);
      case 'test':
        return this.renderTest();
      case 'page':
        return this.renderPage();
      case 'ai':
        return this.renderAi();
    }
  }

  private empty(text: string): HTMLElement {
    return h('div', { className: 'empty', textContent: text });
  }

  private renderLocators(fw: Framework): void {
    if (!this.sel) {
      this.body.append(this.empty('Move the mouse over any element on the page.'));
      return;
    }
    const notes = [...this.sel.set.notes];
    if (this.sel.frames.length) notes.unshift('This element is inside an iframe. The code below switches into the frame first.');
    if (notes.length) this.body.append(h('div', { className: 'notes' }, notes.map((n) => h('div', { textContent: n }))));
    if (this.sel.group) this.body.append(this.groupBox(fw));
    const items = this.sel.set[fw];
    if (!items.length) {
      this.body.append(this.empty('No locators found for this element.'));
      return;
    }
    const bestIndex = items.findIndex((l) => l.count === 1);
    items.forEach((loc, i) => this.body.append(this.locatorRow(loc, this.sel!.frames, i === bestIndex)));
  }

  private groupBox(fw: Framework): HTMLElement {
    const g = this.sel!.group!;
    const kindText: Record<string, string> = {
      select: 'dropdown (select)', radio: 'radio group', combobox: 'dropdown', list: 'list', buttons: 'button group',
    };
    const option = this.chosenOption ?? g.current ?? g.options[0];
    const chips = h('div', { className: 'chips' });
    g.options.slice(0, 30).forEach((o) => {
      const chip = h('button', { className: `chip${o === option ? ' on' : ''}`, textContent: o, title: 'Use this option in the code' });
      chip.addEventListener('click', () => {
        this.chosenOption = o;
        this.render();
      });
      chips.append(chip);
    });
    if (g.options.length > 30) chips.append(h('span', { className: 'hint', textContent: `+${g.options.length - 30} more` }));
    const box = h('div', { className: 'group' }, [
      h('div', { className: 'gtitle', textContent: `One locator for all ${g.options.length} options of this ${kindText[g.kind]}` }),
      h('div', { className: 'hint', textContent: 'Pick an option to see it in the code. Change the option variable to choose any other.' }),
      chips,
    ]);
    for (const t of optionCode(g, fw, this.prefs.lang, option, this.sel!.frames)) {
      const copyBtn = h('button', { className: 'copy', textContent: 'Copy' });
      const codeEl = h('code', { textContent: t.code, title: 'Click to copy' });
      const doCopy = () => this.copy(t.code, copyBtn);
      copyBtn.addEventListener('click', doCopy);
      codeEl.addEventListener('click', doCopy);
      box.append(h('div', { className: 'meta' }, [h('span', { className: 'label', textContent: t.label }), copyBtn]), codeEl);
    }
    return box;
  }

  private locatorRow(loc: Locator, frames: string[], best: boolean): HTMLElement {
    const code = formatLocator(loc, this.prefs.lang, frames);
    const badges: HTMLElement[] = [];
    if (best) badges.push(h('span', { className: 'badge best', textContent: 'best', title: 'Unique and the most stable choice' }));
    badges.push(h('span', {
      className: `badge ${loc.count === 1 ? 'ok' : loc.count === 0 ? 'none' : 'many'}`,
      textContent: loc.count === 1 ? 'unique' : `${loc.count} matches`,
      title: `Matches ${loc.count} element(s). Stability score ${loc.score}/100.`,
    }));
    const copyBtn = h('button', { className: 'copy', textContent: 'Copy' });
    const codeEl = h('code', { textContent: code, title: 'Click to copy' });
    const doCopy = () => this.copy(code, copyBtn);
    copyBtn.addEventListener('click', doCopy);
    codeEl.addEventListener('click', doCopy);
    return h('div', { className: 'row' }, [
      h('div', { className: 'meta' }, [h('span', { className: 'label', textContent: loc.label }), ...badges, copyBtn]),
      codeEl,
    ]);
  }

  // ---- Test locator tab

  private renderTest(): void {
    this.body.append(
      h('div', { className: 'hint', textContent: 'Write your own locator in Selenium or Playwright syntax (Java, Python or JS/TS), or a plain CSS or XPath. Matches are outlined in orange on the page.' }),
      this.testInput,
      this.testOut,
    );
    this.runTest();
    setTimeout(() => this.testInput.focus(), 0);
  }

  private runTest(): void {
    const input = this.testInput.value.trim();
    this.testOut.replaceChildren();
    this.lastSuggestions = [];
    if (!input) {
      this.lastTest = null;
      this.agent.showMatches([]);
      return;
    }
    const res = testLocator(document, input);
    this.lastTest = res;
    if (!res.ok) {
      this.agent.showMatches([]);
      this.testOut.append(h('div', { className: 'err-text', textContent: res.error ?? 'Could not read this locator.' }));
      this.pushAi();
      return;
    }
    const n = res.matches.length;
    this.agent.showMatches(res.matches);
    if (n) res.matches[0].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const verdict = n === 1
      ? h('span', { className: 'big ok-text', textContent: 'Unique: matches exactly 1 element' })
      : n === 0
        ? h('span', { className: 'big err-text', textContent: 'No element matches' })
        : h('span', { className: 'big warn-text', textContent: `Not unique: matches ${n} elements` });
    this.testOut.append(
      h('div', { className: 'result' }, [verdict]),
      h('div', { className: 'hint', textContent: `Read as: ${res.understood}. Searched the top page only, not inside iframes.` }),
    );
    if (n) {
      const list = h('div', { className: 'mlist' });
      res.matches.slice(0, 10).forEach((el, i) => {
        const item = h('div', { className: 'mitem', textContent: `${i + 1}. ${describe(el)}` });
        item.addEventListener('mouseenter', () => this.agent.showMatches([el]));
        item.addEventListener('mouseleave', () => this.agent.showMatches(res.matches));
        list.append(item);
      });
      if (n > 10) list.append(h('div', { className: 'hint', textContent: `and ${n - 10} more` }));
      this.testOut.append(list);
    }
    if (n === 0) this.renderSuggestions(input);
    this.pushAi();
  }

  private renderSuggestions(input: string): void {
    const sugg = suggestSimilar(document, input);
    if (!sugg.length) return;
    this.testOut.append(h('div', { className: 'sub', textContent: 'Did you mean one of these? Working locators for similar elements:' }));
    const fw = this.prefs.framework;
    for (const s of sugg) {
      const set = generateLocators(s.element);
      const loc = set[fw].find((l) => l.count === 1) ?? set[fw][0];
      if (!loc) continue;
      const row = this.locatorRow(loc, [], false);
      row.addEventListener('mouseenter', () => this.agent.showMatches([s.element]));
      row.addEventListener('mouseleave', () => this.agent.showMatches([]));
      this.lastSuggestions.push(formatLocator(loc, this.prefs.lang));
      this.testOut.append(h('div', { className: 'hint', textContent: `${describe(s.element)} (shares: ${s.reasons.slice(0, 4).join(', ')})` }), row);
    }
  }

  // ---- Page Object tab

  private renderPage(): void {
    if (!this.sel?.pinned || !this.sel.page) {
      this.body.append(this.empty('Click a form or a section of the page to pin it. A Page Object class with every field, button and link inside it will appear here.'));
      return;
    }
    const fw = this.prefs.framework;
    const code = formatPageObject(this.sel.page, fw, this.prefs.lang);
    const copyBtn = h('button', { className: 'primary', textContent: 'Copy class' });
    copyBtn.addEventListener('click', () => this.copy(code, copyBtn, 'Copy class'));
    const fwSwitch = h('select');
    for (const f of ['selenium', 'playwright'] as Framework[]) fwSwitch.append(h('option', { value: f, textContent: TAB_LABELS[f] }));
    fwSwitch.value = fw;
    fwSwitch.addEventListener('change', () => {
      this.prefs.framework = fwSwitch.value as Framework;
      this.save();
      this.render();
    });
    const notes = [`${this.sel.page.fields.length} elements from the pinned area, each with its best locator.`];
    if (this.sel.frames.length) notes.push('The area is inside an iframe. Switch into the frame before using this class.');
    this.body.append(
      h('div', { className: 'result' }, [fwSwitch, h('span', { className: 'spacer' }), copyBtn]),
      h('div', { className: 'hint', textContent: notes.join(' ') }),
      h('pre', { className: 'code', textContent: code }),
    );
  }

  // ---- AI tab

  private renderAi(): void {
    if (!this.aiFrame) {
      this.aiFrame = h('iframe', { className: 'ai', src: chrome.runtime.getURL('ai.html'), title: 'AI assist' });
      this.aiFrame.addEventListener('load', () => {
        const channel = new MessageChannel();
        this.aiPort = channel.port1;
        this.aiFrame!.contentWindow!.postMessage({ __lpAi: 'init' }, new URL(chrome.runtime.getURL('')).origin, [channel.port2]);
        this.pushAi();
      });
    }
    this.body.append(this.aiFrame);
    this.pushAi();
  }

  private aiContext(): AiContext {
    const sel = this.sel;
    const fw = this.prefs.framework;
    return {
      lang: this.prefs.lang,
      framework: fw,
      selection: sel ? {
        describe: sel.describe,
        snippet: sel.snippet,
        frames: sel.frames,
        locators: sel.set[fw].slice(0, 12).map((l) => ({ label: l.label, code: formatLocator(l, this.prefs.lang, sel.frames), count: l.count })),
      } : null,
      test: this.lastTest ? {
        input: this.testInput.value.trim(),
        understood: this.lastTest.understood,
        count: this.lastTest.matches.length,
        error: this.lastTest.error,
        suggestions: this.lastSuggestions,
      } : null,
    };
  }

  private pushAi(): void {
    this.aiPort?.postMessage(this.aiContext());
  }

  // ------------------------------------------------------------- copy

  private async copy(text: string, btn: HTMLButtonElement, label = 'Copy'): Promise<void> {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = h('textarea', { value: text });
      this.agent.shadow.append(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    }
    btn.textContent = ok ? 'Copied' : 'Failed';
    btn.classList.toggle('done', ok);
    setTimeout(() => {
      btn.textContent = label;
      btn.classList.remove('done');
    }, 1200);
  }
}
