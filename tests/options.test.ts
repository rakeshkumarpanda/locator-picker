import { describe, expect, it } from 'vitest';
import { detectOptionGroup, optionCode } from '../src/engine/options';
import { generateLocators } from '../src/engine/generate';

document.body.innerHTML = `
  <div id="consent">
    <p>Do you agree?</p>
    <div class="answers"><button value="yes">Yes</button><button value="no">No</button></div>
  </div>
  <select id="country"><option>India</option><option>Japan</option></select>
  <form id="f">
    <label><input type="radio" name="plan" value="basic"> Basic</label>
    <label><input type="radio" name="plan" value="pro"> Pro</label>
  </form>
  <input id="city" role="combobox" aria-label="City" aria-controls="city-list">
  <ul id="city-list" role="listbox"><li role="option">Delhi</li><li role="option">Mumbai</li><li role="option">Pune</li></ul>
  <div class="menu"><div class="item">Profile</div><div class="item">Settings</div><div class="item">Logout</div></div>`;

const $ = (s: string) => document.querySelector(s)!;

describe('attribute CSS', () => {
  it("offers button[value='yes'] for a Yes button", () => {
    const { selenium } = generateLocators($('button[value=yes]'));
    expect(selenium.find((l) => l.strategy === 'css' && l.value === "button[value='yes']")).toMatchObject({ count: 1 });
    // Elements with several attributes get extra attribute selectors too.
    document.body.insertAdjacentHTML('beforeend', '<button id="ok" value="ok" data-action="confirm">OK</button>');
    const more = generateLocators(document.getElementById('ok')!).selenium.filter((l) => l.strategy === 'css').map((l) => l.label + ' ' + l.value);
    expect(more).toEqual(['By.cssSelector #ok', "By.cssSelector (value) button[value='ok']", "By.cssSelector (data-action) button[data-action='confirm']"]);
    document.getElementById('ok')!.remove();
  });
});

describe('option groups', () => {
  it('Yes/No buttons get one CSS and one XPath for both', () => {
    const g = detectOptionGroup($('button[value=no]'))!;
    expect(g.kind).toBe('buttons');
    expect(g.options).toEqual(['Yes', 'No']);
    expect(g.values).toEqual(['yes', 'no']);
    const code = optionCode(g, 'selenium', 'java', 'No');
    expect(code.map((c) => c.code)).toEqual([
      `String option = "no";\ndriver.findElement(By.cssSelector(String.format("div.answers > button[value='%s']", option))).click();`,
      `String option = "No";\ndriver.findElement(By.xpath(String.format("//div[contains(@class,'answers')]/button[normalize-space()='%s']", option))).click();`,
    ]);
    const py = optionCode(g, 'selenium', 'python', 'Yes')[1].code;
    expect(py).toBe(`option = "Yes"\ndriver.find_element(By.XPATH, f"//div[contains(@class,'answers')]/button[normalize-space()='{option}']").click()`);
    const pw = optionCode(g, 'playwright', 'js', 'Yes')[0].code;
    expect(pw).toBe(`const option = 'Yes';\nawait page.locator('div.answers').getByRole('button', { name: option, exact: true }).click();`);
  });

  it('native select uses the Select class and selectOption', () => {
    const g = detectOptionGroup($('#country'))!;
    expect(g.kind).toBe('select');
    expect(g.options).toEqual(['India', 'Japan']);
    const java = optionCode(g, 'selenium', 'java', 'Japan');
    expect(java[0].code).toContain('new Select(driver.findElement(By.cssSelector("#country"))).selectByVisibleText(option);');
    expect(java[1].code).toContain(`//select[@id='country']/option[normalize-space()='%s']`);
    expect(optionCode(g, 'playwright', 'python', 'Japan')[0].code).toBe('option = "Japan"\npage.locator("#country").select_option(option)');
  });

  it('radio group maps labels to values', () => {
    const g = detectOptionGroup($('input[value=pro]'))!;
    expect(g.kind).toBe('radio');
    expect(g.options).toEqual(['Basic', 'Pro']);
    const css = optionCode(g, 'selenium', 'js', 'Pro')[0].code;
    expect(css).toBe("const option = 'pro';\nawait driver.findElement(By.css(`input[type='radio'][name='plan'][value='${option}']`)).click();");
  });

  it('input-based dropdown opens first, then picks the option', () => {
    const g = detectOptionGroup($('#city'))!;
    expect(g.kind).toBe('combobox');
    expect(g.options).toEqual(['Delhi', 'Mumbai', 'Pune']);
    const sel = optionCode(g, 'selenium', 'java', 'Pune')[0].code;
    expect(sel).toBe([
      'driver.findElement(By.cssSelector("#city")).click();',
      'String option = "Pune";',
      `driver.findElement(By.xpath(String.format("//ul[@id='city-list']//*[@role='option'][normalize-space()='%s']", option))).click();`,
    ].join('\n'));
    // Hovering an option of the open list finds the same group.
    const fromItem = detectOptionGroup($('#city-list li'))!;
    expect(fromItem.kind).toBe('combobox');
    expect(fromItem.trigger).toBe('#city');
    const pw = optionCode(fromItem, 'playwright', 'java', 'Delhi')[0].code;
    expect(pw).toContain('page.locator("#city").click();');
    expect(pw).toContain('page.locator("#city-list").getByRole(AriaRole.OPTION, new Locator.GetByRoleOptions().setName(option).setExact(true)).click();');
  });

  it('custom list items without roles use text', () => {
    const g = detectOptionGroup($('.menu .item'))!;
    expect(g.kind).toBe('list');
    expect(optionCode(g, 'playwright', 'python', 'Logout')[0].code).toBe(
      'option = "Logout"\npage.locator("div.menu").get_by_text(option, exact=True).click()');
  });

  it('does not treat a lone element as a group', () => {
    expect(detectOptionGroup($('#consent p'))).toBeNull();
  });
});

describe('any data attribute', () => {
  it('uses data-answer when that is what tells the buttons apart', () => {
    document.body.innerHTML = `<div class="answer-group"><button data-answer="yes">Yes</button><button data-answer="no">No</button></div>`;
    const g = detectOptionGroup(document.querySelector('button')!)!;
    expect(g.css).toBe("div.answer-group > button[data-answer='__OPTION__']");
    expect(optionCode(g, 'selenium', 'python', 'No')[0].code).toBe(
      `option = "no"\ndriver.find_element(By.CSS_SELECTOR, f"div.answer-group > button[data-answer='{option}']").click()`);
  });
});

describe('form fields are not options', () => {
  it('does not turn a row of text boxes into a list', () => {
    document.body.innerHTML = `<form>${['firstName', 'lastName', 'email', 'phone'].map((n) => `<input id="${n}" class="input" value="x${n}">`).join('')}</form>`;
    expect(detectOptionGroup(document.getElementById('firstName')!)).toBeNull();
  });
});
