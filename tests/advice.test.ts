import { describe, expect, it } from 'vitest';
import { lintLocator, whyBest } from '../src/engine/advice';

describe('tips', () => {
  it('explains the best locator', () => {
    expect(whyBest({ framework: 'playwright', strategy: 'testId', label: '', value: 'x', count: 1, score: 100 })).toMatch(/test id/);
    expect(whyBest({ framework: 'selenium', strategy: 'xpath', label: '', value: '/html/body/div[2]', count: 1, score: 8 })).toMatch(/Absolute/);
  });

  it('warns about fragile locators', () => {
    expect(lintLocator('By.xpath("/html/body/div[2]/form/input[3]")').join(' ')).toMatch(/Absolute.*position/s);
    expect(lintLocator(`//button[text()='Login']`)[0]).toMatch(/normalize-space/);
    expect(lintLocator(`By.id("user_83721")`)[0]).toMatch(/generated/);
    expect(lintLocator(`page.locator('div.a.b.c.d')`)[0]).toMatch(/chain of classes/);
    expect(lintLocator(`page.getByRole('button', { name: 'Save' })`)).toEqual([]);
    expect(lintLocator(`page.locator('li').first()`)[0]).toMatch(/position/);
  });
});
