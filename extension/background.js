"use strict";
(() => {
  // src/background.ts
  chrome.action.onClicked.addListener(async (tab) => {
    if (tab.id === void 0) return;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] });
    } catch {
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      } catch (err) {
        console.warn("Locator Picker cannot run on this page:", err);
      }
    }
  });
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "openOptions") void chrome.runtime.openOptionsPage();
  });
})();
