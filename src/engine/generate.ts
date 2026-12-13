import { getAccessibleName, getLabelText, getRole } from './aria';
import {
  TEST_ID_ATTRS, countCss, countXPath, cssEscape, cssString,
  looksDynamic, normalizeText, xpathLiteral,
} from './dom';
import type { Locator } from './types';

const MAX_TEXT = 60;

export interface LocatorSet {
  selenium: Locator[];
  playwright: Locator[];
}

/** Build every Selenium and Playwright locator we can for one element. */
export function generateLocators(el: Element): LocatorSet {
  const doc = el.ownerDocument;
  const ctx = new Context(doc);
  const css = bestCss(el, doc);
  const xpaths = xpathVariants(el, doc);
  return {
    selenium: uniqueFirst(seleniumLocators(el, doc, css, xpaths)),
    playwright: uniqueFirst(playwrightLocators(el, doc, ctx, css, xpaths)),
  };
}

/** Put locators that match exactly one element first, keeping the original order otherwise. */
function uniqueFirst(list: Locator[]): Locator[] {
  return list
    .map((loc, i) => ({ loc, i }))
    .sort((a, b) => Number(b.loc.count === 1) - Number(a.loc.count === 1) || a.i - b.i)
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

/** Caches all elements of the page for Playwright-style match counting. */
class Context {
  private all: Element[] | null = null;
  private roles = new Map<Element, string | null>();
  constructor(private doc: Document) {}
  elements(): Element[] {
    if (!this.all) this.all = Array.from(this.doc.body ? this.doc.body.querySelectorAll('*') : []);
    return this.all;
  }
  role(el: Element): string | null {
    if (!this.roles.has(el)) this.roles.set(el, getRole(el));
    return this.roles.get(el) ?? null;
  }
}

// ---------------------------------------------------------------- CSS

/** Simple selectors for one element, most readable first. */
function simpleCssCandidates(el: Element): string[] {
  const tag = tagOf(el);
  const out: string[] = [];
  const id = attr(el, 'id');
  if (id && !looksDynamic(id)) out.push(`#${cssEscape(id)}`);
  const tid = testIdOf(el);
  if (tid) out.push(`[${tid.attr}=${cssString(tid.value)}]`);
  for (const a of ['name', 'aria-label', 'placeholder', 'title', 'alt', 'for']) {
    const v = attr(el, a);
    if (v && !looksDynamic(v)) out.push(`${tag}[${a}=${cssString(v)}]`);
  }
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
  if (tag === 'input' && type) out.push(`input[type=${cssString(type)}]`);
  out.push(tag);
  return out;
}

function uniqueSimpleCss(el: Element, doc: Document): string | null {
  for (const sel of simpleCssCandidates(el)) {
    if (countCss(doc, sel) === 1) return sel;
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

/** Shortest readable CSS selector that matches only this element. */
export function bestCss(el: Element, doc: Document): string {
  const own = uniqueSimpleCss(el, doc);
  if (own) return own;
  const parts: string[] = [nthCss(el)];
  let cur = el.parentElement;
  while (cur) {
    const anchor = uniqueSimpleCss(cur, doc);
    if (anchor) {
      const sel = [anchor, ...parts].join(' > ');
      if (countCss(doc, sel) === 1) return sel;
    }
    parts.unshift(nthCss(cur));
    const sel = parts.join(' > ');
    if (countCss(doc, sel) === 1) return sel;
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}

// ---------------------------------------------------------------- XPath

function xpathAttrCandidates(el: Element): string[] {
  const tag = tagOf(el);
  const out: string[] = [];
  const id = attr(el, 'id');
  if (id && !looksDynamic(id)) out.push(`//${tag}[@id=${xpathLiteral(id)}]`);
  const tid = testIdOf(el);
  if (tid) out.push(`//${tag}[@${tid.attr}=${xpathLiteral(tid.value)}]`);
  for (const a of ['name', 'aria-label', 'placeholder', 'title', 'alt', 'for']) {
    const v = attr(el, a);
    if (v && !looksDynamic(v)) out.push(`//${tag}[@${a}=${xpathLiteral(v)}]`);
  }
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

interface XPathVariant { label: string; value: string }

/** Several XPath styles. The first unique one is the "best" XPath. */
export function xpathVariants(el: Element, doc: Document): XPathVariant[] {
  const out: XPathVariant[] = [];
  const tag = tagOf(el);

  const attrUnique = xpathAttrCandidates(el).find((x) => countXPath(doc, x) === 1);
  if (attrUnique) out.push({ label: 'XPath (attribute)', value: attrUnique });

  const text = shortText(el);
  if (text) {
    out.push({ label: 'XPath (text)', value: `//${tag}[normalize-space()=${xpathLiteral(text)}]` });
    out.push({ label: 'XPath (contains text)', value: `//${tag}[contains(normalize-space(),${xpathLiteral(text)})]` });
  }

  // Relative path from the closest ancestor that has a unique attribute XPath.
  let cur = el.parentElement;
  const steps = [xpathStep(el)];
  while (cur && cur.tagName.toLowerCase() !== 'html') {
    const anchor = xpathAttrCandidates(cur).find((x) => countXPath(doc, x) === 1);
    if (anchor) {
      out.push({ label: 'XPath (relative)', value: `${anchor}/${steps.join('/')}` });
      break;
    }
    steps.unshift(xpathStep(cur));
    cur = cur.parentElement;
  }

  out.push({ label: 'XPath (absolute)', value: absoluteXPath(el) });
  return out;
}

// ---------------------------------------------------------------- Selenium

function seleniumLocators(el: Element, doc: Document, css: string, xpaths: XPathVariant[]): Locator[] {
  const out: Locator[] = [];
  const tag = tagOf(el);
  const add = (strategy: Locator['strategy'], label: string, value: string, count: number) =>
    out.push({ framework: 'selenium', strategy, label, value, count });

  const id = attr(el, 'id');
  if (id) add('id', 'By.id', id, countCss(doc, `[id=${cssString(id)}]`));
  const name = attr(el, 'name');
  if (name) add('name', 'By.name', name, countCss(doc, `[name=${cssString(name)}]`));

  if (tag === 'a' && el.hasAttribute('href')) {
    const text = normalizeText(el.textContent);
    if (text) {
      const links = Array.from(doc.querySelectorAll('a[href]')).map((a) => normalizeText(a.textContent));
      add('linkText', 'By.linkText', text, links.filter((t) => t === text).length);
      const words = text.split(' ');
      if (words.length > 3) {
        const partial = words.slice(0, 3).join(' ');
        add('partialLinkText', 'By.partialLinkText', partial, links.filter((t) => t.includes(partial)).length);
      }
    }
  }

  const classes = stableClasses(el);
  if (classes.length) {
    const best = classes
      .map((c) => ({ c, n: countCss(doc, `.${cssEscape(c)}`) }))
      .sort((a, b) => a.n - b.n)[0];
    add('className', 'By.className', best.c, best.n);
  }

  add('css', 'By.cssSelector', css, countCss(doc, css));
  for (const x of xpaths) add('xpath', x.label, x.value, countXPath(doc, x.value));
  add('tagName', 'By.tagName', tag, countCss(doc, tag));
  return out;
}

// ---------------------------------------------------------------- Playwright

const ci = (s: string) => s.toLowerCase();

/** Count substring (Playwright default) and exact matches, and choose exact when it narrows to one. */
function pickExact(values: string[], target: string): { exact: boolean; count: number } {
  const t = ci(target);
  const loose = values.filter((v) => ci(v).includes(t)).length;
  if (loose <= 1) return { exact: false, count: loose };
  const strict = values.filter((v) => v === target).length;
  return strict < loose ? { exact: true, count: strict } : { exact: false, count: loose };
}

function playwrightLocators(
  el: Element, doc: Document, ctx: Context, css: string, xpaths: XPathVariant[],
): Locator[] {
  const out: Locator[] = [];
  const add = (loc: Omit<Locator, 'framework'>) => out.push({ framework: 'playwright', ...loc });
  const all = ctx.elements();

  // getByTestId: Playwright's default attribute is data-testid.
  const testId = attr(el, 'data-testid');
  if (testId) add({ strategy: 'testId', label: 'getByTestId', value: testId, count: countCss(doc, `[data-testid=${cssString(testId)}]`) });

  // getByRole
  const role = ctx.role(el);
  if (role && role !== 'presentation' && role !== 'none') {
    const name = getAccessibleName(el);
    const sameRole = all.filter((e) => ctx.role(e) === role);
    if (name) {
      const { exact, count } = pickExact(sameRole.map(getAccessibleName), name);
      add({ strategy: 'role', label: 'getByRole', value: role, name, exact, count });
    } else {
      add({ strategy: 'role', label: 'getByRole', value: role, count: sameRole.length });
    }
  }

  // getByLabel (form controls)
  const tag = tagOf(el);
  if (['input', 'textarea', 'select'].includes(tag)) {
    const label = getLabelText(el) || normalizeText(el.getAttribute('aria-label'));
    if (label) {
      const controls = Array.from(doc.querySelectorAll('input, textarea, select'));
      const labels = controls.map((c) => getLabelText(c) || normalizeText(c.getAttribute('aria-label')));
      const { exact, count } = pickExact(labels, label);
      add({ strategy: 'label', label: 'getByLabel', value: label, exact, count });
    }
  }

  for (const [a, strategy, label] of [
    ['placeholder', 'placeholder', 'getByPlaceholder'],
    ['alt', 'altText', 'getByAltText'],
    ['title', 'title', 'getByTitle'],
  ] as const) {
    const v = normalizeText(el.getAttribute(a));
    if (!v) continue;
    const values = Array.from(doc.querySelectorAll(`[${a}]`)).map((e) => normalizeText(e.getAttribute(a)));
    const { exact, count } = pickExact(values, v);
    add({ strategy, label, value: v, exact, count });
  }

  // getByText: Playwright returns the innermost element whose text matches.
  const text = !['input', 'textarea', 'select'].includes(tag) ? shortText(el) : null;
  if (text) {
    const t = ci(text);
    const holders = (exact: boolean) =>
      all.filter((e) => {
        const own = normalizeText(e.textContent);
        const hit = exact ? own === text : ci(own).includes(t);
        if (!hit) return false;
        return !Array.from(e.children).some((c) => {
          const ct = normalizeText(c.textContent);
          return exact ? ct === text : ci(ct).includes(t);
        });
      }).length;
    const loose = holders(false);
    const strict = loose > 1 ? holders(true) : loose;
    const exact = loose > 1 && strict < loose;
    add({ strategy: 'text', label: 'getByText', value: text, exact, count: exact ? strict : loose });
  }

  add({ strategy: 'css', label: 'locator (CSS)', value: css, count: countCss(doc, css) });
  const bestX = xpaths.find((x) => countXPath(doc, x.value) === 1) ?? xpaths[xpaths.length - 1];
  add({ strategy: 'xpath', label: 'locator (XPath)', value: bestX.value, count: countXPath(doc, bestX.value) });
  return out;
}
