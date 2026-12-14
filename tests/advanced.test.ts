import { beforeEach, describe, expect, it } from 'vitest';
import { formatLocator } from '../src/engine/format';
import { generateLocators } from '../src/engine/generate';
import type { Locator } from '../src/engine/types';

const find = (list: Locator[], label: string) => list.find((l) => l.label === label);

describe('more XPath styles', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <form id="f">
        <label for="email_93812">Email</label><input id="email_93812" type="email">
        <label>Remember me <input type="checkbox"></label>
      </form>
      <table id="users"><tr><td>John</td><td>Admin</td></tr><tr><td>Jane</td><td>Viewer</td></tr></table>
      <div id="menu"><button>Save</button></div><div><button>Save</button></div>`;
  });

  it('uses the label and a stable id prefix', () => {
    const { selenium } = generateLocators(document.querySelector('input[type=email]')!);
    expect(find(selenium, 'XPath (label)')).toMatchObject({ value: "//label[normalize-space()='Email']/following::input[1]", count: 1 });
    expect(find(selenium, 'XPath (starts-with)')).toMatchObject({ value: "//input[starts-with(@id,'email_')]", count: 1 });
    // The id looks generated, so By.id ranks below steadier locators.
    expect(find(selenium, 'By.id')!.score).toBeLessThan(50);
  });

  it('uses a wrapping label', () => {
    const { selenium } = generateLocators(document.querySelector('input[type=checkbox]')!);
    expect(find(selenium, 'XPath (label)')).toMatchObject({ value: "//label[normalize-space()='Remember me']//input", count: 1 });
  });

  it('finds a cell from its neighbour and a button inside a known container', () => {
    const viewer = document.querySelectorAll('td')[3];
    expect(find(generateLocators(viewer).selenium, 'XPath (sibling)')).toMatchObject({
      value: "//td[normalize-space()='Jane']/following-sibling::td[1]", count: 1,
    });
    const save = document.querySelector('#menu button')!;
    expect(find(generateLocators(save).selenium, 'XPath (ancestor + text)')).toMatchObject({
      value: "//div[@id='menu']//button[normalize-space()='Save']", count: 1,
    });
  });

  it('ranks unique and stable locators first', () => {
    const { selenium } = generateLocators(document.querySelector('#menu button')!);
    expect(selenium[0].count).toBe(1);
    const uniques = selenium.filter((l) => l.count === 1).map((l) => l.score);
    expect([...uniques].sort((a, b) => b - a)).toEqual(uniques);
  });
});

describe('playwright visibility', () => {
  it('ignores hidden elements for getByRole', () => {
    document.body.innerHTML = `<button>Go</button><button style="display:none">Go</button><div aria-hidden="true"><button>Go</button></div>`;
    const { playwright } = generateLocators(document.querySelector('button')!);
    expect(find(playwright, 'getByRole')).toMatchObject({ name: 'Go', count: 1 });
  });
});

describe('shadow DOM', () => {
  beforeEach(() => {
    document.body.innerHTML = `<my-app id="app"></my-app><my-app></my-app>`;
    const hosts = document.querySelectorAll('my-app');
    hosts.forEach((h) => {
      const sr = h.attachShadow({ mode: 'open' });
      sr.innerHTML = `<div class="card"><button class="buy" data-testid="buy">Buy now</button></div>`;
    });
  });

  it('chains through the shadow host and drops XPath', () => {
    const btn = document.getElementById('app')!.shadowRoot!.querySelector('button')!;
    const set = generateLocators(btn);
    expect(set.notes.length).toBe(1);
    expect(set.selenium.some((l) => l.strategy === 'xpath')).toBe(false);
    const css = find(set.selenium, 'By.cssSelector')!;
    expect(css).toMatchObject({ value: "[data-testid='buy']", hosts: ['#app'], count: 1 });
    expect(formatLocator(css, 'java')).toBe(`driver.findElement(By.cssSelector("#app")).getShadowRoot().findElement(By.cssSelector("[data-testid='buy']"))`);
    expect(formatLocator(css, 'python')).toBe(`driver.find_element(By.CSS_SELECTOR, "#app").shadow_root.find_element(By.CSS_SELECTOR, "[data-testid='buy']")`);
    expect(formatLocator(css, 'js')).toBe(`await (await (await driver.findElement(By.css('#app'))).getShadowRoot()).findElement(By.css('[data-testid=\\'buy\\']'))`);

    const pwCss = find(set.playwright, 'locator (CSS)')!;
    expect(formatLocator(pwCss, 'js')).toBe(`page.locator('#app').locator('[data-testid=\\'buy\\']')`);
    // getByTestId pierces open shadow roots, so both copies count.
    expect(find(set.playwright, 'getByTestId')!.count).toBe(2);
  });
});

describe('frames', () => {
  const sel: Locator = { framework: 'selenium', strategy: 'id', label: '', value: 'x', count: 1, score: 90 };
  const pw: Locator = { framework: 'playwright', strategy: 'role', label: '', value: 'button', name: 'Pay', count: 1, score: 90 };
  const frames = ['#outer', "iframe[name='pay']"];

  it('switches into frames for Selenium', () => {
    expect(formatLocator(sel, 'java', frames)).toBe([
      'driver.switchTo().frame(driver.findElement(By.cssSelector("#outer")));',
      `driver.switchTo().frame(driver.findElement(By.cssSelector("iframe[name='pay']")));`,
      'driver.findElement(By.id("x"))',
    ].join('\n'));
    expect(formatLocator(sel, 'python', frames.slice(0, 1))).toBe(
      'driver.switch_to.frame(driver.find_element(By.CSS_SELECTOR, "#outer"))\ndriver.find_element(By.ID, "x")');
  });

  it('chains frame locators for Playwright', () => {
    expect(formatLocator(pw, 'python', frames)).toBe(
      `page.frame_locator("#outer").frame_locator("iframe[name='pay']").get_by_role("button", name="Pay")`);
    expect(formatLocator(pw, 'js', ['#outer'])).toBe(`page.frameLocator('#outer').getByRole('button', { name: 'Pay' })`);
  });
});

describe('required markers and repeats', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <form><label for="firstName">First name *</label><input id="firstName" class="input" placeholder="Enter first name" data-testid="input-first-name">
      <label for="lastName">Last name *</label><input id="lastName" class="input"></form>
      <p>Welcome back to the store, Rakesh</p>`;
  });

  it('drops " *" from labels and names', () => {
    const set = generateLocators(document.getElementById('firstName')!);
    expect(find(set.playwright, 'getByLabel')).toMatchObject({ value: 'First name', exact: false, count: 1 });
    expect(find(set.playwright, 'getByRole')).toMatchObject({ name: 'First name', count: 1 });
    expect(find(set.selenium, 'XPath (label)')).toMatchObject({
      value: "//label[starts-with(normalize-space(),'First name')]/following::input[1]", count: 1,
    });
  });

  it('does not repeat the same locator in another form', () => {
    const { selenium } = generateLocators(document.getElementById('firstName')!);
    expect(selenium.some((l) => l.value === '#firstName')).toBe(false);
    expect(find(selenium, 'XPath (sibling)')).toBeUndefined();
    expect(find(selenium, 'XPath (relative)')).toBeUndefined();
    const p = generateLocators(document.querySelector('p')!).selenium;
    expect(find(p, 'XPath (contains text)')!.value).toBe("//p[contains(normalize-space(),'Welcome back to')]");
  });
});
