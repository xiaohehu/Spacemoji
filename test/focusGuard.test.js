import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTabsApi, makeBookmarks, makeStorage } from "./fakes.js";
import { ensureRoot, createSpace, addPin } from "../src/lib/bookmarks.js";
import { setCurrentSpaceId, setFocus, setFocusAllow, getFocusPass, setFocusPass } from "../src/lib/state.js";
import { checkFocus, blockPageUrl } from "../src/lib/focusGuard.js";

const W = 1;

async function setup({ focus = true } = {}) {
  const tabsApi = makeTabsApi({ windowId: W });
  const bookmarks = makeBookmarks();
  const storage = makeStorage();
  const root = await ensureRoot(bookmarks);
  const code = await createSpace(bookmarks, root, "💻 Code");
  await addPin(bookmarks, code.id, { title: "LC", url: "https://leetcode.com/" });
  if (focus) await setFocus(storage, code.id, true);
  await setCurrentSpaceId(storage, W, code.id);
  const env = { tabsApi, bookmarks, storage };
  const grouped = async (url) => {
    const t = await tabsApi.tabs.create({ windowId: W, url, active: false });
    const gid = await tabsApi.tabs.group({ tabIds: [t.id], createProperties: { windowId: W } });
    await tabsApi.tabGroups.update(gid, { title: code.title });
    return tabsApi.tabs.get(t.id);
  };
  const loose = (url) => tabsApi.tabs.create({ windowId: W, url, active: false });
  return { env, tabsApi, bookmarks, storage, root, code, grouped, loose };
}

test("blocks unsaved site in focused space", async () => {
  const s = await setup();
  const r = await checkFocus(s.env, await s.grouped("https://www.bilibili.com/"));
  assert.deepEqual(r, { spaceId: s.code.id, focused: true, blocked: true, host: "bilibili.com" });
});

test("allows own pin domain and subdomain", async () => {
  const s = await setup();
  for (const u of ["https://leetcode.com/problems/x", "https://www.leetcode.com/"]) {
    const r = await checkFocus(s.env, await s.grouped(u));
    assert.equal(r.focused, true);
    assert.equal(r.blocked, false);
  }
});

test("allows favorites and allowlist", async () => {
  const s = await setup();
  await addPin(s.bookmarks, s.root, { title: "Mail", url: "https://mail.google.com/" });
  await setFocusAllow(s.storage, s.code.id, ["youtube.com"]);
  assert.equal((await checkFocus(s.env, await s.grouped("https://mail.google.com/u/0"))).blocked, false);
  assert.equal((await checkFocus(s.env, await s.grouped("https://www.youtube.com/watch"))).blocked, false);
});

test("allows non-http and passed host", async () => {
  const s = await setup();
  assert.equal((await checkFocus(s.env, await s.grouped("chrome://newtab/"))).blocked, false);
  assert.equal((await checkFocus(s.env, await s.grouped("chrome-extension://abc/src/focus/index.html?url=x"))).blocked, false);
  const t = await s.grouped("https://www.youtube.com/watch");
  assert.equal((await checkFocus(s.env, t)).blocked, true);
  assert.equal((await checkFocus(s.env, t)).passed, undefined);
  await setFocusPass(s.storage, t.id, "youtube.com");
  const r = await checkFocus(s.env, t);
  assert.equal(r.blocked, false);
  assert.equal(r.passed, true);
});

test("pass is cleared when host changes", async () => {
  const s = await setup();
  const t = await s.grouped("https://www.youtube.com/watch");
  await setFocusPass(s.storage, t.id, "youtube.com");
  await s.tabsApi.tabs.update(t.id, { url: "https://github.com/" });
  assert.equal((await checkFocus(s.env, await s.tabsApi.tabs.get(t.id))).blocked, true);
  assert.deepEqual(await getFocusPass(s.storage), {});
  await s.tabsApi.tabs.update(t.id, { url: "https://www.youtube.com/watch" });
  assert.equal((await checkFocus(s.env, await s.tabsApi.tabs.get(t.id))).blocked, true);
});

test("ungrouped tab uses current space", async () => {
  const s = await setup();
  const r = await checkFocus(s.env, await s.loose("https://www.bilibili.com/"));
  assert.equal(r.spaceId, s.code.id);
  assert.equal(r.blocked, true);
});

test("pinned tab never checked", async () => {
  const s = await setup();
  const t = await s.tabsApi.tabs.create({ windowId: W, url: "https://www.bilibili.com/", active: false, pinned: true });
  const r = await checkFocus(s.env, t);
  assert.equal(r.focused, false);
  assert.equal(r.blocked, false);
});

test("unfocused space not blocked", async () => {
  const s = await setup({ focus: false });
  const r = await checkFocus(s.env, await s.grouped("https://www.bilibili.com/"));
  assert.equal(r.focused, false);
  assert.equal(r.blocked, false);
});

test("reports focused for allowed tab in focused space", async () => {
  const s = await setup();
  const r = await checkFocus(s.env, await s.grouped("https://leetcode.com/"));
  assert.equal(r.focused, true);
  assert.equal(r.blocked, false);
});

test("blockPageUrl encodes params", () => {
  const u = blockPageUrl("chrome-extension://x/src/focus/index.html", { url: "https://a.com/?q=1&r=2", spaceId: "9", back: "https://b.com/" });
  assert.equal(u, "chrome-extension://x/src/focus/index.html?url=https%3A%2F%2Fa.com%2F%3Fq%3D1%26r%3D2&space=9&back=https%3A%2F%2Fb.com%2F");
  assert.ok(!blockPageUrl("b", { url: "https://a.com/", spaceId: "9" }).includes("back"));
});
