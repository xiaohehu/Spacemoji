export const GROUP_COLORS = ["blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange", "grey"];
export const NO_GROUP = -1;

// The Space's chosen color if it has one, else a default picked by position.
export const colorFor = (space) =>
  GROUP_COLORS.includes(space.color) ? space.color : GROUP_COLORS[space.index % GROUP_COLORS.length];

export async function findGroup(api, windowId, space) {
  const groups = await api.tabGroups.query({ windowId, title: space.title });
  return groups.find((g) => g.title === space.title) ?? null;
}

// Put tabIds into the Space's group, creating (and styling) it if needed.
async function groupInto(api, windowId, space, tabIds) {
  const existing = await findGroup(api, windowId, space);
  if (existing) {
    await api.tabs.group({ tabIds, groupId: existing.id });
    return existing.id;
  }
  const groupId = await api.tabs.group({ tabIds, createProperties: { windowId } });
  await api.tabGroups.update(groupId, { title: space.title, color: colorFor(space) });
  return groupId;
}

export async function switchTo(api, windowId, space, spaces) {
  let group = await findGroup(api, windowId, space);
  let target;
  if (group) {
    const tabs = await api.tabs.query({ windowId, groupId: group.id });
    target = tabs.reduce((a, b) => (b.lastAccessed > a.lastAccessed ? b : a));
  } else {
    target = await api.tabs.create({ windowId });
    await groupInto(api, windowId, space, [target.id]);
    group = await findGroup(api, windowId, space);
  }
  await api.tabs.update(target.id, { active: true });
  await api.tabGroups.update(group.id, { collapsed: false });
  const others = new Set(spaces.filter((s) => s.title !== space.title).map((s) => s.title));
  const groups = await api.tabGroups.query({ windowId });
  for (const g of groups) {
    if (g.id !== group.id && others.has(g.title)) await api.tabGroups.update(g.id, { collapsed: true });
  }
}

export function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    if (u.pathname.endsWith("/")) u.pathname = u.pathname.slice(0, -1);
    return u.href;
  } catch {
    return url;
  }
}

// Activate the pin's bound tab, or open the bookmark's URL in a new tab in the Space's group.
export async function openPin(api, windowId, space, pin, boundTabId) {
  if (boundTabId != null) {
    try {
      const tab = await api.tabs.get(boundTabId);
      await api.tabs.update(tab.id, { active: true });
      return tab.id;
    } catch {
      // bound tab is gone; fall through and reopen
    }
  }
  const tab = await api.tabs.create({ windowId, url: pin.url, active: true });
  await groupInto(api, windowId, space, [tab.id]);
  return tab.id;
}

// Activate the favorite's bound pinned tab, or open its URL as a new pinned tab (never grouped).
export async function openFavorite(api, windowId, fav, boundTabId) {
  if (boundTabId != null) {
    try {
      const tab = await api.tabs.get(boundTabId);
      await api.tabs.update(tab.id, { active: true });
      return tab.id;
    } catch {
      // bound tab is gone; fall through and reopen
    }
  }
  const tab = await api.tabs.create({ windowId, url: fav.url, pinned: true, active: true });
  return tab.id;
}

// Chrome ungroups a tab when it is pinned.
export async function pinTab(api, tabId) {
  await api.tabs.update(tabId, { pinned: true });
}

export async function unpinIntoSpace(api, tabId, space) {
  await api.tabs.update(tabId, { pinned: false });
  const tab = await api.tabs.get(tabId);
  await groupInto(api, tab.windowId, space, [tabId]);
}

export async function adoptTab(api, tab, space) {
  if (tab.pinned || tab.groupId !== NO_GROUP) return;
  // Re-read: something else (e.g. the router) may have grouped it since the caller looked.
  let fresh;
  try {
    fresh = await api.tabs.get(tab.id);
  } catch {
    return;
  }
  if (fresh.pinned || fresh.groupId !== NO_GROUP) return;
  await groupInto(api, fresh.windowId, space, [fresh.id]);
}

export async function renameGroup(api, windowId, oldTitle, newTitle) {
  const groups = await api.tabGroups.query({ windowId, title: oldTitle });
  for (const g of groups) if (g.title === oldTitle) await api.tabGroups.update(g.id, { title: newTitle });
}

export async function recolorGroup(api, windowId, space, color) {
  const group = await findGroup(api, windowId, space);
  if (group) await api.tabGroups.update(group.id, { color });
}

// Move a tab into another Space's group, then re-show the current Space (its most recent tab, or a
// New Tab if it emptied) so the view doesn't jump; the target group ends up collapsed.
// If the target Space is only open in another window, the tab goes to that window's group.
export async function moveTabToSpace(api, windowId, tabId, target, current, spaces) {
  const elsewhere = (await findGroup(api, windowId, target))
    ? null
    : (await api.tabGroups.query({ title: target.title })).find((g) => g.title === target.title && g.windowId !== windowId);
  if (elsewhere) {
    await api.tabs.move(tabId, { windowId: elsewhere.windowId, index: -1 });
    await api.tabs.group({ tabIds: [tabId], groupId: elsewhere.id });
  } else {
    await groupInto(api, windowId, target, [tabId]);
  }
  if (current) await switchTo(api, windowId, current, spaces);
}

// After the current Space's last tab closes (its group is gone), show the Space again with a blank tab
// instead of leaving Chrome on some other Space's tab. Returns true if it reopened.
export async function refillSpace(api, windowId, space, spaces) {
  if (await findGroup(api, windowId, space)) return false;
  await switchTo(api, windowId, space, spaces);
  return true;
}
