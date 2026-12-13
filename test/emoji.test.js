import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpaceTitle } from "../src/lib/emoji.js";

test("emoji + space + name", () => {
  assert.deepEqual(parseSpaceTitle("💻 Code"), { emoji: "💻", name: "Code" });
});
test("ZWJ sequence, no space", () => {
  assert.deepEqual(parseSpaceTitle("👨‍💻Dev"), { emoji: "👨‍💻", name: "Dev" });
});
test("no emoji falls back to folder", () => {
  assert.deepEqual(parseSpaceTitle("Work"), { emoji: "📁", name: "Work" });
});
test("emoji only", () => {
  assert.deepEqual(parseSpaceTitle("🎮"), { emoji: "🎮", name: "" });
});

import { withEmoji } from "../src/lib/emoji.js";

test("withEmoji replaces the leading emoji", () => {
  assert.equal(withEmoji("💻 Code", "🎮"), "🎮 Code");
  assert.equal(withEmoji("👨‍💻Dev", "📚"), "📚 Dev");
});
test("withEmoji prepends when there is none", () => {
  assert.equal(withEmoji("Work", "💼"), "💼 Work");
  assert.equal(withEmoji("", "💼"), "💼 ");
});
