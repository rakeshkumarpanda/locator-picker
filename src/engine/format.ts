import type { Lang, Locator } from './types';

/** Double-quoted string literal (Java and Python). */
export function dq(value: string): string {
  return JSON.stringify(value);
}

/** Single-quoted string literal (JS/TS). */
export function sq(value: string): string {
  return "'" + value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029') + "'";
}

export function str(value: string, lang: Lang): string {
  return lang === 'js' ? sq(value) : dq(value);
}

const SELENIUM_JAVA: Record<string, string> = {
  id: 'id', name: 'name', className: 'className', tagName: 'tagName',
  linkText: 'linkText', partialLinkText: 'partialLinkText', css: 'cssSelector', xpath: 'xpath',
};
const SELENIUM_PY: Record<string, string> = {
  id: 'ID', name: 'NAME', className: 'CLASS_NAME', tagName: 'TAG_NAME',
  linkText: 'LINK_TEXT', partialLinkText: 'PARTIAL_LINK_TEXT', css: 'CSS_SELECTOR', xpath: 'XPATH',
};
// selenium-webdriver for JS has no By.tagName, so a tag goes through By.css.
const SELENIUM_JS: Record<string, string> = {
  id: 'id', name: 'name', className: 'className', tagName: 'css',
  linkText: 'linkText', partialLinkText: 'partialLinkText', css: 'css', xpath: 'xpath',
};

/** The By part only: By.id("x") in Java/JS, By.ID, "x" in Python (no brackets). */
export function seleniumBy(strategy: string, value: string, lang: Lang): string {
  if (lang === 'python') return `By.${SELENIUM_PY[strategy]}, ${dq(value)}`;
  if (lang === 'java') return `By.${SELENIUM_JAVA[strategy]}(${dq(value)})`;
  return `By.${SELENIUM_JS[strategy]}(${sq(value)})`;
}

/** Selenium: find an element from a search context (driver or a shadow root expression). */
function seleniumFind(context: string, strategy: string, value: string, lang: Lang): string {
  const by = seleniumBy(strategy, value, lang);
  if (lang === 'python') return `${context}.find_element(${by})`;
  return `${context}.findElement(${by})`;
}

/** Search context after walking through shadow hosts. */
function seleniumContext(hosts: string[] | undefined, lang: Lang): string {
  let ctx = 'driver';
  for (const host of hosts ?? []) {
    if (lang === 'java') ctx = `${seleniumFind(ctx, 'css', host, lang)}.getShadowRoot()`;
    else if (lang === 'python') ctx = `${seleniumFind(ctx, 'css', host, lang)}.shadow_root`;
    else ctx = `(await (await ${seleniumFind(ctx, 'css', host, lang)}).getShadowRoot())`;
  }
  return ctx;
}

function frameSwitchSelenium(frames: string[], lang: Lang): string[] {
  return frames.map((f) => {
    if (lang === 'java') return `driver.switchTo().frame(${seleniumFind('driver', 'css', f, lang)});`;
    if (lang === 'python') return `driver.switch_to.frame(${seleniumFind('driver', 'css', f, lang)})`;
    return `await driver.switchTo().frame(await ${seleniumFind('driver', 'css', f, lang)});`;
  });
}

function formatSelenium(loc: Locator, lang: Lang, frames: string[]): string {
  const find = seleniumFind(seleniumContext(loc.hosts, lang), loc.strategy, loc.value, lang);
  const line = lang === 'js' ? `await ${find}` : find;
  return [...frameSwitchSelenium(frames, lang), line].join('\n');
}

const PW_METHOD: Record<string, [camel: string, snake: string, optionsClass: string]> = {
  text: ['getByText', 'get_by_text', 'GetByTextOptions'],
  label: ['getByLabel', 'get_by_label', 'GetByLabelOptions'],
  placeholder: ['getByPlaceholder', 'get_by_placeholder', 'GetByPlaceholderOptions'],
  altText: ['getByAltText', 'get_by_alt_text', 'GetByAltTextOptions'],
  title: ['getByTitle', 'get_by_title', 'GetByTitleOptions'],
};

/** Playwright call without the receiver, e.g. getByRole('button', { name: 'Save' }). */
function playwrightCall(loc: Locator, lang: Lang, owner = 'Page'): string {
  const s = loc.strategy;
  const locator = (v: string) => `locator(${str(v, lang)})`;
  if (s === 'css' || s === 'xpath') {
    // Chain through shadow hosts so the selector cannot match a twin elsewhere on the page.
    return [...(loc.hosts ?? []), loc.value].map(locator).join('.');
  }
  if (s === 'testId') return `${lang === 'python' ? 'get_by_test_id' : 'getByTestId'}(${str(loc.value, lang)})`;
  if (s === 'role') {
    const role = loc.value;
    if (lang === 'java') {
      const enumName = `AriaRole.${role.toUpperCase()}`;
      if (!loc.name) return `getByRole(${enumName})`;
      return `getByRole(${enumName}, new ${owner}.GetByRoleOptions().setName(${dq(loc.name)})${loc.exact ? '.setExact(true)' : ''})`;
    }
    if (lang === 'python') {
      if (!loc.name) return `get_by_role(${dq(role)})`;
      return `get_by_role(${dq(role)}, name=${dq(loc.name)}${loc.exact ? ', exact=True' : ''})`;
    }
    if (!loc.name) return `getByRole(${sq(role)})`;
    return `getByRole(${sq(role)}, { name: ${sq(loc.name)}${loc.exact ? ', exact: true' : ''} })`;
  }
  const [camel, snake, optionsClass] = PW_METHOD[s];
  if (lang === 'java') return `${camel}(${dq(loc.value)}${loc.exact ? `, new ${owner}.${optionsClass}().setExact(true)` : ''})`;
  if (lang === 'python') return `${snake}(${dq(loc.value)}${loc.exact ? ', exact=True' : ''})`;
  return `${camel}(${sq(loc.value)}${loc.exact ? ', { exact: true }' : ''})`;
}

/** Receiver for Playwright calls: page, or a chain of frame locators. */
export function playwrightReceiver(frames: string[], lang: Lang): string {
  const method = lang === 'python' ? 'frame_locator' : 'frameLocator';
  return ['page', ...frames.map((f) => `${method}(${str(f, lang)})`)].join('.');
}

function formatPlaywright(loc: Locator, lang: Lang, frames: string[]): string {
  return `${playwrightReceiver(frames, lang)}.${playwrightCall(loc, lang, frames.length ? 'FrameLocator' : 'Page')}`;
}

/**
 * Ready-to-paste code for a locator in the chosen language.
 * frames holds CSS selectors of the iframes to enter, outermost first.
 */
export function formatLocator(loc: Locator, lang: Lang, frames: string[] = []): string {
  return loc.framework === 'selenium' ? formatSelenium(loc, lang, frames) : formatPlaywright(loc, lang, frames);
}

/** Locator expression without the frame prefix, for Page Objects. */
export function playwrightExpr(loc: Locator, lang: Lang, receiver = 'page'): string {
  return `${receiver}.${playwrightCall(loc, lang)}`;
}
