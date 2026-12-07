/* FetchXML background service worker.
   Stores events locally and keeps capture enabled by default. */

const EVENTS_KEY = 'fx_events';
const SETTINGS_KEY = 'fx_settings';
const MAX_EVENTS = 3000;
const DEFAULT_SETTINGS = { enabled: true, captureInputs: true, captureMessages: true };

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (e) { /* older Chrome */ }
  const data = await chrome.storage.local.get(SETTINGS_KEY);
  if (!data[SETTINGS_KEY]) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: DEFAULT_SETTINGS });
  }
  await injectIntoOpenTabs();
});

/* Content scripts are declared for <all_urls>, but tabs that were open before
   an extension reload need an explicit injection. Re-injection is harmless. */
async function injectIntoOpenTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch (e) { return; }
  for (const tab of tabs) {
    if (!tab.id || !/^https?:\/\//i.test(tab.url || '')) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    } catch (e) { /* restricted page */ }
  }
}

function makeId() {
  return 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

async function storeEvent(event) {
  if (!event || typeof event !== 'object') return { ok: false };
  const item = {
    id: String(event.id || makeId()),
    type: String(event.type || 'action').slice(0, 32),
    source: String(event.source || 'web').slice(0, 32),
    at: String(event.at || new Date().toISOString()),
    url: String(event.url || '').slice(0, 2000),
    title: String(event.title || '').slice(0, 300),
    target: event.target && typeof event.target === 'object' ? event.target : {},
    detail: String(event.detail || '').slice(0, 4000),
    role: event.role ? String(event.role).slice(0, 16) : ''
  };
  const data = await chrome.storage.local.get(EVENTS_KEY);
  const list = Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [];
  if (list.some((e) => e.id === item.id)) return { ok: true, duplicate: true };
  list.push(item);
  const next = list.length > MAX_EVENTS ? list.slice(-MAX_EVENTS) : list;
  await chrome.storage.local.set({ [EVENTS_KEY]: next });
  return { ok: true, count: next.length };
}

/* Streaming AI responses grow after the first capture. Update the existing
   event's detail in place instead of adding duplicate events. */
async function updateEventDetail(id, detail) {
  if (!id) return { ok: false };
  const data = await chrome.storage.local.get(EVENTS_KEY);
  const list = Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [];
  const index = list.findIndex((e) => e && e.id === id);
  if (index < 0) return { ok: false, missing: true };
  if (list[index].detail === detail) return { ok: true, unchanged: true };
  list[index].detail = String(detail || '').slice(0, 4000);
  await chrome.storage.local.set({ [EVENTS_KEY]: list });
  return { ok: true };
}

async function getState() {
  const data = await chrome.storage.local.get([EVENTS_KEY, SETTINGS_KEY]);
  return {
    ok: true,
    events: Array.isArray(data[EVENTS_KEY]) ? data[EVENTS_KEY] : [],
    settings: Object.assign({}, DEFAULT_SETTINGS, data[SETTINGS_KEY] || {})
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return undefined;

  if (message.type === 'fx:event') {
    storeEvent(message.event).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message.type === 'fx:update') {
    updateEventDetail(message.id, message.detail).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message.type === 'fx:state') {
    getState().then(sendResponse).catch(() => sendResponse({ ok: false, events: [] }));
    return true;
  }
  if (message.type === 'fx:clear') {
    chrome.storage.local.set({ [EVENTS_KEY]: [] }).then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message.type === 'fx:set-enabled') {
    chrome.storage.local.get(SETTINGS_KEY).then((data) => {
      const settings = Object.assign({}, DEFAULT_SETTINGS, data[SETTINGS_KEY] || {});
      settings.enabled = !!message.enabled;
      return chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    }).then(() => sendResponse({ ok: true, enabled: message.enabled }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message.type === 'fx:panel-open') {
    injectIntoOpenTabs().then(() => sendResponse({ ok: true }));
    return true;
  }
  return undefined;
});
