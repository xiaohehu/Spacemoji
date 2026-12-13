import { test } from "node:test";
import assert from "node:assert/strict";
import { focusAllows } from "../src/lib/focus.js";

test("focusAllows allows chrome:// and invalid", () => {
  assert.equal(focusAllows("chrome://newtab/", []), true);
  assert.equal(focusAllows("not a url", []), true);
});

test("focusAllows matches www and subdomain", () => {
  const d = ["youtube.com"];
  assert.equal(focusAllows("https://www.youtube.com/x", d), true);
  assert.equal(focusAllows("https://m.youtube.com", d), true);
  assert.equal(focusAllows("https://notyoutube.com", d), false);
});
