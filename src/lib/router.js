// Moves a tab into the Space whose saved sites (pins + extra domains) own its URL.
import { listSpaces, listPins, ensureRoot } from "./bookmarks.js";
import { getBindings } from "./pinTabs.js";
import { getCurrentSpaceId, setCurrentSpaceId, withColors, getRouteRules, getAutoRoute } from "./state.js";
import { routeFor } from "./route.js";
import { findGroup, moveTabToSpace } from "./groups.js";
import { findSpaceGroupAnywhere } from "./spaces.js";

// `tab` is a fresh tabs.get result. Returns the Space id the tab was moved into, else null.
export async function routeTab({ tabsApi, bookmarks, storage }, tab) {
  if (!(await getAutoRoute(storage)) || tab.pinned) return null;
  if (String(tab.id) in (await getBindings(storage))) return null;

  const rootId = await ensureRoot(bookmarks);
  const spaces = await withColors(storage, await listSpaces(bookmarks, rootId));
  const pinsBySpace = {};
  for (const s of spaces) pinsBySpace[s.id] = await listPins(bookmarks, s.id);
  const targetId = routeFor(tab.url || tab.pendingUrl, spaces, pinsBySpace, await getRouteRules(storage));
  if (!targetId) return null;
  const target = spaces.find((s) => s.id === targetId);
  if (!target) return null;

  const group = await findGroup(tabsApi, tab.windowId, target);
  if (group && tab.groupId === group.id) return null;
  // One Space lives in one window: don't pull a tab across windows.
  if (!group && (await findSpaceGroupAnywhere(tabsApi, tab.windowId, target))) return null;

  if (tab.active) {
    await moveTabToSpace(tabsApi, tab.windowId, tab.id, target, target, spaces);
    // switchTo picks the most recently accessed tab in the group; make sure it's the routed one.
    await tabsApi.tabs.update(tab.id, { active: true });
    await setCurrentSpaceId(storage, tab.windowId, target.id);
  } else {
    await moveTabToSpace(tabsApi, tab.windowId, tab.id, target, null, spaces);
    const g = (await getCurrentSpaceId(storage, tab.windowId)) === target.id
      ? null // already the current Space: leave it expanded
      : await findGroup(tabsApi, tab.windowId, target);
    if (g) {
      try {
        await tabsApi.tabGroups.update(g.id, { collapsed: true });
      } catch {
        // group holds the active tab; leave it expanded
      }
    }
  }
  return target.id;
}
