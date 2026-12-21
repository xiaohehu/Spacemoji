// Turn tab groups the user already has into Spaces.
import { ensureRoot, listSpaces, createSpace, addPin } from "./bookmarks.js";
import { setSpaceColor, setCurrentSpaceId } from "./state.js";
import { bind } from "./pinTabs.js";
import { hostOf } from "./route.js";
import { leading, DEFAULT_EMOJI } from "./emoji.js";

export const COLOR_EMOJI = {
  grey: "⚪", blue: "🔵", red: "🔴", yellow: "🟡", green: "🟢", pink: "🩷", purple: "🟣", cyan: "🩵", orange: "🟠",
};

const urlOf = (t) => t.url || t.pendingUrl || "";
const inTabOrder = (tabs) => [...tabs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

// Groups in any window whose title isn't a Space's, with a suggested Space title.
export async function listImportableGroups({ tabsApi, bookmarks }) {
  const titles = new Set((await listSpaces(bookmarks, await ensureRoot(bookmarks))).map((s) => s.title));
  const out = [];
  for (const g of await tabsApi.tabGroups.query({})) {
    if (titles.has(g.title)) continue;
    const tabs = inTabOrder(await tabsApi.tabs.query({ groupId: g.id }));
    const name = g.title.trim() || tabs.map((t) => hostOf(urlOf(t))).find(Boolean) || "";
    const suggested = leading(name) ? name : `${COLOR_EMOJI[g.color] ?? DEFAULT_EMOJI} ${name}`.trim();
    out.push({ id: g.id, windowId: g.windowId, title: g.title, color: g.color, tabCount: tabs.length, suggested });
  }
  return out;
}

// items: [{ groupId, title }]. Titles must be new and distinct; nothing changes if one isn't.
// Returns the created Spaces in order.
export async function importGroups({ tabsApi, bookmarks, storage }, items, { pins }) {
  const rootId = await ensureRoot(bookmarks);
  const taken = new Set((await listSpaces(bookmarks, rootId)).map((s) => s.title));
  for (const { title } of items) {
    if (!title.trim() || taken.has(title)) throw new Error(`Title not available: ${title}`);
    taken.add(title);
  }
  const created = [];
  for (const { groupId, title } of items) {
    let group;
    try {
      group = await tabsApi.tabGroups.get(groupId);
    } catch {
      continue; // closed meanwhile
    }
    const space = await createSpace(bookmarks, rootId, title);
    await setSpaceColor(storage, space.id, group.color).catch(() => {});
    await tabsApi.tabGroups.update(groupId, { title });
    const tabs = inTabOrder(await tabsApi.tabs.query({ groupId }));
    if (pins) {
      const seen = new Set();
      for (const t of tabs) {
        const url = urlOf(t);
        if (!hostOf(url) || seen.has(url)) continue;
        seen.add(url);
        const pin = await addPin(bookmarks, space.id, { title: t.title || url, url });
        await bind(storage, t.id, pin.id);
      }
    }
    if (tabs.some((t) => t.active)) await setCurrentSpaceId(storage, group.windowId, space.id);
    created.push(space);
  }
  return created;
}
