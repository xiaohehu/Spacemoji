import { test } from "node:test";
import assert from "node:assert/strict";
import { hostOf, normalizeDomain, domainMatches, routeFor, conflicts } from "../src/lib/route.js";

const code = { id: "a" };
const shop = { id: "c" };
const spaces = [code, shop];

test("hostOf rejects non-http urls", () => {
  for (const u of ["chrome://newtab/", "about:blank", "file:///x", "not a url"]) assert.equal(hostOf(u), null);
  assert.equal(hostOf("https://WWW.LeetCode.com/problems/x"), "leetcode.com");
});

test("normalizeDomain", () => {
  assert.equal(normalizeDomain("https://WWW.Taobao.com/item?id=1"), "taobao.com");
  assert.equal(normalizeDomain(" jd.com "), "jd.com");
  assert.equal(normalizeDomain("hello world"), null);
  assert.equal(normalizeDomain("localhost"), null);
});

test("domainMatches", () => {
  assert.equal(domainMatches("taobao.com", "item.taobao.com"), true);
  assert.equal(domainMatches("taobao.com", "nottaobao.com"), false);
});

test("routeFor matches pin hosts and subdomains", () => {
  const pins = { a: [{ url: "https://leetcode.com/" }] };
  assert.equal(routeFor("https://leetcode.com/problems/two-sum", spaces, pins, {}), "a");
  assert.equal(routeFor("https://www.leetcode.com/x", spaces, pins, {}), "a");
});

test("routeFor uses extra rules", () => {
  assert.equal(routeFor("https://item.taobao.com/x", spaces, {}, { c: ["taobao.com"] }), "c");
});

test("routeFor returns null for unsaved sites and conflicts", () => {
  assert.equal(routeFor("https://example.org/", spaces, {}, { c: ["taobao.com"] }), null);
  const pins = { c: [{ url: "https://taobao.com/" }] };
  assert.equal(routeFor("https://taobao.com/", spaces, pins, { a: ["taobao.com"] }), null);
});

test("routeFor ignores rules of unknown spaces", () => {
  assert.equal(routeFor("https://taobao.com/", spaces, {}, { zzz: ["taobao.com"] }), null);
});

test("conflicts lists shared domains", () => {
  const pins = { c: [{ url: "https://taobao.com/" }] };
  assert.deepEqual(conflicts(spaces, pins, { a: ["taobao.com"] }), [{ domain: "taobao.com", spaceIds: ["a", "c"] }]);
});

test("normalizeDomain accepts bare input with a path or port", () => {
  assert.equal(normalizeDomain("taobao.com/item"), "taobao.com");
  assert.equal(normalizeDomain("jd.com:8080"), "jd.com");
  assert.equal(normalizeDomain("www.jd.com/x?y=1"), "jd.com");
});

test("normalizeDomain rejects malformed labels", () => {
  for (const s of [".com", "a..b.com", "-x.com", "x-.com", "foo.", "foo.-bar"]) assert.equal(normalizeDomain(s), null, s);
  assert.equal(normalizeDomain("my-site.co.uk"), "my-site.co.uk");
});

test("hostChanged tracks the last host per tab", async () => {
  const { hostChanged } = await import("../src/lib/route.js");
  const m = new Map();
  assert.equal(hostChanged(m, 1, "https://a.com/x"), true);
  assert.equal(hostChanged(m, 1, "https://www.a.com/y#z"), false);
  assert.equal(hostChanged(m, 1, "https://b.com/"), true);
  assert.equal(hostChanged(m, 2, "https://b.com/"), true);
  assert.equal(hostChanged(m, 1, "chrome://newtab/"), true);
  assert.equal(hostChanged(m, 1, "about:blank"), false);
});
