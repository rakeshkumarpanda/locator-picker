# How to publish Locator Picker on the Chrome Web Store

Everything to upload is in the `store/` folder plus `locator-picker-1.0.0.zip` (built with `npm run build`, then zip the contents of `dist/` so `manifest.json` is at the top level of the zip).

## 1. Create the developer account (one time)
1. Open https://chrome.google.com/webstore/devconsole and sign in with the Google account that should own the extension.
2. Accept the developer agreement and pay the one-time registration fee.
3. Fill in the account page: publisher name (for example "Rakesh Kumar Panda"), contact email, and verify the email.
4. When asked whether you are a trader, choose "non-trader" while the extension is free with no ads.

## 2. Upload the package
1. Click "New item" and upload `locator-picker-1.0.0.zip`.

## 3. Store listing tab
- Description, category (Developer Tools) and language (English): copy from `docs/store-listing.md`.
- Store icon: `store/icon-128.png`.
- Screenshots (1280x800): `store/screenshot-1-selenium.png` to `store/screenshot-5-pom.png`.
- Small promo tile (440x280): `store/promo-small-440x280.png`.
- Homepage URL: the GitHub repository (once public) or leave empty.

## 4. Privacy practices tab
- Single purpose: copy from `docs/store-listing.md`.
- Permission justifications: copy activeTab, scripting, storage and host permission texts from `docs/store-listing.md`.
- Remote code: "No, I am not using remote code".
- Data usage: tick nothing (no data is collected), then tick the three certification boxes.
- Privacy policy URL: https://rakeshkumarpanda.github.io/locator-picker/privacy.html

## 5. Distribution tab
- Payments: free.
- Visibility: Public (or Unlisted first, to share a link with a few testers).
- Regions: all regions.

## 6. Submit
Click "Submit for review". Reviews usually take from a few days up to a few weeks. You get an email when it is approved, and it goes live automatically unless you chose to publish manually.

## Updating later
Raise `version` in `public/manifest.json` and `package.json`, run `npm run build`, zip `dist/` again, then in the dashboard open the item, go to Package, upload the new zip and submit.
