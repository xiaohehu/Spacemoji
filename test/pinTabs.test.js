import { test } from "node:test";
import assert from "node:assert/strict";
import { makeStorage } from "./fakes.js";
import { getBindings, bind, unbindTab, unbindPin, reconcile, splitTabs, boundTabsIn } from "../src/lib/pinTabs.js";

const tab = (id, url) => ({ id, url });
const pin = (id, url) => ({ id, title: id, url });

test("bind/unbindTab/unbindPin round-trip", async () => {
  const s = makeStorage();
  assert.deepEqual(await getBindings(s), {});
  await bind(s, 5, "p1");
  await bind(s, 6, "p2");
  assert.deepEqual(await getBindings(s), { 5: "p1", 6: "p2" });
  await unbindTab(s, 5);
  assert.deepEqual(await getBindings(s), { 6: "p2" });
  await unbindPin(s, "p2");
  assert.deepEqual(await getBindings(s), {});
});

test("bind same pin to new tab replaces old entry", async () => {
  const s = makeStorage();
  await bind(s, 5, "p1");
  await bind(s, 8, "p1");
  assert.deepEqual(await getBindings(s), { 8: "p1" });
});

test("reconcile drops binding for missing tab", async () => {
  const s = makeStorage();
  await bind(s, 5, "p1");
  const r = await reconcile(s, [], [pin("p1", "https://a.com/")]);
  assert.deepEqual(r, {});
  assert.deepEqual(await getBindings(s), {});
});

test("reconcile drops binding for missing pin", async () => {
  const s = makeStorage();
  await bind(s, 5, "pX");
  const r = await reconcile(s, [tab(5, "https://b.com/")], [pin("p1", "https://a.com/")]);
  assert.deepEqual(r, {});
});

test("reconcile rebinds by URL when binding missing", async () => {
  const s = makeStorage();
  const r = await reconcile(s, [tab(7, "https://leetcode.com/#a")], [pin("p1", "https://leetcode.com/")]);
  assert.deepEqual(r, { 7: "p1" });
  assert.deepEqual(await getBindings(s), { 7: "p1" });
});

test("reconcile binds each tab at most once", async () => {
  const s = makeStorage();
  const r = await reconcile(
    s,
    [tab(7, "https://a.com/")],
    [pin("p1", "https://a.com/"), pin("p2", "https://a.com")],
  );
  assert.equal(Object.keys(r).length, 1);
  assert.deepEqual(r, { 7: "p1" });
});

test("reconcile leaves other spaces' bindings", async () => {
  const s = makeStorage();
  await bind(s, 9, "q1");
  const r = await reconcile(s, [tab(1, "https://x.com/")], [pin("p1", "https://a.com/")]);
  assert.deepEqual(r, { 9: "q1" });
});

test("reconcile keeps bound tab after navigation", async () => {
  const s = makeStorage();
  await bind(s, 5, "p1");
  const r = await reconcile(
    s,
    [tab(5, "https://leetcode.com/problems/two-sum")],
    [pin("p1", "https://leetcode.com")],
  );
  assert.deepEqual(r, { 5: "p1" });
});

test("splitTabs separates bound tabs from loose", () => {
  const t5 = tab(5, "https://a.com/");
  const t6 = tab(6, "https://b.com/");
  const { pinTab, loose } = splitTabs([t5, t6], [pin("p1", "x"), pin("p2", "y")], { 5: "p1" });
  assert.equal(pinTab.p1, t5);
  assert.equal(pinTab.p2, null);
  assert.deepEqual(loose, [t6]);
});

test("reconcile binds restored pinned tab to favorite", async () => {
  const s = makeStorage();
  const b = await reconcile(s, [{ id: 3, url: "https://mail.google.com/mail/u/0/#inbox", pinned: true }], [{ id: "f1", url: "https://mail.google.com/mail/u/0/" }]);
  assert.deepEqual(b, { 3: "f1" });
});

test("reconcile keeps a binding whose tab lives in another window", async () => {
  const s = makeStorage();
  await bind(s, 7, "p1");
  const b = await reconcile(s, [], [pin("p1", "https://a.com/")], [7]);
  assert.deepEqual(b, { 7: "p1" });
  const gone = await reconcile(s, [], [pin("p1", "https://a.com/")], []);
  assert.deepEqual(gone, {});
});

test("boundTabsIn returns nested bound tabs", () => {
  assert.deepEqual(boundTabsIn({ 5: "B", 6: "Z" }, ["B", "C"]), [5]);
});
