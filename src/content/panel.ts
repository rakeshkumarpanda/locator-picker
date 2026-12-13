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
  private panel = h('div', { className: 'panel right' });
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
    placeholder: 'Paste or type a locator, e.g.\nBy.xpath("//button[text()=\'Login\']")\npage.getByRole(\'button\', { name: \'Login\' })\n#username',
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

    this.testInput.addEventListener('input', () => {
      clearTimeout(this.testTimer);
      this.testTimer = window.setTimeout(() => this.runTest(), 300);
    });
    this.testInput.addEventListener('keydown', (e) => e.stopPropagation(), true);

    const settings = h('button', { className: 'link', textContent: 'Settings' });
    settings.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'openOptions' }));

    this.panel.append(
      h('div', { className: 'head' }, [h('span', { className: 'title', textContent: 'Locator Picker' }), this.statusEl, this.langSelect, close]),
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
    // Keep the panel on the side away from the element (top frame elements only).
    const r = this.agent.currentRect();
    if (r && !sel.frames.length) {
      const onRight = r.left + r.width / 2 > window.innerWidth / 2;
      this.panel.classList.toggle('left', onRight);
      this.panel.classList.toggle('right', !onRight);
    }
    if (this.tab === 'test') return this.renderHeader();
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

  private renderHeader(): void {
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
        const item = h('div', { className: 'mitem', textContent: `${i + 1}. ${describe(el)}  ${(el.textContent ?? '').trim().slice(0, 40)}` });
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
