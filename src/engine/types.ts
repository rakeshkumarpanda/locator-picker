export type Lang = 'java' | 'python' | 'js';
export type Framework = 'selenium' | 'playwright';

export type SeleniumStrategy =
  | 'id' | 'name' | 'className' | 'tagName'
  | 'linkText' | 'partialLinkText' | 'css' | 'xpath';

export type PlaywrightStrategy =
  | 'role' | 'text' | 'label' | 'placeholder'
  | 'altText' | 'title' | 'testId' | 'css' | 'xpath';

export interface Locator {
  framework: Framework;
  strategy: SeleniumStrategy | PlaywrightStrategy;
  /** Short label shown in the panel, e.g. "XPath (text)". */
  label: string;
  /** Main value: selector, text, role name, attribute value... */
  value: string;
  /** Accessible name, for Playwright getByRole. */
  name?: string;
  /** Whether Playwright should match the text or name exactly. */
  exact?: boolean;
  /** How many elements on the page this locator matches. */
  count: number;
}

export const LANG_LABELS: Record<Lang, string> = {
  java: 'Java',
  python: 'Python',
  js: 'JS/TS',
};
