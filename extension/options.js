"use strict";
(() => {
  // src/options/options.ts
  var ALL = { origins: ["<all_urls>"] };
  var $ = (id) => document.getElementById(id);
  var lang = $("lang");
  var framework = $("framework");
  var permState = $("permState");
  async function load() {
    const prefs = await chrome.storage.sync.get({ lang: "java", framework: "selenium" });
    lang.value = prefs.lang;
    framework.value = prefs.framework;
    await refreshPerm();
  }
  async function refreshPerm() {
    const has = await chrome.permissions.contains(ALL);
    permState.textContent = has ? "Allowed on all sites" : "Only the page you click (default)";
  }
  lang.addEventListener("change", () => void chrome.storage.sync.set({ lang: lang.value }));
  framework.addEventListener("change", () => void chrome.storage.sync.set({ framework: framework.value }));
  $("grant").addEventListener("click", async () => {
    await chrome.permissions.request(ALL);
    await refreshPerm();
  });
  $("revoke").addEventListener("click", async () => {
    await chrome.permissions.remove(ALL);
    await refreshPerm();
  });
  void load();
})();
