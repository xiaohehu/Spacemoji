import { test } from "node:test";
import assert from "node:assert/strict";
import { importableTree } from "../src/lib/bookmarkTree.js";

const ids = (nodes) => nodes.flatMap((n) => [n.id, ...ids(n.children ?? [])]);

test("importableTree drops the Spaces folder and empty folders", () => {
  const tree = [{ id: "0", title: "", children: [
    { id: "1", title: "Bookmarks Bar", children: [
      { id: "S", title: "Spaces", children: [{ id: "c", title: "Code", children: [{ id: "p", title: "LC", url: "https://leetcode.com/" }] }] },
      { id: "dev", title: "Dev", children: [] },
      { id: "t", title: "Taobao", url: "https://taobao.com/" },
    ] },
    { id: "2", title: "Other", children: [{ id: "f", title: "Folder", children: [{ id: "j", title: "JD", url: "https://jd.com/" }] }] },
  ] }];
  const out = importableTree(tree, "S");
  const all = ids(out);
  for (const gone of ["S", "c", "p", "dev"]) assert.ok(!all.includes(gone), gone);
  for (const kept of ["t", "f", "j"]) assert.ok(all.includes(kept), kept);
  assert.deepEqual(out[0].children[1], { id: "2", title: "Other", children: [{ id: "f", title: "Folder", children: [{ id: "j", title: "JD", url: "https://jd.com/" }] }] });
  assert.equal(tree[0].children[0].children.length, 3, "input not mutated");
});

test("importableTree drops a folder that only held the Spaces root", () => {
  const tree = [{ id: "0", title: "", children: [{ id: "1", title: "Bar", children: [{ id: "S", title: "Spaces", children: [] }] }] }];
  assert.deepEqual(importableTree(tree, "S"), []);
});

test("importableTree drops non-http(s) bookmarks and folders left empty by that", () => {
  const tree = [{ id: "0", title: "", children: [{ id: "1", title: "Bar", children: [
    { id: "js", title: "Bookmarklet", url: "javascript:alert(1)" },
    { id: "d", title: "Data", url: "data:text/html,hi" },
    { id: "f", title: "Only bad", children: [{ id: "c", title: "Ext", url: "chrome://extensions/" }] },
    { id: "ok", title: "OK", url: "http://example.com/" },
  ] }] }];
  assert.deepEqual(importableTree(tree, "S"), [{ id: "0", title: "", children: [{ id: "1", title: "Bar", children: [{ id: "ok", title: "OK", url: "http://example.com/" }] }] }]);
});
