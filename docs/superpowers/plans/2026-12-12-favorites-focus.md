# Favorites + Focus Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** (1) Favorites: URL bookmarks at the root of `Spaces` shown as an icon row at the top of the side panel in every Space, opened as Chrome pinned tabs. (2) Focus mode: per-Space switch; a tab in a focused Space that moves to a site not allowed there is replaced by an extension page offering Back / Just this once / Add to allowlist.

**Architecture:** Favorites reuse the bookmark + `pinTabs` binding machinery with `rootId` as the "space" and `pinned:true` tabs. Focus adds pure decision logic (`src/lib/focus.js`), an orchestrator (`src/lib/focusGuard.js`) called from the background's existing per-window `serial` chain before `routeTab`, and an extension page `src/focus/`.

**Tech Stack:** unchanged — MV3, vanilla ES modules, `node --test`, fakes in `test/fakes.js`.

**Spec:** `docs/superpowers/specs/2026-12-11-chrome-spaces-design.md` — section "追加设计（2026-12-12）：常驻 + 专注模式"

## Global Constraints

- Favorites = bookmarks with a `url` directly under the `Spaces` root folder (`rootId`). `listSpaces` (folders only) is unchanged.
- Favorite tabs are Chrome pinned tabs (`pinned: true`), bound via the existing `pinTabs` session map (`{[tabId]: bookmarkId}`).
- Favorite tabs never route, are never adopted into groups (existing `tab.pinned` checks), and are never focus-checked.
- Storage keys (`chrome.storage.local`): `focusSpaces = {[spaceId]: true}`, `focusAllow = {[spaceId]: string[]}` (normalized domains). `chrome.storage.session`: `focusPass = {[tabId]: host}`.
- `autoRoute` default changes from `true` to `false`.
- Focus allows a host when it matches (rules of `domainMatches`, `www.` ignored, subdomains included) any of: the Space's pin hosts, its `routeRules` extra domains, its `focusAllow` list, any favorite's host. Non-http(s) URLs are always allowed.
- A tab whose Space has focus on is never auto-routed (focus wins).
- Block page: `src/focus/index.html?url=<enc>&space=<spaceId>&back=<enc, optional>`; navigation away from it uses `location.replace`.
- All new UI strings in `_locales/en` and `_locales/zh_CN` via `chrome.i18n.getMessage`; pages follow the side panel palette/dark mode tokens.
- No new permissions. Not a git repo: no `git` commands; skip commit steps.

## Review Focus

1. Focus pass must not leak: after "just this once" on youtube.com, moving the tab to leetcode.com and back to youtube.com asks again. Test in Task 2 (`pass is cleared when host changes`).
2. Block-page loop: the block page itself (chrome-extension:// URL) and its `location.replace(url)` after a pass must not be blocked again. Test in Task 2 (`allows non-http and passed host`).
3. Browser restart: pinned favorite tabs restored by Chrome re-bind by URL, not duplicated on click. Test in Task 1 (`reconcile binds restored pinned tab to favorite`).
4. Pin dragged to Favorites keeps its open tab bound and that tab becomes pinned (leaves the group). Test in Task 1 (`pinToFavorite pins bound tab`).
5. Focus on + autoRoute on + site saved in another Space → tab stays (block page or pass), never routed. Test in Task 2 (`focused space skips routing`).

---

### Task 1: Favorites

**Files:**
- Modify: `src/lib/bookmarks.js`, `src/lib/groups.js`, `test/fakes.js`, `test/bookmarks.test.js`, `test/groups.test.js`, `src/sidepanel/index.html`, `src/sidepanel/sidepanel.js`, `src/sidepanel/sidepanel.css`, `_locales/en/messages.json`, `_locales/zh_CN/messages.json`

**Interfaces:**
- Consumes: `addPin/movePin/removePin(api, …)` (bookmarks.js — work with `rootId` as `spaceId`), `bind/unbindPin/reconcile/splitTabs` (pinTabs.js), `adoptTab(api, tab, space)` (groups.js).
- Produces:
  - `bookmarks.js`: `listFavorites(api, rootId) -> Promise<Pin[]>` (URL children of root, in order). Favorites are added/moved/removed with existing `addPin(api, rootId, …)`, `movePin(api, id, rootId, index)`, `removePin`.
  - `groups.js`: `openFavorite(api, windowId, fav, boundTabId?) -> Promise<number>` — bound tab exists → activate, return id; else `tabs.create({windowId, url: fav.url, pinned: true, active: true})`, return id.
  - `groups.js`: `pinTab(api, tabId) -> Promise<void>` = `tabs.update(tabId, {pinned: true})`; `unpinIntoSpace(api, tabId, space) -> Promise<void>` = `tabs.update(tabId, {pinned:false})` then group into `space` (use existing internal `groupInto`).
  - `test/fakes.js`: `tabs.update({pinned:true})` also sets `groupId = -1` and prunes empty groups (real Chrome ungroups pinned tabs).

- [ ] **Step 1: Failing tests**
  - bookmarks: `listFavorites returns root URL bookmarks only` (root has folder "💻 Code" + 2 URL bookmarks → 2 favorites in order; `listSpaces` still returns 1).
  - groups: `openFavorite creates pinned tab` (no bound id → new tab `pinned === true`, `groupId === -1`, active); `openFavorite activates bound tab`; `openFavorite reopens when bound tab gone` (999).
  - groups: `pinTab ungroups tab` (grouped tab → `pinTab` → `pinned`, `groupId -1`); `unpinIntoSpace groups tab into space` (pinned tab → unpinned, in the Space's group titled `space.title`).
  - pinTabs (in `test/pinTabs.test.js`): `reconcile binds restored pinned tab to favorite` — `reconcile(storage, [{id:3,url:"https://mail.google.com/mail/u/0/#inbox",pinned:true}], [{id:"f1",url:"https://mail.google.com/mail/u/0/"}])` → `{3:"f1"}`.
  - groups: `pinToFavorite pins bound tab` — scenario using only exported functions: Space pin bookmark p1 bound to grouped tab 5; `movePin(bm, p1, rootId)` + `pinTab(api, 5)` → `listFavorites` contains p1, tab 5 pinned and ungrouped, binding `{5:p1}` unchanged.
- [ ] **Step 2:** `npm test` → new tests FAIL.
- [ ] **Step 3: Implement** lib functions + fake change.
- [ ] **Step 4: Side panel UI**
  - `index.html`: add `<section id="favs-section"><ul id="favs" class="favs"></ul></section>` above `<header>`.
  - `render()`: also when there are no Spaces. `favs = listFavorites(bm, rootId)`; `pinned = chrome.tabs.query({windowId, pinned: true})`; `bindings = reconcile(chrome.storage, pinned, favs)` (separate call from the Space reconcile; wrap in try/catch like the existing one); `splitTabs(pinned, favs, bindings).pinTab`.
  - Each favorite = a square tile button (favicon 20px, `title` attr = bookmark title): classes `open`/`active`/`dim` like pin rows; click → `openFavorite` then `bind`; hover on open tile shows small × → `chrome.tabs.remove(tabId)`; draggable with type `application/x-fav`, data = bookmark id.
  - Empty → one `li.empty` with i18n `dragToFavorite` ("Drag a tab here to keep it in every Space" / "拖标签到这里，在每个 Space 都能用").
  - Drop on `#favs` (accept `application/x-tab`, `application/x-pin`, `application/x-fav`; index from horizontal position — compute with `dropIndex(clientX, rects.map(r => ({top: r.left, bottom: r.right})))` or an equivalent x-axis helper):
    - x-fav → `movePin(bm, id, rootId, idx)`.
    - x-tab → `addPin(bm, rootId, {title,url}, idx)`, `bind`, `pinTab`.
    - x-pin → `movePin(bm, pinId, rootId, idx)`; if bound tab exists → `pinTab`.
  - Open Tabs section drop also accepts `application/x-fav`: `removePin` + `unbindPin`; if it had a bound tab → `unpinIntoSpace(gapi, tabId, current)` (skip when no current Space).
  - CSS: `.favs` flex-wrap row, gap 6px, tiles 32×32 rounded with `--line` border; `.open` dot (reuse pin dot styling), `.active` accent border, `.dim` opacity .65; drop highlight like other drop targets.
- [ ] **Step 5: Run** `npm test` → PASS; `node --check src/sidepanel/sidepanel.js`.
- [ ] **Step 6: Manual checklist into report**: drag Gmail tab into row → becomes pinned tab at left of tab strip, tile shows dot; switch Space → tile still there, Gmail tab still visible; × closes tab, tile dims; click → reopens pinned; drag tile to Open Tabs → bookmark gone, tab unpinned into current Space; reorder tiles; bookmark manager shows favorites directly under Spaces.

---

### Task 2: Focus core (logic + background)

**Files:**
- Create: `src/lib/focus.js`, `src/lib/focusGuard.js`, `test/focus.test.js`, `test/focusGuard.test.js`
- Modify: `src/lib/state.js`, `test/state.test.js`, `src/background.js`

**Interfaces:**
- Consumes: `hostOf`, `domainMatches`, `spaceDomains`, `normalizeDomain` (route.js); `listSpaces/listPins/listFavorites/ensureRoot` (bookmarks.js); `getCurrentSpaceId`, `getRouteRules` (state.js); `NO_GROUP` (groups.js).
- Produces:
  - `state.js`: `getFocusSpaces(storage) -> Promise<Record<string,true>>`; `setFocus(storage, spaceId, on: boolean)` (off deletes key); `getFocusAllow(storage) -> Promise<Record<string,string[]>>`; `setFocusAllow(storage, spaceId, domains: string[])` (empty deletes); `addFocusAllow(storage, spaceId, domain)` (normalizes via `normalizeDomain`, dedupes, ignores invalid); `getFocusPass(storage) -> Promise<Record<string,string>>` and `setFocusPass(storage, tabId, host|null)` (null deletes) on `storage.session`. `getAutoRoute` default → `false`.
  - `focus.js` (pure): `focusAllows(url, allowedDomains: string[]) -> boolean` — true for non-http(s)/invalid; else any `domainMatches(rule, host)`.
  - `focusGuard.js`: `checkFocus({tabsApi, bookmarks, storage}, tab) -> Promise<{spaceId, focused: boolean, blocked: boolean, host}>`:
    1. `tab.pinned` or non-http(s) URL (`tab.url || tab.pendingUrl`) → `{focused:false, blocked:false}`.
    2. Space of tab: grouped → space whose `title === group.title`; ungrouped → `getCurrentSpaceId(storage, tab.windowId)`. None, or not in `focusSpaces` → `focused:false`.
    3. Pass: `focusPass[tab.id] === host` → allowed; if a pass exists for a different host → delete it.
    4. Allowed list = `spaceDomains(...)[spaceId]` ∪ `focusAllow[spaceId]` ∪ hosts of favorites. `blocked = !focusAllows(url, list)` (and no pass).
  - `focusGuard.js`: `blockPageUrl(base, {url, spaceId, back}) -> string` — `base + "?url=…&space=…" (+ "&back=…" when back)` with `encodeURIComponent`.
- `background.js` onUpdated job (still inside `serial`, still gated by `hostChanged`): `const r = await checkFocus(...)`; if `r.blocked` → `tabs.update(tab.id, {url: blockPageUrl(chrome.runtime.getURL("src/focus/index.html"), {url, spaceId, back: lastAllowed.get(tabId)})})`, return; record `lastAllowed.set(tabId, url)` for http(s) urls; if `!r.focused` → existing `routeTab`. `tabs.onRemoved` also deletes `lastAllowed` entry and `setFocusPass(storage, tabId, null)`.

- [ ] **Step 1: Failing tests**
  - `focus.test.js`: `focusAllows allows chrome:// and invalid`; `matches www and subdomain` (`["youtube.com"]` allows `https://www.youtube.com/x`, `https://m.youtube.com`; blocks `https://notyoutube.com`).
  - `state.test.js`: focus spaces round-trip (on/off deletes); `addFocusAllow normalizes and dedupes` (`"https://WWW.YouTube.com/watch"` twice → `["youtube.com"]`; `"hello world"` ignored); pass set/clear; `getAutoRoute defaults to false` (update the existing default-true test).
  - `focusGuard.test.js` (fakes; Space "💻 Code" with pin `https://leetcode.com/`, focus on, group exists):
    - `blocks unsaved site in focused space` (grouped tab → `https://www.bilibili.com/` → blocked, focused).
    - `allows own pin domain and subdomain` (`https://leetcode.com/problems/x` and `https://www.leetcode.com/` allowed).
    - `allows favorites and allowlist` (favorite `https://mail.google.com/` under root → allowed; `focusAllow` youtube.com → allowed).
    - `allows non-http and passed host` (`chrome://newtab/` allowed; pass `{[id]:"youtube.com"}` → youtube allowed).
    - `pass is cleared when host changes` (pass youtube.com, tab now at github.com → pass deleted; then youtube again → blocked).
    - `ungrouped tab uses current space`; `pinned tab never checked`; `unfocused space not blocked`.
    - `blockPageUrl encodes params` (and omits back when undefined).
  - `focused space skips routing` (Review Focus 5): `reports focused for allowed tab in focused space` → `{focused:true, blocked:false}`; background skips `routeTab` when `focused`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement** state, focus.js, focusGuard.js, background wiring.
- [ ] **Step 4: Run** `npm test` → PASS; `node --check src/background.js`.

---

### Task 3: Focus UI (block page, panel toggle, settings)

**Files:**
- Create: `src/focus/index.html`, `src/focus/focus.js`, `src/focus/focus.css`
- Modify: `src/sidepanel/sidepanel.js`, `src/sidepanel/sidepanel.css`, `src/options/index.html`, `src/options/options.js`, `src/options/options.css`, `_locales/en/messages.json`, `_locales/zh_CN/messages.json`

**Interfaces:**
- Consumes (Task 2): `getFocusSpaces`, `setFocus`, `getFocusAllow`, `setFocusAllow`, `addFocusAllow`, `setFocusPass`; `hostOf` (route.js); `listSpaces`, `ensureRoot`.

- [ ] **Step 1: Block page** `src/focus/`: reads `url`, `space`, `back` from `location.search`. Shows title `🎯 {focusOn}: {emoji name}` and line `{host} {notInSpace}`; buttons:
  - Back: `back` present → `location.replace(back)`; else close own tab via `chrome.tabs.getCurrent()` → if it's the only tab in its window create a new tab first → `chrome.tabs.remove`.
  - Just this once: `setFocusPass(chrome.storage, tab.id, hostOf(url))` → `location.replace(url)`.
  - Add to allowlist: `addFocusAllow(chrome.storage, space, hostOf(url))` → `location.replace(url)`.
  - Missing/invalid `url` → show only Back. Page `<title>` localized; centered card; palette + dark mode tokens as in options.css.
- [ ] **Step 2: Side panel**: Space menu gets a toggle item `🎯 {focusMode}` with a check mark when on → `setFocus`; bar emoji of a focused Space gets class `focus` (CSS `::after` small 🎯 at top-right). Re-render on `chrome.storage.onChanged` for `focusSpaces`.
- [ ] **Step 3: Settings page**: each Space card gets a "Focus mode" checkbox and an "Allowlist" chip list (remove ×, add input reusing the extra-domain add behavior via `addFocusAllow`). Re-render on `focusSpaces`/`focusAllow` storage changes. Update the auto-switch hint text if it states the default.
- [ ] **Step 4: i18n** keys (en / zh_CN): `focusMode` (Focus mode / 专注模式), `focusOn` (Focusing / 专注中), `notInSpace` (isn't one of this Space's sites / 不在这个 Space 的网站里), `focusBack` (Back / 返回), `focusOnce` (Just this once / 仅这次打开), `focusAllow` (Add to allowlist / 加入白名单), `allowlist` (Allowlist / 白名单), `focusHint` (Sites outside this Space ask before opening. / 打开不属于这个 Space 的网站前会先问你。), `focusPageTitle` (Focus mode / 专注模式).
- [ ] **Step 5: Run** `npm test` → PASS; `node --check` on all three page scripts.
- [ ] **Step 6: Manual checklist into report**: turn on 🎯 for 💻 → emoji badge; open bilibili in 💻 → block page; Back returns; Just this once → loads, click around bilibili fine, go to github then back to bilibili → asked again; Add to allowlist → never asked, appears in settings; Gmail favorite allowed; autoRoute on + youtube saved in 🎮 → still blocked/passed, never moved.
