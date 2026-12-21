import { parseSpaceTitle } from "./emoji.js";

const ROOT_TITLE = "Spaces";
const BAR_ID = "1";

export async function ensureRoot(api) {
  const kids = await api.getChildren(BAR_ID);
  const found = kids.find((n) => n.url === undefined && n.title === ROOT_TITLE);
  if (found) return found.id;
  const made = await api.create({ parentId: BAR_ID, title: ROOT_TITLE });
  return made.id;
}

const toSpace = (n, index) => ({ id: n.id, title: n.title, ...parseSpaceTitle(n.title), index });
const toPin = (n) => ({ id: n.id, title: n.title, url: n.url });

export async function listSpaces(api, rootId) {
  const kids = await api.getChildren(rootId);
  return kids.filter((n) => n.url === undefined).map((n, i) => toSpace(n, i));
}

// Move a Space folder so it sits before the Space now at `position` (spaces.length = last).
// Favorites (URLs directly under the root) keep their place at the top.
export async function moveSpace(api, rootId, spaceId, position) {
  const folders = (await api.getChildren(rootId)).filter((n) => n.url === undefined);
  const index = position < folders.length ? folders[position].index : folders.at(-1).index + 1;
  await api.move(spaceId, { parentId: rootId, index });
}

export async function createSpace(api, rootId, title) {
  const node = await api.create({ parentId: rootId, title });
  const spaces = await listSpaces(api, rootId);
  return spaces.find((s) => s.id === node.id);
}

export async function renameSpace(api, spaceId, title) {
  await api.update(spaceId, { title });
}

export async function deleteSpace(api, spaceId) {
  await api.removeTree(spaceId);
}

const isFolder = (n) => n.url === undefined;

// Space pins: every URL bookmark below the Space folder, depth-first in display order.
export async function listPins(api, spaceId) {
  const out = [];
  for (const n of await api.getChildren(spaceId)) {
    if (isFolder(n)) out.push(...(await listPins(api, n.id)));
    else out.push(toPin(n));
  }
  return out;
}

// Favorites are URL bookmarks directly under the Spaces root; same shape as pins.
export async function listFavorites(api, rootId) {
  const kids = await api.getChildren(rootId);
  return kids.filter((n) => !isFolder(n)).map(toPin);
}

// Pins and sub-folders of a Space, nested, in bookmark order.
export async function listPinTree(api, spaceId) {
  const out = [];
  for (const n of await api.getChildren(spaceId)) {
    if (isFolder(n)) out.push({ id: n.id, title: n.title, folder: true, children: await listPinTree(api, n.id) });
    else out.push(toPin(n));
  }
  return out;
}

export async function createPinFolder(api, parentId, title, index) {
  const node = await api.create({ parentId, title, ...(index === undefined ? {} : { index }) });
  return { id: node.id, title: node.title };
}

// Ids of all URL bookmarks in a subtree (a removeInfo.node or a listPinTree node), including the node itself.
export function pinIdsInTree(node) {
  if (!node) return [];
  if (node.url !== undefined) return [node.id];
  return (node.children ?? []).flatMap(pinIdsInTree);
}

// Favorites-only: map a position in the URL-only list to a raw bookmark index within `kids`.
function bookmarkIndex(kids, pinIndex) {
  if (pinIndex === undefined) return kids.length;
  const pins = kids.filter((n) => n.url !== undefined);
  return pinIndex >= pins.length ? kids.length : pins[Math.max(0, pinIndex)].index;
}

// Space folders and sub-folders: index is the raw index among all children (pins + folders).
// Chrome throws on an out-of-range index, so clamp to the child count.
async function clampIndex(api, parentId, index) {
  if (index === undefined) return {};
  return { index: Math.min(index, (await api.getChildren(parentId)).length) };
}

export async function addPin(api, parentId, { title, url }, index) {
  const node = await api.create({ parentId, title, url, ...(await clampIndex(api, parentId, index)) });
  return toPin(node);
}

export async function movePin(api, id, parentId, index) {
  await api.move(id, { parentId, ...(await clampIndex(api, parentId, index)) });
}

// Like movePin, but refuses (returns false) to move a folder into itself or its descendants.
export async function moveNode(api, id, parentId, index) {
  for (let cur = parentId; cur !== undefined; ) {
    if (cur === id) return false;
    const [n] = await api.get(cur);
    cur = n.parentId;
  }
  await movePin(api, id, parentId, index);
  return true;
}

// Favorites live among the leading URL bookmarks of the root, above the Space folders.
function favoriteIndex(kids, favIndex, excludeId) {
  const favs = kids.filter((n) => n.url !== undefined);
  if (favIndex !== undefined && favIndex < favs.length) return bookmarkIndex(kids, favIndex);
  const others = favs.filter((n) => n.id !== excludeId);
  return others.length ? others[others.length - 1].index + 1 : 0;
}

export async function addFavorite(api, rootId, { title, url }, index) {
  const kids = await api.getChildren(rootId);
  const node = await api.create({ parentId: rootId, index: favoriteIndex(kids, index), title, url });
  return toPin(node);
}

export async function moveFavorite(api, id, rootId, index) {
  const kids = await api.getChildren(rootId);
  await api.move(id, { parentId: rootId, index: favoriteIndex(kids, index, id) });
}

// Move favorites that sit below a Space folder (e.g. added on another device) up into the leading
// favorites block, keeping their relative order. Returns how many were moved.
export async function tidyFavorites(api, rootId) {
  let moved = 0;
  for (;;) {
    const kids = await api.getChildren(rootId);
    const firstFolder = kids.findIndex((n) => n.url === undefined);
    const stray = firstFolder < 0 ? undefined : kids.slice(firstFolder).find((n) => n.url !== undefined);
    if (!stray) return moved;
    await api.move(stray.id, { parentId: rootId, index: kids[firstFolder].index });
    moved++;
  }
}

export async function removePin(api, pinId) {
  await api.remove(pinId);
}
