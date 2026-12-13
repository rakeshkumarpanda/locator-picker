import { describe, expect, it } from 'vitest';
import { buildPageModel, formatPageObject } from '../src/engine/pageobject';

document.body.innerHTML = `
  <form id="login">
    <label for="user">Username</label><input id="user" name="username">
    <label for="pw">Password</label><input id="pw" type="password">
    <label><input type="checkbox" name="remember"> Remember me</label>
    <select name="country"><option>India</option></select>
    <button type="submit">Sign in</button>
    <a href="/forgot">Forgot password?</a>
  </form>`;

const model = buildPageModel(document.getElementById('login')!, 'Login');

describe('page object', () => {
  it('names fields from labels', () => {
    expect(model.className).toBe('LoginPage');
    expect(model.fields.map((f) => f.name)).toEqual([
      'usernameInput', 'passwordInput', 'rememberMeCheckbox', 'countrySelect', 'signInButton', 'forgotPasswordLink',
    ]);
  });

  it('formats every language for both tools', () => {
    const sj = formatPageObject(model, 'selenium', 'java');
    expect(sj).toContain('private final By usernameInput = By.id("user");');
    expect(sj).toContain('public void enterUsername(String value)');
    expect(sj).toContain('new Select(driver.findElement(countrySelect)).selectByVisibleText(visibleText);');
    const sp = formatPageObject(model, 'selenium', 'python');
    expect(sp).toContain('USERNAME_INPUT = (By.ID, "user")');
    expect(sp).toContain('def click_sign_in_button(self):');
    const sjs = formatPageObject(model, 'selenium', 'js');
    expect(sjs).toContain("this.usernameInput = By.id('user');");
    const pj = formatPageObject(model, 'playwright', 'java');
    expect(pj).toContain('this.usernameInput = page.getByRole(AriaRole.TEXTBOX, new Page.GetByRoleOptions().setName("Username"));');
    const pp = formatPageObject(model, 'playwright', 'python');
    expect(pp).toContain('self.remember_me_checkbox = page.get_by_role("checkbox", name="Remember me")');
    expect(pp).toContain('def check_remember_me(self):');
    const pt = formatPageObject(model, 'playwright', 'js');
    expect(pt).toContain("this.signInButton = page.getByRole('button', { name: 'Sign in' });");
    expect(pt).toContain('async clickForgotPasswordLink()');
  });
});
