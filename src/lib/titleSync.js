// Tab groups are matched to Spaces by title, so when a Space's folder is renamed outside the extension
// (bookmark manager, or another device through sync), its open groups must be renamed too.
// bookmarks.onChanged only carries the new title, hence the stored last-seen titles.
import { ensureRoot, listSpaces } from "./bookmarks.js";

const KEY = "spaceTitles";

export async function syncGroupTitles({ tabsApi, bookmarks, storage }) {
  const spaces = await listSpaces(bookmarks, await ensureRoot(bookmarks));
  const seen = (await storage.local.get(KEY))[KEY] ?? {};
  const unchanged = new Set(spaces.filter((s) => seen[s.id] === s.title).map((s) => s.title));
  const renames = new Map();
  for (const s of spaces) {
    const old = seen[s.id];
    // Another Space that still has the old name keeps the group.
    if (old && old !== s.title && !unchanged.has(old)) renames.set(old, s.title);
  }
  if (renames.size) {
    // One snapshot, so swapped names don't chase each other.
    for (const g of await tabsApi.tabGroups.query({})) {
      if (renames.has(g.title)) await tabsApi.tabGroups.update(g.id, { title: renames.get(g.title) });
    }
  }
  await storage.local.set({ [KEY]: Object.fromEntries(spaces.map((s) => [s.id, s.title])) });
}
