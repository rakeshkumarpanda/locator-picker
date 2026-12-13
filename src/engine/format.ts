import type { Lang, Locator } from './types';

/** Double-quoted string literal (Java and Python). */
function dq(value: string): string {
  return JSON.stringify(value);
}

/** Single-quoted string literal (JS/TS). */
function sq(value: string): string {
  return "'" + value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029') + "'";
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

function formatSelenium(loc: Locator, lang: Lang): string {
  switch (lang) {
    case 'java':
      return `driver.findElement(By.${SELENIUM_JAVA[loc.strategy]}(${dq(loc.value)}))`;
    case 'python':
      return `driver.find_element(By.${SELENIUM_PY[loc.strategy]}, ${dq(loc.value)})`;
    case 'js':
      return `await driver.findElement(By.${SELENIUM_JS[loc.strategy]}(${sq(loc.value)}))`;
  }
}

const PW_METHOD: Record<string, [java: string, python: string, optionsClass: string]> = {
  text: ['getByText', 'get_by_text', 'GetByTextOptions'],
  label: ['getByLabel', 'get_by_label', 'GetByLabelOptions'],
  placeholder: ['getByPlaceholder', 'get_by_placeholder', 'GetByPlaceholderOptions'],
  altText: ['getByAltText', 'get_by_alt_text', 'GetByAltTextOptions'],
  title: ['getByTitle', 'get_by_title', 'GetByTitleOptions'],
};

function formatPlaywright(loc: Locator, lang: Lang): string {
  const s = loc.strategy;
  if (s === 'css' || s === 'xpath') {
    return lang === 'js' ? `page.locator(${sq(loc.value)})` : `page.locator(${dq(loc.value)})`;
  }
  if (s === 'testId') {
    if (lang === 'python') return `page.get_by_test_id(${dq(loc.value)})`;
    return lang === 'java' ? `page.getByTestId(${dq(loc.value)})` : `page.getByTestId(${sq(loc.value)})`;
  }
  if (s === 'role') {
    const role = loc.value;
    if (lang === 'java') {
      const enumName = `AriaRole.${role.toUpperCase()}`;
      if (!loc.name) return `page.getByRole(${enumName})`;
      const opts = `new Page.GetByRoleOptions().setName(${dq(loc.name)})${loc.exact ? '.setExact(true)' : ''}`;
      return `page.getByRole(${enumName}, ${opts})`;
    }
    if (lang === 'python') {
      if (!loc.name) return `page.get_by_role(${dq(role)})`;
      return `page.get_by_role(${dq(role)}, name=${dq(loc.name)}${loc.exact ? ', exact=True' : ''})`;
    }
    if (!loc.name) return `page.getByRole(${sq(role)})`;
    return `page.getByRole(${sq(role)}, { name: ${sq(loc.name)}${loc.exact ? ', exact: true' : ''} })`;
  }
  const [javaName, pyName, optionsClass] = PW_METHOD[s];
  if (lang === 'java') {
    const opts = loc.exact ? `, new Page.${optionsClass}().setExact(true)` : '';
    return `page.${javaName}(${dq(loc.value)}${opts})`;
  }
  if (lang === 'python') return `page.${pyName}(${dq(loc.value)}${loc.exact ? ', exact=True' : ''})`;
  return `page.${javaName}(${sq(loc.value)}${loc.exact ? ', { exact: true }' : ''})`;
}

/** Ready-to-paste code for a locator in the chosen language. */
export function formatLocator(loc: Locator, lang: Lang): string {
  return loc.framework === 'selenium' ? formatSelenium(loc, lang) : formatPlaywright(loc, lang);
}
