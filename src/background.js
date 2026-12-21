import { ensureRoot, listSpaces, tidyFavorites, pinIdsInTree } from "./lib/bookmarks.js";
import { adoptTab, switchTo, refillSpace, NO_GROUP } from "./lib/groups.js";
import { hostChanged } from "./lib/route.js";
import { routeTab } from "./lib/router.js";
import { checkFocus, blockPageUrl } from "./lib/focusGuard.js";
import { unbindTab, unbindPin } from "./lib/pinTabs.js";
import { syncGroupTitles } from "./lib/titleSync.js";
import { activateSpace, currentAfterActivation } from "./lib/spaces.js";
import { getCurrentSpaceId, setCurrentSpaceId, getSpaceColors, setSpaceColor, withColors, setFocusPass, getFocusBack, setFocusBack } from "./lib/state.js";

const enablePanel = () =>
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onInstalled.addListener((details) => {
  enablePanel();
  if (details.reason === "install") chrome.runtime.openOptionsPage().catch(() => {});
});
chrome.runtime.onStartup.addListener(enablePanel);
enablePanel();

// Tabs created a moment ago: activating one must not change the window's Space (adopting it decides).
const fresh = new Set();
chrome.tabs.onCreated.addListener((created) => {
  fresh.add(created.id);
  // Give Chrome (and openPin/switchTo) time to group the tab themselves.
  setTimeout(() => serial(created.windowId, () => adopt(created)).catch(() => {}).finally(() => fresh.delete(created.id)), 300);
});

// Run adopt/route work for one window strictly one at a time (adopt vs. route, redirect chains, and two
// tabs routed to a Space that has no group yet must not each create one).
const chains = new Map();
function serial(windowId, fn) {
  const next = (chains.get(windowId) ?? Promise.resolve()).catch(() => {}).then(fn);
  chains.set(windowId, next);
  const clear = () => { if (chains.get(windowId) === next) chains.delete(windowId); };
  next.then(clear, clear);
  return next;
}

async function adopt(created) {
  let tab;
  try {
    tab = await chrome.tabs.get(created.id);
  } catch {
    return; // tab is gone
  }
  if (tab.pinned || tab.groupId !== NO_GROUP) return;
  try {
    if ((await chrome.windows.get(tab.windowId)).type !== "normal") return;
  } catch {
    return;
  }
  const currentId = await getCurrentSpaceId(chrome.storage, tab.windowId);
  if (!currentId) return;
  const rootId = await ensureRoot(chrome.bookmarks);
  const spaces = await withColors(chrome.storage, await listSpaces(chrome.bookmarks, rootId));
  const space = spaces.find((s) => s.id === currentId);
  if (!space) return;
  await adoptTab({ tabs: chrome.tabs, tabGroups: chrome.tabGroups }, tab, space);
}

// A window's current Space follows the tab you're on: a Space's tab → that Space; an ungrouped tab or
// one in your own group → none (so new tabs there stay out of Spaces); a favorite → unchanged.
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (fresh.has(tabId)) return;
  serial(windowId, () => syncCurrent(tabId)).catch(() => {});
});

async function syncCurrent(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || (await chrome.windows.get(tab.windowId)).type !== "normal") return;
  const groupTitle = tab.groupId === NO_GROUP ? null : (await chrome.tabGroups.get(tab.groupId)).title;
  const spaces = await listSpaces(chrome.bookmarks, await ensureRoot(chrome.bookmarks));
  const id = currentAfterActivation(tab, groupTitle, spaces);
  if (id !== undefined) await setCurrentSpaceId(chrome.storage, tab.windowId, id);
}

// Window ids change after a restart: derive each window's Space from its active tab.
chrome.runtime.onStartup.addListener(async () => {
  for (const tab of await chrome.tabs.query({ active: true })) serial(tab.windowId, () => syncCurrent(tab.id)).catch(() => {});
});

// Drop pin bindings when their tab or bookmark goes away.
chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  if (!removeInfo?.isWindowClosing) serial(removeInfo.windowId, () => refill(removeInfo.windowId)).catch(() => {});
  lastHost.delete(tabId);
  fresh.delete(tabId);
  setFocusBack(chrome.storage, tabId, null).catch(() => {});
  setFocusPass(chrome.storage, tabId, null).catch(() => {});
  unbindTab(chrome.storage, tabId).catch(() => {});
});
// Closing the current Space's last tab (e.g. ⌘W) keeps you in that Space on a blank tab.
async function refill(windowId) {
  if ((await chrome.windows.get(windowId)).type !== "normal") return;
  const currentId = await getCurrentSpaceId(chrome.storage, windowId);
  if (!currentId) return;
  const spaces = await withColors(chrome.storage, await listSpaces(chrome.bookmarks, await ensureRoot(chrome.bookmarks)));
  const space = spaces.find((s) => s.id === currentId);
  if (space) await refillSpace({ tabs: chrome.tabs, tabGroups: chrome.tabGroups }, windowId, space, spaces);
}

// Keep favorites above the Space folders, so they're at the top on every device.
async function tidy() {
  await tidyFavorites(chrome.bookmarks, await ensureRoot(chrome.bookmarks));
}
const tidyIfRoot = (_id, node) => {
  ensureRoot(chrome.bookmarks)
    .then((rootId) => (node.parentId === rootId ? tidy() : undefined))
    .catch(() => {});
};
chrome.bookmarks.onCreated.addListener(tidyIfRoot);
chrome.bookmarks.onMoved.addListener(tidyIfRoot); // moveInfo also carries parentId
chrome.runtime.onStartup.addListener(() => tidy().catch(() => {}));
chrome.runtime.onInstalled.addListener(() => tidy().catch(() => {}));

chrome.bookmarks.onRemoved.addListener((id, removeInfo) => {
  const ids = removeInfo?.node ? pinIdsInTree(removeInfo.node) : [id];
  // sequential: unbindPin is a read-modify-write on session storage
  (async () => { for (const pinId of ids) await unbindPin(chrome.storage, pinId); })().catch(() => {});
});

// Keep open groups' titles in step with Space folders renamed outside the extension.
let titleSync = Promise.resolve();
function syncTitles() {
  const env = { tabsApi: { tabs: chrome.tabs, tabGroups: chrome.tabGroups }, bookmarks: chrome.bookmarks, storage: chrome.storage };
  // One at a time: each run reads and then rewrites the last-seen titles.
  titleSync = titleSync.then(() => syncGroupTitles(env)).catch(() => {});
}
chrome.bookmarks.onChanged.addListener((_id, info) => { if (info.url === undefined) syncTitles(); });
chrome.bookmarks.onCreated.addListener((_id, node) => { if (node.url === undefined) syncTitles(); });
chrome.bookmarks.onMoved.addListener(syncTitles);
chrome.runtime.onStartup.addListener(syncTitles);
chrome.runtime.onInstalled.addListener(syncTitles);

// Remember a color the user picks for a Space's group in Chrome's own tab-group menu.
chrome.tabGroups.onUpdated.addListener((group) => {
  rememberColor(group).catch(() => {});
});

async function rememberColor(group) {
  if (!group.title) return;
  const rootId = await ensureRoot(chrome.bookmarks);
  const space = (await listSpaces(chrome.bookmarks, rootId)).find((s) => s.title === group.title);
  if (!space) return;
  if ((await getSpaceColors(chrome.storage))[space.id] === group.color) return;
  await setSpaceColor(chrome.storage, space.id, group.color);
}

// "Switch to Space N" commands (no default keys; the user binds them at chrome://extensions/shortcuts).
chrome.commands.onCommand.addListener((command, tab) => {
  const m = /^space-([1-9])$/.exec(command);
  if (m) switchToNth(Number(m[1]), tab?.windowId).catch(() => {});
});

async function switchToNth(n, windowId) {
  windowId ??= (await chrome.windows.getLastFocused({ windowTypes: ["normal"] })).id;
  const rootId = await ensureRoot(chrome.bookmarks);
  const spaces = await withColors(chrome.storage, await listSpaces(chrome.bookmarks, rootId));
  const space = spaces[n - 1];
  if (!space) return;
  await activateSpace({ tabsApi: { tabs: chrome.tabs, tabGroups: chrome.tabGroups, windows: chrome.windows }, storage: chrome.storage }, windowId, space, spaces);
}

// Auto-route a tab to the Space that owns its site whenever its URL changes.
const lastHost = new Map();
// The last rule-allowed URL per tab (the block page's "back" target) lives in chrome.storage.session (focusBack).
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!changeInfo.url) return;
  // Only a host change routes; same-site navigation must not undo a manual move between Spaces.
  if (!hostChanged(lastHost, tabId, changeInfo.url)) return;
  serial(tab.windowId, () => autoRoute(tabId)).catch(() => {});
});

async function autoRoute(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if ((await chrome.windows.get(tab.windowId)).type !== "normal") return;
  const env = { tabsApi: { tabs: chrome.tabs, tabGroups: chrome.tabGroups }, bookmarks: chrome.bookmarks, storage: chrome.storage };
  const url = tab.url || tab.pendingUrl;
  const r = await checkFocus(env, tab);
  if (r.blocked) {
    const base = chrome.runtime.getURL("src/focus/index.html");
    await chrome.tabs.update(tab.id, { url: blockPageUrl(base, { url, spaceId: r.spaceId, back: (await getFocusBack(chrome.storage, tabId)) ?? undefined }) });
    return;
  }
  // Record only URLs allowed by the rules (not via a one-time pass).
  if (r.host && (!r.focused || !r.passed)) await setFocusBack(chrome.storage, tabId, url);
  if (!r.focused) await routeTab(env, tab); // focus wins over auto-routing
}
