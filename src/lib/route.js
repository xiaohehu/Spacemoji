// Pure URL-routing match logic: which Space (if any) owns a URL's host.

export function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

// True when `url`'s host differs from the one last seen for tabId; always records the new host.
export function hostChanged(map, tabId, url) {
  const host = hostOf(url);
  const changed = !map.has(tabId) || map.get(tabId) !== host;
  map.set(tabId, host);
  return changed;
}

export function normalizeDomain(input) {
  let s = String(input ?? "").trim().toLowerCase();
  if (!s || /\s/.test(s)) return null;
  // Full URL -> its host; bare "host/path" or "host:port" -> retry as https://.
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(s);
  if (hasScheme || /[/:?#]/.test(s)) {
    try { s = new URL(hasScheme ? s : "https://" + s).hostname; } catch { return null; }
  }
  s = s.replace(/^www\./, "");
  if (!/^[a-z0-9.-]+$/.test(s)) return null;
  const labels = s.split(".");
  if (labels.length < 2 || labels.some((l) => !l || l.startsWith("-") || l.endsWith("-"))) return null;
  return s;
}

export function domainMatches(rule, host) {
  return host === rule || host.endsWith("." + rule);
}

export function spaceDomains(spaces, pinsBySpace = {}, extraRules = {}) {
  const out = {};
  for (const s of spaces) {
    const set = new Set();
    for (const p of pinsBySpace[s.id] ?? []) {
      const h = hostOf(p.url);
      if (h) set.add(h);
    }
    for (const d of extraRules[s.id] ?? []) set.add(d);
    out[s.id] = [...set];
  }
  return out;
}

export function routeFor(url, spaces, pinsBySpace, extraRules) {
  const host = hostOf(url);
  if (!host) return null;
  const domains = spaceDomains(spaces, pinsBySpace, extraRules);
  const hits = spaces.filter((s) => domains[s.id].some((r) => domainMatches(r, host)));
  return hits.length === 1 ? hits[0].id : null;
}

export function conflicts(spaces, pinsBySpace, extraRules) {
  const domains = spaceDomains(spaces, pinsBySpace, extraRules);
  const owners = new Map();
  for (const s of spaces) {
    for (const d of domains[s.id]) owners.set(d, [...(owners.get(d) ?? []), s.id]);
  }
  return [...owners].filter(([, ids]) => ids.length >= 2).map(([domain, spaceIds]) => ({ domain, spaceIds }));
}
