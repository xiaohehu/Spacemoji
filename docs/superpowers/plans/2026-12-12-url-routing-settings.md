# URL Routing + Settings Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tabs that navigate to a site saved in another Space move into that Space automatically (toggleable), configured from a settings page that opens on first install.

**Architecture:** Pure matching logic in `src/lib/route.js`; settings persistence in `src/lib/state.js`; the tab-moving decision in `src/lib/router.js` (API-injected, tested with fakes) called from `background.js` on `tabs.onUpdated`. A new options page `src/options/` (HTML/JS/CSS) edits rules, the toggle, shortcuts, and imports bookmarks as pins.

**Tech Stack:** unchanged — MV3, vanilla ES modules, no build, `node --test` with `test/fakes.js`.

**Spec:** `docs/superpowers/specs/2026-12-11-chrome-spaces-design.md` — section "追加设计（2026-12-12）：网址归位 + 设置页"

## Global Constraints

- Only saved sites route: rules = hosts of each Space's pins + that Space's extra domains. Unsaved sites never move.
- Domain match ignores a leading `www.`; rule `taobao.com` matches `taobao.com` and any subdomain (`item.taobao.com`), never `nottaobao.com`.
- A host matched by two or more Spaces → no routing (conflict).
- Active tab → moved into the target Space's group AND the window switches to that Space (`setCurrentSpaceId` + `switchTo`). Background (inactive) tab → moved into target group, target group collapsed, current Space untouched.
- Never route: pin-bound tabs, tabs in non-`normal` windows, `tab.pinned` tabs, tabs already in the target Space's group, non-http(s) URLs, or when `autoRoute` is off.
- Storage (`chrome.storage.local`): `routeRules = { [spaceId]: string[] }` (normalized domains), `autoRoute: boolean` default `true`.
- Import from bookmarks (A) **copies** bookmarks into the Space folder via `addPin`; originals untouched; the `Spaces` root folder and its descendants are excluded from the picker.
- First install (`onInstalled` reason `"install"`) opens the settings page. Entry points: `options_ui` (`open_in_tab: true`) and a "Settings" item in the side panel's right-click Space menu.
- All new UI strings in `_locales/en` and `_locales/zh_CN`, accessed via `chrome.i18n.getMessage`; settings page follows the side panel's palette/dark mode (`--bg`, `--fg`, `--accent`, `--line` tokens).
- No new permissions. Not a git repo: no `git` commands; skip commit steps.

## Review Focus

1. Same-domain navigation inside a tab already in the correct Space (e.g. clicking around LeetCode in 💻) → nothing happens, no re-switch loop. Test in Task 2 (`no-op when already in target group`).
2. `chrome://newtab`, `about:blank`, `file://` and invalid URLs → never route, never throw. Test in Task 1 (`hostOf rejects non-http urls`).
3. Rules left behind for a deleted Space id → ignored, not routed to a ghost Space. Test in Task 1 (`routeFor ignores rules of unknown spaces`).
4. User types `https://WWW.Taobao.com/item?id=1` or ` jd.com ` into the extra-domain box → stored as `taobao.com` / `jd.com`; duplicates not added; garbage (`hello world`) rejected. Test in Task 1 (`normalizeDomain` cases).
5. A freshly created ungrouped tab (⌘+click, still ungrouped before the 300 ms adopt) going to a routed site → lands in the target Space, not the current one. Test in Task 2 (`routes an ungrouped new background tab`).

---

### Task 1: Matching logic + settings state

**Files:**
- Create: `src/lib/route.js`, `test/route.test.js`
- Modify: `src/lib/state.js`, `test/state.test.js`

**Interfaces:**
- Produces (`route.js`, all pure):
  - `hostOf(url: string) -> string|null` — lowercase hostname without leading `www.`; `null` unless protocol is `http:`/`https:` or URL is invalid.
  - `normalizeDomain(input: string) -> string|null` — accepts a bare domain or a URL, trims, lowercases, strips `www.`; returns `null` unless it has at least one dot and only `[a-z0-9.-]` characters.
  - `domainMatches(rule: string, host: string) -> boolean` — `host === rule || host.endsWith("." + rule)`.
  - `spaceDomains(spaces, pinsBySpace: Record<spaceId, Pin[]>, extraRules: Record<spaceId, string[]>) -> Record<spaceId, string[]>` — per Space: pin hosts (via `hostOf`) ∪ extra rules, deduped; only for ids in `spaces`.
  - `routeFor(url, spaces, pinsBySpace, extraRules) -> spaceId|null` — the single Space whose domains match `hostOf(url)`; `null` for none or ≥2.
  - `conflicts(spaces, pinsBySpace, extraRules) -> Array<{domain: string, spaceIds: string[]}>` — domains listed (exact string) by ≥2 Spaces.
- Produces (`state.js`): `getRouteRules(storage) -> Record<spaceId,string[]>` (default `{}`), `setRouteRules(storage, spaceId, domains: string[])` (empty array deletes the key), `getAutoRoute(storage) -> boolean` (default `true`), `setAutoRoute(storage, on: boolean)`.

- [ ] **Step 1: Failing tests** `test/route.test.js` (spaces `code={id:"a"}`, `shop={id:"c"}`):
  - `hostOf rejects non-http urls`: `chrome://newtab/`, `about:blank`, `file:///x`, `not a url` → `null`; `https://WWW.LeetCode.com/problems/x` → `"leetcode.com"`.
  - `normalizeDomain`: `"https://WWW.Taobao.com/item?id=1"`→`"taobao.com"`, `" jd.com "`→`"jd.com"`, `"hello world"`→`null`, `"localhost"`→`null`.
  - `domainMatches`: (`taobao.com`,`item.taobao.com`) true; (`taobao.com`,`nottaobao.com`) false.
  - `routeFor matches pin hosts and subdomains`: pins `{a:[{url:"https://leetcode.com/"}]}` → `routeFor("https://leetcode.com/problems/two-sum", …)` = `"a"`.
  - `routeFor uses extra rules`: extra `{c:["taobao.com"]}` → `"https://item.taobao.com/x"` = `"c"`.
  - `routeFor returns null for unsaved sites and conflicts`: unsaved host → `null`; `taobao.com` in both a (extra) and c (pin) → `null`.
  - `routeFor ignores rules of unknown spaces`: extra `{zzz:["taobao.com"]}` → `null`.
  - `conflicts lists shared domains`: → `[{domain:"taobao.com", spaceIds:["a","c"]}]`.
- [ ] **Step 2: Failing tests** in `test/state.test.js`: `route rules round-trip and empty deletes`; `autoRoute defaults to true and round-trips false`.
- [ ] **Step 3: Run** `npm test` → new tests FAIL (missing exports).
- [ ] **Step 4: Implement** `route.js` and the four `state.js` functions (keys `routeRules`, `autoRoute`).
- [ ] **Step 5: Run** `npm test` → all PASS.

---

### Task 2: Router + background wiring

**Files:**
- Create: `src/lib/router.js`, `test/router.test.js`
- Modify: `src/background.js`

**Interfaces:**
- Consumes: Task 1 (`routeFor`, `getRouteRules`, `getAutoRoute`); existing `listSpaces`, `listPins`, `ensureRoot` (bookmarks.js), `getBindings` (pinTabs.js), `getCurrentSpaceId`, `setCurrentSpaceId`, `withColors` (state.js), `findGroup`, `switchTo`, `moveTabToSpace(api, windowId, tabId, target, current, spaces)`, `NO_GROUP` (groups.js).
- Produces: `routeTab(env: {tabsApi: {tabs, tabGroups}, bookmarks, storage}, tab) -> Promise<spaceId|null>` — returns the Space id it moved the tab into, else `null`. `tab` is a fresh `tabs.get` result. Window-type check stays in background.js (fakes have no windows API).

Behavior: bail if `!getAutoRoute`, `tab.pinned`, tab id is a key in `getBindings`, or `routeFor(tab.pendingUrl || tab.url, …)` is null. Find target Space; bail if the tab's group is the target's group (`findGroup`). Active tab → `setCurrentSpaceId(storage, windowId, target.id)` then `moveTabToSpace(api, windowId, tab.id, target, target, spaces)`. Inactive tab → `moveTabToSpace(api, windowId, tab.id, target, null, spaces)` then collapse the target group (current Space untouched).

- [ ] **Step 1: Failing tests** `test/router.test.js` using `makeTabsApi`, `makeBookmarks`, `makeStorage`, Spaces 💻 (pin `https://leetcode.com/`) and 🛒 (extra rule `taobao.com`), current = 💻:
  - `active tab navigating to a routed site moves and switches`: active 💻 tab at `https://item.taobao.com/1` → returns 🛒 id; tab in 🛒 group, still active; 🛒 group expanded, 💻 group collapsed; `getCurrentSpaceId` = 🛒.
  - `background tab moves silently`: inactive 💻 tab → in 🛒 group; 🛒 group collapsed; previously active 💻 tab still active; current still 💻.
  - `routes an ungrouped new background tab`: ungrouped inactive tab at taobao → in 🛒 group.
  - `no-op when already in target group`: 🛒 tab at taobao → `null`, nothing changes.
  - `no-op for unsaved site / autoRoute off / bound tab / pinned tab / conflict`: each returns `null` and tab's `groupId` unchanged.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `router.js`.
- [ ] **Step 4: Wire** `background.js`: `chrome.tabs.onUpdated` listener; only when `changeInfo.url` is set; skip if `(await chrome.windows.get(tab.windowId)).type !== "normal"`; call `routeTab` in try/catch (silent). Also `chrome.runtime.onInstalled` with `reason === "install"` → `chrome.runtime.openOptionsPage()`.
- [ ] **Step 5: Run** `npm test` → PASS; `node --check src/background.js` → no output.

---

### Task 3: Settings page

**Files:**
- Create: `src/options/index.html`, `src/options/options.js`, `src/options/options.css`, `src/lib/bookmarkTree.js`, `test/bookmarkTree.test.js`
- Modify: `manifest.json` (`"options_ui": {"page": "src/options/index.html", "open_in_tab": true}`), `_locales/en/messages.json`, `_locales/zh_CN/messages.json`, `src/sidepanel/sidepanel.js` (Space menu: "Settings" button → `chrome.runtime.openOptionsPage()`)

**Interfaces:**
- Consumes: Task 1 (`spaceDomains`, `conflicts`, `normalizeDomain`, `getRouteRules`, `setRouteRules`, `getAutoRoute`, `setAutoRoute`); `ensureRoot`, `listSpaces`, `listPins`, `addPin`.
- Produces (`bookmarkTree.js`, pure): `importableTree(tree: BookmarkTreeNode[], excludeId: string) -> Array<{id, title, url?, children?}>` — same shape as `chrome.bookmarks.getTree()` but with the node `excludeId` (Spaces root) and its subtree removed, and empty folders dropped.

Page sections (top → bottom), all strings i18n:
1. **Shortcuts** — `chrome.commands.getAll()` list (`_execute_action` + `space-1…9`, show "Not set"/"未设置" when blank); button "Change shortcuts" → `chrome.tabs.create({url: "chrome://extensions/shortcuts"})`; note "In the side panel: Alt+1–9" (Mac `⌥1–9`).
2. **Auto-switch** — checkbox bound to `autoRoute`, with one-line explanation.
3. **Spaces** — one card per Space: emoji + name; "From pins" read-only domain chips; "Extra domains" chips with × and an input + Add (`normalizeDomain`; invalid → red shake; duplicate → ignored); chips listed in `conflicts` rendered red with tooltip naming the other Space.
4. **Add from bookmarks** — collapsible tree from `importableTree(await chrome.bookmarks.getTree(), rootId)` with checkboxes on bookmarks; Space `<select>`; "Add as pins" → `addPin` for each checked, then re-render section 3 and clear checks.
- Re-render on `chrome.bookmarks.on*` and `chrome.storage.onChanged`.

- [ ] **Step 1: Failing test** `test/bookmarkTree.test.js`: `importableTree drops the Spaces folder and empty folders` — tree with Bookmarks Bar → [Spaces(id "S") → [Code → pin], Dev(empty), "Taobao" url], Other → [Folder → ["JD" url]] → result has no node with id `S`, no `Dev`, keeps Taobao and Folder/JD.
- [ ] **Step 2: Run** `npm test` → FAIL; **Step 3: Implement** `bookmarkTree.js`; **Step 4: Run** → PASS.
- [ ] **Step 5: Build** the page, manifest entry, i18n keys, side panel menu item.
- [ ] **Step 6: Verify** `node --check` on `src/options/options.js` and `src/sidepanel/sidepanel.js`; `python3 -c "import json;[json.load(open(f)) for f in ['manifest.json','_locales/en/messages.json','_locales/zh_CN/messages.json']]"` succeeds; every `getMessage` key used in `src/options/` and `src/sidepanel/` exists in both locale files.
- [ ] **Step 7: Manual checklist into report**: first install opens page; toggle persists; add `taobao.com` to 🛒 → open taobao in 💻 → tab jumps to 🛒; same domain in two Spaces shows red; import a bookmark → appears in that Space's Pins; Change shortcuts opens Chrome's page; zh UI when Chrome is Chinese.
