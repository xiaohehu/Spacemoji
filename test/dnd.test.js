import { test } from "node:test";
import assert from "node:assert/strict";
import { dropIndex } from "../src/lib/dnd.js";

const rects = [
  { top: 0, height: 20 },
  { top: 20, height: 20 },
];

test("drop in upper half of first row inserts at 0", () => {
  assert.equal(dropIndex(5, rects), 0);
});
test("drop in lower half of first row inserts at 1", () => {
  assert.equal(dropIndex(15, rects), 1);
});
test("drop below all rows appends", () => {
  assert.equal(dropIndex(35, rects), 2);
});
test("empty rects returns 0", () => {
  assert.equal(dropIndex(100, []), 0);
});
