import { ensureRoot, listSpaces } from "../lib/bookmarks.js";
import { addFocusAllow, setFocusPass } from "../lib/state.js";
import { hostOf } from "../lib/route.js";

const $ = (id) => document.getElementById(id);
const msg = (key, ...subs) => chrome.i18n.getMessage(key, subs) || key;

const params = new URLSearchParams(location.search);
const spaceId = params.get("space");
const back = params.get("back");

// Only http(s) targets are valid; anything else shows just the Back button.
function parseTarget(raw) {
  try {
    const u = new URL(raw);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}
const url = parseTarget(params.get("url"));
const host = url ? hostOf(url) : null;

// Name the tab after the blocked site so the tab strip and side panel show what was stopped.
document.title = host ? `${host} · ${msg("focusBlocked")}` : msg("focusPageTitle");
document.documentElement.lang = chrome.i18n.getUILanguage();
$("back").textContent = msg("focusBack");
$("once").textContent = msg("focusOnce");
$("allow").textContent = msg("focusAllow");
$("title").textContent = `🎯 ${msg("focusOn")}`;
if (host) {
  $("line").textContent = `${host} ${msg("notInSpace")}`;
  $("once").hidden = false;
  $("allow").hidden = !spaceId;
}

// Show the Space name when it still exists.
(async () => {
  try {
    const spaces = await listSpaces(chrome.bookmarks, await ensureRoot(chrome.bookmarks));
    const s = spaces.find((x) => x.id === spaceId);
    if (s) $("title").textContent = `🎯 ${msg("focusOn")}: ${[s.emoji, s.name].filter(Boolean).join(" ")}`;
  } catch {}
})();

$("back").addEventListener("click", async () => {
  if (back) {
    const target = parseTarget(back);
    if (target && hostOf(target) !== host) return location.replace(target);
  }
  const tab = await chrome.tabs.getCurrent();
  if (!tab) return window.close();
  const siblings = await chrome.tabs.query({ windowId: tab.windowId });
  if (siblings.length <= 1) await chrome.tabs.create({ windowId: tab.windowId });
  await chrome.tabs.remove(tab.id);
});

$("once").addEventListener("click", async () => {
  const tab = await chrome.tabs.getCurrent();
  if (tab) await setFocusPass(chrome.storage, tab.id, host);
  location.replace(url);
});

$("allow").addEventListener("click", async () => {
  await addFocusAllow(chrome.storage, spaceId, host);
  location.replace(url);
});
