const ALL = { origins: ['<all_urls>'] };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const lang = $<HTMLSelectElement>('lang');
const framework = $<HTMLSelectElement>('framework');
const permState = $('permState');

async function load(): Promise<void> {
  const prefs = await chrome.storage.sync.get({ lang: 'java', framework: 'selenium' });
  lang.value = prefs.lang as string;
  framework.value = prefs.framework as string;
  await refreshPerm();
}

async function refreshPerm(): Promise<void> {
  const has = await chrome.permissions.contains(ALL);
  permState.textContent = has ? 'Allowed on all sites' : 'Only the page you click (default)';
}

lang.addEventListener('change', () => void chrome.storage.sync.set({ lang: lang.value }));
framework.addEventListener('change', () => void chrome.storage.sync.set({ framework: framework.value }));
$('grant').addEventListener('click', async () => {
  await chrome.permissions.request(ALL);
  await refreshPerm();
});
$('revoke').addEventListener('click', async () => {
  await chrome.permissions.remove(ALL);
  await refreshPerm();
});

void load();
