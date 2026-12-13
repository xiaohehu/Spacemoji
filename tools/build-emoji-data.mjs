// One-off: build per-language emoji data for the picker. Each file is the English emojibase data with that
// language's annotation + tags merged into `tags`, so search works in English and in the UI language.
// Usage: node tools/build-emoji-data.mjs <emoji-picker-element-data package dir> <out dir>
// Source: npm emoji-picker-element-data@1.8.0 (MIT; emojibase data CC-BY-4.0 / Unicode CLDR license)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const [pkg, out] = process.argv.slice(2);
const LOCALES = ["zh", "zh-hant", "ja", "ko", "fr", "de", "es"];
// emojibase flavor where available; zh-hant only ships the CLDR flavor (same annotation/tags shape).
const load = (loc) => {
  const flavor = existsSync(join(pkg, loc, "emojibase")) ? "emojibase" : "cldr";
  return JSON.parse(readFileSync(join(pkg, loc, flavor, "data.json"), "utf8"));
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "en.json"), JSON.stringify(load("en")));
for (const loc of LOCALES) {
  const en = load("en");
  const other = new Map(load(loc).map((e) => [e.emoji, e]));
  for (const e of en) {
    const o = other.get(e.emoji);
    if (o) e.tags = [...new Set([...(e.tags ?? []), o.annotation, ...(o.tags ?? [])].filter(Boolean))];
  }
  writeFileSync(join(out, `${loc}.json`), JSON.stringify(en));
}
