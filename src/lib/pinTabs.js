import { normalizeUrl } from "./groups.js";

const KEY = "pinTabs";

async function save(storage, b) {
  await storage.session.set({ [KEY]: b });
}

export async function getBindings(storage) {
  const r = await storage.session.get(KEY);
  return { ...(r[KEY] ?? {}) };
}

export async function bind(storage, tabId, pinId) {
  const b = await getBindings(storage);
  for (const k of Object.keys(b)) if (b[k] === pinId) delete b[k];
  b[String(tabId)] = pinId;
  await save(storage, b);
}

export async function unbindTab(storage, tabId) {
  const b = await getBindings(storage);
  delete b[String(tabId)];
  await save(storage, b);
}

export async function unbindPin(storage, pinId) {
  const b = await getBindings(storage);
  for (const k of Object.keys(b)) if (b[k] === pinId) delete b[k];
  await save(storage, b);
}

// Tab ids (numbers) bound to any of pinIds.
export function boundTabsIn(bindings, pinIds) {
  const ids = new Set(pinIds);
  return Object.entries(bindings).filter(([, pid]) => ids.has(pid)).map(([tid]) => Number(tid));
}

// allTabIds (optional): every existing tab id across windows; a binding is only dropped for a missing tab when it is absent there too.
export async function reconcile(storage, tabs, pins, allTabIds) {
  const b = await getBindings(storage);
  const tabIds = new Set(tabs.map((t) => String(t.id)));
  const pinIds = new Set(pins.map((p) => p.id));
  const everywhere = allTabIds ? new Set([...allTabIds].map(String)) : null;
  for (const [tid, pid] of Object.entries(b)) {
    if ((pinIds.has(pid) && !tabIds.has(tid) && !everywhere?.has(tid)) || (tabIds.has(tid) && !pinIds.has(pid))) delete b[tid];
  }
  const boundPins = new Set(Object.values(b));
  const boundTabs = new Set(Object.keys(b));
  for (const pin of pins) {
    if (boundPins.has(pin.id)) continue;
    const want = normalizeUrl(pin.url);
    const hit = tabs.find((t) => !boundTabs.has(String(t.id)) && normalizeUrl(t.pendingUrl || t.url) === want);
    if (hit) {
      b[String(hit.id)] = pin.id;
      boundTabs.add(String(hit.id));
      boundPins.add(pin.id);
    }
  }
  await save(storage, b);
  return b;
}

export function splitTabs(tabs, pins, bindings) {
  const byId = new Map(tabs.map((t) => [String(t.id), t]));
  const pinTab = {};
  const used = new Set();
  const filled = new Set();
  for (const pin of pins) pinTab[pin.id] = null;
  for (const [tid, pid] of Object.entries(bindings)) {
    const t = byId.get(tid);
    if (t && pid in pinTab && !filled.has(pid)) {
      pinTab[pid] = t;
      used.add(tid);
      filled.add(pid);
    }
  }
  return { pinTab, loose: tabs.filter((t) => !used.has(String(t.id))) };
}
