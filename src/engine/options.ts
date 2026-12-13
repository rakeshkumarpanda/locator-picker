import { getAccessibleName, getLabelText, getRole } from './aria';
import { countCss, countXPath, cssString, looksDynamic, normalizeText, xpathLiteral } from './dom';
import { dq, playwrightReceiver, sq } from './format';
import { absoluteXPath, bestCss, uniqueAttrXPath } from './generate';
import { scopeOf } from './scope';
import type { Framework, Lang } from './types';

/**
 * Finds a group of choices around an element (a <select>, a radio group, an input-based dropdown,
 * a custom list, or a row of Yes/No buttons) and builds ONE locator template that works for every
 * option, instead of one locator per option.
 */

const MARK = '__OPTION__';
const MAX_ITEMS = 200;
const FIELD_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'IMG', 'IFRAME', 'svg']);

export type GroupKind = 'select' | 'radio' | 'combobox' | 'list' | 'buttons';

export interface OptionGroup {
  kind: GroupKind;
  /** Option texts shown to the user and used as the example value. */
  options: string[];
  /** Values that go into the template, when they differ from the texts (radio values, value attributes). */
  values?: string[];
  /** The option under the mouse, if any. */
  current?: string;
  /** XPath with MARK where the option text goes. */
  xpath: string;
  /** CSS with MARK where the attribute value goes, when the options have a distinguishing attribute. */
  css?: string;
  cssAttr?: string;
  /** CSS of the select or dropdown input that has to be clicked or used first. */
  trigger?: string;
  /** Playwright: CSS of the container to scope getByRole/getByText to. */
  container?: string;
  /** Playwright role of each option, when it has one with a name. */
  itemRole?: string;
}

// ---------------------------------------------------------------- detection

function text(el: Element): string {
  return normalizeText(el.textContent);
}

function signature(el: Element): string {
  return `${el.tagName}|${el.getAttribute('role') ?? ''}`;
}

/** XPath that finds exactly this element: a unique attribute, an anchored path, or absolute. */
function anchorXPath(el: Element, doc: Document): string {
  const own = uniqueAttrXPath(el, doc);
  if (own) return own;
  const steps: string[] = [];
  for (let cur: Element | null = el; cur && cur.tagName !== 'HTML'; cur = cur.parentElement) {
    const parent = cur.parentElement;
    const same = parent ? Array.from(parent.children).filter((c) => c.tagName === cur!.tagName) : [];
    steps.unshift(same.length > 1 ? `${cur.tagName.toLowerCase()}[${same.indexOf(cur) + 1}]` : cur.tagName.toLowerCase());
    const anchor = parent ? uniqueAttrXPath(parent, doc) : null;
    if (anchor) {
      const xp = `${anchor}/${steps.join('/')}`;
      if (countXPath(doc, xp) === 1) return xp;
    }
  }
  return absoluteXPath(el);
}

/** An attribute whose value is different on every item, e.g. value="yes" / value="no". */
function distinguishingAttr(items: Element[]): string | null {
  const preferred = ['value', 'data-value', 'data-option', 'data-key', 'aria-label', 'title', 'name', 'data-id'];
  // Any other data-* attribute the items carry, e.g. data-answer="yes".
  const extra = Array.from(items[0].attributes).map((a) => a.name).filter((n) => n.startsWith('data-') && !preferred.includes(n));
  for (const n of [...preferred, ...extra]) {
    const vals = items.map((i) => i.getAttribute(n));
    if (vals.some((v) => !v || !v.trim() || looksDynamic(v))) continue;
    if (new Set(vals).size === vals.length) return n;
  }
  return null;
}

function listItems(listbox: Element): Element[] {
  const roles = Array.from(listbox.querySelectorAll('[role=option]'));
  if (roles.length) return roles;
  const opts = Array.from(listbox.querySelectorAll('option'));
  if (opts.length) return opts;
  return Array.from(listbox.querySelectorAll('li'));
}

function optionText(el: Element): string {
  return text(el) || normalizeText(el.getAttribute('value')) || normalizeText(el.getAttribute('label'));
}

function controlledList(el: Element): Element | null {
  const doc = el.ownerDocument;
  for (const a of ['aria-controls', 'aria-owns']) {
    const ids = el.getAttribute(a)?.split(/\s+/) ?? [];
    for (const id of ids) {
      const target = id ? doc.getElementById(id) : null;
      if (target) return target;
    }
  }
  const list = el.getAttribute('list');
  return list ? doc.getElementById(list) : null;
}

export function detectOptionGroup(el: Element): OptionGroup | null {
  const doc = el.ownerDocument;
  const scope = scopeOf(el);
  if (scope.hosts.length) return null; // XPath cannot reach into shadow DOM
  const root = scope.root;

  // 1. Native <select>, or an <option> inside one.
  const select = (el.tagName === 'SELECT' ? el : el.closest('select')) as HTMLSelectElement | null;
  if (select) {
    const options = Array.from(select.options).map((o) => normalizeText(o.textContent)).filter(Boolean);
    if (!options.length) return null;
    const trigger = bestCss(select, root);
    return {
      kind: 'select', options, trigger,
      current: el.tagName === 'OPTION' ? normalizeText(el.textContent) : undefined,
      xpath: `${anchorXPath(select, doc)}/option[normalize-space()=${xpathLiteral(MARK)}]`,
    };
  }

  // 2. Radio group: radios sharing one name.
  const radio = (el.matches('input[type=radio]') ? el : el.closest('label')?.querySelector('input[type=radio]')) as HTMLInputElement | null;
  if (radio && radio.name) {
    const scopeEl = radio.form ?? doc;
    const radios = Array.from(scopeEl.querySelectorAll('input[type=radio]')).filter((r) => (r as HTMLInputElement).name === radio.name) as HTMLInputElement[];
    if (radios.length >= 2) {
      const values = radios.map((r) => r.value);
      const options = radios.map((r) => getLabelText(r) || r.value);
      const base = `input[type='radio'][name=${cssString(radio.name)}]`;
      return {
        kind: 'radio', options, values,
        current: getLabelText(radio) || radio.value,
        css: `${base}[value=${cssString(MARK)}]`, cssAttr: 'value',
        xpath: `//input[@type='radio' and @name=${xpathLiteral(radio.name)} and @value=${xpathLiteral(MARK)}]`,
        container: radio.form ? bestCss(radio.form, root) : undefined,
        itemRole: 'radio',
      };
    }
  }

  // 3. Input-based dropdown (combobox) that points at its list.
  const role = getRole(el);
  const list = controlledList(el);
  if ((role === 'combobox' || el.tagName === 'INPUT') && list) {
    const items = listItems(list);
    const options = items.map(optionText).filter(Boolean).slice(0, MAX_ITEMS);
    const itemTag = items[0]?.getAttribute('role') === 'option' ? "*[@role='option']" : (items[0]?.tagName.toLowerCase() ?? "*[@role='option']");
    const datalist = list.tagName === 'DATALIST';
    return {
      kind: 'combobox', options,
      trigger: bestCss(el, root),
      xpath: datalist ? '' : `${anchorXPath(list, doc)}//${itemTag}[normalize-space()=${xpathLiteral(MARK)}]`,
      container: !datalist && list.id ? bestCss(list, root) : undefined,
      itemRole: datalist ? undefined : 'option',
    };
  }

  // 4. A row or list of similar siblings: Yes/No buttons, custom dropdown items, menu items, tabs.
  // Form fields are not options: a form with 11 text boxes is not an 11-option list.
  if (FIELD_TAGS.has(el.tagName)) return null;
  let item: Element | null = el;
  for (let depth = 0; item && depth < 4; depth++, item = item.parentElement) {
    const parent = item.parentElement;
    if (!parent || parent === doc.body || parent === doc.documentElement) break;
    if (FIELD_TAGS.has(item.tagName)) continue;
    const sig = signature(item);
    const siblings = Array.from(parent.children).filter((c) => signature(c) === sig);
    if (siblings.length < 2 || siblings.length > MAX_ITEMS) continue;
    // Options are told apart by their visible text.
    const texts = siblings.map(text);
    const withText = texts.filter((t) => t && t.length <= 60);
    if (withText.length < siblings.length * 0.8 || new Set(withText).size < withText.length * 0.8) continue;
    // Skip big structural blocks such as article cards.
    if (siblings.some((s) => s.querySelectorAll('*').length > 30)) continue;

    const itemTag = item.tagName.toLowerCase();
    const itemRole = getRole(item);
    const isButtons = itemRole === 'button' || itemRole === 'radio' || itemRole === 'tab' || itemTag === 'button';
    const containerX = anchorXPath(parent, doc);
    const roleAttr = item.getAttribute('role');
    const step = roleAttr ? `${itemTag}[@role=${xpathLiteral(roleAttr)}]` : itemTag;
    const group: OptionGroup = {
      kind: isButtons ? 'buttons' : 'list',
      options: texts,
      current: optionText(item),
      xpath: `${containerX}/${step}[normalize-space()=${xpathLiteral(MARK)}]`,
      container: bestCss(parent, root),
      itemRole: itemRole && ['button', 'option', 'menuitem', 'tab', 'radio', 'link', 'checkbox', 'treeitem'].includes(itemRole) && getAccessibleName(item) ? itemRole : undefined,
    };
    const attrName = distinguishingAttr(siblings);
    if (attrName) {
      const values = siblings.map((s) => s.getAttribute(attrName)!);
      const base = `${group.container} > ${itemTag}`;
      const ok = values.every((v) => countCss(root, `${base}[${attrName}=${cssString(v)}]`) === 1);
      if (ok) {
        group.css = `${base}[${attrName}=${cssString(MARK)}]`;
        group.cssAttr = attrName;
        group.values = values;
      }
    }
    // A list controlled by a combobox: remember the trigger so the code opens it first.
    if (parent.id) {
      const opener = doc.querySelector(`[aria-controls~=${cssString(parent.id)}], [aria-owns~=${cssString(parent.id)}]`);
      if (opener) {
        group.kind = 'combobox';
        group.trigger = bestCss(opener, root);
      }
    }
    return group;
  }
  return null;
}

// ---------------------------------------------------------------- code

export interface TemplateCode { label: string; code: string }

/** Turn a template into a string expression with the option variable in it. */
function templateExpr(template: string, lang: Lang): string {
  const [before, after] = template.split(MARK);
  if (lang === 'java') return `String.format(${dq(before.replace(/%/g, '%%') + '%s' + after.replace(/%/g, '%%'))}, option)`;
  if (lang === 'python') return `f${dq(before.replace(/[{}]/g, (c) => c + c) + '{option}' + after.replace(/[{}]/g, (c) => c + c))}`;
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return '`' + esc(before) + '${option}' + esc(after) + '`';
}

function optionDecl(value: string, lang: Lang): string {
  if (lang === 'java') return `String option = ${dq(value)};`;
  if (lang === 'python') return `option = ${dq(value)}`;
  return `const option = ${sq(value)};`;
}

function seleniumFrameLines(frames: string[], lang: Lang): string[] {
  return frames.map((f) => {
    if (lang === 'java') return `driver.switchTo().frame(driver.findElement(By.cssSelector(${dq(f)})));`;
    if (lang === 'python') return `driver.switch_to.frame(driver.find_element(By.CSS_SELECTOR, ${dq(f)}))`;
    return `await driver.switchTo().frame(await driver.findElement(By.css(${sq(f)})));`;
  });
}

function seleniumClick(by: 'xpath' | 'css', expr: string, lang: Lang): string {
  if (lang === 'java') return `driver.findElement(By.${by === 'css' ? 'cssSelector' : 'xpath'}(${expr})).click();`;
  if (lang === 'python') return `driver.find_element(By.${by === 'css' ? 'CSS_SELECTOR' : 'XPATH'}, ${expr}).click()`;
  return `await driver.findElement(By.${by}(${expr})).click();`;
}

function seleniumClickCss(css: string, lang: Lang): string {
  return seleniumClick('css', lang === 'js' ? sq(css) : dq(css), lang);
}

export function optionCode(g: OptionGroup, framework: Framework, lang: Lang, option: string, frames: string[] = []): TemplateCode[] {
  const value = g.values && g.options.includes(option) ? g.values[g.options.indexOf(option)] : option;
  const out: TemplateCode[] = [];
  if (framework === 'selenium') {
    const pre = seleniumFrameLines(frames, lang);
    if (g.kind === 'select' && g.trigger) {
      const t = g.trigger;
      const line = lang === 'java'
        ? `new Select(driver.findElement(By.cssSelector(${dq(t)}))).selectByVisibleText(option);`
        : lang === 'python'
          ? `Select(driver.find_element(By.CSS_SELECTOR, ${dq(t)})).select_by_visible_text(option)`
          : `await new Select(await driver.findElement(By.css(${sq(t)}))).selectByVisibleText(option);`;
      const imp = lang === 'java' ? '// import org.openqa.selenium.support.ui.Select;'
        : lang === 'python' ? 'from selenium.webdriver.support.ui import Select'
          : "const { Select } = require('selenium-webdriver/lib/select');";
      out.push({ label: 'Select class (any option)', code: [imp, ...pre, optionDecl(option, lang), line].join('\n') });
    }
    const open = g.kind === 'combobox' && g.trigger ? [seleniumClickCss(g.trigger, lang)] : [];
    if (g.css) {
      out.push({ label: `CSS by ${g.cssAttr} (any option)`, code: [...pre, ...open, optionDecl(value, lang), seleniumClick('css', templateExpr(g.css, lang), lang)].join('\n') });
    }
    if (g.xpath) {
      out.push({ label: `XPath by ${g.xpath.includes('@value=') ? 'value' : 'text'} (any option)`, code: [...pre, ...open, optionDecl(option, lang), seleniumClick('xpath', templateExpr(g.xpath, lang), lang)].join('\n') });
    }
    if (g.kind === 'combobox' && !g.xpath && g.trigger) {
      // <datalist>: type the option into the input.
      const t = g.trigger;
      const line = lang === 'java' ? `driver.findElement(By.cssSelector(${dq(t)})).sendKeys(option);`
        : lang === 'python' ? `driver.find_element(By.CSS_SELECTOR, ${dq(t)}).send_keys(option)`
          : `await driver.findElement(By.css(${sq(t)})).sendKeys(option);`;
      out.push({ label: 'Type the option (any option)', code: [...pre, optionDecl(option, lang), line].join('\n') });
    }
    return out;
  }

  // Playwright
  const recv = playwrightReceiver(frames, lang);
  const s = (v: string) => (lang === 'js' ? sq(v) : dq(v));
  const end = lang === 'java' || lang === 'js' ? ';' : '';
  const aw = lang === 'js' ? 'await ' : '';
  const loc = (css: string) => `${recv}.locator(${s(css)})`;
  const opt = (method: string) => (lang === 'python' ? method.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`) : method);
  if (g.kind === 'select' && g.trigger) {
    out.push({ label: 'selectOption (any option)', code: [optionDecl(option, lang), `${aw}${loc(g.trigger)}.${opt('selectOption')}(option)${end}`].join('\n') });
    return out;
  }
  if (g.kind === 'combobox' && !g.xpath && g.trigger) {
    out.push({ label: 'fill (any option)', code: [optionDecl(option, lang), `${aw}${loc(g.trigger)}.fill(option)${end}`].join('\n') });
    return out;
  }
  const lines: string[] = [optionDecl(option, lang)];
  // Java option classes belong to whatever getBy* is called on.
  const owner = g.container ? 'Locator' : frames.length ? 'FrameLocator' : 'Page';
  if (g.kind === 'combobox' && g.trigger) lines.unshift(`${aw}${loc(g.trigger)}.click()${end}`);
  const scope = g.container ? loc(g.container) : recv;
  const action = g.kind === 'radio' ? 'check' : 'click';
  if (g.itemRole) {
    const call = lang === 'java'
      ? `getByRole(AriaRole.${g.itemRole.toUpperCase()}, new ${owner}.GetByRoleOptions().setName(option).setExact(true))`
      : lang === 'python' ? `get_by_role(${dq(g.itemRole)}, name=option, exact=True)`
        : `getByRole(${sq(g.itemRole)}, { name: option, exact: true })`;
    out.push({ label: 'getByRole (any option)', code: [...lines, `${aw}${scope}.${call}.${action}()${end}`].join('\n') });
  } else {
    const call = lang === 'java' ? `getByText(option, new ${owner}.GetByTextOptions().setExact(true))`
      : lang === 'python' ? 'get_by_text(option, exact=True)' : 'getByText(option, { exact: true })';
    out.push({ label: 'getByText (any option)', code: [...lines, `${aw}${scope}.${call}.${action}()${end}`].join('\n') });
  }
  if (g.css) {
    const cssLines = [...lines];
    cssLines[cssLines.length - 1] = optionDecl(value, lang);
    out.push({ label: `CSS by ${g.cssAttr} (any option)`, code: [...cssLines, `${aw}${recv}.locator(${templateExpr(g.css, lang)}).${action}()${end}`].join('\n') });
  }
  return out;
}
