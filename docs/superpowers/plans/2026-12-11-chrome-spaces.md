# Chrome Spaces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome MV3 extension giving Arc/Dia-style Spaces in one window: side panel with per-Space pins (bookmarks, synced to phone) and open tabs (collapsed tab groups), emoji switcher at the bottom.

**Architecture:** Pure logic modules in `src/lib/` take the Chrome API object as a parameter (`api`), so they run under `node --test` against in-memory fakes. `src/background.js` (service worker) only adopts new tabs into the current Space. `src/sidepanel/` renders UI and calls lib functions with the real `chrome`.

**Tech Stack:** Manifest V3, vanilla ES modules, no build step, no npm deps. Tests: Node 26 built-in `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-11-chrome-spaces-design.md`

## Global Constraints

- Root folder: `Spaces`, directly inside the Bookmarks Bar (Chrome node id `"1"`). Each subfolder = one Space; folder title e.g. `💻 Code`.
- Space emoji = first grapheme of folder title.
- Tab group title = exact Space folder title. Group color by Space index, cycling `["blue","red","yellow","green","pink","purple","cyan","orange","grey"]`.
- Switching collapses groups, never closes tabs or reloads pages.
- Current Space per window stored in `chrome.storage.local` under key `currentSpace:<windowId>`.
- Permissions: `bookmarks`, `tabs`, `tabGroups`, `storage`, `sidePanel`. Nothing else.
- No build step: loadable via chrome://extensions → Load unpacked → project root.
- Project is not a git repo and the user commits themselves: "commit" steps are replaced by nothing; do NOT `git init` or commit.

## Review Focus

1. **Switching to a Space with no open tabs** — Chrome cannot collapse the group holding the active tab, so the target must get an active tab first. Plan call (deviates from spec's "do nothing"): open one New Tab inside a new group for the target. Test in Task 3 (`switchTo creates a tab when target has no group`).
2. **Folder title without emoji** (e.g. user creates `Work` on phone) — must still render; emoji falls back to `📁`. Test in Task 1.
3. **Pin URL already open with a different hash/trailing slash** — should focus existing tab, not duplicate. Test in Task 3 (`openPin focuses tab ignoring hash and trailing slash`).
4. **Spaces folder missing or deleted** — first run / user deleted it: recreate silently. Test in Task 2 (`ensureRoot creates folder when missing`).
5. **Tabs created by the extension itself or pinned tabs** — `adoptTab` must not move Chrome-pinned tabs or tabs already in a group. Test in Task 3.

---

## File Structure

```
manifest.json
src/background.js            service worker: panel behavior + adopt new tabs
src/lib/emoji.js             parse folder title → {emoji, name}
src/lib/bookmarks.js         Spaces/pins CRUD on chrome.bookmarks
src/lib/groups.js            tab-group switching, openPin, adoptTab
src/lib/state.js             current Space per window
src/lib/dnd.js               drop-index math for drag & drop
src/sidepanel/index.html
src/sidepanel/sidepanel.js   render + events
src/sidepanel/sidepanel.css
test/fakes.js                in-memory fakes of bookmarks/tabs/tabGroups/storage
test/*.test.js
package.json                 {"type":"module","scripts":{"test":"node --test test/"}}
```

---

### Task 1: Scaffold + emoji parsing + fakes

**Files:**
- Create: `package.json`, `manifest.json`, `src/lib/emoji.js`, `test/fakes.js`, `test/emoji.test.js`

**Interfaces:**
- Produces: `parseSpaceTitle(title: string) -> {emoji: string, name: string}`
- Produces: `test/fakes.js` exports `makeBookmarks()`, `makeTabsApi()`, `makeStorage()` — in-memory implementations of the promise-based Chrome methods used below (`bookmarks.getChildren/create/update/move/remove/removeTree/get`; `tabs.query/create/update/group/get`, `tabGroups.query/update/get`; `storage.local.get/set`). Bookmark fake starts with node `"1"` (Bookmarks Bar). Tabs fake tracks `{id, windowId, url, groupId(-1 = none), pinned, active, lastAccessed}`; `tabs.group({tabIds, groupId?, createProperties:{windowId}})` creates a group `{id, windowId, title:"", color:"grey", collapsed:false}` when no groupId. `tabGroups.update` must reject collapsing a group that contains the window's active tab (mirrors Chrome).

- [ ] **Step 1: Write `package.json` and `manifest.json`**

manifest: `manifest_version: 3`, name `Spaces`, `background.service_worker: "src/background.js"`, `"type": "module"`, `side_panel.default_path: "src/sidepanel/index.html"`, `action: {default_title: "Spaces"}`, permissions per Global Constraints.

- [ ] **Step 2: Write failing tests `test/emoji.test.js`**

```js
assert.deepEqual(parseSpaceTitle("💻 Code"), {emoji:"💻", name:"Code"});
assert.deepEqual(parseSpaceTitle("👨‍💻Dev"), {emoji:"👨‍💻", name:"Dev"});   // ZWJ sequence, no space
assert.deepEqual(parseSpaceTitle("Work"), {emoji:"📁", name:"Work"});
assert.deepEqual(parseSpaceTitle("🎮"), {emoji:"🎮", name:""});
```

- [ ] **Step 3: Run** `npm test` → FAIL (module not found)
- [ ] **Step 4: Implement** with `Intl.Segmenter` (grapheme) and `/\p{Extended_Pictographic}/u` on the first segment; trim name.
- [ ] **Step 5: Write `test/fakes.js`** per Interfaces; run `npm test` → PASS

---

### Task 2: Bookmarks layer (Spaces + pins)

**Files:**
- Create: `src/lib/bookmarks.js`, `test/bookmarks.test.js`

**Interfaces:**
- Consumes: `parseSpaceTitle`
- Produces (all `async`, `api` = `chrome.bookmarks`-shaped):
  - `ensureRoot(api) -> string` (root folder id)
  - `listSpaces(api, rootId) -> Space[]` where `Space = {id, title, emoji, name, index}`; folders only, in bookmark order
  - `createSpace(api, rootId, title) -> Space`
  - `renameSpace(api, spaceId, title) -> void`
  - `deleteSpace(api, spaceId) -> void` (removeTree)
  - `listPins(api, spaceId) -> Pin[]` where `Pin = {id, title, url}`; skips subfolders
  - `addPin(api, spaceId, {title, url}, index?: number) -> Pin`
  - `movePin(api, pinId, spaceId, index) -> void`
  - `removePin(api, pinId) -> void`

- [ ] **Step 1: Failing tests**
  - `ensureRoot creates folder when missing`: fresh fake → returns id; `getChildren("1")` contains one folder titled `Spaces`; second call returns same id, still one folder.
  - `listSpaces returns folders with parsed emoji`: create `🎮 娱乐`, `Work`, plus a URL bookmark in root → 2 spaces, `[0].emoji === "🎮"`, `[1].emoji === "📁"`.
  - `addPin at index`: pins A,B; `addPin(..., C, 1)` → order A,C,B.
  - `movePin reorders`: A,B,C; move C to 0 → C,A,B.
  - `deleteSpace removes pins too`.
- [ ] **Step 2: Run** `npm test` → FAIL
- [ ] **Step 3: Implement** `src/lib/bookmarks.js`
- [ ] **Step 4: Run** `npm test` → PASS

---

### Task 3: Tab groups — switch, openPin, adoptTab, state

**Files:**
- Create: `src/lib/groups.js`, `src/lib/state.js`, `test/groups.test.js`

**Interfaces:**
- Consumes: `Space` from Task 2
- Produces (`api = {tabs, tabGroups}`):
  - `GROUP_COLORS` array (Global Constraints)
  - `findGroup(api, windowId, space) -> group|null` (match `group.title === space.title`)
  - `switchTo(api, windowId, space, spaces: Space[]) -> void`: 1) find target group; if none, `tabs.create({windowId})` and group it with title/color; 2) activate target tab with max `lastAccessed` in group; 3) set target `collapsed:false`; 4) collapse every group whose title matches another Space in `spaces`. Groups not matching any Space are left alone.
  - `openPin(api, windowId, space, url) -> void`: normalize (strip hash, trailing `/`); if a tab in the Space's group matches → activate; else create tab and add to group (creating group if needed).
  - `adoptTab(api, tab, space) -> void`: no-op if `tab.pinned` or `tab.groupId !== -1`; else add to Space's group (create if needed).
  - `renameGroup(api, windowId, oldTitle, newTitle) -> void`
  - `state.js`: `getCurrentSpaceId(storage, windowId) -> string|null`, `setCurrentSpaceId(storage, windowId, id) -> void`

- [ ] **Step 1: Failing tests** (`test/groups.test.js`)
  - `switchTo collapses others and expands target`: groups for `🎮 娱乐`(collapsed) and `💻 Code`(active tab inside) → switch to 娱乐 → 娱乐 `collapsed:false` & has active tab; Code `collapsed:true`.
  - `switchTo creates a tab when target has no group`: switch to `🛒 购物` → one new group titled `🛒 购物`, its tab active, others collapsed.
  - `switchTo leaves non-Space groups alone`: a group titled `random` keeps its collapsed state.
  - `openPin focuses tab ignoring hash and trailing slash`: open tab `https://leetcode.com/#x` in Code group → `openPin(..., "https://leetcode.com")` → no new tab, that tab active.
  - `openPin creates tab in group`: new tab with url, `groupId` = Code group.
  - `adoptTab skips pinned and grouped tabs`; `adoptTab groups loose tab`.
  - `state round-trip per window`: window 1 and 2 store different ids.
- [ ] **Step 2: Run** `npm test` → FAIL
- [ ] **Step 3: Implement** `groups.js`, `state.js`
- [ ] **Step 4: Run** `npm test` → PASS

---

### Task 4: Drag & drop index math

**Files:**
- Create: `src/lib/dnd.js`, `test/dnd.test.js`

**Interfaces:**
- Produces: `dropIndex(clientY: number, rects: {top:number, height:number}[]) -> number` — index to insert at: first `i` where `clientY < top + height/2`, else `rects.length`.

- [ ] **Step 1: Failing tests**: rects `[{top:0,height:20},{top:20,height:20}]`: y=5→0, y=15→1, y=35→2, empty rects→0.
- [ ] **Step 2: Run** → FAIL; **Step 3: Implement**; **Step 4: Run** → PASS

---

### Task 5: Background worker + side panel UI

**Files:**
- Create: `src/background.js`, `src/sidepanel/index.html`, `src/sidepanel/sidepanel.js`, `src/sidepanel/sidepanel.css`

**Interfaces:**
- Consumes: everything from Tasks 1–4 with `api = chrome` (or `{tabs: chrome.tabs, tabGroups: chrome.tabGroups}`)

Behavior:
- `background.js`: on install/startup `chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true})`; `chrome.tabs.onCreated` → read current Space for `tab.windowId`, `adoptTab`. Ignore if no current Space.
- Side panel layout (top→bottom): header = current Space emoji+name (double-click to rename via `prompt`, also renames group); **Pins** list; divider; **Open tabs** list (tabs in current Space group, click → activate, × → close); "＋ 收藏当前页" button; bottom bar = emoji per Space + `＋` (new Space via `prompt`, default `"📁 New"`). Right-click on a bottom emoji → `confirm` delete.
- Pin row: favicon via `chrome://favicon`-free approach: `https://www.google.com/s2/favicons?domain=<host>&sz=32`; click → `openPin`; hover × → `removePin`.
- Drag: open-tab rows `draggable`, dataTransfer `application/x-tab` = `{title,url}`; pin rows `draggable`, `application/x-pin` = pinId. Drop on Pins list → `dropIndex` → `addPin` or `movePin`. Show a 2px insertion line during dragover.
- Re-render on `chrome.bookmarks.on*`, `chrome.tabs.onUpdated/onRemoved/onActivated/onCreated`, `chrome.tabGroups.onUpdated`. Debounce 50ms.
- First load: `ensureRoot`; if no Spaces exist, create `💻 Code`; if no current Space, use first.
- Styling: compact, system font, light/dark via `prefers-color-scheme`; active emoji in bottom bar has a highlighted rounded background.

- [ ] **Step 1: Implement** the four files.
- [ ] **Step 2: Run** `npm test` → still PASS (lib untouched).
- [ ] **Step 3: Manual check in Chrome** (user or agent with browser): Load unpacked → click action → panel opens with `💻 Code`; add Space `🎮 娱乐`; open YouTube in 娱乐; switch to Code → 娱乐 group collapses, YouTube not reloaded on switching back; drag an open tab into Pins → bookmark appears in Bookmarks Bar › Spaces › 🎮 娱乐 at drop position; reorder pins by drag; new tab (Cmd+T) joins current Space's group.

---

## Self-review notes
- Spec coverage: data/folders (T2), groups/switch/collapse (T3), new tab adopt (T3+T5), pin open/focus (T3), sidebar ops create/rename/delete/save-current (T5), drag pin + reorder (T4+T5), state (T3), MV3 no-build (T1). Manual migration from Dia is out of code scope.
- Deviation from spec flagged: empty Space opens one New Tab (Review Focus #1).
