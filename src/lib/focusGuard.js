// Decides whether a tab must be blocked by its Space's focus mode.
import { ensureRoot, listSpaces, listPins, listFavorites } from "./bookmarks.js";
import { getCurrentSpaceId, getRouteRules, getFocusSpaces, getFocusAllow, getFocusPass, setFocusPass } from "./state.js";
import { hostOf, spaceDomains } from "./route.js";
import { focusAllows } from "./focus.js";
import { NO_GROUP } from "./groups.js";

const NOT_FOCUSED = { spaceId: null, focused: false, blocked: false, host: null };

export async function checkFocus({ tabsApi, bookmarks, storage }, tab) {
  const url = tab.url || tab.pendingUrl;
  const host = hostOf(url);
  if (tab.pinned || !host) return NOT_FOCUSED;

  const rootId = await ensureRoot(bookmarks);
  const spaces = await listSpaces(bookmarks, rootId);
  let spaceId = null;
  if (tab.groupId !== NO_GROUP) {
    const group = await tabsApi.tabGroups.get(tab.groupId);
    spaceId = spaces.find((s) => s.title === group.title)?.id ?? null;
  } else {
    spaceId = await getCurrentSpaceId(storage, tab.windowId);
  }
  if (!spaceId || !(await getFocusSpaces(storage))[spaceId]) return { ...NOT_FOCUSED, spaceId, host };

  const pass = (await getFocusPass(storage))[tab.id];
  if (pass === host) return { spaceId, focused: true, blocked: false, host, passed: true };
  if (pass) await setFocusPass(storage, tab.id, null);

  const pinsBySpace = { [spaceId]: await listPins(bookmarks, spaceId) };
  const own = spaceDomains(spaces.filter((s) => s.id === spaceId), pinsBySpace, await getRouteRules(storage))[spaceId] ?? [];
  const extra = (await getFocusAllow(storage))[spaceId] ?? [];
  const favHosts = (await listFavorites(bookmarks, rootId)).map((f) => hostOf(f.url)).filter(Boolean);
  const blocked = !focusAllows(url, [...own, ...extra, ...favHosts]);
  return { spaceId, focused: true, blocked, host };
}

export function blockPageUrl(base, { url, spaceId, back }) {
  let out = `${base}?url=${encodeURIComponent(url)}&space=${encodeURIComponent(spaceId)}`;
  if (back) out += `&back=${encodeURIComponent(back)}`;
  return out;
}
