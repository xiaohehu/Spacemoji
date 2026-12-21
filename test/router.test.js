import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTabsApi, makeBookmarks, makeStorage } from "./fakes.js";
import { ensureRoot, createSpace, addPin, listSpaces } from "../src/lib/bookmarks.js";
import { bind } from "../src/lib/pinTabs.js";
import { getCurrentSpaceId, setCurrentSpaceId, setRouteRules, setAutoRoute, withColors } from "../src/lib/state.js";
import { routeTab } from "../src/lib/router.js";

const W = 1;

async function setup() {
  const tabsApi = makeTabsApi({ windowId: W });
  const bookmarks = makeBookmarks();
  const storage = makeStorage();
  const root = await ensureRoot(bookmarks);
  const code = await createSpace(bookmarks, root, "💻 Code");
  const shop = await createSpace(bookmarks, root, "🛒 Shop");
  await addPin(bookmarks, code.id, { title: "LC", url: "https://leetcode.com/" });
  await setRouteRules(storage, shop.id, ["taobao.com"]);
  await setCurrentSpaceId(storage, W, code.id);
  await setAutoRoute(storage, true);
  const env = { tabsApi, bookmarks, storage };
  const mk = async (title, urls, { activeIdx = -1 } = {}) => {
    const tabs = [];
    for (const url of urls) tabs.push(await tabsApi.tabs.create({ windowId: W, url, active: false }));
    const gid = await tabsApi.tabs.group({ tabIds: tabs.map((t) => t.id), createProperties: { windowId: W } });
    await tabsApi.tabGroups.update(gid, { title, color: "blue" });
    if (activeIdx >= 0) await tabsApi.tabs.update(tabs[activeIdx].id, { active: true });
    return { gid, tabs };
  };
  return { env, tabsApi, bookmarks, storage, code, shop, mk };
}

const fresh = (env, id) => env.tabsApi.tabs.get(id);

test("active tab navigating to a routed site moves and switches", async () => {
  const s = await setup();
  const sh = await s.mk(s.shop.title, ["https://m.com/"]);
  const c = await s.mk(s.code.title, ["https://leetcode.com/", "https://a.com/"], { activeIdx: 1 });
  await s.tabsApi.tabs.update(c.tabs[1].id, { url: "https://item.taobao.com/1" });
  const r = await routeTab(s.env, await fresh(s.env, c.tabs[1].id));
  assert.equal(r, s.shop.id);
  const t = await fresh(s.env, c.tabs[1].id);
  assert.equal(t.groupId, sh.gid);
  assert.equal(t.active, true);
  assert.equal((await s.tabsApi.tabGroups.get(sh.gid)).collapsed, false);
  assert.equal((await s.tabsApi.tabGroups.get(c.gid)).collapsed, true);
  assert.equal(await getCurrentSpaceId(s.storage, W), s.shop.id);
});

test("background tab moves silently", async () => {
  const s = await setup();
  const c = await s.mk(s.code.title, ["https://leetcode.com/", "https://item.taobao.com/1"], { activeIdx: 0 });
  const sh = await s.mk(s.shop.title, ["https://m.com/"]);
  const r = await routeTab(s.env, await fresh(s.env, c.tabs[1].id));
  assert.equal(r, s.shop.id);
  assert.equal((await fresh(s.env, c.tabs[1].id)).groupId, sh.gid);
  assert.equal((await s.tabsApi.tabGroups.get(sh.gid)).collapsed, true);
  assert.equal((await fresh(s.env, c.tabs[0].id)).active, true);
  assert.equal(await getCurrentSpaceId(s.storage, W), s.code.id);
});

test("routes an ungrouped new background tab", async () => {
  const s = await setup();
  const c = await s.mk(s.code.title, ["https://leetcode.com/"], { activeIdx: 0 });
  const sh = await s.mk(s.shop.title, ["https://m.com/"]);
  const t = await s.tabsApi.tabs.create({ windowId: W, url: "https://www.taobao.com/", active: false });
  const r = await routeTab(s.env, await fresh(s.env, t.id));
  assert.equal(r, s.shop.id);
  assert.equal((await fresh(s.env, t.id)).groupId, sh.gid);
  assert.equal((await fresh(s.env, c.tabs[0].id)).active, true);
  assert.equal(await getCurrentSpaceId(s.storage, W), s.code.id);
});

test("no-op when already in target group", async () => {
  const s = await setup();
  const sh = await s.mk(s.shop.title, ["https://item.taobao.com/1"], { activeIdx: 0 });
  assert.equal(await routeTab(s.env, await fresh(s.env, sh.tabs[0].id)), null);
  assert.equal((await fresh(s.env, sh.tabs[0].id)).groupId, sh.gid);
  assert.equal(await getCurrentSpaceId(s.storage, W), s.code.id);
});

test("no-op for unsaved site", async () => {
  const s = await setup();
  const c = await s.mk(s.code.title, ["https://example.org/"], { activeIdx: 0 });
  assert.equal(await routeTab(s.env, await fresh(s.env, c.tabs[0].id)), null);
  assert.equal((await fresh(s.env, c.tabs[0].id)).groupId, c.gid);
});

test("no-op when autoRoute is off", async () => {
  const s = await setup();
  await setAutoRoute(s.storage, false);
  const c = await s.mk(s.code.title, ["https://item.taobao.com/1"], { activeIdx: 0 });
  assert.equal(await routeTab(s.env, await fresh(s.env, c.tabs[0].id)), null);
  assert.equal((await fresh(s.env, c.tabs[0].id)).groupId, c.gid);
});

test("no-op for bound tab", async () => {
  const s = await setup();
  const c = await s.mk(s.code.title, ["https://item.taobao.com/1"], { activeIdx: 0 });
  await bind(s.storage, c.tabs[0].id, "pin1");
  assert.equal(await routeTab(s.env, await fresh(s.env, c.tabs[0].id)), null);
  assert.equal((await fresh(s.env, c.tabs[0].id)).groupId, c.gid);
});

test("no-op for pinned tab", async () => {
  const s = await setup();
  const t = await s.tabsApi.tabs.create({ windowId: W, url: "https://item.taobao.com/1", active: false, pinned: true });
  assert.equal(await routeTab(s.env, await fresh(s.env, t.id)), null);
  assert.equal((await fresh(s.env, t.id)).groupId, -1);
});

test("no-op on conflict", async () => {
  const s = await setup();
  await setRouteRules(s.storage, s.code.id, ["taobao.com"]);
  const c = await s.mk(s.code.title, ["https://item.taobao.com/1"], { activeIdx: 0 });
  assert.equal(await routeTab(s.env, await fresh(s.env, c.tabs[0].id)), null);
  assert.equal((await fresh(s.env, c.tabs[0].id)).groupId, c.gid);
});

test("routes on the committed url, not an unsaved pendingUrl", async () => {
  const s = await setup();
  const sh = await s.mk(s.shop.title, ["https://m.com/"]);
  const t = await s.tabsApi.tabs.create({ windowId: W, url: "https://item.taobao.com/1", pendingUrl: "https://example.org/", active: false });
  assert.equal(await routeTab(s.env, await fresh(s.env, t.id)), s.shop.id);
  assert.equal((await fresh(s.env, t.id)).groupId, sh.gid);
});

test("active routed tab ends up active even if the target group has a newer tab", async () => {
  const s = await setup();
  const c = await s.mk(s.code.title, ["https://leetcode.com/", "https://item.taobao.com/1"], { activeIdx: 1 });
  const sh = await s.mk(s.shop.title, ["https://m.com/"]);
  // Shop's tab is accessed more recently than the routed tab.
  await s.tabsApi.tabs.update(sh.tabs[0].id, { active: true });
  const stale = { ...(await fresh(s.env, c.tabs[1].id)), active: true };
  assert.equal(await routeTab(s.env, stale), s.shop.id);
  const t = await fresh(s.env, c.tabs[1].id);
  assert.equal(t.groupId, sh.gid);
  assert.equal(t.active, true);
  assert.equal((await fresh(s.env, sh.tabs[0].id)).active, false);
  assert.equal(await getCurrentSpaceId(s.storage, W), s.shop.id);
});

test("doesn't route into a Space that is open in another window", async () => {
  const s = await setup();
  const t = await s.tabsApi.tabs.create({ windowId: 2, url: "https://item.taobao.com/1", active: true });
  const other = await s.tabsApi.tabs.create({ windowId: 1, url: "https://x.com/", active: false });
  const gid = await s.tabsApi.tabs.group({ tabIds: [other.id], createProperties: { windowId: 1 } });
  await s.tabsApi.tabGroups.update(gid, { title: s.shop.title });
  assert.equal(await routeTab(s.env, await fresh(s.env, t.id)), null);
  assert.equal((await fresh(s.env, t.id)).windowId, 2);
});
