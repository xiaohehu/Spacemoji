import { test } from "node:test";
import assert from "node:assert/strict";
import { makeStorage } from "./fakes.js";
import { getCurrentSpaceId, setCurrentSpaceId, getSpaceColors, setSpaceColor, withColors, getRouteRules, setRouteRules, getAutoRoute, setAutoRoute, getFocusSpaces, setFocus, getFocusAllow, setFocusAllow, addFocusAllow, getFocusPass, setFocusPass } from "../src/lib/state.js";

test("pointers are per window", async () => {
  const s = makeStorage();
  await setCurrentSpaceId(s, 1, "a");
  await setCurrentSpaceId(s, 2, "b");
  assert.equal(await getCurrentSpaceId(s, 1), "a");
  assert.equal(await getCurrentSpaceId(s, 2), "b");
});

test("a window without its own pointer has no Space (no global fallback)", async () => {
  const s = makeStorage();
  await setCurrentSpaceId(s, 1, "a");
  assert.equal(await getCurrentSpaceId(s, 99), null);
});

test("setting null clears a window's Space", async () => {
  const s = makeStorage();
  await setCurrentSpaceId(s, 1, "a");
  await setCurrentSpaceId(s, 1, null);
  assert.equal(await getCurrentSpaceId(s, 1), null);
});

test("null when nothing stored", async () => {
  assert.equal(await getCurrentSpaceId(makeStorage(), 1), null);
});


test("space colors round-trip and attach to spaces", async () => {
  const s = makeStorage();
  assert.deepEqual(await getSpaceColors(s), {});
  await setSpaceColor(s, "a", "green");
  await setSpaceColor(s, "b", "pink");
  await setSpaceColor(s, "a", "cyan");
  assert.deepEqual(await getSpaceColors(s), { a: "cyan", b: "pink" });
  const out = await withColors(s, [{ id: "a", index: 0 }, { id: "z", index: 1 }]);
  assert.equal(out[0].color, "cyan");
  assert.equal(out[1].color, undefined);
});

test("setSpaceColor rejects colors Chrome groups can't use", async () => {
  const s = makeStorage();
  await assert.rejects(setSpaceColor(s, "a", "#123456"));
});

test("route rules round-trip and empty deletes", async () => {
  const s = makeStorage();
  assert.deepEqual(await getRouteRules(s), {});
  await setRouteRules(s, "a", ["taobao.com", "jd.com"]);
  await setRouteRules(s, "b", ["x.com"]);
  assert.deepEqual(await getRouteRules(s), { a: ["taobao.com", "jd.com"], b: ["x.com"] });
  await setRouteRules(s, "a", []);
  assert.deepEqual(await getRouteRules(s), { b: ["x.com"] });
});

test("autoRoute defaults to false and round-trips", async () => {
  const s = makeStorage();
  assert.equal(await getAutoRoute(s), false);
  await setAutoRoute(s, true);
  assert.equal(await getAutoRoute(s), true);
  await setAutoRoute(s, false);
  assert.equal(await getAutoRoute(s), false);
  await setAutoRoute(s, true);
  assert.equal(await getAutoRoute(s), true);
});

test("focus spaces round-trip; off deletes", async () => {
  const s = makeStorage();
  assert.deepEqual(await getFocusSpaces(s), {});
  await setFocus(s, "a", true);
  await setFocus(s, "b", true);
  assert.deepEqual(await getFocusSpaces(s), { a: true, b: true });
  await setFocus(s, "a", false);
  assert.deepEqual(await getFocusSpaces(s), { b: true });
});

test("focusAllow set/clear", async () => {
  const s = makeStorage();
  await setFocusAllow(s, "a", ["x.com"]);
  assert.deepEqual(await getFocusAllow(s), { a: ["x.com"] });
  await setFocusAllow(s, "a", []);
  assert.deepEqual(await getFocusAllow(s), {});
});

test("addFocusAllow normalizes and dedupes", async () => {
  const s = makeStorage();
  await addFocusAllow(s, "a", "https://WWW.YouTube.com/watch");
  await addFocusAllow(s, "a", "https://WWW.YouTube.com/watch");
  await addFocusAllow(s, "a", "hello world");
  assert.deepEqual((await getFocusAllow(s)).a, ["youtube.com"]);
});

test("focus pass set/clear lives in session storage", async () => {
  const s = makeStorage();
  await setFocusPass(s, 5, "youtube.com");
  assert.deepEqual(await getFocusPass(s), { 5: "youtube.com" });
  assert.deepEqual(await s.local.get("focusPass"), {});
  await setFocusPass(s, 5, null);
  assert.deepEqual(await getFocusPass(s), {});
});

test("focusBack get/set/delete", async () => {
  const { getFocusBack, setFocusBack } = await import("../src/lib/state.js");
  const s = makeStorage();
  assert.equal(await getFocusBack(s, 3), null);
  await setFocusBack(s, 3, "https://a.com/");
  await setFocusBack(s, 4, "https://b.com/");
  assert.equal(await getFocusBack(s, 3), "https://a.com/");
  await setFocusBack(s, 3, null);
  assert.equal(await getFocusBack(s, 3), null);
  assert.equal(await getFocusBack(s, 4), "https://b.com/");
});
