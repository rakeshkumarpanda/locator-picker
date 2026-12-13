// The toolbar button and Alt+Shift+L both fire action.onClicked.
// Each click injects the content script into every frame we may access. It toggles the picker on or off.
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] });
  } catch {
    // Some frames may be off limits. Fall back to the top page.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    } catch (err) {
      // Chrome blocks extensions on chrome:// pages and the Web Store.
      console.warn('Locator Picker cannot run on this page:', err);
    }
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'openOptions') void chrome.runtime.openOptionsPage();
});
