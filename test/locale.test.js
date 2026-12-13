import { test } from "node:test";
import assert from "node:assert/strict";
import { pickerLocale } from "../src/lib/locale.js";

test("pickerLocale maps Chrome UI languages", () => {
  assert.deepEqual(pickerLocale("zh-CN"), { data: "zh", strings: "zh_CN" });
  assert.deepEqual(pickerLocale("zh"), { data: "zh", strings: "zh_CN" });
  assert.deepEqual(pickerLocale("zh-TW"), { data: "zh-hant", strings: "zh_TW" });
  assert.deepEqual(pickerLocale("zh-HK"), { data: "zh-hant", strings: "zh_TW" });
  assert.deepEqual(pickerLocale("ja"), { data: "ja", strings: "ja" });
  assert.deepEqual(pickerLocale("ko"), { data: "ko", strings: "ko" });
  assert.deepEqual(pickerLocale("fr-CA"), { data: "fr", strings: "fr" });
  assert.deepEqual(pickerLocale("de"), { data: "de", strings: "de" });
  assert.deepEqual(pickerLocale("es-419"), { data: "es", strings: "es" });
  assert.deepEqual(pickerLocale("en-US"), { data: "en", strings: null });
  assert.deepEqual(pickerLocale("it"), { data: "en", strings: null });
  assert.deepEqual(pickerLocale(undefined), { data: "en", strings: null });
});
