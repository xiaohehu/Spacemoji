import { ensureRoot, listSpaces, listPins, addPin } from "../lib/bookmarks.js";
import { getRouteRules, setRouteRules, getAutoRoute, setAutoRoute,
  getFocusSpaces, setFocus, getFocusAllow, setFocusAllow, addFocusAllow } from "../lib/state.js";
import { hostOf, normalizeDomain, spaceDomains, conflicts } from "../lib/route.js";
import { importableTree } from "../lib/bookmarkTree.js";
import { listImportableGroups, importGroups } from "../lib/groupImport.js";

const bm = chrome.bookmarks;
const $ = (id) => document.getElementById(id);
const msg = (key, ...subs) => chrome.i18n.getMessage(key, subs) || key;
const ALT = /Mac/.test(navigator.platform) ? "⌥" : "Alt+";

// Localize static markup: data-i18n -> text, data-i18n-title -> title.
for (const el of document.querySelectorAll("[data-i18n]")) el.firstChild.textContent = msg(el.dataset.i18n);
for (const el of document.querySelectorAll("[data-i18n-title]")) el.title = msg(el.dataset.i18nTitle);
document.title = msg("optionsTitle");
document.documentElement.lang = chrome.i18n.getUILanguage();
$("panel-note").textContent = msg("panelShortcutNote", `${ALT}1–9`);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e[k] = v;
  }
  e.append(...kids.filter((k) => k != null));
  return e;
}

const spaceLabel = (s) => `${s.emoji ? s.emoji + " " : ""}${s.name || msg("untitled")}`;

// ---- 0. Import tab groups ----
const genv = { tabsApi: { tabs: chrome.tabs, tabGroups: chrome.tabGroups }, bookmarks: bm, storage: chrome.storage };
const groupEdits = {}; // group id -> { title, on }: survives re-renders
let groupList = [];
let importingGroups = false;
let groupsStatus = "";

async function renderGroups() {
  groupList = await listImportableGroups(genv);
  for (const id of Object.keys(groupEdits)) if (!groupList.some((g) => String(g.id) === id)) delete groupEdits[id];
  $("groups").hidden = !groupList.length && !groupsStatus;
  $("groups-status").textContent = groupsStatus;
  const focused = document.activeElement?.dataset?.group;
  $("group-list").replaceChildren(...groupList.map((g) => {
    const edit = (groupEdits[g.id] ??= { title: g.suggested, on: true });
    const dot = el("span", { class: "dot" });
    dot.dataset.color = g.color;
    const input = el("input", { type: "text", value: edit.title, oninput: (e) => { edit.title = e.target.value; updateGroupsButton(); } });
    input.dataset.group = g.id;
    return el("div", { class: "group-row" },
      el("input", { type: "checkbox", checked: edit.on, onchange: (e) => { edit.on = e.target.checked; updateGroupsButton(); } }),
      dot, input,
      el("span", { class: "note", textContent: msg("importGroupsTabs", String(g.tabCount)) }),
      el("span", { class: "why" }));
  }));
  if (focused) $("group-list").querySelector(`input[data-group="${CSS.escape(focused)}"]`)?.focus();
  updateGroupsButton();
}

// Ticked rows whose title is empty, already a Space's, or used by another ticked row are flagged.
function updateGroupsButton() {
  const ticked = groupList.filter((g) => groupEdits[g.id]?.on);
  const count = new Map();
  for (const g of ticked) { const t = groupEdits[g.id].title.trim(); count.set(t, (count.get(t) ?? 0) + 1); }
  const taken = new Set(spaces.map((s) => s.title));
  let bad = 0;
  for (const row of $("group-list").children) {
    const g = groupList.find((x) => String(x.id) === row.querySelector("input[type=text]").dataset.group);
    const t = groupEdits[g.id].title.trim();
    const isBad = groupEdits[g.id].on && (!t || taken.has(t) || count.get(t) > 1);
    if (isBad) bad++;
    row.querySelector("input[type=text]").classList.toggle("bad", isBad);
    row.querySelector(".why").textContent = isBad && t ? msg("nameTaken") : "";
  }
  $("groups-go").textContent = msg("importGroupsGo", String(ticked.length));
  $("groups-go").disabled = importingGroups || !ticked.length || bad > 0;
}

$("groups-go").addEventListener("click", async () => {
  if (importingGroups) return;
  const items = groupList.filter((g) => groupEdits[g.id]?.on).map((g) => ({ groupId: g.id, title: groupEdits[g.id].title.trim() }));
  if (!items.length) return;
  importingGroups = true;
  updateGroupsButton();
  try {
    const created = await importGroups(genv, items, { pins: $("group-pins").checked });
    groupsStatus = msg("importGroupsDone", String(created.length));
  } catch (err) {
    groupsStatus = /^Title not available/.test(err?.message) ? msg("nameTaken") : msg("importFailed", "0");
  } finally {
    importingGroups = false;
    const shown = groupsStatus;
    setTimeout(() => { if (groupsStatus === shown) { groupsStatus = ""; scheduleRender(); } }, 4000);
    scheduleRender();
  }
});

// ---- 1. Shortcuts ----
const commandLabel = (c) => {
  if (c.name === "_execute_action") return msg("toggleSidePanel");
  const n = /^space-(\d)$/.exec(c.name);
  return n ? msg(`switchSpace${n[1]}`) : c.description || c.name;
};
const commandOrder = (c) => (c.name === "_execute_action" ? 0 : Number(c.name.replace(/\D/g, "")) || 99);

async function renderShortcuts() {
  const cmds = (await chrome.commands.getAll()).sort((a, b) => commandOrder(a) - commandOrder(b));
  $("commands").replaceChildren(
    ...cmds.map((c) =>
      el("li", {}, el("span", { textContent: commandLabel(c) }),
        c.shortcut ? el("kbd", { textContent: c.shortcut }) : el("span", { class: "unset", textContent: msg("shortcutNotSet") })),
    ),
  );
}
$("change-shortcuts").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));
// Shortcuts are edited in another tab; refresh when we come back.
addEventListener("focus", () => renderShortcuts().catch(() => {}));

// ---- 2. Auto-switch ----
$("auto-route").addEventListener("change", (e) => setAutoRoute(chrome.storage, e.target.checked));

// ---- Shared state ----
let rootId;
let spaces = [];
let pinsBySpace = {};
let rules = {};
let allow = {};
let focusOn = {};
const drafts = {}; // "kind:spaceId" -> unsent text in an "add domain" box (survives re-renders)
const checked = new Set(); // bookmark ids ticked in the import tree
const openFolders = new Set(); // folder ids expanded in the import tree
let treeInit = false;

async function load() {
  rootId = await ensureRoot(bm);
  spaces = await listSpaces(bm, rootId);
  pinsBySpace = Object.fromEntries(await Promise.all(spaces.map(async (s) => [s.id, await listPins(bm, s.id)])));
  rules = await getRouteRules(chrome.storage);
  allow = await getFocusAllow(chrome.storage);
  focusOn = await getFocusSpaces(chrome.storage);
}

// ---- 3. Spaces ----
function pinHosts(spaceId) {
  return [...new Set((pinsBySpace[spaceId] ?? []).map((p) => hostOf(p.url)).filter(Boolean))];
}

// Chip-list editor shared by "Extra domains" and "Allowlist": an add row plus a remover per chip.
// `drafts` keeps unsent text across re-renders; `isDup` rejects domains already covered elsewhere.
function domainEditor(spaceId, kind, { read, write, isDup = () => false, addDomain }) {
  const draftKey = `${kind}:${spaceId}`;
  const input = el("input", {
    type: "text",
    placeholder: msg("domainPlaceholder"),
    value: drafts[draftKey] ?? "",
    oninput: (e) => { drafts[draftKey] = e.target.value; e.target.classList.remove("bad"); },
    onkeydown: (e) => { if (e.key === "Enter") add(); },
  });
  input.dataset.draft = draftKey;
  async function add() {
    const d = normalizeDomain(input.value);
    if (!d) {
      input.classList.remove("bad");
      void input.offsetWidth; // restart the shake animation
      input.classList.add("bad");
      return;
    }
    drafts[draftKey] = "";
    input.value = "";
    const current = await read();
    if (current.includes(d) || isDup(d)) return; // duplicate: ignore
    await (addDomain ? addDomain(d) : write([...current, d]));
  }
  const remove = (d) => async () => write((await read()).filter((x) => x !== d));
  return { remove, row: el("div", { class: "add-row" }, input, el("button", { class: "btn", textContent: msg("addDomain"), onclick: add })) };
}

function renderSpaces() {
  const byDomain = new Map(conflicts(spaces, pinsBySpace, rules).map((c) => [c.domain, c.spaceIds]));
  const nameOf = (id) => spaceLabel(spaces.find((s) => s.id === id) ?? {});
  const chip = (spaceId, domain, onRemove, plain = false) => {
    const others = plain ? [] : (byDomain.get(domain) ?? []).filter((id) => id !== spaceId);
    const c = el("span", { class: "chip" + (onRemove ? "" : " readonly") + (others.length ? " conflict" : ""), textContent: domain });
    if (others.length) c.title = msg("conflictWith", others.map(nameOf).join(", "));
    if (onRemove) c.append(el("button", { class: "x", textContent: "×", title: msg("remove"), onclick: onRemove }));
    return c;
  };
  const focused = document.activeElement?.dataset?.draft;

  const cards = spaces.map((s) => {
    const hosts = pinHosts(s.id);
    const extraEditor = domainEditor(s.id, "extra", {
      read: async () => (await getRouteRules(chrome.storage))[s.id] ?? [],
      write: (list) => setRouteRules(chrome.storage, s.id, list),
      isDup: (d) => pinHosts(s.id).includes(d),
    });
    const allowEditor = domainEditor(s.id, "allow", {
      read: async () => (await getFocusAllow(chrome.storage))[s.id] ?? [],
      write: (list) => setFocusAllow(chrome.storage, s.id, list),
      addDomain: (d) => addFocusAllow(chrome.storage, s.id, d),
    });
    const extras = rules[s.id] ?? [];
    const allowed = allow[s.id] ?? [];
    const focusBox = el("input", {
      type: "checkbox",
      checked: !!focusOn[s.id],
      onchange: (e) => setFocus(chrome.storage, s.id, e.target.checked),
    });
    return el("div", { class: "card" },
      el("div", { class: "card-title" }, el("span", { class: "emoji", textContent: s.emoji || "" }), s.name || msg("untitled")),
      el("div", { class: "sub", textContent: msg("fromPins") }),
      el("div", { class: "chips" },
        ...(hosts.length ? hosts.map((h) => chip(s.id, h)) : [el("span", { class: "empty", textContent: msg("noPinDomains") })])),
      el("div", { class: "sub", textContent: msg("extraDomains") }),
      el("div", { class: "chips" },
        ...(extras.length ? extras.map((d) => chip(s.id, d, extraEditor.remove(d))) : [el("span", { class: "empty", textContent: msg("noExtraDomains") })])),
      extraEditor.row,
      el("div", { class: "sub", textContent: msg("focusMode") }),
      el("label", { class: "toggle" }, focusBox, el("span", { textContent: msg("focusHint") })),
      el("div", { class: "sub", textContent: msg("allowlist") }),
      el("div", { class: "chips" },
        ...(allowed.length ? allowed.map((d) => chip(s.id, d, allowEditor.remove(d), true)) : [el("span", { class: "empty", textContent: msg("noExtraDomains") })])),
      allowEditor.row,
    );
  });
  $("spaces").replaceChildren(...(cards.length ? cards : [el("p", { class: "empty", textContent: msg("noSpaces") })]));
  if (focused) $("spaces").querySelector(`input[data-draft="${CSS.escape(focused)}"]`)?.focus();
}

// ---- 4. Import from bookmarks ----
function treeNodes(nodes, depth) {
  return el("ul", {}, ...nodes.map((n) => {
    if (n.url) {
      const box = el("input", {
        type: "checkbox",
        checked: checked.has(n.id),
        onchange: (e) => { e.target.checked ? checked.add(n.id) : checked.delete(n.id); updateImportButton(); },
      });
      return el("li", {}, el("label", { title: n.url }, box,
        el("span", { textContent: n.title || n.url }),
        el("span", { class: "host", textContent: hostOf(n.url) ?? "" })));
    }
    const d = el("details", { open: openFolders.has(n.id) }, el("summary", { textContent: n.title || msg("untitled") }), treeNodes(n.children, depth + 1));
    d.addEventListener("toggle", () => (d.open ? openFolders.add(n.id) : openFolders.delete(n.id)));
    return el("li", {}, d);
  }));
}

let bookmarkById = new Map();
async function renderTree() {
  const tree = importableTree(await bm.getTree(), rootId);
  // getTree() has one unnamed root; show its children (Bookmarks Bar, Other, Mobile) as the top level.
  const top = tree.length === 1 && !tree[0].title ? tree[0].children : tree;
  if (!treeInit) { for (const n of top) openFolders.add(n.id); treeInit = true; }
  bookmarkById = new Map();
  (function walk(ns) { for (const n of ns) n.url ? bookmarkById.set(n.id, n) : walk(n.children); })(top);
  for (const id of [...checked]) if (!bookmarkById.has(id)) checked.delete(id);
  $("tree").replaceChildren(top.length ? treeNodes(top, 0) : el("p", { class: "empty", textContent: msg("importEmpty") }));

  const sel = $("import-space");
  const prev = sel.value;
  sel.replaceChildren(...spaces.map((s) => el("option", { value: s.id, textContent: spaceLabel(s) })));
  if (spaces.some((s) => s.id === prev)) sel.value = prev;
  updateImportButton();
}

let importing = false;
function updateImportButton() {
  $("import-go").disabled = importing || checked.size === 0 || spaces.length === 0;
}

function showStatus(text) {
  $("import-status").textContent = text;
  setTimeout(() => { if ($("import-status").textContent === text) $("import-status").textContent = ""; }, 3000);
}

$("import-go").addEventListener("click", async () => {
  if (importing) return;
  const spaceId = $("import-space").value;
  // Tree (folder) order, not click order. bookmarkById was filled by walking the tree.
  const picks = [...bookmarkById.values()].filter((n) => checked.has(n.id));
  if (!spaceId || !picks.length) return;
  importing = true;
  updateImportButton();
  let added = 0;
  try {
    for (const p of picks) {
      await addPin(bm, spaceId, { title: p.title, url: p.url });
      added++;
    }
    showStatus(msg("importAdded", String(added)));
  } catch {
    showStatus(msg("importFailed", String(added)));
  } finally {
    importing = false;
    checked.clear();
    scheduleRender();
  }
});

// ---- Render loop ----
let timer;
let rendering = false;
let again = false;
function scheduleRender() {
  clearTimeout(timer);
  timer = setTimeout(render, 50);
}
async function render() {
  if (rendering) { again = true; return; }
  rendering = true;
  try {
    await load();
    $("auto-route").checked = await getAutoRoute(chrome.storage);
    renderSpaces();
    await renderGroups();
    await renderTree();
  } finally {
    rendering = false;
    if (again) { again = false; scheduleRender(); }
  }
}

for (const ev of [bm.onCreated, bm.onRemoved, bm.onChanged, bm.onMoved, bm.onChildrenReordered]) ev?.addListener(scheduleRender);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && ("routeRules" in changes || "autoRoute" in changes || "focusSpaces" in changes || "focusAllow" in changes)) scheduleRender();
});

for (const ev of [chrome.tabGroups.onCreated, chrome.tabGroups.onUpdated, chrome.tabGroups.onRemoved, chrome.tabs.onRemoved]) ev.addListener(scheduleRender);
chrome.tabs.onUpdated.addListener((_id, info) => { if ("groupId" in info) scheduleRender(); });

renderShortcuts().catch(() => {});
render().then(() => {
  // Opened from the side panel's import button, or on first install with groups to import.
  if (location.hash === "#groups" && !$("groups").hidden) $("groups").scrollIntoView();
});
