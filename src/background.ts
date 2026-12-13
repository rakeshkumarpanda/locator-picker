// The toolbar button and Alt+Shift+L both fire action.onClicked.
// Each click injects the content script, which toggles the picker on or off.
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  } catch (err) {
    // Chrome blocks scripts on chrome:// pages and the Web Store.
    console.warn('Locator Picker cannot run on this page:', err);
  }
});
