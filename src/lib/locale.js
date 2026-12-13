// Map Chrome's UI language to the emoji picker's data file and UI-string set.
// data: file name under src/vendor/emoji-data/; strings: i18n-<strings>.js suffix, or null for English.
export function pickerLocale(uiLang) {
  const l = String(uiLang ?? "").toLowerCase().replace("_", "-");
  if (l.startsWith("zh")) {
    const hant = /^zh-(tw|hk|mo|hant)/.test(l);
    return hant ? { data: "zh-hant", strings: "zh_TW" } : { data: "zh", strings: "zh_CN" };
  }
  for (const code of ["ja", "ko", "fr", "de", "es"]) {
    if (l === code || l.startsWith(code + "-")) return { data: code, strings: code };
  }
  return { data: "en", strings: null };
}
