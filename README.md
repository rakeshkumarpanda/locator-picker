# Locator Picker

A Chrome extension for QA engineers. Hover any element on a web page and get ready-to-paste Selenium and Playwright locators in Java, Python or JS/TS.

## Features

- Hover to inspect. The element gets an outline and the panel lists every locator for it. Click to pin, Esc unpins, Esc again closes.
- Selenium: By.id, By.name, By.className, By.tagName, By.linkText, By.partialLinkText, CSS selectors (id, attribute like `button[value='yes']`, class, path) and XPath (attribute, text, contains text, label, sibling, ancestor + text, starts-with, relative, absolute).
- Playwright: getByRole, getByText, getByLabel, getByPlaceholder, getByAltText, getByTitle, getByTestId, plus CSS and XPath. Hidden elements and exact matching follow Playwright's rules.
- Every locator shows how many elements it matches. Unique and stable locators come first, and the top one is marked best.
- Dropdowns, radio groups and Yes/No buttons: one dynamic locator for all options (Select class, selectOption, CSS by attribute, XPath by text, getByRole), with the option as a variable.
- Iframes: Selenium code switches into the frame, Playwright code uses frameLocator.
- Shadow DOM: Selenium code goes through getShadowRoot(), Playwright code chains locators.
- Test locator tab: type any Selenium or Playwright locator (Java, Python or JS/TS) or plain CSS/XPath. It says if it is unique, outlines all matches, and suggests working locators when nothing matches.
- Page Object tab: pin a form and get a Page Object class with fields and action methods.
- Tips: the best locator says why it is the safest pick, and the Test tab warns about fragile locators (absolute XPath, indexes, generated ids, text()) and offers unique locators when yours matches several elements.
- Generated ids and CSS-in-JS class names are skipped or ranked low because they change between builds.
- Language (Java, Python, JS/TS) and tool are remembered. Settings page for defaults and cross-site iframes.
- Needs no host permissions by default. It only runs on the tab where you click the icon.

## Install

### Option 1: download the whole repository (easiest)
1. On this page click the green **Code** button, then **Download ZIP**, and unzip it.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the **`extension`** folder inside the unzipped `locator-picker-main` folder.
   Do not choose `locator-picker-main` itself. That is the source code and Chrome will say "Manifest file is missing".
4. Pin Locator Picker from the puzzle icon in the toolbar.

### Option 2: download only the extension
1. Download [locator-picker-1.0.0.zip](https://github.com/rakeshkumarpanda/locator-picker/raw/main/download/locator-picker-1.0.0.zip) and unzip it into a folder you will keep.
2. In `chrome://extensions` click **Load unpacked** and choose the unzipped folder (it has `manifest.json` directly inside).

### From source
1. `npm install`
2. `npm run build`
3. Load the `dist` folder with **Load unpacked** as above.

To refresh the `extension` folder and the zip in `download` after a change, run `npm run release`.

## Use it

1. Open the page you are testing and click the toolbar icon, or press Alt+Shift+L.
2. Pick your language (Java, Python or JS/TS) at the top of the panel.
3. Hover an element to see its locators. Click to pin it, then press **Copy** on the one you want. The row marked **best** is unique and the most stable.
4. **Test** tab: paste your own locator to see whether it is unique.
5. **POM** tab: pin a form to get a Page Object class.
6. Press Esc to unpin, and Esc again to close.

## Develop

- `npm run watch` rebuilds on every change. Click the reload icon on `chrome://extensions` after a rebuild.
- `npm test` runs the locator engine tests (Vitest with jsdom).
- `npm run typecheck` runs TypeScript.

## Layout

- `src/background.ts` injects the picker when you click the icon or press the shortcut.
- `src/content/` holds the hover overlay and the panel (rendered in a shadow root so page styles cannot leak in).
- `src/engine/` builds the locators (`generate.ts`), works out ARIA roles and names (`aria.ts`), turns them into code (`format.ts`), finds option groups (`options.ts`), tests typed locators (`tester.ts`), suggests fixes (`fixer.ts`) and builds Page Objects (`pageobject.ts`).
- `src/options/` is the settings page. `src/engine/advice.ts` holds the tips.
- `public/` holds the manifest and icons.

## Privacy

See [PRIVACY.md](PRIVACY.md). The store listing draft is in [docs/store-listing.md](docs/store-listing.md).
