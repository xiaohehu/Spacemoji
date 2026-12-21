# 0.1.3 Implementation Plan: windows, tab-group import, Space reordering

**Spec:** `docs/superpowers/specs/2026-12-21-windows-import-reorder-design.md`

**Execution:** native, in this session. Write tests first. `npm test` must pass after every task, and the whole release ends with an end-to-end run in Chrome for Testing.

## Global constraints
- Plain ES modules, no build step. Chrome APIs are passed in, so tests can use `test/fakes.js`.
- Every new string gets all 8 locales: en, zh_CN, zh_TW, ja, ko, fr, de, es.
- No new permissions.
- Version 0.1.3 in `manifest.json` and `package.json`.

## Tasks

### 1. Window model in the libraries
- `test/fakes.js`:
  - `makeTabsApi` also returns `windows: { get, update }`.
  - Add `tabs.move(id, { windowId, index })`. Moving a tab to another window ungroups it.
- `state.js`:
  - `getCurrentSpaceId` reads only the per-window key and returns `null` when there is none.
  - `setCurrentSpaceId(storage, windowId, null)` clears it.
- New `src/lib/spaces.js`:
  - `findSpaceGroupAnywhere(api, windowId, space)`: the group in this window first, else one in another window, else null.
  - `activateSpace({ tabsApi, storage }, windowId, space, spaces)`: returns the window id the Space ended up in.
  - `currentAfterActivation(tab, groupTitle, spaces)`: returns a Space id, `null` (none), or `undefined` (keep).
- `groups.js` `moveTabToSpace`: if the target's group is only in another window, move the tab there and join that group.
- `router.js`: return `null` when the target Space's group is in another window.
- Tests cover each rule in the spec.

### 2. Wire the window model into the background and panel
- `background.js`:
  - A `fresh` set of newly created tab ids.
  - `syncCurrent` uses `currentAfterActivation` and skips tabs in `fresh`.
  - `adopt` uses only the window's own current Space.
  - `switchToNth` uses `activateSpace`.
  - On startup, sync each window's active tab.
- Side panel:
  - `loadState` has no fallback to the first Space. It derives the Space from the active tab's group, otherwise shows the "pick a Space" state.
  - The bar, Alt+digit and a new Space go through `activateSpace`.
  - Deleting the current Space clears the window's current Space.

### 3. Reordering the emoji bar
- `bookmarks.js` `moveSpace(api, rootId, spaceId, position)`. `position` is the insert-before index among the Spaces; favorites are ignored.
- The panel makes emoji buttons draggable (`application/x-space`). The bar accepts the drop, and the position comes from the pointer's x.

### 4. Importing tab groups
- New `src/lib/groupImport.js`:
  - `COLOR_EMOJI`
  - `listImportableGroups(env)` returns `[{ id, windowId, title, color, tabCount, suggested }]`.
  - `importGroups(env, items, { pins })`, where `items` is `[{ groupId, title }]`. It returns the created Spaces and throws on a duplicate title.
- Settings page: the `#groups` section, listed first, hidden when empty. It re-renders on tab-group and bookmark events and keeps the user's edits.
- Panel bar: an import button that opens `src/options/index.html#groups` when importable groups exist.
- i18n keys: `chooseSpace`, `importGroups`, `importGroupsHint`, `importGroupsPins`, `importGroupsGo`, `importGroupsDone`, `importGroupsTabs`, `nameTaken`.

### 5. Release
- README (en, zh-CN): usage rows for reordering, importing, and the multi-window behaviour.
- Version 0.1.3, then pack.
- End-to-end check in Chrome for Testing: two windows, a new window with no Space, jumping to the other window, import with pins, and reorder.
