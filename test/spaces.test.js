import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTabsApi, makeStorage } from "./fakes.js";
import { getCurrentSpaceId, setCurrentSpaceId } from "../src/lib/state.js";
import { findSpaceGroupAnywhere, activateSpace, currentAfterActivation } from "../src/lib/spaces.js";
import { moveTabToSpace } from "../src/lib/groups.js";

const code = { id: "a", title: "💻 Code", index: 0 };
const fun = { id: "b", title: "🎮 Fun", index: 1 };
const spaces = [code, fun];

async function mkGroup(api, windowId, title, n = 1) {
  const ids = [];
  for (let i = 0; i < n; i++) ids.push((await api.tabs.create({ windowId, url: `https://${title.length}${i}.com/`, active: false })).id);
  const gid = await api.tabs.group({ tabIds: ids, createProperties: { windowId } });
  await api.tabGroups.update(gid, { title });
  return { gid, ids };
}

test("findSpaceGroupAnywhere prefers this window, then any other", async () => {
  const api = makeTabsApi();
  const other = await mkGroup(api, 2, code.title);
  assert.equal((await findSpaceGroupAnywhere(api, 1, code)).id, other.gid);
  const here = await mkGroup(api, 1, code.title);
  assert.equal((await findSpaceGroupAnywhere(api, 1, code)).id, here.gid);
  assert.equal(await findSpaceGroupAnywhere(api, 1, fun), null);
});

test("activateSpace jumps to the window that already has the Space open", async () => {
  const tabsApi = makeTabsApi();
  const storage = makeStorage();
  const a = await mkGroup(tabsApi, 1, code.title);
  await tabsApi.tabs.create({ windowId: 2 });
  const w = await activateSpace({ tabsApi, storage }, 2, code, spaces);
  assert.equal(w, 1);
  assert.deepEqual(tabsApi.windows.focusedLog, [1]);
  assert.equal(await getCurrentSpaceId(storage, 1), code.id);
  assert.equal(await getCurrentSpaceId(storage, 2), null);
  assert.equal((await tabsApi.tabs.get(a.ids[0])).active, true);
  assert.equal((await tabsApi.tabGroups.query({ title: code.title })).length, 1); // no duplicate group
});

test("activateSpace opens a Space that isn't open anywhere in this window", async () => {
  const tabsApi = makeTabsApi();
  const storage = makeStorage();
  const w = await activateSpace({ tabsApi, storage }, 2, fun, spaces);
  assert.equal(w, 2);
  const [g] = await tabsApi.tabGroups.query({ title: fun.title });
  assert.equal(g.windowId, 2);
  assert.equal(await getCurrentSpaceId(storage, 2), fun.id);
  assert.deepEqual(tabsApi.windows.focusedLog, []);
});

test("activateSpace stays in this window when the Space is open here too", async () => {
  const tabsApi = makeTabsApi();
  const storage = makeStorage();
  await mkGroup(tabsApi, 1, code.title);
  const here = await mkGroup(tabsApi, 2, code.title);
  assert.equal(await activateSpace({ tabsApi, storage }, 2, code, spaces), 2);
  assert.equal((await tabsApi.tabs.get(here.ids[0])).active, true);
  assert.deepEqual(tabsApi.windows.focusedLog, []);
});

test("currentAfterActivation: Space group, other group, ungrouped, pinned", () => {
  assert.equal(currentAfterActivation({ pinned: false, groupId: 5 }, fun.title, spaces), fun.id);
  assert.equal(currentAfterActivation({ pinned: false, groupId: 5 }, "Work stuff", spaces), null);
  assert.equal(currentAfterActivation({ pinned: false, groupId: -1 }, null, spaces), null);
  assert.equal(currentAfterActivation({ pinned: true, groupId: -1 }, null, spaces), undefined);
});

test("moveTabToSpace sends a tab to the window where the target Space is open", async () => {
  const api = makeTabsApi();
  const target = await mkGroup(api, 2, fun.title);
  const here = await mkGroup(api, 1, code.title, 2);
  await api.tabs.update(here.ids[1], { active: true });
  await moveTabToSpace(api, 1, here.ids[0], fun, code, spaces);
  const moved = await api.tabs.get(here.ids[0]);
  assert.equal(moved.windowId, 2);
  assert.equal(moved.groupId, target.gid);
  assert.equal((await api.tabGroups.query({ windowId: 1, title: fun.title })).length, 0);
});
