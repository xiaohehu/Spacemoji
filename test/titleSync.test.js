import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBookmarks, makeTabsApi, makeStorage } from "./fakes.js";
import { ensureRoot, createSpace } from "../src/lib/bookmarks.js";
import { syncGroupTitles } from "../src/lib/titleSync.js";

async function setup(...titles) {
  const bookmarks = makeBookmarks();
  const tabsApi = makeTabsApi();
  const storage = makeStorage();
  const rootId = await ensureRoot(bookmarks);
  const spaces = [];
  for (const t of titles) spaces.push(await createSpace(bookmarks, rootId, t));
  return { env: { bookmarks, tabsApi, storage }, spaces, rootId };
}

async function group({ tabsApi }, title, windowId = 1) {
  const tab = await tabsApi.tabs.create({ windowId, url: "https://a.com/" });
  const id = await tabsApi.tabs.group({ tabIds: [tab.id], createProperties: { windowId } });
  await tabsApi.tabGroups.update(id, { title });
  return id;
}
const titleOf = async ({ tabsApi }, id) => (await tabsApi.tabGroups.get(id)).title;

test("a folder renamed outside the extension renames its group in every window", async () => {
  const { env, spaces } = await setup("📚 Study", "💻 Code");
  const g1 = await group(env, "📚 Study", 1);
  const g2 = await group(env, "📚 Study", 2);
  const other = await group(env, "💻 Code", 1);
  await syncGroupTitles(env); // baseline
  await env.bookmarks.update(spaces[0].id, { title: "📖 Reading" });
  await syncGroupTitles(env);
  assert.equal(await titleOf(env, g1), "📖 Reading");
  assert.equal(await titleOf(env, g2), "📖 Reading");
  assert.equal(await titleOf(env, other), "💻 Code");
});

test("consecutive renames keep following", async () => {
  const { env, spaces } = await setup("A");
  const g = await group(env, "A");
  await syncGroupTitles(env);
  for (const title of ["B", "C"]) {
    await env.bookmarks.update(spaces[0].id, { title });
    await syncGroupTitles(env);
  }
  assert.equal(await titleOf(env, g), "C");
});

test("swapping two Spaces' names swaps their groups' names", async () => {
  const { env, spaces } = await setup("A", "B");
  const a = await group(env, "A");
  const b = await group(env, "B");
  await syncGroupTitles(env);
  await env.bookmarks.update(spaces[0].id, { title: "B" });
  await env.bookmarks.update(spaces[1].id, { title: "A" });
  await syncGroupTitles(env);
  assert.equal(await titleOf(env, a), "B");
  assert.equal(await titleOf(env, b), "A");
});

test("leaves the group alone when another Space still has the old name", async () => {
  const { env, spaces } = await setup("A", "A");
  const g = await group(env, "A");
  await syncGroupTitles(env);
  await env.bookmarks.update(spaces[0].id, { title: "B" });
  await syncGroupTitles(env);
  assert.equal(await titleOf(env, g), "A");
});

test("reordering, and groups that aren't Spaces, are untouched", async () => {
  const { env, spaces, rootId } = await setup("A", "B");
  const a = await group(env, "A");
  const mine = await group(env, "My own group");
  await syncGroupTitles(env);
  await env.bookmarks.move(spaces[1].id, { parentId: rootId, index: 0 });
  await syncGroupTitles(env);
  assert.equal(await titleOf(env, a), "A");
  assert.equal(await titleOf(env, mine), "My own group");
});

test("a failed group update is retried on the next sync", async () => {
  const { env, spaces } = await setup("A");
  const g = await group(env, "A");
  await syncGroupTitles(env);
  await env.bookmarks.update(spaces[0].id, { title: "B" });
  const real = env.tabsApi.tabGroups.update;
  env.tabsApi.tabGroups.update = async () => { throw new Error("Tabs cannot be edited right now"); };
  await assert.rejects(syncGroupTitles(env));
  env.tabsApi.tabGroups.update = real;
  await syncGroupTitles(env);
  assert.equal(await titleOf(env, g), "B");
});
