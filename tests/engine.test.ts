import { beforeEach, describe, expect, it } from 'vitest';
import { formatLocator } from '../src/engine/format';
import { generateLocators } from '../src/engine/generate';
import { cssEscape, looksDynamic, xpathLiteral } from '../src/engine/dom';
import type { Locator } from '../src/engine/types';

const PAGE = `
  <header><nav><a href="/home">Home</a><a href="/docs">Read the full documentation here</a></nav></header>
  <main id="app">
    <form id="login" aria-label="Login form">
      <label for="user">Username</label>
      <input id="user" name="username" type="text" placeholder="Enter username">
      <label>Password <input name="password" type="password"></label>
      <button type="submit" class="btn btn-primary" data-testid="login-btn">Sign in</button>
      <button type="button" class="btn">Sign in with Google</button>
    </form>
    <ul class="items"><li>One</li><li>Two</li><li>Two</li></ul>
    <img src="logo.png" alt="Company logo" title="Logo">
    <div class="css-1x2y3z"><span>Plain text</span></div>
    <p>It's "quoted"</p>
  </main>`;

const find = (list: Locator[], label: string) => list.find((l) => l.label === label);

beforeEach(() => {
  document.body.innerHTML = PAGE;
});

describe('dom helpers', () => {
  it('builds XPath literals for any quote mix', () => {
    expect(xpathLiteral('abc')).toBe("'abc'");
    expect(xpathLiteral("it's")).toBe(`"it's"`);
    expect(xpathLiteral(`It's "quoted"`)).toBe(`concat('It', "'", 's "quoted"')`);
  });
  it('escapes CSS identifiers', () => {
    expect(cssEscape('a.b')).toBe('a\\.b');
    expect(cssEscape('1abc')).toBe('\\31 abc');
  });
  it('flags generated values', () => {
    expect(looksDynamic('css-1x2y3z')).toBe(true);
    expect(looksDynamic(':r1:')).toBe(true);
    expect(looksDynamic('item-123456')).toBe(true);
    expect(looksDynamic('login-btn')).toBe(false);
  });
});

describe('selenium locators', () => {
  it('covers id, name, css and xpath for an input', () => {
    const { selenium } = generateLocators(document.getElementById('user')!);
    expect(find(selenium, 'By.id')).toMatchObject({ value: 'user', count: 1 });
    expect(find(selenium, 'By.name')).toMatchObject({ value: 'username', count: 1 });
    // "#user" would repeat By.id, so CSS shows the next selector.
    expect(find(selenium, 'By.cssSelector')).toMatchObject({ value: "input[name='username']", count: 1 });
    expect(selenium.some((l) => l.value === '#user')).toBe(false);
    expect(find(selenium, 'XPath (attribute)')).toMatchObject({ value: "//input[@id='user']", count: 1 });
    expect(find(selenium, 'XPath (absolute)')!.value).toBe('/html/body/main/form/input');
    expect(selenium[0].count).toBe(1);
  });

  it('gives link text and partial link text for links', () => {
    const link = document.querySelector('a[href="/docs"]')!;
    const { selenium } = generateLocators(link);
    expect(find(selenium, 'By.linkText')).toMatchObject({ value: 'Read the full documentation here', count: 1 });
    expect(find(selenium, 'By.partialLinkText')).toMatchObject({ value: 'Read the full', count: 1 });
  });

  it('uses a positional path when nothing else is unique', () => {
    const li = document.querySelectorAll('li')[2];
    const { selenium } = generateLocators(li);
    const css = find(selenium, 'By.cssSelector')!;
    expect(css.count).toBe(1);
    expect(document.querySelector(css.value)).toBe(li);
    // The text XPath would find the other "Two" first, so it is left out.
    expect(find(selenium, 'XPath (text)')).toBeUndefined();
    expect(find(selenium, 'XPath (sibling)')).toMatchObject({ value: "//li[normalize-space()='Two']/following-sibling::li[1]", count: 1 });
    // The sibling XPath is already unique, so no positional relative XPath is added.
    expect(find(selenium, 'XPath (relative)')).toBeUndefined();
  });

  it('skips CSS-in-JS class names', () => {
    const div = document.querySelector('.css-1x2y3z')!;
    const { selenium } = generateLocators(div);
    expect(find(selenium, 'By.className')).toBeUndefined();
  });
});

describe('playwright locators', () => {
  it('prefers role, label, placeholder and test id', () => {
    const { playwright } = generateLocators(document.getElementById('user')!);
    expect(find(playwright, 'getByRole')).toMatchObject({ value: 'textbox', name: 'Username', count: 1 });
    expect(find(playwright, 'getByLabel')).toMatchObject({ value: 'Username', count: 1 });
    expect(find(playwright, 'getByPlaceholder')).toMatchObject({ value: 'Enter username', count: 1 });

    const btn = document.querySelector('[data-testid="login-btn"]')!;
    const pw = generateLocators(btn).playwright;
    expect(find(pw, 'getByTestId')).toMatchObject({ value: 'login-btn', count: 1 });
    // "Sign in" is a substring of "Sign in with Google", so exact matching is needed.
    expect(find(pw, 'getByRole')).toMatchObject({ value: 'button', name: 'Sign in', exact: true, count: 1 });
    expect(find(pw, 'getByText')).toMatchObject({ value: 'Sign in', exact: true, count: 1 });
  });

  it('finds wrapped labels and alt text', () => {
    const pass = document.querySelector('input[name="password"]')!;
    expect(find(generateLocators(pass).playwright, 'getByLabel')).toMatchObject({ value: 'Password', count: 1 });
    const img = document.querySelector('img')!;
    const pw = generateLocators(img).playwright;
    expect(find(pw, 'getByAltText')).toMatchObject({ value: 'Company logo', count: 1 });
    expect(find(pw, 'getByRole')).toMatchObject({ value: 'img', name: 'Company logo' });
  });
});

describe('formatting', () => {
  const sel = (strategy: Locator['strategy'], value: string): Locator => ({ framework: 'selenium', strategy, label: '', value, count: 1, score: 50 });
  const pw = (strategy: Locator['strategy'], value: string, extra: Partial<Locator> = {}): Locator =>
    ({ framework: 'playwright', strategy, label: '', value, count: 1, score: 50, ...extra });

  it('formats Selenium for each language', () => {
    expect(formatLocator(sel('id', 'user'), 'java')).toBe('driver.findElement(By.id("user"))');
    expect(formatLocator(sel('css', '#user'), 'python')).toBe('driver.find_element(By.CSS_SELECTOR, "#user")');
    expect(formatLocator(sel('xpath', "//a[@x='1']"), 'js')).toBe("await driver.findElement(By.xpath('//a[@x=\\'1\\']'))");
    expect(formatLocator(sel('tagName', 'input'), 'js')).toBe("await driver.findElement(By.css('input'))");
  });

  it('formats Playwright for each language', () => {
    const role = pw('role', 'button', { name: 'Sign in', exact: true });
    expect(formatLocator(role, 'java')).toBe('page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Sign in").setExact(true))');
    expect(formatLocator(role, 'python')).toBe('page.get_by_role("button", name="Sign in", exact=True)');
    expect(formatLocator(role, 'js')).toBe("page.getByRole('button', { name: 'Sign in', exact: true })");
    expect(formatLocator(pw('altText', 'Logo'), 'python')).toBe('page.get_by_alt_text("Logo")');
    expect(formatLocator(pw('text', 'Hi', { exact: true }), 'java')).toBe('page.getByText("Hi", new Page.GetByTextOptions().setExact(true))');
    expect(formatLocator(pw('testId', 'x'), 'python')).toBe('page.get_by_test_id("x")');
    expect(formatLocator(pw('css', '#a'), 'js')).toBe("page.locator('#a')");
  });
});

describe('css quoting', () => {
  it('uses single quotes so Java and Python strings stay clean', () => {
    const { selenium } = generateLocators(document.querySelector('[data-testid="login-btn"]')!);
    expect(find(selenium, 'By.cssSelector')!.value).toBe("[data-testid='login-btn']");
    expect(formatLocator(find(selenium, 'By.cssSelector')!, 'java')).toBe(`driver.findElement(By.cssSelector("[data-testid='login-btn']"))`);
  });
});
