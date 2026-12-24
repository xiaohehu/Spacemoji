import { ensureRoot, listSpaces, moveSpace, createSpace, renameSpace, deleteSpace, listPins, listPinTree, createPinFolder, moveNode, addPin, removePin, movePin, listFavorites, addFavorite, moveFavorite } from "../lib/bookmarks.js";
import { switchTo, openPin, findGroup, renameGroup, recolorGroup, colorFor, GROUP_COLORS, moveTabToSpace, openFavorite, pinTab, unpinIntoSpace } from "../lib/groups.js";
import { getCurrentSpaceId, setCurrentSpaceId, setSpaceColor, withColors, getFocusSpaces, setFocus } from "../lib/state.js";
import { dropIndex } from "../lib/dnd.js";
import { parseSpaceTitle, withEmoji, DEFAULT_EMOJI } from "../lib/emoji.js";
import "../vendor/emoji-picker-element/index.js";
import { pickerLocale } from "../lib/locale.js";
import pickerZhCN from "../vendor/emoji-picker-element/i18n-zh_CN.js";
import pickerZhTW from "../vendor/emoji-picker-element/i18n-zh_TW.js";
import pickerJa from "../vendor/emoji-picker-element/i18n-ja.js";
import pickerKo from "../vendor/emoji-picker-element/i18n-ko.js";
import pickerFr from "../vendor/emoji-picker-element/i18n-fr.js";
import pickerDe from "../vendor/emoji-picker-element/i18n-de.js";
import pickerEs from "../vendor/emoji-picker-element/i18n-es.js";
import { getBindings, bind, unbindPin, reconcile, splitTabs, boundTabsIn } from "../lib/pinTabs.js";
import { renderPinTree } from "./pinTree.js";
import { activateSpace } from "../lib/spaces.js";

const bm = chrome.bookmarks;
const gapi = { tabs: chrome.tabs, tabGroups: chrome.tabGroups };
const senv = { tabsApi: { ...gapi, windows: chrome.windows }, storage: chrome.storage };
const $ = (id) => document.getElementById(id);
const msg = (key, ...subs) => chrome.i18n.getMessage(key, subs) || key;
const DEFAULT_SPACE = msg("defaultSpace");
// Localize static markup: data-i18n -> text, data-i18n-title -> title.
for (const el of document.querySelectorAll("[data-i18n]")) el.firstChild.textContent = msg(el.dataset.i18n);
for (const el of document.querySelectorAll("[data-i18n-title]")) el.title = msg(el.dataset.i18nTitle);
const PICKER_STRINGS = { zh_CN: pickerZhCN, zh_TW: pickerZhTW, ja: pickerJa, ko: pickerKo, fr: pickerFr, de: pickerDe, es: pickerEs };
const PICKER = pickerLocale(chrome.i18n.getUILanguage());

let windowId;
let rootId;
let rendering = false;
let again = false;
let timer;
let dropping = false; // a #favs drop is in flight; render must not interleave with its multi-step update
let currentSpace = null; // last rendered Space (for the new-folder button)
let editing = false; // an inline input is open; render must not clobber it

function scheduleRender() {
  clearTimeout(timer);
  timer = setTimeout(render, 50);
}

// Returns {spaces, current}; current is null when this window has no Space (a new window, or the
// user is on a tab outside the Spaces) or none exists yet.
async function loadState() {
  rootId = await ensureRoot(bm);
  const spaces = await withColors(chrome.storage, await listSpaces(bm, rootId));
  if (spaces.length === 0) return { spaces, current: null };
  const id = await getCurrentSpaceId(chrome.storage, windowId);
  let current = spaces.find((s) => s.id === id) ?? null;
  if (!current && !id) {
    // No pointer yet (e.g. window ids changed after a restart): use the active tab's Space, if any.
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    const group = tab && tab.groupId !== -1 ? await chrome.tabGroups.get(tab.groupId).catch(() => null) : null;
    current = (group && spaces.find((s) => s.title === group.title)) ?? null;
    if (current) await setCurrentSpaceId(chrome.storage, windowId, current.id);
  }
  return { spaces, current };
}

function faviconUrl(url) {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=32`;
  } catch {
    return "";
  }
}

function row({ icon, title, active, open, dim, onClick, onRemove, drag }) {
  const li = document.createElement("li");
  li.className = "row" + (active ? " active" : "") + (open ? " open" : "") + (dim ? " dim" : "");
  if (icon) {
    const img = document.createElement("img");
    img.src = icon;
    img.alt = "";
    img.addEventListener("error", () => img.remove());
    li.append(img);
  }
  const t = document.createElement("span");
  t.className = "t";
  t.textContent = title || msg("untitled");
  li.append(t);
  if (onRemove) {
    const x = document.createElement("button");
    x.className = "x";
    x.textContent = "×";
    x.addEventListener("click", (e) => {
      e.stopPropagation();
      onRemove();
    });
    li.append(x);
  }
  li.addEventListener("click", onClick);
  if (drag) {
    li.draggable = true;
    li.addEventListener("dragstart", (e) => e.dataTransfer.setData(drag.type, drag.data));
  }
  return li;
}

// Favorites: square icon tiles (pinned tabs shared by every Space).
function favTile({ icon, title, active, open, dim, onClick, onRemove, dragData }) {
  const li = document.createElement("li");
  const b = document.createElement("button");
  b.className = "fav" + (active ? " active" : "") + (open ? " open" : "") + (dim ? " dim" : "");
  b.title = title || "";
  const img = document.createElement("img");
  img.src = icon;
  img.alt = "";
  img.addEventListener("error", () => img.remove());
  b.append(img);
  if (onRemove) {
    const x = document.createElement("span");
    x.className = "x";
    x.textContent = "×";
    x.addEventListener("click", (e) => {
      e.stopPropagation();
      onRemove();
    });
    b.append(x);
  }
  b.addEventListener("click", onClick);
  b.draggable = true;
  b.addEventListener("dragstart", (e) => e.dataTransfer.setData("application/x-fav", dragData));
  li.append(b);
  return li;
}

const FAV_DROP_TYPES = ["application/x-tab", "application/x-pin", "application/x-fav"];

// Insert position from the pointer's x among the tiles (dropIndex works on one axis: map left/width to top/height).
function favIndexAt(favsEl, clientX) {
  const rects = [...favsEl.querySelectorAll(".fav")].map((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.left, height: r.width };
  });
  return dropIndex(clientX, rects);
}

const allTabIds = async () => (await chrome.tabs.query({})).map((t) => t.id);

async function renderFavs(current) {
  const favs = await listFavorites(bm, rootId);
  const pinned = await chrome.tabs.query({ windowId, pinned: true });
  let bindings = {};
  try {
    // Reconcile against every window's pinned tabs so panels in two windows don't delete each other's bindings.
    const allPinned = await chrome.tabs.query({ pinned: true });
    bindings = await reconcile(chrome.storage, allPinned, favs, await allTabIds());
  } catch {
    // storage failure: render as if nothing is bound
  }
  const { pinTab: favTab } = splitTabs(pinned, favs, bindings);
  const favsEl = $("favs");
  favsEl.replaceChildren(
    ...(favs.length
      ? favs.map((f) => {
          const bound = favTab[f.id];
          return favTile({
            icon: faviconUrl(f.url),
            title: f.title,
            open: !!bound,
            dim: !bound,
            active: !!bound?.active,
            onClick: async () => {
              const id = await openFavorite(gapi, windowId, f, bound?.id);
              await bind(chrome.storage, id, f.id);
              scheduleRender();
            },
            onRemove: bound ? () => chrome.tabs.remove(bound.id) : undefined,
            dragData: f.id,
          });
        })
      : [emptyItem(msg("dragToFavorite"))]),
  );
  const section = $("favs-section");
  const accepts = (e) => FAV_DROP_TYPES.some((t) => e.dataTransfer.types.includes(t));
  section.ondragover = (e) => {
    if (!accepts(e)) return;
    e.preventDefault();
    section.classList.add("drop-target");
  };
  section.ondragleave = (e) => {
    if (!section.contains(e.relatedTarget)) section.classList.remove("drop-target");
  };
  section.ondrop = async (e) => {
    section.classList.remove("drop-target");
    if (!accepts(e)) return;
    e.preventDefault();
    const idx = favIndexAt(favsEl, e.clientX);
    const favId = e.dataTransfer.getData("application/x-fav");
    const pinId = e.dataTransfer.getData("application/x-pin");
    const tabData = e.dataTransfer.getData("application/x-tab");
    dropping = true;
    try {
      if (favId) await moveFavorite(bm, favId, rootId, idx);
      else if (tabData) {
        const { tabId, title, url } = JSON.parse(tabData);
        const fav = await addFavorite(bm, rootId, { title, url }, idx);
        await bind(chrome.storage, tabId, fav.id);
        await pinTab(gapi, tabId);
      } else if (pinId) {
        await moveFavorite(bm, pinId, rootId, idx);
        const entry = Object.entries(await getBindings(chrome.storage)).find(([, p]) => p === pinId);
        if (entry) await pinTab(gapi, Number(entry[0])).catch(() => {});
      }
    } finally {
      dropping = false;
      scheduleRender();
    }
  };
}

function emptyItem(text) {
  const li = document.createElement("li");
  li.className = "empty";
  li.textContent = text;
  return li;
}

async function render() {
  if (editing || dropping) return; // finishing the edit/drop schedules a render
  if (rendering) {
    again = true;
    return;
  }
  rendering = true;
  try {
    const { spaces, current } = await loadState();
    importable = (await chrome.tabGroups.query({})).filter((g) => !spaces.some((s) => s.title === g.title)).length;
    await renderFavs(current);
    focusMap = await getFocusSpaces(chrome.storage);
    if (!current) {
      currentSpace = null;
      if (!editing) {
        $("header").textContent = msg(spaces.length ? "chooseSpace" : "emptyHeader");
        $("header").ondblclick = null;
      }
      delete document.body.dataset.color;
      $("pins").replaceChildren();
      $("tabs").replaceChildren();
      $("tabs-count").textContent = 0;
      renderBar(spaces, null);
      return;
    }
    if (!editing) {
      $("header").textContent = `${current.emoji} ${current.name}`;
      $("header").ondblclick = () => renameCurrent(current, spaces);
    }

    // Group tabs + pins, then split into pin-bound and loose tabs
    const pins = await listPins(bm, current.id);
    const group = await findGroup(gapi, windowId, current);
    // Tint the panel with the Space's group color (actual group color wins, so recoloring in Chrome follows)
    document.body.dataset.color = group?.color ?? colorFor(current);
    const tabs = group ? await chrome.tabs.query({ windowId, groupId: group.id }) : [];
    let bindings = {};
    try {
      bindings = await reconcile(chrome.storage, tabs, pins, await allTabIds());
    } catch {
      // storage failure: render as if nothing is bound
    }
    const { pinTab, loose } = splitTabs(tabs, pins, bindings);

    // Pins (tree: pins + folders)
    const { openFolders = {} } = await chrome.storage.local.get("openFolders");
    currentSpace = current;
    renderPinTree($("pins"), {
      nodes: await listPinTree(bm, current.id),
      pinTab,
      openFolders,
      currentId: current.id,
      bm,
      row,
      emptyItem,
      faviconUrl,
      msg,
      openPin: async (p, bound) => {
        const id = await openPin(gapi, windowId, current, p, bound?.id);
        await bind(chrome.storage, id, p.id);
        scheduleRender();
      },
      toggleFolder: async (id) => {
        const { openFolders: cur = {} } = await chrome.storage.local.get("openFolders");
        if (cur[id]) delete cur[id];
        else cur[id] = true;
        await chrome.storage.local.set({ openFolders: cur });
        scheduleRender();
      },
      renameFolder,
      folderMenu: openFolderMenu,
      bindTab: (tabId, pinId) => bind(chrome.storage, tabId, pinId),
      setDropping: (v) => (dropping = v),
      scheduleRender,
    });

    // Open tabs (unbound only); the whole section accepts pin drags to unpin
    $("tabs-count").textContent = loose.length;
    $("tabs").replaceChildren(
      ...loose.map((t) =>
            row({
              icon: t.favIconUrl || faviconUrl(t.url),
              title: t.title,
              active: t.active,
              onClick: () => chrome.tabs.update(t.id, { active: true }),
              onRemove: () => chrome.tabs.remove(t.id),
              // The extension's own pages (e.g. the focus block page) are not pinnable.
              drag: t.url?.startsWith(chrome.runtime.getURL("")) ? undefined : { type: "application/x-tab", data: JSON.stringify({ tabId: t.id, title: t.title, url: t.url }) },
            }),
          ),
    );
    const tabsSection = $("tabs").closest("section");
    const hasPin = (e) => ["application/x-pin", "application/x-fav"].some((t) => e.dataTransfer.types.includes(t));
    tabsSection.ondragover = (e) => {
      if (!hasPin(e)) return;
      e.preventDefault();
      tabsSection.classList.add("drop-target");
    };
    tabsSection.ondragleave = (e) => {
      if (!tabsSection.contains(e.relatedTarget)) tabsSection.classList.remove("drop-target");
    };
    tabsSection.ondrop = async (e) => {
      tabsSection.classList.remove("drop-target");
      const favId = e.dataTransfer.getData("application/x-fav");
      const pinId = favId || e.dataTransfer.getData("application/x-pin");
      if (!pinId) return;
      e.preventDefault();
      // A dropped favorite leaves Favorites: its pinned tab goes back into this Space's group.
      const entry = favId && Object.entries(await getBindings(chrome.storage)).find(([, p]) => p === favId);
      await removePin(bm, pinId);
      await unbindPin(chrome.storage, pinId);
      if (entry) await unpinIntoSpace(gapi, Number(entry[0]), current).catch(() => {});
      scheduleRender();
    };

    renderBar(spaces, current);
  } finally {
    rendering = false;
    if (again) {
      again = false;
      scheduleRender();
    }
  }
}

// Bottom bar: one emoji per Space + ＋ (+ an import button when there are tab groups that aren't Spaces)
let focusMap = {};
let importable = 0;
function renderBar(spaces, current) {
    barSpaces = spaces;
    const bar = $("bar");
    bar.replaceChildren(
      ...spaces.map((s) => {
        const b = document.createElement("button");
        b.textContent = s.emoji;
        const n = spaces.indexOf(s) + 1;
        b.title = n <= 9 ? `${s.title}  (${ALT}${n})` : s.title;
        b.className = ["space", s.id === current?.id ? "active" : "", focusMap[s.id] ? "focus" : ""].filter(Boolean).join(" ");
        b.draggable = true;
        b.addEventListener("dragstart", (e) => e.dataTransfer.setData("application/x-space", s.id));
        b.addEventListener("click", async () => {
          await activateSpace(senv, windowId, s, spaces);
          scheduleRender();
        });
        b.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openSpaceMenu(b, s);
        });
        if (s.id !== current?.id) acceptMoveDrops(b, s, current, spaces);
        return b;
      }),
    );
    const add = document.createElement("button");
    add.textContent = "＋";
    add.title = msg("newSpace");
    add.addEventListener("click", () => newSpace(add, spaces));
    bar.append(add);
    if (importable) {
      const imp = document.createElement("button");
      imp.className = "import";
      imp.textContent = "⤓";
      imp.title = msg("importGroups");
      imp.addEventListener("click", () => chrome.tabs.create({ windowId, url: chrome.runtime.getURL("src/options/index.html#groups") }));
      bar.append(imp);
    }
    acceptSpaceReorder(bar);
}

// Drag an emoji along the bar to reorder Spaces (the bookmark folders move).
function acceptSpaceReorder(bar) {
  const isSpace = (e) => e.dataTransfer.types.includes("application/x-space");
  bar.ondragover = (e) => {
    if (!isSpace(e)) return;
    e.preventDefault();
    bar.classList.add("drop-target");
  };
  bar.ondragleave = (e) => {
    if (!bar.contains(e.relatedTarget)) bar.classList.remove("drop-target");
  };
  bar.ondrop = async (e) => {
    bar.classList.remove("drop-target");
    const id = isSpace(e) && e.dataTransfer.getData("application/x-space");
    if (!id) return;
    e.preventDefault();
    const rects = [...bar.querySelectorAll("button.space")].map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.left, height: r.width };
    });
    dropping = true;
    try {
      await moveSpace(bm, rootId, id, dropIndex(e.clientX, rects));
    } finally {
      dropping = false;
      scheduleRender();
    }
  };
}

// Drop a tab or pin on another Space's emoji to move it there (a pin keeps its open tab bound and moves it too).
function acceptMoveDrops(btn, target, current, spaces) {
  const movable = (e) => ["application/x-tab", "application/x-pin", "application/x-folder"].some((t) => e.dataTransfer.types.includes(t));
  btn.addEventListener("dragover", (e) => {
    if (!movable(e)) return;
    e.preventDefault();
    btn.classList.add("drop-target");
  });
  btn.addEventListener("dragleave", () => btn.classList.remove("drop-target"));
  btn.addEventListener("drop", async (e) => {
    btn.classList.remove("drop-target");
    if (!movable(e)) return;
    e.preventDefault();
    const pinId = e.dataTransfer.getData("application/x-pin");
    const folderId = e.dataTransfer.getData("application/x-folder");
    const tabData = e.dataTransfer.getData("application/x-tab");
    dropping = true;
    try {
      let tabId;
      if (folderId) {
        // The folder moves with every bound open tab of its descendant pins; bindings stay as they are.
        const pinIds = (await listPins(bm, folderId)).map((p) => p.id);
        if (!(await moveNode(bm, folderId, target.id))) return;
        const bound = boundTabsIn(await getBindings(chrome.storage), pinIds);
        const tabs = [];
        for (const id of bound) {
          const t = await chrome.tabs.get(id).catch(() => null);
          if (t && t.windowId === windowId) tabs.push(id);
        }
        for (const id of tabs) await moveTabToSpace(gapi, windowId, id, target, null, spaces).catch(() => {});
        // Re-show the current Space once, after all moves.
        if (tabs.length && current) await switchTo(gapi, windowId, current, spaces).catch(() => {});
      } else if (pinId) {
        await movePin(bm, pinId, target.id);
        const entry = Object.entries(await getBindings(chrome.storage)).find(([, p]) => p === pinId);
        tabId = entry && Number(entry[0]);
      } else if (tabData) {
        tabId = JSON.parse(tabData).tabId;
      }
      if (tabId) await moveTabToSpace(gapi, windowId, tabId, target, current, spaces).catch(() => {});
    } finally {
      dropping = false;
      scheduleRender();
    }
  });
}

// Alt/Option+1…9 (panel focused) jumps to the nth Space (same key on every OS; Chrome leaves it free).
let barSpaces = [];
const ALT = /Mac/.test(navigator.platform) ? "⌥" : "Alt+";
document.addEventListener("keydown", async (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || editing || !/^Digit[1-9]$/.test(e.code)) return;
  const s = barSpaces[Number(e.code.slice(5)) - 1];
  if (!s) return;
  e.preventDefault();
  await activateSpace(senv, windowId, s, barSpaces);
  scheduleRender();
});

// Inline text input: Enter or clicking away saves (if changed), Esc cancels. Rejects duplicate titles.
// commitOnPick: picking an emoji saves immediately (rename); otherwise it only edits the text (new Space).
function inlineInput({ value = "", placeholder = "", emptyValue = "", spaces, exclude, commitOnPick = false, emoji = true, commitUnchanged = false, onSubmit }) {
  const input = document.createElement("input");
  input.className = "inline-input";
  input.value = value;
  input.placeholder = placeholder;
  editing = true;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    editing = false;
    picker.remove();
    scheduleRender();
  };
  // fromBlur: focus already left, so a rejected title just cancels instead of flashing.
  const submit = async (fromBlur = false) => {
    if (finished) return;
    const title = input.value.trim() || emptyValue;
    if (!title || title === exclude) return finish();
    if (spaces.some((s) => s.title === title)) {
      if (fromBlur) return finish();
      input.classList.add("bad");
      setTimeout(() => input.classList.remove("bad"), 600);
      return;
    }
    finished = true;
    picker.remove();
    try {
      await onSubmit(title);
    } catch (err) {
      console.error(err);
    } finally {
      editing = false;
      scheduleRender();
    }
  };
  const picker = emoji ? emojiPicker(input, () => commitOnPick && submit()) : document.createElement("div"); // detached stub when no picker
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") finish();
    else if (e.key === "Enter") submit();
  });
  // Moving between the input and the picker keeps the edit open; leaving both saves if anything changed.
  const leftBoth = (e) => {
    const to = e.relatedTarget;
    if (to === input || picker.contains(to)) return;
    if (!commitUnchanged && input.value.trim() === value.trim()) finish();
    else submit(true);
  };
  input.addEventListener("blur", leftBoth);
  picker.addEventListener("focusout", leftBoth);
  picker.addEventListener("keydown", (e) => e.key === "Escape" && finish());
  return input;
}

// Full emoji picker (search + categories) shown next to an inline input; picking swaps the title's leading emoji.
const EMOJI_DATA = chrome.runtime.getURL(`src/vendor/emoji-data/${PICKER.data}.json`);
// The picker re-checks its cached data with a HEAD request, which chrome-extension:// URLs reject
// ("Failed to fetch"). Serve those checks with a GET of the bundled file instead.
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) =>
  init?.method === "HEAD" && String(input).startsWith(chrome.runtime.getURL(""))
    ? nativeFetch(input, { ...init, method: "GET" })
    : nativeFetch(input, init);
function emojiPicker(input, onPick) {
  const el = document.createElement("div");
  el.className = "emoji-popover";
  const picker = document.createElement("emoji-picker");
  picker.dataSource = EMOJI_DATA;
  picker.locale = PICKER.data; // separate cached database per data file
  if (PICKER.strings) picker.i18n = PICKER_STRINGS[PICKER.strings];
  picker.addEventListener("emoji-click", (e) => {
    const emoji = e.detail.unicode;
    input.value = withEmoji(input.value, emoji);
    input.focus();
    input.setSelectionRange(emoji.length + 1, input.value.length);
    onPick();
  });
  el.append(picker);
  // Clicking the picker's empty areas would blur to <body> and cancel the edit; only let inputs/buttons take focus.
  el.addEventListener("pointerdown", (ev) => {
    if (!ev.composedPath()[0].closest?.("input, button")) ev.preventDefault();
  });
  document.body.append(el);
  // Position once the input is in the DOM: below it near the top, above it near the bottom.
  requestAnimationFrame(() => {
    if (!el.isConnected) return;
    const r = input.getBoundingClientRect();
    const h = el.offsetHeight;
    el.style.top = `${r.top > innerHeight / 2 ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  });
  return el;
}

function renameCurrent(current, spaces) {
  if (editing) return;
  const input = inlineInput({
    value: current.title,
    spaces,
    exclude: current.title,
    commitOnPick: true,
    onSubmit: async (title) => {
      await renameSpace(bm, current.id, title);
      await renameGroup(gapi, windowId, current.title, title);
    },
  });
  $("header").replaceChildren(input);
  input.focus();
  // Select just the name so typing keeps the emoji.
  const { emoji, name } = parseSpaceTitle(current.title);
  const hasEmoji = current.title.trim().startsWith(emoji);
  input.setSelectionRange(hasEmoji ? input.value.length - name.length : 0, input.value.length);
}

function newSpace(addBtn, spaces) {
  if (editing) return;
  const emoji = DEFAULT_EMOJI;
  const input = inlineInput({
    value: `${emoji} ${DEFAULT_SPACE}`,
    placeholder: DEFAULT_SPACE,
    emptyValue: DEFAULT_SPACE,
    spaces,
    onSubmit: async (title) => {
      const space = await createSpace(bm, rootId, title);
      await activateSpace(senv, windowId, space, await listSpaces(bm, rootId));
    },
  });
  addBtn.replaceWith(input);
  input.focus();
  input.setSelectionRange(emoji.length + 1, input.value.length); // typing replaces "Default", keeps the emoji
}

// Right-click a Space emoji: pick one of Chrome's 9 group colors, or delete (click twice to confirm).
let menuEl = null;
function closeSpaceMenu() {
  menuEl?.remove();
  menuEl = null;
  document.removeEventListener("pointerdown", onOutside, true);
  document.removeEventListener("keydown", onMenuKey, true);
}
function onOutside(e) {
  if (menuEl && !menuEl.contains(e.target)) closeSpaceMenu();
}
function onMenuKey(e) {
  if (e.key === "Escape") closeSpaceMenu();
}
function openSpaceMenu(btn, space) {
  closeSpaceMenu();
  menuEl = document.createElement("div");
  menuEl.className = "space-menu";
  const swatches = document.createElement("div");
  swatches.className = "swatches";
  const chosen = space.color ?? colorFor(space);
  for (const c of GROUP_COLORS) {
    const sw = document.createElement("button");
    sw.className = "swatch" + (c === chosen ? " chosen" : "");
    sw.dataset.color = c;
    sw.title = msg(`color_${c}`);
    sw.addEventListener("click", async () => {
      closeSpaceMenu();
      await setSpaceColor(chrome.storage, space.id, c);
      await recolorGroup(gapi, windowId, space, c);
      scheduleRender();
    });
    swatches.append(sw);
  }
  const del = document.createElement("button");
  del.className = "menu-delete";
  del.textContent = msg("deleteSpace");
  del.addEventListener("click", () => {
    if (!del.dataset.armed) {
      del.dataset.armed = "1";
      del.textContent = msg("confirmDelete");
      return;
    }
    closeSpaceMenu();
    deleteSpaceNow(space);
  });
  const settings = document.createElement("button");
  settings.className = "menu-item";
  settings.textContent = msg("settings");
  settings.addEventListener("click", () => {
    closeSpaceMenu();
    chrome.runtime.openOptionsPage();
  });
  const on = !!focusMap[space.id];
  const focus = document.createElement("button");
  focus.className = "menu-item";
  focus.textContent = `🎯 ${msg("focusMode")}${on ? " ✓" : ""}`;
  focus.addEventListener("click", async () => {
    closeSpaceMenu();
    await setFocus(chrome.storage, space.id, !on);
  });
  menuEl.append(swatches, focus, settings, del);
  document.body.append(menuEl);
  // Place above the emoji, kept inside the panel
  const r = btn.getBoundingClientRect();
  const w = menuEl.offsetWidth;
  menuEl.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
  menuEl.style.top = `${r.top - menuEl.offsetHeight - 6}px`;
  document.addEventListener("pointerdown", onOutside, true);
  document.addEventListener("keydown", onMenuKey, true);
}

async function deleteSpaceNow(space) {
  const wasCurrent = (await getCurrentSpaceId(chrome.storage, windowId)) === space.id;
  // Remember the Space's tabs before its bookmarks go away (group is found by title)
  const group = await findGroup(gapi, windowId, space);
  const tabIds = group ? (await chrome.tabs.query({ windowId, groupId: group.id })).map((t) => t.id) : [];
  await deleteSpace(bm, space.id);
  // The window is left without a Space; the user picks the next one.
  if (wasCurrent) await setCurrentSpaceId(chrome.storage, windowId, null);
  // Delete the group like Chrome's "Delete group": close its tabs
  if (tabIds.length) {
    const others = await chrome.tabs.query({ windowId });
    if (others.length <= tabIds.length) await chrome.tabs.create({ windowId }); // keep the window alive
    await chrome.tabs.remove(tabIds).catch(() => {});
  }
  scheduleRender();
}

function renameFolder(li, node) {
  if (editing) return;
  const input = inlineInput({
    value: node.title,
    spaces: [],
    exclude: node.title,
    emoji: false,
    onSubmit: (title) => bm.update(node.id, { title }),
  });
  li.draggable = false;
  for (const ev of ["click", "dblclick"]) input.addEventListener(ev, (e) => e.stopPropagation());
  li.querySelector(".t").replaceWith(input);
  input.focus();
  input.select();
}

$("new-folder").addEventListener("click", () => {
  if (editing || !currentSpace) return;
  const parentId = currentSpace.id;
  const li = document.createElement("li");
  const input = inlineInput({
    value: msg("folderDefault"),
    spaces: [],
    emoji: false,
    commitUnchanged: true,
    onSubmit: async (title) => {
      const f= await createPinFolder(bm, parentId, title, 0);
      const { openFolders = {} } = await chrome.storage.local.get("openFolders");
      openFolders[f.id] = true;
      await chrome.storage.local.set({ openFolders });
    },
  });
  li.append(input);
  $("pins").prepend(li);
  input.focus();
  input.select();
});

// Right-click a folder row: delete (click twice to confirm). Open bound tabs stay; the background unbinds.
function openFolderMenu(li, node) {
  closeSpaceMenu();
  menuEl = document.createElement("div");
  menuEl.className = "space-menu";
  const del = document.createElement("button");
  del.className = "menu-delete";
  del.textContent = msg("deleteFolder");
  del.addEventListener("click", async () => {
    if (!del.dataset.armed) {
      del.dataset.armed = "1";
      del.textContent = msg("confirmDelete");
      return;
    }
    closeSpaceMenu();
    try {
      await bm.removeTree(node.id);
    } catch {
      // already gone (e.g. removed via sync)
    }
    scheduleRender();
  });
  menuEl.append(del);
  document.body.append(menuEl);
  const r = li.getBoundingClientRect();
  const w = menuEl.offsetWidth;
  menuEl.style.left = `${Math.max(8, Math.min(r.left + 14, innerWidth - w - 8))}px`;
  menuEl.style.top = `${Math.min(r.bottom + 2, innerHeight - menuEl.offsetHeight - 8)}px`;
  document.addEventListener("pointerdown", onOutside, true);
  document.addEventListener("keydown", onMenuKey, true);
}

$("pin-current").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (!tab?.url || tab.url.startsWith(chrome.runtime.getURL(""))) return;
  if ((await getBindings(chrome.storage))[String(tab.id)]) return; // already pinned
  const { current } = await loadState();
  if (!current) return;
  const pin = await addPin(bm, current.id, { title: tab.title, url: tab.url });
  await bind(chrome.storage, tab.id, pin.id);
  scheduleRender();
});

async function init() {
  windowId = (await chrome.windows.getCurrent()).id;
  const events = [
    chrome.bookmarks.onCreated, chrome.bookmarks.onRemoved, chrome.bookmarks.onChanged,
    chrome.bookmarks.onMoved, chrome.bookmarks.onChildrenReordered,
    chrome.tabs.onRemoved, chrome.tabs.onActivated, chrome.tabs.onCreated, chrome.tabs.onMoved,
    chrome.tabGroups.onUpdated, chrome.tabGroups.onCreated, chrome.tabGroups.onRemoved,
  ];
  for (const ev of events) ev.addListener(scheduleRender);
  chrome.tabs.onUpdated.addListener((_id, info) => {
    if (info.status === "complete" || "title" in info || "pinned" in info || "favIconUrl" in info || "url" in info || "groupId" in info) scheduleRender();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && ("focusSpaces" in changes || `currentSpace:${windowId}` in changes)) scheduleRender();
  });
  render();
}
init();
