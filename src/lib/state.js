import { normalizeDomain } from "./route.js";

const key = (windowId) => `currentSpace:${windowId}`;
const LAST = "currentSpace:last";

// Window ids are reassigned after a browser restart, so a global "last" key is the fallback.
export async function getCurrentSpaceId(storage, windowId) {
  const got = await storage.local.get([key(windowId), LAST]);
  return got[key(windowId)] ?? got[LAST] ?? null;
}

export async function setCurrentSpaceId(storage, windowId, id) {
  await storage.local.set({ [key(windowId)]: id, [LAST]: id });
}

// Per-Space color choice (one of Chrome's tab-group colors), keyed by bookmark folder id.
const COLORS_KEY = "spaceColors";
const VALID = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];

export async function getSpaceColors(storage) {
  return (await storage.local.get(COLORS_KEY))[COLORS_KEY] ?? {};
}

export async function setSpaceColor(storage, spaceId, color) {
  if (!VALID.includes(color)) throw new Error(`Unsupported group color: ${color}`);
  const colors = await getSpaceColors(storage);
  colors[spaceId] = color;
  await storage.local.set({ [COLORS_KEY]: colors });
}

export async function withColors(storage, spaces) {
  const colors = await getSpaceColors(storage);
  return spaces.map((s) => (colors[s.id] ? { ...s, color: colors[s.id] } : s));
}

// Auto-routing settings: extra domains per Space, and a global on/off switch.
const ROUTE_KEY = "routeRules";
const AUTO_KEY = "autoRoute";

export async function getRouteRules(storage) {
  return (await storage.local.get(ROUTE_KEY))[ROUTE_KEY] ?? {};
}

export async function setRouteRules(storage, spaceId, domains) {
  const rules = await getRouteRules(storage);
  if (domains.length) rules[spaceId] = domains;
  else delete rules[spaceId];
  await storage.local.set({ [ROUTE_KEY]: rules });
}

export async function getAutoRoute(storage) {
  return (await storage.local.get(AUTO_KEY))[AUTO_KEY] ?? false;
}

export async function setAutoRoute(storage, on) {
  await storage.local.set({ [AUTO_KEY]: !!on });
}

// Focus mode: per-Space on/off, per-Space extra allowed domains, and per-tab "just this once" passes.
const FOCUS_KEY = "focusSpaces";
const ALLOW_KEY = "focusAllow";
const PASS_KEY = "focusPass";

export async function getFocusSpaces(storage) {
  return (await storage.local.get(FOCUS_KEY))[FOCUS_KEY] ?? {};
}

export async function setFocus(storage, spaceId, on) {
  const all = await getFocusSpaces(storage);
  if (on) all[spaceId] = true;
  else delete all[spaceId];
  await storage.local.set({ [FOCUS_KEY]: all });
}

export async function getFocusAllow(storage) {
  return (await storage.local.get(ALLOW_KEY))[ALLOW_KEY] ?? {};
}

export async function setFocusAllow(storage, spaceId, domains) {
  const all = await getFocusAllow(storage);
  if (domains.length) all[spaceId] = domains;
  else delete all[spaceId];
  await storage.local.set({ [ALLOW_KEY]: all });
}

export async function addFocusAllow(storage, spaceId, domain) {
  const d = normalizeDomain(domain);
  if (!d) return;
  const list = (await getFocusAllow(storage))[spaceId] ?? [];
  if (!list.includes(d)) await setFocusAllow(storage, spaceId, [...list, d]);
}

export async function getFocusPass(storage) {
  return (await storage.session.get(PASS_KEY))[PASS_KEY] ?? {};
}

export async function setFocusPass(storage, tabId, host) {
  const all = await getFocusPass(storage);
  if (host) all[tabId] = host;
  else delete all[tabId];
  await storage.session.set({ [PASS_KEY]: all });
}

const BACK_KEY = "focusBack";

export async function getFocusBack(storage, tabId) {
  const all = (await storage.session.get(BACK_KEY))[BACK_KEY] ?? {};
  return all[tabId] ?? null;
}

export async function setFocusBack(storage, tabId, url) {
  const all = (await storage.session.get(BACK_KEY))[BACK_KEY] ?? {};
  if (url) all[tabId] = url;
  else delete all[tabId];
  await storage.session.set({ [BACK_KEY]: all });
}
