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
  /** How many elements this locator matches (inside its shadow root, if any). */
  count: number;
  /** Stability score from 0 to 100. Higher means less likely to break. */
  score: number;
  /** CSS selectors of the shadow hosts to pass through, outermost first. */
  hosts?: string[];
}

export interface LocatorSet {
  selenium: Locator[];
  playwright: Locator[];
  /** True when the element sits inside a closed shadow root that test tools cannot reach. */
  closedShadow: boolean;
  /** Notes to show above the list, e.g. why XPath is missing. */
  notes: string[];
}

export const LANG_LABELS: Record<Lang, string> = {
  java: 'Java',
  python: 'Python',
  js: 'JS/TS',
};
