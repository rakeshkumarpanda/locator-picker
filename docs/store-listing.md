# Chrome Web Store listing (draft)

## Name
Locator Picker: Selenium and Playwright Locators

## Short description (max 132 characters)
Hover any element to get unique Selenium and Playwright locators in Java, Python or JS/TS. Test your own locators. Free.

## Category
Developer Tools

## Detailed description
Locator Picker gives QA engineers ready-to-paste locators for any element on a web page.

Hover an element and a panel lists every locator for it, for Selenium and Playwright, in Java, Python or JavaScript/TypeScript. Each locator shows how many elements it matches, and the most stable unique one is marked best. Click to pin an element and copy as many locators as you need.

What you get:
- Selenium: By.id, By.name, By.className, By.tagName, By.linkText, By.partialLinkText, CSS selectors (id, attribute such as button[value='yes'], class) and XPath (attribute, text, contains, label, sibling, ancestor, starts-with, relative, absolute).
- Playwright: getByRole, getByText, getByLabel, getByPlaceholder, getByAltText, getByTitle, getByTestId, CSS and XPath.
- Dropdowns, radio groups and Yes/No buttons: one dynamic locator that works for every option, with the code to pick any option.
- Iframes: the code switches into the frame for you (switchTo().frame or frameLocator).
- Shadow DOM: the code goes through the shadow host (getShadowRoot or chained locators).
- Test locator: paste your own locator in Selenium or Playwright syntax and see at once if it is unique. Matches are outlined on the page. If nothing matches, it suggests working locators for similar elements.
- Page Object: pin a form and get a full Page Object class with every field, button and link.
- AI assist (optional): explains which locator is safest and reviews your own locator, using the AI built into Chrome. It runs on your computer, needs no account or API key, and sends nothing anywhere.

Private by design: no server, no tracking, no data collection. The picker only runs on the tab where you click it.

Shortcut: Alt+Shift+L.

## Permission justifications (for the review form)
- activeTab: run the picker on the current tab only after the user clicks the icon or presses the shortcut.
- scripting: inject the picker into the current tab when the user turns it on.
- storage: save the user's preferred language and tool.
- Optional host permission (all sites): requested only from the settings page when the user wants to pick elements inside iframes from other sites.

## Single purpose statement
Help testers find and verify locators for web page elements for Selenium and Playwright test automation.

## Data usage disclosure
Does not collect or transmit any user data.

## Screenshots to capture (1280x800)
1. Hovering a login form, Selenium tab in Java, best badge visible.
2. Playwright tab in Python with getByRole and getByLabel.
3. Dropdown with the "one locator for all options" box.
4. Test locator tab with a non-unique locator outlined on the page.
5. Page Object tab with a generated class.

## Privacy policy URL
Host PRIVACY.md (for example with GitHub Pages) and paste the link here.
