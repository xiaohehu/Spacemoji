import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBookmarks, makeTabsApi, makeStorage } from "./fakes.js";
import { ensureRoot, createSpace, listSpaces, listPins } from "../src/lib/bookmarks.js";
import { getBindings } from "../src/lib/pinTabs.js";
import { getSpaceColors, getCurrentSpaceId } from "../src/lib/state.js";
import { listImportableGroups, importGroups, COLOR_EMOJI } from "../src/lib/groupImport.js";

async function setup() {
  const env = { bookmarks: makeBookmarks(), tabsApi: makeTabsApi(), storage: makeStorage() };
  const rootId = await ensureRoot(env.bookmarks);
  return { env, rootId };
}

async function group(env, { windowId = 1, title = "", color = "blue", urls, activeIdx = -1 }) {
  const ids = [];
  for (const url of urls) ids.push((await env.tabsApi.tabs.create({ windowId, url, active: false })).id);
  const gid = await env.tabsApi.tabs.group({ tabIds: ids, createProperties: { windowId } });
  await env.tabsApi.tabGroups.update(gid, { title, color });
  if (activeIdx >= 0) await env.tabsApi.tabs.update(ids[activeIdx], { active: true });
  return { gid, ids };
}

test("lists groups in every window that aren't Spaces, with suggested titles", async () => {
  const { env, rootId } = await setup();
  await createSpace(env.bookmarks, rootId, "💻 Code");
  await group(env, { title: "💻 Code", urls: ["https://a.com/"] });
  const work = await group(env, { title: "Work", color: "green", urls: ["https://b.com/", "https://c.com/"] });
  const unnamed = await group(env, { windowId: 2, color: "pink", urls: ["https://www.docs.example.org/x"] });
  const list = await listImportableGroups(env);
  assert.deepEqual(list.map((g) => g.id), [work.gid, unnamed.gid]);
  assert.equal(list[0].suggested, "🟢 Work");
  assert.equal(list[0].tabCount, 2);
  assert.equal(list[1].suggested, "🩷 docs.example.org");
  assert.equal(list[1].windowId, 2);
});

test("a group that already has an emoji keeps it", async () => {
  const { env } = await setup();
  await group(env, { title: "📚 Study", color: "red", urls: ["https://a.com/"] });
  assert.equal((await listImportableGroups(env))[0].suggested, "📚 Study");
});

test("importing makes Spaces, keeps color, renames the group, pins tabs and binds them", async () => {
  const { env, rootId } = await setup();
  const g = await group(env, { title: "Work", color: "green", urls: ["https://b.com/", "chrome://newtab/", "https://c.com/x", "https://b.com/"], activeIdx: 2 });
  const [space] = await importGroups(env, [{ groupId: g.gid, title: "💼 Work" }], { pins: true });
  assert.deepEqual((await listSpaces(env.bookmarks, rootId)).map((s) => s.title), ["💼 Work"]);
  assert.equal((await env.tabsApi.tabGroups.get(g.gid)).title, "💼 Work");
  assert.equal((await getSpaceColors(env.storage))[space.id], "green");
  const pins = await listPins(env.bookmarks, space.id);
  assert.deepEqual(pins.map((p) => p.url), ["https://b.com/", "https://c.com/x"]);
  const b = await getBindings(env.storage);
  assert.equal(b[String(g.ids[0])], pins[0].id);
  assert.equal(b[String(g.ids[2])], pins[1].id);
  assert.equal(await getCurrentSpaceId(env.storage, 1), space.id);
});

test("without pins, only the Space is made", async () => {
  const { env } = await setup();
  const g = await group(env, { title: "Work", urls: ["https://b.com/"] });
  const [space] = await importGroups(env, [{ groupId: g.gid, title: "💼 Work" }], { pins: false });
  assert.equal((await listPins(env.bookmarks, space.id)).length, 0);
  assert.equal(await getCurrentSpaceId(env.storage, 1), null);
});

test("rejects duplicate titles before changing anything", async () => {
  const { env, rootId } = await setup();
  await createSpace(env.bookmarks, rootId, "💼 Work");
  const a = await group(env, { title: "A", urls: ["https://a.com/"] });
  const b = await group(env, { title: "B", urls: ["https://b.com/"] });
  await assert.rejects(importGroups(env, [{ groupId: a.gid, title: "💼 Work" }], { pins: true }));
  await assert.rejects(importGroups(env, [{ groupId: a.gid, title: "X" }, { groupId: b.gid, title: "X" }], { pins: true }));
  assert.equal((await listSpaces(env.bookmarks, rootId)).length, 1);
  assert.equal((await env.tabsApi.tabGroups.get(a.gid)).title, "A");
});

test("every Chrome group color has an emoji", () => {
  for (const c of ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"]) assert.ok(COLOR_EMOJI[c]);
});
