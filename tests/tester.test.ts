import { beforeEach, describe, expect, it } from 'vitest';
import { testLocator } from '../src/engine/tester';

beforeEach(() => {
  document.body.innerHTML = `
    <form id="login">
      <label for="user">Username</label><input id="user" name="username" placeholder="Enter username">
      <button type="submit" class="btn primary" data-testid="login-btn">Sign in</button>
      <button type="button" class="btn">Sign in with Google</button>
    </form>
    <a href="/docs">Read the docs</a>
    <ul><li>One</li><li>Two</li></ul>`;
});

const count = (src: string) => {
  const r = testLocator(document, src);
  if (!r.ok) throw new Error(r.error);
  return r.matches.length;
};

describe('locator tester', () => {
  it('reads Selenium in Java, Python and JS', () => {
    expect(count('driver.findElement(By.id("user"))')).toBe(1);
    expect(count('By.cssSelector("button.btn")')).toBe(2);
    expect(count('driver.find_element(By.XPATH, "//button[text()=\'Sign in\']")')).toBe(1);
    expect(count('(By.NAME, "username")')).toBe(1);
    expect(count("await driver.findElement(By.css('#login button'))")).toBe(2);
    expect(count('By.linkText("Read the docs")')).toBe(1);
    expect(count('By.partialLinkText("Read")')).toBe(1);
    expect(count('By.className("btn")')).toBe(2);
  });

  it('reads Playwright in Java, Python and JS', () => {
    expect(count("page.getByRole('button', { name: 'Sign in' })")).toBe(2);
    expect(count("page.getByRole('button', { name: 'Sign in', exact: true })")).toBe(1);
    expect(count('page.get_by_role("button", name="Sign in", exact=True)')).toBe(1);
    expect(count('page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Sign in").setExact(true))')).toBe(1);
    expect(count('page.getByLabel("Username")')).toBe(1);
    expect(count('page.get_by_placeholder("Enter")')).toBe(1);
    expect(count("page.getByTestId('login-btn')")).toBe(1);
    expect(count("page.getByText('Sign in')")).toBe(2);
    expect(count("page.getByText(/^sign in$/i)")).toBe(1);
    expect(count("page.locator('#login').locator('button')")).toBe(2);
    expect(count("page.locator('button').first()")).toBe(1);
    expect(count("page.locator('li').nth(1)")).toBe(1);
    expect(count("page.locator('text=Sign in with Google')")).toBe(1);
    expect(count("page.locator('//li')")).toBe(2);
  });

  it('accepts bare CSS and XPath', () => {
    expect(count('#user')).toBe(1);
    expect(count("//button[contains(.,'Sign')]")).toBe(2);
    expect(count('//nothing')).toBe(0);
  });

  it('explains errors', () => {
    const bad = testLocator(document, '//button[');
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/not valid/);
    expect(testLocator(document, 'By.className("btn primary")').error).toMatch(/one class/);
    expect(testLocator(document, "page.frameLocator('#f').getByText('x')").error).toMatch(/Frame/);
  });
});

import { suggestSimilar } from '../src/engine/fixer';

describe('broken locator fixer', () => {
  it('finds the element a stale locator meant', () => {
    // The id changed from "login-button" to data-testid "login-btn" and text "Sign in".
    const s = suggestSimilar(document, `driver.findElement(By.xpath("//button[@id='login-button' and text()='Sign in']"))`);
    expect(s[0].element.getAttribute('data-testid')).toBe('login-btn');
    const u = suggestSimilar(document, '#username-field');
    expect(u[0].element.id).toBe('user');
  });
});

import { describe as describeEl } from '../src/content/messages';

describe('element description', () => {
  it('reads like words, not like a CSS selector', () => {
    document.body.innerHTML = `<label for="f">First name *</label><input id="f" class="input"><button class="btn">Sign in</button><select aria-label="Country"></select>`;
    expect(describeEl(document.getElementById('f')!)).toBe('text field "First name"');
    expect(describeEl(document.querySelector('button')!)).toBe('button "Sign in"');
    expect(describeEl(document.querySelector('select')!)).toBe('dropdown "Country"');
  });
});

describe('element description of big blocks', () => {
  it('does not dump page text or CSS', () => {
    document.head.innerHTML = '<style>body{margin:0}</style>';
    document.body.innerHTML = `<div id="wrap"><p>${'Long text '.repeat(20)}</p></div>`;
    expect(describeEl(document.documentElement)).toBe('whole page');
    expect(describeEl(document.getElementById('wrap')!)).toBe('block');
  });
});
