import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBookmarks, makeTabsApi, makeStorage } from "./fakes.js";

test("bookmarks create/move/remove keep indices contiguous", async () => {
  const b = makeBookmarks();
  const a = await b.create({ parentId: "1", title: "a" });
  const c = await b.create({ parentId: "1", title: "c" });
  await b.create({ parentId: "1", title: "b", index: 1 });
  assert.deepEqual((await b.getChildren("1")).map((n) => n.title), ["a", "b", "c"]);
  await b.move(a.id, { parentId: "1", index: 2 });
  assert.deepEqual((await b.getChildren("1")).map((n) => [n.title, n.index]), [["b", 0], ["a", 1], ["c", 2]]);
  await b.remove(c.id);
  assert.deepEqual((await b.getChildren("1")).map((n) => n.index), [0, 1]);
  const f = await b.create({ parentId: "1", title: "f" });
  await b.create({ parentId: f.id, title: "x", url: "https://x" });
  await assert.rejects(b.remove(f.id));
  await b.removeTree(f.id);
  await assert.rejects(b.get(f.id));
});

test("tabs/groups: group, query, collapse rule", async () => {
  const { tabs, tabGroups } = makeTabsApi();
  const t1 = await tabs.create({ url: "https://a" });
  const t2 = await tabs.create({ url: "https://b" });
  assert.equal((await tabs.query({ active: true })).length, 1);
  const gid = await tabs.group({ tabIds: [t1.id, t2.id], createProperties: { windowId: 1 } });
  assert.equal((await tabs.query({ groupId: gid })).length, 2);
  await assert.rejects(tabGroups.update(gid, { collapsed: true }));
  const t3 = await tabs.create({ url: "https://c" });
  await tabGroups.update(gid, { collapsed: true, title: "x" });
  assert.equal((await tabGroups.get(gid)).collapsed, true);
  assert.equal(t3.groupId, -1);
});

test("storage get/set", async () => {
  const s = makeStorage();
  await s.local.set({ k: 1 });
  assert.deepEqual(await s.local.get("k"), { k: 1 });
  assert.deepEqual(await s.local.get(["z"]), {});
});

test("bookmarks same-parent move uses pre-removal index semantics", async () => {
  const b = makeBookmarks();
  const a = await b.create({ parentId: "1", title: "a" });
  await b.create({ parentId: "1", title: "b" });
  await b.create({ parentId: "1", title: "c" });
  const titles = async () => (await b.getChildren("1")).map((n) => n.title);
  await b.move(a.id, { parentId: "1", index: 3 }); // length => last
  assert.deepEqual(await titles(), ["b", "c", "a"]);
  await b.move(a.id, { parentId: "1", index: 2 }); // old index => no-op
  assert.deepEqual(await titles(), ["b", "c", "a"]);
  await b.move(a.id, { parentId: "1", index: 3 }); // old+1 => no-op
  assert.deepEqual(await titles(), ["b", "c", "a"]);
  await b.move(a.id, { parentId: "1", index: 0 });
  assert.deepEqual(await titles(), ["a", "b", "c"]);
});

test("activating a tab expands its collapsed group", async () => {
  const { tabs, tabGroups } = makeTabsApi();
  const t1 = await tabs.create({});
  const t2 = await tabs.create({});
  const gid = await tabs.group({ tabIds: [t1.id], createProperties: { windowId: 1 } });
  await tabGroups.update(gid, { collapsed: true });
  await tabs.update(t1.id, { active: true });
  assert.equal((await tabGroups.get(gid)).collapsed, false);
  assert.equal((await tabs.get(t2.id)).active, false);
});

test("group deleted when its last tab leaves", async () => {
  const { tabs, tabGroups } = makeTabsApi();
  const t1 = await tabs.create({});
  const g1 = await tabs.group({ tabIds: [t1.id], createProperties: { windowId: 1 } });
  const g2 = await tabs.group({ tabIds: [t1.id], createProperties: { windowId: 1 } });
  assert.deepEqual((await tabGroups.query({})).map((g) => g.id), [g2]);
  await assert.rejects(tabGroups.get(g1));
});
