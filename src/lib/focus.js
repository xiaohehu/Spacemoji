// Pure focus-mode match: is a URL allowed under a Space's allowed domains?
import { hostOf, domainMatches } from "./route.js";

// Non-http(s) and unparseable URLs are always allowed.
export function focusAllows(url, allowedDomains) {
  const host = hostOf(url);
  if (!host) return true;
  return allowedDomains.some((rule) => domainMatches(rule, host));
}
