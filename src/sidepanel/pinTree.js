// Pins tree: pin rows + collapsible folder rows, with drag/drop (reorder, move into folders).
// Everything it needs from sidepanel.js comes in through ctx, so there is no circular import.
import { addPin, movePin, moveNode, pinIdsInTree } from "../lib/bookmarks.js";
import { dropIndex } from "../lib/dnd.js";

const TYPES = ["application/x-pin", "application/x-tab", "application/x-folder"];
const accepts = (e) => TYPES.some((t) => e.dataTransfer.types.includes(t));

// ctx: {
//   nodes, pinTab, openFolders, currentId, bm,
//   row, emptyItem, faviconUrl, msg,                  // sidepanel helpers
//   openPin(pin, boundTab), toggleFolder(id), renameFolder(li, node), folderMenu(li, node),
//   bindTab(tabId, pinId), setDropping(bool), scheduleRender()
// }
export function renderPinTree(container, ctx) {
  fillList(container, ctx.nodes, ctx.currentId, ctx);
  if (!ctx.nodes.length) container.replaceChildren(ctx.emptyItem(ctx.msg("dragToPin")));
  attachList(container, ctx.currentId, ctx);
}

function fillList(ul, nodes, parentId, ctx) {
  const items = [];
  for (const n of nodes) {
    if (!n.folder) {
      items.push(pinRow(n, ctx));
      continue;
    }
    const open = !!ctx.openFolders[n.id];
    items.push(folderRow(n, open, ctx));
    if (open) {
      const wrap = document.createElement("li");
      wrap.className = "sub-wrap";
      const sub = document.createElement("ul");
      sub.className = "list sub";
      fillList(sub, n.children, n.id, ctx);
      attachList(sub, n.id, ctx);
      wrap.append(sub);
      items.push(wrap);
    }
  }
  ul.replaceChildren(...items);
}

function pinRow(p, ctx) {
  const bound = ctx.pinTab[p.id];
  return ctx.row({
    icon: ctx.faviconUrl(p.url),
    title: p.title,
    open: !!bound,
    dim: !bound,
    active: !!bound?.active,
    onClick: () => ctx.openPin(p, bound),
    onRemove: bound ? () => chrome.tabs.remove(bound.id) : undefined,
    drag: { type: "application/x-pin", data: p.id },
  });
}

function folderRow(n, open, ctx) {
  const ids = pinIdsInTree(n);
  const li = ctx.row({
    title: `📂 ${n.title} (${ids.length})`,
    open: !open && ids.some((id) => ctx.pinTab[id]),
    onClick: () => {
      // Delay so a double-click (rename) doesn't re-render between its two clicks.
      clearTimeout(li._t);
      li._t = setTimeout(() => ctx.toggleFolder(n.id), 220);
    },
    drag: { type: "application/x-folder", data: n.id },
  });
  li.classList.add("folder");
  const arrow = document.createElement("span");
  arrow.className = "arrow";
  arrow.textContent = open ? "▾" : "▸";
  li.append(arrow);
  li.addEventListener("dblclick", () => {
    clearTimeout(li._t);
    ctx.renameFolder(li, n);
  });
  li.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    ctx.folderMenu(li, n);
  });

  // The middle of a folder row drops INTO it; its top/bottom quarter falls through to the list (insert before/after).
  const inside = (e) => {
    const r = li.getBoundingClientRect();
    const f = (e.clientY - r.top) / r.height;
    return f > 0.25 && f < 0.75;
  };
  li.addEventListener("dragover", (e) => {
    if (!accepts(e) || !inside(e)) return li.classList.remove("drop-target");
    e.preventDefault();
    e.stopPropagation();
    clearLine();
    li.classList.add("drop-target");
  });
  li.addEventListener("dragleave", (e) => {
    if (!li.contains(e.relatedTarget)) li.classList.remove("drop-target");
  });
  li.addEventListener("drop", (e) => {
    li.classList.remove("drop-target");
    if (!accepts(e) || !inside(e)) return;
    e.preventDefault();
    e.stopPropagation();
    performDrop(e.dataTransfer, n.id, undefined, ctx);
  });
  return li;
}

// Drop handlers for a list (top-level #pins or an open folder's ul); nested lists stop propagation.
function attachList(ul, parentId, ctx) {
  ul.ondragover = (e) => {
    if (!accepts(e)) return;
    e.preventDefault();
    e.stopPropagation();
    showLine(ul, e.clientY);
  };
  ul.ondragleave = (e) => {
    if (!ul.contains(e.relatedTarget)) clearLine();
  };
  ul.ondrop = (e) => {
    if (!accepts(e)) return;
    e.preventDefault();
    e.stopPropagation();
    clearLine();
    performDrop(e.dataTransfer, parentId, indexAt(ul, e.clientY), ctx);
  };
}

async function performDrop(dt, parentId, index, ctx) {
  const pinId = dt.getData("application/x-pin");
  const folderId = dt.getData("application/x-folder");
  const tabData = dt.getData("application/x-tab");
  ctx.setDropping(true);
  try {
    if (pinId) await movePin(ctx.bm, pinId, parentId, index);
    else if (folderId) await moveNode(ctx.bm, folderId, parentId, index);
    else if (tabData) {
      const { tabId, title, url } = JSON.parse(tabData);
      const pin = await addPin(ctx.bm, parentId, { title, url }, index);
      await ctx.bindTab(tabId, pin.id);
    }
  } catch (err) {
    console.error(err);
  } finally {
    ctx.setDropping(false);
    ctx.scheduleRender();
  }
}

// Direct rows of this list only (nested lists live inside a .sub-wrap item); indexes match raw bookmark order.
const listRows = (ul) => [...ul.children].filter((c) => c.classList.contains("row"));
function indexAt(ul, clientY) {
  return dropIndex(clientY, listRows(ul).map((r) => r.getBoundingClientRect()));
}
function showLine(ul, clientY) {
  clearLine();
  const rows = listRows(ul);
  const idx = indexAt(ul, clientY);
  const base = ul.getBoundingClientRect();
  let y = 0;
  if (rows.length) {
    y = idx < rows.length ? rows[idx].getBoundingClientRect().top - base.top : (ul.lastElementChild ?? rows[rows.length - 1]).getBoundingClientRect().bottom - base.top;
  }
  const line = document.createElement("div");
  line.className = "drop-line";
  line.style.top = `${y}px`;
  ul.append(line);
}
export function clearLine() {
  document.querySelectorAll(".drop-line").forEach((n) => n.remove());
}
