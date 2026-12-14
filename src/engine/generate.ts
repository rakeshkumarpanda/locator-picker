import { getAccessibleName, getLabelText, getRole } from './aria';
import {
  TEST_ID_ATTRS, cleanName, countCss, countXPath, cssEscape, cssString,
  looksDynamic, normalizeText, xpathLiteral,
} from './dom';
import { deepElements, scopeOf, type Root } from './scope';
import type { Locator, LocatorSet } from './types';

const MAX_TEXT = 60;
const SKIP_TEXT_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE']);

/** Stability score per locator kind. Test ids and ids survive redesigns. Positions do not. */
const SCORE: Record<string, number> = {
  testId: 100, id: 95, role: 92, label: 90, name: 86, placeholder: 84, linkText: 80, altText: 80,
  text: 76, title: 70, cssAttr: 72, xpathAttr: 72, xpathLabel: 74, xpathAncestorText: 68, xpathText: 66,
  xpathContains: 60, xpathSibling: 56, xpathStartsWith: 55, className: 50, partialLinkText: 50,
  xpathRelative: 40, cssPath: 35, tagName: 5, xpathAbsolute: 8,
};

/** Build every Selenium and Playwright locator we can for one element. */
export function generateLocators(el: Element): LocatorSet {
  const doc = el.ownerDocument;
  const scope = scopeOf(el);
  const root = scope.root;
  const inShadow = scope.hosts.length > 0;
  const hosts = inShadow ? scope.hosts.map((h) => bestCss(h, scopeOf(h).root)) : undefined;
  const ctx = new Context(doc);
  const css = bestCss(el, root);
  const notes: string[] = [];

  let selenium: Locator[];
  let playwright: Locator[];
  if (inShadow) {
    notes.push('This element is inside shadow DOM. XPath cannot reach it, so the locators go through the shadow host.');
    if (scope.closed) notes.push('The shadow root is closed. Selenium and Playwright cannot reach elements in closed shadow roots without a workaround.');
    selenium = seleniumLocators(el, root, css, []).filter((l) => l.strategy !== 'xpath');
    playwright = playwrightLocators(el, doc, root, ctx, css, [], scope.closed);
  } else {
    const xpaths = xpathVariants(el, doc);
    selenium = seleniumLocators(el, root, css, xpaths);
    playwright = playwrightLocators(el, doc, root, ctx, css, xpaths, false);
  }
  const withHosts = (list: Locator[]) => (hosts ? list.map((l) => ({ ...l, hosts })) : list);
  return {
    selenium: rank(withHosts(selenium)),
    playwright: rank(withHosts(playwright)),
    closedShadow: scope.closed,
    notes,
  };
}

/** Unique locators first, then the most stable. */
function rank(list: Locator[]): Locator[] {
  return list
    .map((loc, i) => ({ loc, i }))
    .sort((a, b) =>
      Number(b.loc.count === 1) - Number(a.loc.count === 1) ||
      b.loc.score - a.loc.score ||
      a.i - b.i)
    .map(({ loc }) => loc);
}

// ---------------------------------------------------------------- helpers

function tagOf(el: Element): string {
  return el.tagName.toLowerCase();
}

function stableClasses(el: Element): string[] {
  return Array.from(el.classList).filter((c) => c && !looksDynamic(c));
}

function attr(el: Element, name: string): string | null {
  const v = el.getAttribute(name);
  return v !== null && v.trim() !== '' ? v : null;
}

function testIdOf(el: Element): { attr: string; value: string } | null {
  for (const a of TEST_ID_ATTRS) {
    const v = attr(el, a);
    if (v) return { attr: a, value: v };
  }
  return null;
}

/** Text used for text-based locators, or null when the element has none or too much. */
function shortText(el: Element): string | null {
  const text = normalizeText(el.textContent);
  if (!text || text.length > MAX_TEXT) return null;
  return text;
}

/** Stable prefix of a generated id, e.g. "user_" from "user_83721". */
function stablePrefix(value: string): string | null {
  const m = value.match(/^([A-Za-z][A-Za-z_-]*[A-Za-z_-])(?=\d)/);
  return m && m[1].length >= 3 ? m[1] : null;
}

/** Playwright skips hidden elements in getByRole by default. */
export function isHidden(el: Element): boolean {
  const anyEl = el as Element & { checkVisibility?: (o?: object) => boolean };
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    if (cur.getAttribute('aria-hidden') === 'true') return true;
  }
  if (typeof anyEl.checkVisibility === 'function') {
    return !anyEl.checkVisibility({ visibilityProperty: true });
  }
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    if (cur.hasAttribute('hidden')) return true;
    const style = (cur as HTMLElement).style;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return true;
  }
  return false;
}

/** Caches every element of the page for Playwright-style match counting. */
class Context {
  private all: Element[] | null = null;
  private roles = new Map<Element, string | null>();
  private hidden = new Map<Element, boolean>();
  constructor(private doc: Document) {}
  elements(): Element[] {
    if (!this.all) this.all = deepElements(this.doc);
    return this.all;
  }
  role(el: Element): string | null {
    if (!this.roles.has(el)) this.roles.set(el, getRole(el));
    return this.roles.get(el) ?? null;
  }
  isHidden(el: Element): boolean {
    if (!this.hidden.has(el)) this.hidden.set(el, isHidden(el));
    return this.hidden.get(el)!;
  }
}

// ---------------------------------------------------------------- CSS

/** State attributes change while the page is used, so they make poor locators. */
const STATE_ATTRS = new Set([
  'aria-hidden', 'aria-expanded', 'aria-selected', 'aria-checked', 'aria-pressed', 'aria-busy',
  'aria-current', 'aria-disabled', 'aria-invalid', 'aria-activedescendant', 'aria-describedby', 'aria-labelledby',
  'aria-controls', 'aria-owns',
]);
const MAIN_ATTRS = ['name', 'aria-label', 'placeholder', 'title', 'alt', 'for', 'value', 'role'];

/** Readable attributes worth a locator: the main ones, then other data-* and aria-* attributes. */
export function locatorAttrs(el: Element): [string, string][] {
  const out: [string, string][] = [];
  for (const a of MAIN_ATTRS) {
    const v = attr(el, a);
    if (v && v.length <= 60 && !looksDynamic(v)) out.push([a, v]);
  }
  for (const { name, value } of Array.from(el.attributes)) {
    if (!(name.startsWith('data-') || name.startsWith('aria-'))) continue;
    if (TEST_ID_ATTRS.includes(name) || MAIN_ATTRS.includes(name) || STATE_ATTRS.has(name)) continue;
    if (!value.trim() || value.length > 60 || looksDynamic(value)) continue;
    out.push([name, value]);
  }
  return out;
}

/** Simple selectors for one element, most readable first. */
function simpleCssCandidates(el: Element): string[] {
  const tag = tagOf(el);
  const out: string[] = [];
  const id = attr(el, 'id');
  if (id && !looksDynamic(id)) out.push(`#${cssEscape(id)}`);
  const tid = testIdOf(el);
  if (tid) out.push(`[${tid.attr}=${cssString(tid.value)}]`);
  for (const [a, v] of locatorAttrs(el)) out.push(`${tag}[${a}=${cssString(v)}]`);
  const type = attr(el, 'type');
  const value = attr(el, 'value');
  if (tag === 'input' && type && value) out.push(`input[type=${cssString(type)}][value=${cssString(value)}]`);
  const href = attr(el, 'href');
  if (href && href.length <= 80 && !href.startsWith('javascript:') && href !== '#') out.push(`${tag}[href=${cssString(href)}]`);
  const classes = stableClasses(el).map(cssEscape);
  for (const c of classes) out.push(`${tag}.${c}`);
  for (let i = 0; i < classes.length; i++) {
    for (let j = i + 1; j < classes.length; j++) out.push(`${tag}.${classes[i]}.${classes[j]}`);
  }
  if (id && looksDynamic(id)) {
    const prefix = stablePrefix(id);
    if (prefix) out.push(`${tag}[id^=${cssString(prefix)}]`);
  }
  if (tag === 'input' && type) out.push(`input[type=${cssString(type)}]`);
  out.push(tag);
  return out;
}

function uniqueSimpleCss(el: Element, root: Root): string | null {
  for (const sel of simpleCssCandidates(el)) {
    if (countCss(root, sel) === 1) return sel;
  }
  return null;
}

function nthCss(el: Element): string {
  const tag = tagOf(el);
  const parent = el.parentElement;
  if (!parent) return tag;
  const same = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
  return same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(el) + 1})` : tag;
}

/** Shortest readable CSS selector that matches only this element within its root. */
export function bestCss(el: Element, root: Root): string {
  const own = uniqueSimpleCss(el, root);
  if (own) return own;
  const parts: string[] = [nthCss(el)];
  let cur = el.parentElement;
  while (cur) {
    const anchor = uniqueSimpleCss(cur, root);
    if (anchor) {
      const sel = [anchor, ...parts].join(' > ');
      if (countCss(root, sel) === 1) return sel;
    }
    parts.unshift(nthCss(cur));
    const sel = parts.join(' > ');
    if (countCss(root, sel) === 1) return sel;
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}

export interface CssVariant { label: string; value: string }

function cssLabel(sel: string): string {
  if (sel.startsWith('#')) return 'id';
  const m = /\[([\w-]+)[\^]?=/.exec(sel);
  if (m) return TEST_ID_ATTRS.includes(m[1]) ? 'test id' : m[1];
  if (sel.includes('.')) return 'class';
  return 'tag';
}

/** The best CSS selector plus up to three other unique attribute selectors, e.g. button[value='yes']. */
export function cssVariants(el: Element, root: Root): CssVariant[] {
  const best = bestCss(el, root);
  const out: CssVariant[] = [{ label: 'By.cssSelector', value: best }];
  for (const sel of simpleCssCandidates(el)) {
    if (out.length >= 4) break;
    if (sel === best || /^[a-z0-9]+$/.test(sel)) continue;
    if (countCss(root, sel) !== 1 || root.querySelector(sel) !== el) continue;
    out.push({ label: `By.cssSelector (${cssLabel(sel)})`, value: sel });
  }
  return out;
}

/** Whether a CSS selector is built from position only (fragile). */
function isPositional(css: string): boolean {
  return css.includes('nth-of-type') || /^[a-z0-9]+$/.test(css);
}

// ---------------------------------------------------------------- XPath

function xpathAttrCandidates(el: Element): string[] {
  const tag = tagOf(el);
  const out: string[] = [];
  const id = attr(el, 'id');
  if (id && !looksDynamic(id)) out.push(`//${tag}[@id=${xpathLiteral(id)}]`);
  const tid = testIdOf(el);
  if (tid) out.push(`//${tag}[@${tid.attr}=${xpathLiteral(tid.value)}]`);
  for (const [a, v] of locatorAttrs(el)) out.push(`//${tag}[@${a}=${xpathLiteral(v)}]`);
  const type = attr(el, 'type');
  const value = attr(el, 'value');
  if (tag === 'input' && type && value) out.push(`//input[@type=${xpathLiteral(type)} and @value=${xpathLiteral(value)}]`);
  const href = attr(el, 'href');
  if (href && href.length <= 80 && !href.startsWith('javascript:') && href !== '#') out.push(`//${tag}[@href=${xpathLiteral(href)}]`);
  for (const c of stableClasses(el)) out.push(`//${tag}[contains(@class,${xpathLiteral(c)})]`);
  return out;
}

function xpathStep(el: Element): string {
  const tag = tagOf(el);
  const parent = el.parentElement;
  if (!parent) return tag;
  const same = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
  return same.length > 1 ? `${tag}[${same.indexOf(el) + 1}]` : tag;
}

export function absoluteXPath(el: Element): string {
  const steps: string[] = [];
  let cur: Element | null = el;
  while (cur) {
    steps.unshift(xpathStep(cur));
    cur = cur.parentElement;
  }
  return '/' + steps.join('/');
}

/** First node an XPath returns, or null. */
function firstXPathHit(doc: Document, xpath: string): Node | null {
  try {
    return doc.evaluate(xpath, doc, null, 9 /* FIRST_ORDERED_NODE_TYPE */, null).singleNodeValue;
  } catch {
    return null;
  }
}

export function uniqueAttrXPath(el: Element, doc: Document): string | null {
  return xpathAttrCandidates(el).find((x) => countXPath(doc, x) === 1) ?? null;
}

export interface XPathVariant { label: string; value: string; kind: string }

/** Several XPath styles. Each one is checked to really point at the element. */
export function xpathVariants(el: Element, doc: Document): XPathVariant[] {
  const out: XPathVariant[] = [];
  const tag = tagOf(el);
  const push = (label: string, kind: string, value: string) => {
    if (out.some((v) => v.value === value)) return;
    if (firstXPathHit(doc, value) !== el) return;
    out.push({ label, kind, value });
  };

  const attrUnique = uniqueAttrXPath(el, doc);
  if (attrUnique) push('XPath (attribute)', 'xpathAttr', attrUnique);

  const text = shortText(el);
  let textUnique = false;
  if (text) {
    const exact = `//${tag}[normalize-space()=${xpathLiteral(text)}]`;
    push('XPath (text)', 'xpathText', exact);
    textUnique = countXPath(doc, exact) === 1;
    // contains() only adds something when it uses part of a longer text.
    const words = text.split(' ');
    if (words.length > 3) {
      push('XPath (contains text)', 'xpathContains', `//${tag}[contains(normalize-space(),${xpathLiteral(words.slice(0, 3).join(' '))})]`);
    }
  }

  // Form control found through its visible label. A required marker like " *" is left out.
  let viaLabel: Element | null = null;
  if (['input', 'select', 'textarea'].includes(tag)) {
    const labelTest = (t: string) => {
      const clean = cleanName(t);
      return clean === t ? `normalize-space()=${xpathLiteral(t)}` : `starts-with(normalize-space(),${xpathLiteral(clean)})`;
    };
    const wrap = el.closest('label');
    const wrapText = wrap ? normalizeText(wrap.textContent) : '';
    if (wrap && wrapText) {
      push('XPath (label)', 'xpathLabel', `//label[${labelTest(wrapText)}]//${tag}`);
      viaLabel = wrap;
    }
    const id = attr(el, 'id');
    if (id && !viaLabel) {
      const label = Array.from(doc.querySelectorAll('label')).find((l) => l.getAttribute('for') === id);
      const lt = label ? normalizeText(label.textContent) : '';
      if (label && lt) {
        push('XPath (label)', 'xpathLabel', `//label[${labelTest(lt)}]/following::${tag}[1]`);
        viaLabel = label;
      }
    }
  }

  // Generated ids often keep a stable prefix.
  const id = attr(el, 'id');
  if (id && looksDynamic(id)) {
    const prefix = stablePrefix(id);
    if (prefix) push('XPath (starts-with)', 'xpathStartsWith', `//${tag}[starts-with(@id,${xpathLiteral(prefix)})]`);
  }

  // Next to a sibling with known text, e.g. a table cell after a name cell. Skipped when that sibling is the label already used.
  const prev = el.previousElementSibling;
  const prevText = prev ? shortText(prev) : null;
  if (prev && prevText && prev !== viaLabel) {
    push('XPath (sibling)', 'xpathSibling', `//${tagOf(prev)}[normalize-space()=${xpathLiteral(prevText)}]/following-sibling::${tag}[1]`);
  }

  // Closest ancestor with a unique attribute. Only needed when nothing simpler is unique.
  const haveUnique = () => out.some((v) => countXPath(doc, v.value) === 1);
  let cur = el.parentElement;
  const steps = [xpathStep(el)];
  while (cur && cur.tagName.toLowerCase() !== 'html' && !haveUnique()) {
    const anchor = uniqueAttrXPath(cur, doc);
    if (anchor) {
      if (text && !textUnique) push('XPath (ancestor + text)', 'xpathAncestorText', `${anchor}//${tag}[normalize-space()=${xpathLiteral(text)}]`);
      if (!haveUnique()) push('XPath (relative)', 'xpathRelative', `${anchor}/${steps.join('/')}`);
      break;
    }
    steps.unshift(xpathStep(cur));
    cur = cur.parentElement;
  }

  out.push({ label: 'XPath (absolute)', kind: 'xpathAbsolute', value: absoluteXPath(el) });
  return out;
}

// ---------------------------------------------------------------- Selenium

function seleniumLocators(el: Element, root: Root, css: string, xpaths: XPathVariant[]): Locator[] {
  const out: Locator[] = [];
  const tag = tagOf(el);
  const add = (strategy: Locator['strategy'], label: string, value: string, count: number, score: number) =>
    out.push({ framework: 'selenium', strategy, label, value, count, score });

  const id = attr(el, 'id');
  if (id) add('id', 'By.id', id, countCss(root, `[id=${cssString(id)}]`), looksDynamic(id) ? 20 : SCORE.id);
  const name = attr(el, 'name');
  if (name) add('name', 'By.name', name, countCss(root, `[name=${cssString(name)}]`), SCORE.name);

  if (tag === 'a' && el.hasAttribute('href')) {
    const text = normalizeText(el.textContent);
    if (text) {
      const links = Array.from(root.querySelectorAll('a[href]')).map((a) => normalizeText(a.textContent));
      add('linkText', 'By.linkText', text, links.filter((t) => t === text).length, SCORE.linkText);
      const words = text.split(' ');
      if (words.length > 3) {
        const partial = words.slice(0, 3).join(' ');
        add('partialLinkText', 'By.partialLinkText', partial, links.filter((t) => t.includes(partial)).length, SCORE.partialLinkText);
      }
    }
  }

  const classes = stableClasses(el);
  if (classes.length) {
    const best = classes
      .map((c) => ({ c, n: countCss(root, `.${cssEscape(c)}`) }))
      .sort((a, b) => a.n - b.n)[0];
    add('className', 'By.className', best.c, best.n, SCORE.className);
  }

  // CSS "#id" says the same as By.id, so show other CSS selectors instead when there are any.
  let variants = cssVariants(el, root);
  const idUnique = id && !looksDynamic(id) && countCss(root, `[id=${cssString(id)}]`) === 1;
  if (idUnique && variants.length > 1) {
    variants = variants.filter((v) => v.value !== `#${cssEscape(id!)}`);
    variants[0] = { ...variants[0], label: 'By.cssSelector' };
  }
  for (const v of variants) add('css', v.label, v.value, countCss(root, v.value), cssScore(v.value));
  const doc = el.ownerDocument;
  for (const x of xpaths) add('xpath', x.label, x.value, countXPath(doc, x.value), SCORE[x.kind] ?? 40);
  add('tagName', 'By.tagName', tag, countCss(root, tag), SCORE.tagName);
  return out;
}

function cssScore(css: string): number {
  if (css.startsWith('#')) return SCORE.id - 2;
  if (css.startsWith('[data-')) return SCORE.testId - 2;
  return isPositional(css) ? SCORE.cssPath : SCORE.cssAttr;
}

// ---------------------------------------------------------------- Playwright

const ci = (s: string) => s.toLowerCase();

/** Count substring (Playwright default) and exact matches, and use exact when it narrows to one. */
function pickExact(values: string[], target: string): { exact: boolean; count: number } {
  const t = ci(target);
  const loose = values.filter((v) => ci(v).includes(t)).length;
  if (loose <= 1) return { exact: false, count: loose };
  const strict = values.filter((v) => v === target).length;
  return strict < loose ? { exact: true, count: strict } : { exact: false, count: loose };
}

/**
 * Like pickExact, but drops a trailing required marker ("First name *" -> "First name").
 * Playwright matches substrings by default, so the shorter text still finds the element.
 */
function matchName(values: string[], name: string): { value: string; exact: boolean; count: number } {
  const clean = cleanName(name);
  if (clean && clean !== name) {
    const c = ci(clean);
    const count = values.filter((v) => ci(v).includes(c)).length;
    if (count === 1) return { value: clean, exact: false, count };
  }
  return { value: name, ...pickExact(values, name) };
}

function playwrightLocators(
  el: Element, doc: Document, root: Root, ctx: Context, css: string, xpaths: XPathVariant[], closed: boolean,
): Locator[] {
  const out: Locator[] = [];
  const add = (loc: Omit<Locator, 'framework'>) => out.push({ framework: 'playwright', ...loc });
  const all = ctx.elements();
  const tag = tagOf(el);

  // getBy* locators pierce open shadow roots but not closed ones.
  if (!closed) {
    // getByTestId: Playwright's default attribute is data-testid.
    const testId = attr(el, 'data-testid');
    if (testId) {
      add({ strategy: 'testId', label: 'getByTestId', value: testId, score: SCORE.testId,
        count: all.filter((e) => e.getAttribute('data-testid') === testId).length });
    }

    // getByRole ignores hidden elements by default.
    const role = ctx.role(el);
    if (role && role !== 'presentation' && role !== 'none' && !ctx.isHidden(el)) {
      const name = getAccessibleName(el);
      const sameRole = all.filter((e) => ctx.role(e) === role && !ctx.isHidden(e));
      if (name) {
        const { value: shown, exact, count } = matchName(sameRole.map(getAccessibleName), name);
        add({ strategy: 'role', label: 'getByRole', value: role, name: shown, exact, count, score: SCORE.role });
      } else {
        add({ strategy: 'role', label: 'getByRole', value: role, count: sameRole.length, score: SCORE.role - 30 });
      }
    }

    if (['input', 'textarea', 'select'].includes(tag)) {
      const label = getLabelText(el) || normalizeText(el.getAttribute('aria-label'));
      if (label) {
        const controls = all.filter((c) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(c.tagName));
        const labels = controls.map((c) => getLabelText(c) || normalizeText(c.getAttribute('aria-label')));
        const { value: shown, exact, count } = matchName(labels, label);
        add({ strategy: 'label', label: 'getByLabel', value: shown, exact, count, score: SCORE.label });
      }
    }

    for (const [a, strategy, label] of [
      ['placeholder', 'placeholder', 'getByPlaceholder'],
      ['alt', 'altText', 'getByAltText'],
      ['title', 'title', 'getByTitle'],
    ] as const) {
      const v = normalizeText(el.getAttribute(a));
      if (!v) continue;
      const values = all.filter((e) => e.hasAttribute(a)).map((e) => normalizeText(e.getAttribute(a)));
      const { exact, count } = pickExact(values, v);
      add({ strategy, label, value: v, exact, count, score: SCORE[strategy] });
    }

    // getByText returns the innermost element whose text matches.
    const text = !['input', 'textarea', 'select'].includes(tag) ? shortText(el) : null;
    if (text) {
      const t = ci(text);
      const holders = (exact: boolean) =>
        all.filter((e) => {
          if (SKIP_TEXT_TAGS.has(e.tagName)) return false;
          const own = normalizeText(e.textContent);
          const hit = exact ? own === text : ci(own).includes(t);
          if (!hit) return false;
          return !Array.from(e.children).some((c) => {
            if (SKIP_TEXT_TAGS.has(c.tagName)) return false;
            const ct = normalizeText(c.textContent);
            return exact ? ct === text : ci(ct).includes(t);
          });
        }).length;
      const loose = holders(false);
      const strict = loose > 1 ? holders(true) : loose;
      const exact = loose > 1 && strict < loose;
      add({ strategy: 'text', label: 'getByText', value: text, exact, count: exact ? strict : loose, score: SCORE.text });
    }
  }

  // Playwright recommends user-facing locators, so CSS and XPath rank below getBy* here.
  add({ strategy: 'css', label: 'locator (CSS)', value: css, count: countCss(root, css), score: cssScore(css) - 15 });
  if (xpaths.length) {
    const best = [...xpaths].sort((a, b) => (SCORE[b.kind] ?? 0) - (SCORE[a.kind] ?? 0))
      .find((x) => countXPath(doc, x.value) === 1) ?? xpaths[xpaths.length - 1];
    add({ strategy: 'xpath', label: 'locator (XPath)', value: best.value, count: countXPath(doc, best.value), score: (SCORE[best.kind] ?? 40) - 15 });
  }
  return out;
}
