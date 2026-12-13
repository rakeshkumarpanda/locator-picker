# Locator Picker

A Chrome extension for QA engineers. Hover any element on a web page and get ready-to-paste Selenium and Playwright locators in Java, Python or JS/TS.

## Features

- Hover to inspect. The element gets an outline and the panel lists every locator for it.
- Click to pin the element, then copy as many locators as you need. Esc unpins, Esc again closes.
- Selenium: By.id, By.name, By.className, By.tagName, By.linkText, By.partialLinkText, By.cssSelector and several XPath styles (attribute, text, contains text, relative, absolute).
- Playwright: getByRole, getByText, getByLabel, getByPlaceholder, getByAltText, getByTitle, getByTestId, plus CSS and XPath locators.
- Each locator shows how many elements it matches on the page. Unique locators are listed first.
- Generated ids and CSS-in-JS class names (for example `css-1x2y3z`, `:r1:`) are skipped because they change between builds.
- Language choice (Java, Python, JS/TS) and the Selenium/Playwright tab are remembered.
- Needs no host permissions. It only runs on the tab where you click the icon.

## Use it

1. `npm install`
2. `npm run build`
3. Open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and choose the `dist` folder.
4. Open any page and click the toolbar icon or press Alt+Shift+L.

## Develop

- `npm run watch` rebuilds on every change. Click the reload icon on `chrome://extensions` after a rebuild.
- `npm test` runs the locator engine tests (Vitest with jsdom).
- `npm run typecheck` runs TypeScript.

## Layout

- `src/background.ts` injects the picker when you click the icon or press the shortcut.
- `src/content/` holds the hover overlay and the panel (rendered in a shadow root so page styles cannot leak in).
- `src/engine/` builds the locators (`generate.ts`), works out ARIA roles and names (`aria.ts`) and turns them into code (`format.ts`).
- `public/` holds the manifest and icons.

## Roadmap

1. Hover panel and core locators (done)
2. Full locator engine: more XPath axes, iframes, shadow DOM, stability ranking
3. Free on-device AI with Chrome's built-in model: best-pick explanation, broken locator fixer, Page Object generator
4. Tests on sample pages and Chrome Web Store release
