// The window model: one Space lives in one window at a time.
import { findGroup, switchTo, NO_GROUP } from "./groups.js";
import { setCurrentSpaceId } from "./state.js";

// The Space's group in this window, else in another window, else null.
export async function findSpaceGroupAnywhere(api, windowId, space) {
  const here = await findGroup(api, windowId, space);
  if (here) return here;
  const all = await api.tabGroups.query({ title: space.title });
  return all.find((g) => g.title === space.title) ?? null;
}

// Show a Space: here if it's open here or nowhere, else in the window that has it (focused).
// Returns the window the Space is shown in.
export async function activateSpace({ tabsApi, storage }, windowId, space, spaces) {
  const group = await findSpaceGroupAnywhere(tabsApi, windowId, space);
  const target = group ? group.windowId : windowId;
  await setCurrentSpaceId(storage, target, space.id);
  await switchTo(tabsApi, target, space, spaces);
  if (target !== windowId) await tabsApi.windows.update(target, { focused: true });
  return target;
}

// A window's current Space after the user activates `tab` (groupTitle: its group's title, if any).
// Returns a Space id, null for "no Space", or undefined to keep the current one (pinned tabs = favorites).
export function currentAfterActivation(tab, groupTitle, spaces) {
  if (tab.pinned) return undefined;
  if (tab.groupId === NO_GROUP) return null;
  return spaces.find((s) => s.title === groupTitle)?.id ?? null;
}
