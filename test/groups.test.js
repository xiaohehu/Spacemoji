import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTabsApi, makeStorage, makeBookmarks } from "./fakes.js";
import { GROUP_COLORS, findGroup, switchTo, openPin, adoptTab, renameGroup, moveTabToSpace, openFavorite, pinTab, unpinIntoSpace, refillSpace } from "../src/lib/groups.js";
import { ensureRoot, createSpace, addPin, movePin, listFavorites } from "../src/lib/bookmarks.js";
import { bind, getBindings } from "../src/lib/pinTabs.js";
import { getCurrentSpaceId, setCurrentSpaceId } from "../src/lib/state.js";

const W = 1;
const code = { id: "a", title: "💻 Code", emoji: "💻", name: "Code", index: 0 };
const fun = { id: "b", title: "🎮 娱乐", emoji: "🎮", name: "娱乐", index: 1 };
const shop = { id: "c", title: "🛒 购物", emoji: "🛒", name: "购物", index: 2 };
const spaces = [code, fun, shop];

async function mkGroup(api, title, urls, { collapsed = false } = {}) {
  const tabs = [];
  for (const url of urls) tabs.push(await api.tabs.create({ windowId: W, url, active: false }));
  const gid = await api.tabs.group({ tabIds: tabs.map((t) => t.id), createProperties: { windowId: W } });
  await api.tabGroups.update(gid, { title, color: "blue", collapsed });
  return { gid, tabs };
}

test("switchTo collapses others and expands target", async () => {
  const api = makeTabsApi({ windowId: W });
  const f = await mkGroup(api, fun.title, ["https://a.com/"], { collapsed: true });
  const c = await mkGroup(api, code.title, ["https://b.com/"]);
  await api.tabs.update(c.tabs[0].id, { active: true });
  await switchTo(api, W, fun, spaces);
  assert.equal((await api.tabGroups.get(f.gid)).collapsed, false);
  assert.equal((await api.tabs.get(f.tabs[0].id)).active, true);
  assert.equal((await api.tabGroups.get(c.gid)).collapsed, true);
});

test("switchTo creates a tab when target has no group", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://b.com/"]);
  await api.tabs.update(c.tabs[0].id, { active: true });
  await switchTo(api, W, shop, spaces);
  const gs = await api.tabGroups.query({ windowId: W, title: shop.title });
  assert.equal(gs.length, 1);
  assert.equal(gs[0].color, GROUP_COLORS[2]);
  const inGroup = await api.tabs.query({ groupId: gs[0].id });
  assert.equal(inGroup.length, 1);
  assert.equal(inGroup[0].active, true);
  assert.equal((await api.tabGroups.get(c.gid)).collapsed, true);
});

test("switchTo leaves non-Space groups alone", async () => {
  const api = makeTabsApi({ windowId: W });
  const r = await mkGroup(api, "random", ["https://r.com/"], { collapsed: true });
  const r2 = await mkGroup(api, "random2", ["https://r2.com/"]);
  await mkGroup(api, fun.title, ["https://a.com/"]);
  await switchTo(api, W, fun, spaces);
  assert.equal((await api.tabGroups.get(r.gid)).collapsed, true);
  assert.equal((await api.tabGroups.get(r2.gid)).collapsed, false);
});

const mkPin = (url) => ({ id: "p1", title: "P", url });

test("openPin activates bound tab and returns its id", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://elsewhere.com/page"]);
  const id = await openPin(api, W, code, mkPin("https://leetcode.com/"), c.tabs[0].id);
  assert.equal(id, c.tabs[0].id);
  assert.equal((await api.tabs.query({})).length, 1);
  assert.equal((await api.tabs.get(id)).active, true);
});

test("openPin creates tab at bookmark URL when bound tab is gone", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://a.com/"]);
  const id = await openPin(api, W, code, mkPin("https://new.com/x"), 999);
  const t = await api.tabs.get(id);
  assert.equal(t.url, "https://new.com/x");
  assert.equal(t.groupId, c.gid);
  assert.equal((await api.tabs.query({})).length, 2);
});

test("openPin without boundTabId creates tab", async () => {
  const api = makeTabsApi({ windowId: W });
  const id = await openPin(api, W, fun, mkPin("https://new.com/x"));
  const g = await findGroup(api, W, fun);
  assert.ok(g);
  assert.equal(g.color, GROUP_COLORS[1]);
  assert.equal((await api.tabs.get(id)).groupId, g.id);
});

test("adoptTab skips pinned and grouped tabs", async () => {
  const api = makeTabsApi({ windowId: W });
  const p = await api.tabs.create({ windowId: W, pinned: true });
  await adoptTab(api, p, code);
  const c = await mkGroup(api, fun.title, ["https://a.com/"]);
  const g = await api.tabs.get(c.tabs[0].id);
  await adoptTab(api, g, code);
  assert.equal((await api.tabs.get(p.id)).groupId, -1);
  assert.equal((await api.tabs.get(c.tabs[0].id)).groupId, c.gid);
  assert.equal(await findGroup(api, W, code), null);
});

test("adoptTab does nothing when the tab was grouped after the caller read it", async () => {
  const api = makeTabsApi({ windowId: W });
  const t = await api.tabs.create({ windowId: W, url: "https://x.com/", active: false });
  const stale = await api.tabs.get(t.id);
  const f = await mkGroup(api, fun.title, ["https://a.com/"]);
  await api.tabs.group({ tabIds: [t.id], groupId: f.gid });
  await adoptTab(api, stale, code);
  assert.equal((await api.tabs.get(t.id)).groupId, f.gid);
  assert.equal(await findGroup(api, W, code), null);
});

test("adoptTab groups loose tab", async () => {
  const api = makeTabsApi({ windowId: W });
  const t = await api.tabs.create({ windowId: W, url: "https://x.com/" });
  await adoptTab(api, t, code);
  const g = await findGroup(api, W, code);
  assert.equal((await api.tabs.get(t.id)).groupId, g.id);
  assert.equal(g.color, GROUP_COLORS[0]);
});

test("renameGroup renames", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://a.com/"]);
  await renameGroup(api, W, code.title, "💻 Dev");
  assert.equal((await api.tabGroups.get(c.gid)).title, "💻 Dev");
  await renameGroup(api, W, "nope", "x");
});

test("state round-trip per window", async () => {
  const s = makeStorage();
  assert.equal(await getCurrentSpaceId(s, 1), null);
  await setCurrentSpaceId(s, 1, "a");
  await setCurrentSpaceId(s, 2, "b");
  assert.equal(await getCurrentSpaceId(s, 1), "a");
  assert.equal(await getCurrentSpaceId(s, 2), "b");
});

test("renameGroup only renames exact title matches", async () => {
  const api = makeTabsApi({ windowId: W });
  const a = await mkGroup(api, "💻 Code", ["https://a.com/"]);
  const b = await mkGroup(api, "💻 Code 2", ["https://b.com/"]);
  api.tabGroups.query = async () => [{ id: a.gid, title: "💻 Code" }, { id: b.gid, title: "💻 Code 2" }]; // pattern-style match
  await renameGroup(api, W, "💻 Code", "💻 Dev");
  assert.equal((await api.tabGroups.get(a.gid)).title, "💻 Dev");
  assert.equal((await api.tabGroups.get(b.gid)).title, "💻 Code 2");
});

import { recolorGroup } from "../src/lib/groups.js";

test("new group uses the Space's chosen color over the index default", async () => {
  const api = makeTabsApi({ windowId: W });
  await switchTo(api, W, { ...shop, color: "green" }, spaces);
  const [g] = await api.tabGroups.query({ windowId: W, title: shop.title });
  assert.equal(g.color, "green");
});

test("recolorGroup updates an existing group and is a no-op without one", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://b.com/"]);
  await recolorGroup(api, W, code, "orange");
  assert.equal((await api.tabGroups.get(c.gid)).color, "orange");
  await recolorGroup(api, W, fun, "red"); // no group for fun → nothing thrown
});

test("moveTabToSpace moves an inactive tab into the target group; current Space stays open", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://a.com/", "https://taobao.com/"]);
  const s = await mkGroup(api, shop.title, ["https://jd.com/"], { collapsed: true });
  await api.tabs.update(c.tabs[0].id, { active: true });
  await moveTabToSpace(api, W, c.tabs[1].id, shop, code, spaces);
  assert.equal((await api.tabs.get(c.tabs[1].id)).groupId, s.gid);
  assert.equal((await api.tabs.get(c.tabs[0].id)).active, true);
  assert.equal((await api.tabGroups.get(c.gid)).collapsed, false);
  assert.equal((await api.tabGroups.get(s.gid)).collapsed, true);
});

test("moveTabToSpace creates the target group when missing", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://a.com/", "https://taobao.com/"]);
  await api.tabs.update(c.tabs[0].id, { active: true });
  await moveTabToSpace(api, W, c.tabs[1].id, shop, code, spaces);
  const g = await findGroup(api, W, shop);
  assert.ok(g);
  assert.equal((await api.tabs.get(c.tabs[1].id)).groupId, g.id);
  assert.equal(g.collapsed, true);
});

test("moveTabToSpace of the active tab keeps you in the current Space", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://a.com/", "https://taobao.com/"]);
  await api.tabs.update(c.tabs[0].id, { active: true });
  await api.tabs.update(c.tabs[1].id, { active: true });
  await moveTabToSpace(api, W, c.tabs[1].id, shop, code, spaces);
  assert.equal((await api.tabs.get(c.tabs[0].id)).active, true);
  assert.equal((await findGroup(api, W, shop)).collapsed, true);
});

test("moveTabToSpace of the only tab leaves a New Tab in the current Space", async () => {
  const api = makeTabsApi({ windowId: W });
  const c = await mkGroup(api, code.title, ["https://taobao.com/"]);
  await api.tabs.update(c.tabs[0].id, { active: true });
  await moveTabToSpace(api, W, c.tabs[0].id, shop, code, spaces);
  const cg = await findGroup(api, W, code);
  assert.ok(cg, "current Space got a fresh tab");
  const [t] = await api.tabs.query({ windowId: W, groupId: cg.id });
  assert.equal(t.active, true);
});

test("openFavorite creates pinned tab", async () => {
  const api = makeTabsApi({ windowId: W });
  const id = await openFavorite(api, W, { url: "https://mail.google.com/" });
  const t = await api.tabs.get(id);
  assert.equal(t.pinned, true);
  assert.equal(t.groupId, -1);
  assert.equal(t.active, true);
});

test("openFavorite activates bound tab", async () => {
  const api = makeTabsApi({ windowId: W });
  const a = await api.tabs.create({ windowId: W, url: "https://mail.google.com/", pinned: true });
  await api.tabs.create({ windowId: W, url: "https://x.com/" });
  const id = await openFavorite(api, W, { url: "https://mail.google.com/" }, a.id);
  assert.equal(id, a.id);
  assert.equal((await api.tabs.get(a.id)).active, true);
});

test("openFavorite reopens when bound tab gone", async () => {
  const api = makeTabsApi({ windowId: W });
  const id = await openFavorite(api, W, { url: "https://mail.google.com/" }, 999);
  assert.notEqual(id, 999);
  assert.equal((await api.tabs.get(id)).pinned, true);
});

test("pinTab ungroups tab", async () => {
  const api = makeTabsApi({ windowId: W });
  const g = await mkGroup(api, code.title, ["https://a.com/"]);
  await pinTab(api, g.tabs[0].id);
  const t = await api.tabs.get(g.tabs[0].id);
  assert.equal(t.pinned, true);
  assert.equal(t.groupId, -1);
});

test("unpinIntoSpace groups tab into space", async () => {
  const api = makeTabsApi({ windowId: W });
  const t = await api.tabs.create({ windowId: W, url: "https://a.com/", pinned: true });
  await unpinIntoSpace(api, t.id, code);
  const after = await api.tabs.get(t.id);
  assert.equal(after.pinned, false);
  assert.equal((await api.tabGroups.get(after.groupId)).title, code.title);
});

test("pinToFavorite pins bound tab", async () => {
  const api = makeTabsApi({ windowId: W });
  const bm = makeBookmarks();
  const storage = makeStorage();
  const root = await ensureRoot(bm);
  const space = await createSpace(bm, root, code.title);
  const g = await mkGroup(api, code.title, ["https://a.com/"]);
  const tabId = g.tabs[0].id;
  const p1 = await addPin(bm, space.id, { title: "A", url: "https://a.com/" });
  await bind(storage, tabId, p1.id);
  await movePin(bm, p1.id, root);
  await pinTab(api, tabId);
  assert.deepEqual((await listFavorites(bm, root)).map((f) => f.id), [p1.id]);
  const t = await api.tabs.get(tabId);
  assert.equal(t.pinned, true);
  assert.equal(t.groupId, -1);
  assert.deepEqual(await getBindings(storage), { [tabId]: p1.id });
});

test("refillSpace reopens a blank tab when the current Space's last tab closed", async () => {
  const api = makeTabsApi();
  const spaces = [code, fun];
  await switchTo(api, W, fun, spaces); // creates 🎮 group with a New Tab
  await switchTo(api, W, code, spaces); // 💻 group, 🎮 collapsed
  const [only] = await api.tabs.query({ windowId: W, groupId: (await findGroup(api, W, code)).id });
  await api.tabs.remove(only.id); // Chrome jumps to (and expands) the 🎮 tab
  assert.equal(await refillSpace(api, W, code, spaces), true);
  const g = await findGroup(api, W, code);
  const [active] = await api.tabs.query({ windowId: W, active: true });
  assert.equal(active.groupId, g.id);
  assert.equal((await findGroup(api, W, fun)).collapsed, true);
});

test("refillSpace does nothing while the Space still has tabs", async () => {
  const api = makeTabsApi();
  await switchTo(api, W, code, [code]);
  const before = (await api.tabs.query({})).length;
  assert.equal(await refillSpace(api, W, code, [code]), false);
  assert.equal((await api.tabs.query({})).length, before);
});
