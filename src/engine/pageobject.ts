import { getAccessibleName, getLabelText } from './aria';
import { normalizeText } from './dom';
import { playwrightExpr, seleniumBy } from './format';
import { generateLocators, isHidden } from './generate';
import type { Framework, Lang, Locator } from './types';

/** Builds a Page Object class for every interactive element inside a container. */

export type FieldKind = 'input' | 'textarea' | 'checkbox' | 'radio' | 'select' | 'button' | 'link';

export interface Field {
  name: string; // camelCase, e.g. usernameInput
  kind: FieldKind;
  selenium: Locator;
  playwright: Locator;
}

export interface PageModel {
  className: string;
  fields: Field[];
}

const INTERACTIVE = [
  'input:not([type=hidden])', 'textarea', 'select', 'button', 'a[href]',
  '[role=button]', '[role=link]', '[role=checkbox]', '[role=tab]', '[role=menuitem]', '[role=switch]',
].join(',');
const MAX_FIELDS = 40;

function kindOf(el: Element): FieldKind {
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute('role');
  if (tag === 'input') {
    const t = (el.getAttribute('type') || 'text').toLowerCase();
    if (t === 'checkbox' || role === 'switch') return 'checkbox';
    if (t === 'radio') return 'radio';
    if (['submit', 'button', 'reset', 'image'].includes(t)) return 'button';
    return 'input';
  }
  if (tag === 'textarea') return 'textarea';
  if (tag === 'select') return 'select';
  if (role === 'checkbox' || role === 'switch') return 'checkbox';
  if (tag === 'a' || role === 'link') return 'link';
  return 'button';
}

const SUFFIX: Record<FieldKind, string> = {
  input: 'Input', textarea: 'Input', checkbox: 'Checkbox', radio: 'Radio', select: 'Select', button: 'Button', link: 'Link',
};

function words(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .slice(0, 4);
}

function camel(parts: string[]): string {
  const s = parts.map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join('');
  return /^[0-9]/.test(s) ? `field${s}` : s;
}

export function pascal(text: string): string {
  const s = words(text).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('');
  return s && !/^[0-9]/.test(s) ? s : 'My';
}

function baseName(el: Element): string {
  const candidates = [
    getLabelText(el), getAccessibleName(el), el.getAttribute('placeholder'), el.getAttribute('name'),
    el.id, el.getAttribute('data-testid'), normalizeText(el.textContent),
  ];
  for (const c of candidates) {
    const w = words(c ?? '');
    if (w.length) return camel(w);
  }
  return el.tagName.toLowerCase();
}

function best(list: Locator[]): Locator {
  return list.find((l) => l.count === 1) ?? list[0];
}

export function buildPageModel(container: Element, title: string): PageModel {
  const els = [container, ...Array.from(container.querySelectorAll(INTERACTIVE))]
    .filter((e, i) => (i > 0 || e.matches(INTERACTIVE)) && !isHidden(e))
    .slice(0, MAX_FIELDS);
  const used = new Map<string, number>();
  const fields: Field[] = [];
  for (const el of els) {
    const set = generateLocators(el);
    if (!set.selenium.length || !set.playwright.length) continue;
    const kind = kindOf(el);
    let name = baseName(el);
    const suffix = SUFFIX[kind];
    if (!name.toLowerCase().endsWith(suffix.toLowerCase())) name += suffix;
    const n = (used.get(name) ?? 0) + 1;
    used.set(name, n);
    if (n > 1) name += n;
    fields.push({ name, kind, selenium: best(set.selenium), playwright: best(set.playwright) });
  }
  return { className: `${pascal(title)}Page`, fields };
}

// ---------------------------------------------------------------- formatting

const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
const upperSnake = (s: string) => snake(s).toUpperCase();
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Action method name without the kind suffix, e.g. usernameInput -> Username. */
function actionBase(f: Field): string {
  const suffix = SUFFIX[f.kind];
  const base = f.name.replace(new RegExp(`${suffix}\\d*$`), '') || f.name;
  return cap(base);
}

function seleniumJava(m: PageModel): string {
  const needSelect = m.fields.some((f) => f.kind === 'select');
  const lines = [
    'import org.openqa.selenium.By;',
    'import org.openqa.selenium.WebDriver;',
    ...(needSelect ? ['import org.openqa.selenium.support.ui.Select;'] : []),
    '',
    `public class ${m.className} {`,
    '    private final WebDriver driver;',
    '',
    ...m.fields.map((f) => `    private final By ${f.name} = ${seleniumBy(f.selenium.strategy, f.selenium.value, 'java')};`),
    '',
    `    public ${m.className}(WebDriver driver) {`,
    '        this.driver = driver;',
    '    }',
  ];
  for (const f of m.fields) {
    const b = actionBase(f);
    lines.push('');
    if (f.kind === 'input' || f.kind === 'textarea') {
      lines.push(`    public void enter${b}(String value) {`, `        driver.findElement(${f.name}).clear();`, `        driver.findElement(${f.name}).sendKeys(value);`, '    }');
    } else if (f.kind === 'select') {
      lines.push(`    public void select${b}(String visibleText) {`, `        new Select(driver.findElement(${f.name})).selectByVisibleText(visibleText);`, '    }');
    } else {
      lines.push(`    public void click${b}${f.kind === 'link' ? 'Link' : f.kind === 'button' ? 'Button' : ''}() {`, `        driver.findElement(${f.name}).click();`, '    }');
    }
  }
  lines.push('}');
  return lines.join('\n');
}

function seleniumPython(m: PageModel): string {
  const needSelect = m.fields.some((f) => f.kind === 'select');
  const lines = [
    'from selenium.webdriver.common.by import By',
    ...(needSelect ? ['from selenium.webdriver.support.ui import Select'] : []),
    '',
    '',
    `class ${m.className}:`,
    ...m.fields.map((f) => `    ${upperSnake(f.name)} = (${seleniumBy(f.selenium.strategy, f.selenium.value, 'python')})`),
    '',
    '    def __init__(self, driver):',
    '        self.driver = driver',
  ];
  for (const f of m.fields) {
    const b = snake(actionBase(f));
    const loc = `self.${upperSnake(f.name)}`;
    lines.push('');
    if (f.kind === 'input' || f.kind === 'textarea') {
      lines.push(`    def enter_${b}(self, value):`, `        element = self.driver.find_element(*${loc})`, '        element.clear()', '        element.send_keys(value)');
    } else if (f.kind === 'select') {
      lines.push(`    def select_${b}(self, visible_text):`, `        Select(self.driver.find_element(*${loc})).select_by_visible_text(visible_text)`);
    } else {
      lines.push(`    def click_${b}${f.kind === 'link' ? '_link' : f.kind === 'button' ? '_button' : ''}(self):`, `        self.driver.find_element(*${loc}).click()`);
    }
  }
  return lines.join('\n');
}

function seleniumJs(m: PageModel): string {
  const lines = [
    "const { By } = require('selenium-webdriver');",
    '',
    `class ${m.className} {`,
    '  constructor(driver) {',
    '    this.driver = driver;',
    ...m.fields.map((f) => `    this.${f.name} = ${seleniumBy(f.selenium.strategy, f.selenium.value, 'js')};`),
    '  }',
  ];
  for (const f of m.fields) {
    const b = actionBase(f);
    lines.push('');
    if (f.kind === 'input' || f.kind === 'textarea') {
      lines.push(`  async enter${b}(value) {`, `    const el = await this.driver.findElement(this.${f.name});`, '    await el.clear();', '    await el.sendKeys(value);', '  }');
    } else if (f.kind === 'select') {
      lines.push(`  async select${b}(visibleText) {`, `    await this.driver.findElement(this.${f.name}).sendKeys(visibleText);`, '  }');
    } else {
      lines.push(`  async click${b}${f.kind === 'link' ? 'Link' : f.kind === 'button' ? 'Button' : ''}() {`, `    await this.driver.findElement(this.${f.name}).click();`, '  }');
    }
  }
  lines.push('}', '', `module.exports = { ${m.className} };`);
  return lines.join('\n');
}

function playwrightJava(m: PageModel): string {
  const lines = [
    'import com.microsoft.playwright.Locator;',
    'import com.microsoft.playwright.Page;',
    'import com.microsoft.playwright.options.AriaRole;',
    '',
    `public class ${m.className} {`,
    '    private final Page page;',
    ...m.fields.map((f) => `    private final Locator ${f.name};`),
    '',
    `    public ${m.className}(Page page) {`,
    '        this.page = page;',
    ...m.fields.map((f) => `        this.${f.name} = ${playwrightExpr(f.playwright, 'java')};`),
    '    }',
  ];
  for (const f of m.fields) {
    const b = actionBase(f);
    lines.push('');
    if (f.kind === 'input' || f.kind === 'textarea') lines.push(`    public void enter${b}(String value) {`, `        ${f.name}.fill(value);`, '    }');
    else if (f.kind === 'select') lines.push(`    public void select${b}(String option) {`, `        ${f.name}.selectOption(option);`, '    }');
    else if (f.kind === 'checkbox') lines.push(`    public void check${b}() {`, `        ${f.name}.check();`, '    }');
    else lines.push(`    public void click${b}${f.kind === 'link' ? 'Link' : f.kind === 'button' ? 'Button' : ''}() {`, `        ${f.name}.click();`, '    }');
  }
  lines.push('}');
  return lines.join('\n');
}

function playwrightPython(m: PageModel): string {
  const lines = [
    'from playwright.sync_api import Page',
    '',
    '',
    `class ${m.className}:`,
    '    def __init__(self, page: Page):',
    '        self.page = page',
    ...m.fields.map((f) => `        self.${snake(f.name)} = ${playwrightExpr(f.playwright, 'python')}`),
  ];
  for (const f of m.fields) {
    const b = snake(actionBase(f));
    const loc = `self.${snake(f.name)}`;
    lines.push('');
    if (f.kind === 'input' || f.kind === 'textarea') lines.push(`    def enter_${b}(self, value: str):`, `        ${loc}.fill(value)`);
    else if (f.kind === 'select') lines.push(`    def select_${b}(self, option: str):`, `        ${loc}.select_option(option)`);
    else if (f.kind === 'checkbox') lines.push(`    def check_${b}(self):`, `        ${loc}.check()`);
    else lines.push(`    def click_${b}${f.kind === 'link' ? '_link' : f.kind === 'button' ? '_button' : ''}(self):`, `        ${loc}.click()`);
  }
  return lines.join('\n');
}

function playwrightTs(m: PageModel): string {
  const lines = [
    "import { type Locator, type Page } from '@playwright/test';",
    '',
    `export class ${m.className} {`,
    '  readonly page: Page;',
    ...m.fields.map((f) => `  readonly ${f.name}: Locator;`),
    '',
    '  constructor(page: Page) {',
    '    this.page = page;',
    ...m.fields.map((f) => `    this.${f.name} = ${playwrightExpr(f.playwright, 'js')};`),
    '  }',
  ];
  for (const f of m.fields) {
    const b = actionBase(f);
    lines.push('');
    if (f.kind === 'input' || f.kind === 'textarea') lines.push(`  async enter${b}(value: string) {`, `    await this.${f.name}.fill(value);`, '  }');
    else if (f.kind === 'select') lines.push(`  async select${b}(option: string) {`, `    await this.${f.name}.selectOption(option);`, '  }');
    else if (f.kind === 'checkbox') lines.push(`  async check${b}() {`, `    await this.${f.name}.check();`, '  }');
    else lines.push(`  async click${b}${f.kind === 'link' ? 'Link' : f.kind === 'button' ? 'Button' : ''}() {`, `    await this.${f.name}.click();`, '  }');
  }
  lines.push('}');
  return lines.join('\n');
}

export function formatPageObject(m: PageModel, framework: Framework, lang: Lang): string {
  if (!m.fields.length) return '// No buttons, links or form fields found inside the pinned element.';
  if (framework === 'selenium') return lang === 'java' ? seleniumJava(m) : lang === 'python' ? seleniumPython(m) : seleniumJs(m);
  return lang === 'java' ? playwrightJava(m) : lang === 'python' ? playwrightPython(m) : playwrightTs(m);
}

