const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function parseSpaceTitle(title) {
  const t = String(title ?? "").trim();
  const first = seg.segment(t)[Symbol.iterator]().next().value?.segment ?? "";
  if (first && /\p{Extended_Pictographic}/u.test(first)) {
    return { emoji: first, name: t.slice(first.length).trim() };
  }
  return { emoji: DEFAULT_EMOJI, name: t };
}

// The emoji a title starts with, or "".
export const leading = (t) => {
  const first = seg.segment(t)[Symbol.iterator]().next().value?.segment ?? "";
  return first && /\p{Extended_Pictographic}/u.test(first) ? first : "";
};

// Replace (or prepend) the title's leading emoji.
export function withEmoji(title, emoji) {
  const t = String(title ?? "").trim();
  return `${emoji} ${t.slice(leading(t).length).trim()}`;
}

// Leading emoji for a new Space, and for titles without one.
export const DEFAULT_EMOJI = "📁";
