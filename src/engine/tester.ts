import { getAccessibleName, getLabelText, getRole } from './aria';
import { normalizeText } from './dom';
import { isHidden } from './generate';
import { PICKER_TAG } from './scope';


/**
 * Parses a locator the user typed, in Selenium or Playwright syntax from Java, Python or JS/TS,
 * and finds what it matches on the page.
 */

type Matcher = string | RegExp;

export type Step =
  | { kind: 'css'; value: string; pierce: boolean }
  | { kind: 'xpath'; value: string }
  | { kind: 'seleniumId' | 'seleniumName' | 'seleniumClass' | 'seleniumTag'; value: string }
  | { kind: 'linkText' | 'partialLinkText'; value: string }
  | { kind: 'role'; role: string; name?: Matcher; exact: boolean }
  | { kind: 'text' | 'label' | 'placeholder' | 'altText' | 'title'; value: Matcher; exact: boolean }
  | { kind: 'testId'; value: string }
  | { kind: 'nth'; index: number };

export interface TestResult {
  ok: boolean;
  /** What we understood, e.g. "Playwright getByRole". */
  understood: string;
  matches: Element[];
  error?: string;
}

// ---------------------------------------------------------------- parsing

interface Call { name: string; args: string }

/** Read a string or regex literal starting at i. Returns the value and the index after it. */
function readLiteral(src: string, i: number): { value: Matcher; end: number } | null {
  const q = src[i];
  if (q === '"' || q === "'" || q === '`') {
    let out = '';
    let j = i + 1;
    while (j < src.length && src[j] !== q) {
      if (src[j] === '\\' && j + 1 < src.length) {
        const n = src[j + 1];
        out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        j += 2;
      } else {
        out += src[j++];
      }
    }
    return j < src.length ? { value: out, end: j + 1 } : null;
  }
  if (q === '/') {
    let j = i + 1;
    let body = '';
    while (j < src.length && src[j] !== '/') {
      if (src[j] === '\\') { body += src[j] + (src[j + 1] ?? ''); j += 2; } else body += src[j++];
    }
    if (j >= src.length) return null;
    const flags = /^[a-z]*/.exec(src.slice(j + 1))![0];
    try {
      return { value: new RegExp(body, flags), end: j + 1 + flags.length };
    } catch {
      return null;
    }
  }
  return null;
}

/** All string literals in an argument list, in order. */
function literals(args: string): Matcher[] {
  const out: Matcher[] = [];
  for (let i = 0; i < args.length; i++) {
    const c = args[i];
    // A slash starts a regex only where a value can start.
    const prev = args.slice(0, i).trimEnd().slice(-1);
    if (c === '"' || c === "'" || c === '`' || (c === '/' && (prev === '' || prev === ',' || prev === ':' || prev === '(' || prev === '='))) {
      const lit = readLiteral(args, i);
      if (lit) { out.push(lit.value); i = lit.end - 1; }
    }
  }
  return out;
}

/** Split code into calls like getByRole(...), with balanced brackets and strings skipped. */
function calls(src: string): Call[] {
  const out: Call[] = [];
  const re = /([A-Za-z_][\w.]*)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1;
    let j = re.lastIndex;
    while (j < src.length && depth > 0) {
      const c = src[j];
      if (c === '"' || c === "'" || c === '`') {
        const lit = readLiteral(src, j);
        j = lit ? lit.end : j + 1;
        continue;
      }
      if (c === '(') depth++;
      if (c === ')') depth--;
      j++;
    }
    const args = src.slice(re.lastIndex, j - 1);
    out.push({ name: m[1], args });
    // Continue inside the arguments too, so By.id() inside findElement() is found.
    re.lastIndex = m.index + m[0].length;
  }
  return out;
}

function str(m: Matcher | undefined): string {
  return typeof m === 'string' ? m : m ? m.source : '';
}

function optName(args: string): Matcher | undefined {
  const m = /(?:\bname\s*[:=]\s*|setName\s*\(\s*)/.exec(args);
  if (!m) return undefined;
  return literals(args.slice(m.index + m[0].length))[0];
}

function optExact(args: string): boolean {
  return /\bexact\s*[:=]\s*(true|True)\b|setExact\s*\(\s*true\s*\)/.test(args);
}

/** Playwright selector string engines: css=, xpath=, text=, id=, data-testid=. */
function selectorStep(sel: string): Step {
  const s = sel.trim();
  const eng = /^(css|xpath|text|id|data-testid|data-test-id|data-test)\s*=\s*(.*)$/s.exec(s);
  if (eng) {
    const [, e, v] = eng;
    if (e === 'css') return { kind: 'css', value: v, pierce: true };
    if (e === 'xpath') return { kind: 'xpath', value: v };
    if (e === 'text') {
      const quoted = /^["'](.*)["']$/s.exec(v);
      return { kind: 'text', value: quoted ? quoted[1] : v, exact: Boolean(quoted) };
    }
    if (e === 'data-testid') return { kind: 'testId', value: v.replace(/^["']|["']$/g, '') };
    return { kind: 'css', value: `[${e}=${JSON.stringify(v.replace(/^["']|["']$/g, ''))}]`, pierce: true };
  }
  if (s.startsWith('/') || s.startsWith('(') || s.startsWith('..')) return { kind: 'xpath', value: s };
  return { kind: 'css', value: s, pierce: true };
}

const SELENIUM_BY: Record<string, Step['kind']> = {
  id: 'seleniumId', ID: 'seleniumId',
  name: 'seleniumName', NAME: 'seleniumName',
  className: 'seleniumClass', CLASS_NAME: 'seleniumClass',
  tagName: 'seleniumTag', TAG_NAME: 'seleniumTag',
  cssSelector: 'css', css: 'css', CSS_SELECTOR: 'css',
  xpath: 'xpath', XPATH: 'xpath',
  linkText: 'linkText', LINK_TEXT: 'linkText',
  partialLinkText: 'partialLinkText', PARTIAL_LINK_TEXT: 'partialLinkText',
};

function seleniumStep(kind: Step['kind'], value: string): Step {
  if (kind === 'css') return { kind: 'css', value, pierce: false };
  return { kind, value } as Step;
}

export function parseLocator(input: string): { steps: Step[]; framework: string } {
  const src = input.trim();
  if (!src) throw new Error('Type a locator first.');
  const steps: Step[] = [];
  let framework = '';

  // Python Selenium: (By.ID, "x") or find_element(By.XPATH, "...")
  const pyBy = /By\.([A-Z_]+)\s*,\s*/g;
  let pm: RegExpExecArray | null;
  const pySteps: Step[] = [];
  while ((pm = pyBy.exec(src))) {
    const kind = SELENIUM_BY[pm[1]];
    const lit = literals(src.slice(pm.index + pm[0].length))[0];
    if (!kind || typeof lit !== 'string') throw new Error(`Unknown Selenium strategy By.${pm[1]}`);
    pySteps.push(seleniumStep(kind, lit));
  }
  if (pySteps.length) return { steps: pySteps, framework: 'Selenium' };

  const found = calls(src);
  for (const c of found) {
    const name = c.name.split('.').pop()!;
    const lits = literals(c.args);
    if (/(^|\.)By$/.test(c.name.split('.').slice(0, -1).join('.')) || c.name.startsWith('By.')) {
      const kind = SELENIUM_BY[name];
      if (!kind) throw new Error(`Unknown Selenium strategy By.${name}`);
      steps.push(seleniumStep(kind, str(lits[0])));
      framework = 'Selenium';
      continue;
    }
    switch (name) {
      case 'getByRole': case 'get_by_role': {
        const roleEnum = /AriaRole\.([A-Z_]+)/.exec(c.args);
        const role = roleEnum ? roleEnum[1].toLowerCase() : str(lits[0]);
        steps.push({ kind: 'role', role, name: optName(c.args), exact: optExact(c.args) });
        break;
      }
      case 'getByText': case 'get_by_text':
        steps.push({ kind: 'text', value: lits[0] ?? '', exact: optExact(c.args) }); break;
      case 'getByLabel': case 'get_by_label':
        steps.push({ kind: 'label', value: lits[0] ?? '', exact: optExact(c.args) }); break;
      case 'getByPlaceholder': case 'get_by_placeholder':
        steps.push({ kind: 'placeholder', value: lits[0] ?? '', exact: optExact(c.args) }); break;
      case 'getByAltText': case 'get_by_alt_text':
        steps.push({ kind: 'altText', value: lits[0] ?? '', exact: optExact(c.args) }); break;
      case 'getByTitle': case 'get_by_title':
        steps.push({ kind: 'title', value: lits[0] ?? '', exact: optExact(c.args) }); break;
      case 'getByTestId': case 'get_by_test_id':
        steps.push({ kind: 'testId', value: str(lits[0]) }); break;
      case 'locator':
        steps.push(selectorStep(str(lits[0]))); break;
      case 'nth': {
        const n = /-?\d+/.exec(c.args);
        steps.push({ kind: 'nth', index: n ? Number(n[0]) : 0 }); break;
      }
      case 'first': steps.push({ kind: 'nth', index: 0 }); break;
      case 'last': steps.push({ kind: 'nth', index: -1 }); break;
      case 'frameLocator': case 'frame_locator': case 'contentFrame': case 'content_frame': case 'frame':
        if (/switch/i.test(c.name) || /frame_?[lL]ocator|content_?[fF]rame/.test(name)) {
          throw new Error('Frame steps are not supported in the tester yet. Test the part after the frame on its own.');
        }
        break;
      default:
        break;
    }
    if (!framework && steps.length) framework = 'Playwright';
  }

  if (!steps.length) {
    // A bare selector: XPath if it starts like one, otherwise CSS.
    steps.push(selectorStep(src.replace(/^["'`]|["'`]$/g, '')));
    framework = '';
  }
  return { steps, framework };
}

// ---------------------------------------------------------------- matching

function textMatches(value: string, m: Matcher, exact: boolean): boolean {
  if (m instanceof RegExp) return m.test(value);
  if (exact) return value === normalizeText(m);
  return value.toLowerCase().includes(normalizeText(m).toLowerCase());
}

/** Descendants of a scope, including open shadow roots (Playwright pierces them). */
function deepDescendants(scope: ParentNode, pierce: boolean): Element[] {
  const out: Element[] = [];
  const walk = (root: ParentNode) => {
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.tagName === PICKER_TAG) continue;
      out.push(el);
      if (pierce && el.shadowRoot && el.shadowRoot.mode === 'open') walk(el.shadowRoot);
    }
  };
  walk(scope);
  return out;
}

function cssIn(scope: ParentNode, sel: string, pierce: boolean): Element[] {
  const out = Array.from(scope.querySelectorAll(sel));
  if (pierce) {
    for (const el of deepDescendants(scope, false)) {
      const sr = el.shadowRoot;
      if (sr && sr.mode === 'open') out.push(...cssIn(sr, sel, true));
    }
  }
  return out;
}

function xpathIn(doc: Document, scope: Node, xp: string): Element[] {
  const res = doc.evaluate(xp, scope, null, 7, null);
  const out: Element[] = [];
  for (let i = 0; i < res.snapshotLength; i++) {
    const n = res.snapshotItem(i);
    if (n && n.nodeType === 1) out.push(n as Element);
  }
  return out;
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE']);

function runStep(doc: Document, scopes: ParentNode[], step: Step, prev: Element[]): Element[] {
  if (step.kind === 'nth') {
    const i = step.index < 0 ? prev.length + step.index : step.index;
    return prev[i] ? [prev[i]] : [];
  }
  const out = new Set<Element>();
  for (const scope of scopes) {
    let hits: Element[] = [];
    switch (step.kind) {
      case 'css': hits = cssIn(scope, step.value, step.pierce); break;
      case 'xpath': hits = xpathIn(doc, scope as Node, step.value); break;
      case 'seleniumId': hits = Array.from(scope.querySelectorAll('[id]')).filter((e) => e.id === step.value); break;
      case 'seleniumName': hits = Array.from(scope.querySelectorAll('[name]')).filter((e) => e.getAttribute('name') === step.value); break;
      case 'seleniumClass':
        if (/\s/.test(step.value.trim())) throw new Error('By.className takes one class. Use By.cssSelector for several.');
        hits = Array.from(scope.querySelectorAll('[class]')).filter((e) => e.classList.contains(step.value)); break;
      case 'seleniumTag': hits = Array.from(scope.querySelectorAll(step.value)); break;
      case 'linkText': hits = Array.from(scope.querySelectorAll('a[href]')).filter((a) => normalizeText(a.textContent) === step.value.trim()); break;
      case 'partialLinkText': hits = Array.from(scope.querySelectorAll('a[href]')).filter((a) => normalizeText(a.textContent).includes(step.value)); break;
      case 'testId': hits = deepDescendants(scope, true).filter((e) => e.getAttribute('data-testid') === step.value); break;
      case 'role':
        hits = deepDescendants(scope, true).filter((e) =>
          getRole(e) === step.role && !isHidden(e) &&
          (step.name === undefined || textMatches(getAccessibleName(e), step.name, step.exact)));
        break;
      case 'label':
        hits = deepDescendants(scope, true).filter((e) => {
          if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) && !e.hasAttribute('aria-label') && !e.hasAttribute('aria-labelledby')) return false;
          const label = getLabelText(e) || getAccessibleName(e);
          return Boolean(label) && textMatches(label, step.value, step.exact);
        });
        break;
      case 'placeholder': case 'altText': case 'title': {
        const a = step.kind === 'altText' ? 'alt' : step.kind;
        hits = deepDescendants(scope, true).filter((e) => e.hasAttribute(a) && textMatches(normalizeText(e.getAttribute(a)), step.value, step.exact));
        break;
      }
      case 'text': {
        const m = (e: Element) => !SKIP.has(e.tagName) && textMatches(normalizeText(e.textContent), step.value, step.exact);
        hits = deepDescendants(scope, true).filter((e) => m(e) && !Array.from(e.children).some(m));
        break;
      }
    }
    hits.forEach((h) => out.add(h));
  }
  return Array.from(out);
}

const KIND_LABEL: Record<Step['kind'], string> = {
  css: 'CSS selector', xpath: 'XPath', seleniumId: 'By.id', seleniumName: 'By.name', seleniumClass: 'By.className',
  seleniumTag: 'By.tagName', linkText: 'By.linkText', partialLinkText: 'By.partialLinkText', role: 'getByRole',
  text: 'getByText', label: 'getByLabel', placeholder: 'getByPlaceholder', altText: 'getByAltText', title: 'getByTitle',
  testId: 'getByTestId', nth: 'nth',
};

/** Parse and run a typed locator against the document. */
export function testLocator(doc: Document, input: string): TestResult {
  let parsed: { steps: Step[]; framework: string };
  try {
    parsed = parseLocator(input);
  } catch (e) {
    return { ok: false, understood: '', matches: [], error: (e as Error).message };
  }
  const understood = `${parsed.framework} ${parsed.steps.map((s) => KIND_LABEL[s.kind]).join(' > ')}`.trim();
  try {
    let matches: Element[] = [];
    let scopes: ParentNode[] = [doc];
    for (const step of parsed.steps) {
      matches = runStep(doc, scopes, step, matches);
      scopes = matches;
    }
    return { ok: true, understood, matches };
  } catch (e) {
    return { ok: false, understood, matches: [], error: `This locator is not valid: ${(e as Error).message}` };
  }
}

