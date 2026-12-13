# Pin Folders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sub-folders inside a Space folder appear in the side panel's Pins as collapsible, nestable folders that can be created, renamed, deleted, reordered, filled by drag, and dragged whole to another Space.

**Architecture:** `listPins` becomes recursive (all URL descendants, depth-first), so binding/routing/focus/settings automatically include nested pins; `listFavorites` gets its own direct-children implementation. A new `listPinTree` feeds the panel. Panel tree rendering moves to a new module to keep `sidepanel.js` from growing further.

**Tech Stack:** unchanged — MV3, vanilla ES modules, `node --test` with fakes.

**Spec:** `docs/superpowers/specs/2026-12-11-chrome-spaces-design.md` — section "追加设计（2026-12-12）：Pins 子文件夹"

## Global Constraints

- Pins inside sub-folders behave exactly like top-level pins (binding, open dot, routing domains, focus allowed domains, settings "from pins" domains).
- Favorites stay flat: only direct URL children of the Spaces root. Folders directly under the root are Spaces.
- Folder expanded state: `chrome.storage.local` `openFolders = {[folderId]: true}`; default collapsed.
- Deleting a folder removes the bookmark subtree; open bound tabs stay (become loose Open Tabs).
- Dragging a folder onto another Space's emoji moves the bookmark folder and every bound open tab of its descendant pins into that Space's group; bindings unchanged; current Space stays shown.
- A folder can't be dropped into itself or its descendants.
- New UI strings in `_locales/en` and `_locales/zh_CN`. No new permissions. Not a git repo: no git commands, skip commits.

## Review Focus

1. Favorites must not suddenly include every Space's pins once `listPins` is recursive. Test in Task 1 (`listFavorites ignores Space contents`).
2. Deleting a folder from the phone/bookmark manager (one `onRemoved` for the folder) must unbind its descendant pins. Test in Task 1 (`pinIdsInTree collects descendants`) + background wiring.
3. Index math in Space folders now spans pins AND folders: dropping a pin at display position k among mixed children lands at raw index k. Test in Task 1 (`addPin index counts folders`).
4. Folder dropped into its own descendant → rejected, no exception. Test in Task 1 (`moveNode refuses own descendant`).
5. Moving a folder to another Space moves bound tabs of nested (2-level) pins. Test in Task 1 (`boundTabsIn returns nested bound tabs`).

---

### Task 1: Bookmark tree logic

**Files:**
- Modify: `src/lib/bookmarks.js`, `test/bookmarks.test.js`, `src/background.js`, `test/fakes.js` only if `getSubTree`/`getChildren` support is missing for what you use
- Possibly: `src/lib/pinTabs.js` (helper below)

**Interfaces (Produces):**
- `listPins(api, spaceId) -> Promise<Pin[]>` — now ALL URL descendants, depth-first in display order.
- `listFavorites(api, rootId) -> Promise<Pin[]>` — direct URL children only (no longer an alias).
- `listPinTree(api, spaceId) -> Promise<Node[]>` — `Node = {id, title, url}` for a pin, `{id, title, folder: true, children: Node[]}` for a folder; in bookmark order.
- `createPinFolder(api, parentId, title, index?) -> Promise<{id, title}>`.
- `renamePinFolder` — reuse `renameSpace(api, id, title)` (it is just `update`); no new function needed.
- `addPin(api, parentId, pin, index?)` / `movePin(api, id, parentId, index?)`: for Space folders and their sub-folders `index` is the display index among ALL children (pins + folders) = raw bookmark index; omitted → end. `movePin` must follow Chrome's pre-removal index semantics (fake already does). Favorites keep their own `addFavorite`/`moveFavorite`/`favoriteIndex` (URL-only counting at root) — do not break them.
- `moveNode(api, id, parentId, index?) -> Promise<boolean>` — like movePin but returns false (no-op) when `parentId` is `id` or a descendant of `id`.
- `pinIdsInTree(node) -> string[]` (pure) — ids of all URL descendants of a `bookmarks.onRemoved` `removeInfo.node` (or of a Node from listPinTree), including the node itself if it is a URL.
- `boundTabsIn(bindings, pinIds) -> number[]` (pure, in pinTabs.js) — tab ids bound to any of `pinIds`.
- `background.js`: `bookmarks.onRemoved` → `unbindPin` for every id in `pinIdsInTree(removeInfo.node)` (fall back to `id` when `node` missing).

- [ ] **Step 1: Failing tests** (bookmarks.test.js / pinTabs.test.js):
  - `listPins includes nested pins depth-first` (Space: A, folder F{B, folder G{C}}, D → titles A,B,C,D).
  - `listFavorites ignores Space contents` (root: fav M, Space with pins → only M).
  - `listPinTree shapes folders` (same fixture → `[A, {F, children:[B,{G,[C]}]}, D]`, folder nodes have `folder:true`).
  - `addPin index counts folders` (Space: A, F, D; addPin at 2 → order A, F, X, D).
  - `movePin into folder and back` (A → into F at end; then back to Space at 0).
  - `moveNode refuses own descendant` (move F into G → false, tree unchanged; move F into another Space → true).
  - `pinIdsInTree collects descendants` (node F with nested G → ids of B, C).
  - `boundTabsIn returns nested bound tabs` (bindings {5:B, 6:Z} with pinIds [B,C] → [5]).
  - Existing favorites/pins tests must still pass unchanged.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implement. **Step 4:** `npm test` → PASS; `node --check src/background.js`.

---

### Task 2: Side panel folders UI

**Files:**
- Create: `src/sidepanel/pinTree.js` (renders the Pins tree + its drag/drop; exported `renderPinTree(container, ctx)` — ctx carries what it needs: nodes, pinTab map, current Space, spaces, callbacks such as `scheduleRender`, `openPin`, `setEditing`)
- Modify: `src/sidepanel/sidepanel.js` (use listPinTree + pinTree.js; folder button; folder drags on emoji), `src/sidepanel/sidepanel.css`, `src/sidepanel/index.html`, `_locales/en/messages.json`, `_locales/zh_CN/messages.json`

**Interfaces (Consumes):** Task 1 exports; existing `openPin`, `bind`, `reconcile`, `splitTabs`, `moveTabToSpace`, `inlineInput` (sidepanel.js — export or pass it via ctx), the drop-line helpers.

Behavior:
- Pins = `listPinTree`; `reconcile`/`splitTabs` keep using flat `listPins` (now recursive). Pin rows as today (dot/active/dim/×/click/drag `application/x-pin`).
- Folder row: `📂 name (count of descendant pins)` + `▸`/`▾`; click toggles `openFolders[id]`; children rendered in a nested `ul` indented 14px per level only when open; collapsed folder with any open descendant pin → `.open` dot. Draggable with type `application/x-folder` (data = folder id). Double-click → inline rename (reuse the inline input; no emoji picker needed — if inlineInput always shows the picker, add an option to disable it). Right-click → small menu with "Delete folder" requiring two clicks (`deleteFolder`/`confirmDelete`), using `removeTree`; the background unbinds.
- Drops:
  - On a folder row: `x-pin` → `movePin(id, folderId)` (end); `x-tab` → `addPin(folderId)` + `bind`; `x-folder` → `moveNode(id, folderId)` (ignore false). Highlight the row while dragging over.
  - Inside a list (top-level `#pins` or an open folder's `ul`): drop line + index as today, but index counts folder rows too; `x-folder` reorders via `moveNode(id, listParentId, idx)`. Nested lists stop propagation so the outer list doesn't also handle the drop.
- Bottom-bar emoji (other Space) also accepts `application/x-folder`: `moveNode(folderId, target.id)` then, for each tab in `boundTabsIn(bindings, pinIdsInTree(<folder node>))`, `moveTabToSpace(gapi, windowId, tabId, target, current, spaces)` (switch back to current only once, after the last move).
- Open Tabs area keeps accepting `x-pin` (unpin) — unchanged; folders are not accepted there.
- Pins header gets a small `＋📂` button (title i18n `newFolder`) → inline input at top of the Pins list, default value i18n `folderDefault` ("New folder" / "新文件夹"); Enter/blur creates via `createPinFolder(current.id, title, 0)` and opens it.
- Re-render on `chrome.storage.onChanged` `openFolders` is not needed (local toggle re-renders itself).
- i18n keys: `newFolder` (New folder / 新建文件夹), `folderDefault` (New folder / 新文件夹), `deleteFolder` (Delete folder / 删除文件夹).

- [ ] **Step 1: Implement.** **Step 2:** `npm test` → PASS; `node --check src/sidepanel/sidepanel.js src/sidepanel/pinTree.js`.
- [ ] **Step 3: Manual checklist into report:** create folder; drag pins in/out; expand/collapse persists after panel reopen; nested folder from bookmark manager shows; rename; delete (open tabs stay in Open Tabs); drag folder to 🎮 emoji with an open pin inside → tab moves to 🎮 group, still bound; drag folder into its own child → nothing happens; a pin inside a folder is focus-allowed and routes.
