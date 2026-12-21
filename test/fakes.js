// In-memory, promise-based fakes of the chrome.* methods used by Spaces.

export function makeBookmarks() {
  const nodes = new Map();
  let nextId = 100;
  nodes.set("0", { id: "0", title: "", index: 0 });
  nodes.set("1", { id: "1", parentId: "0", index: 0, title: "Bookmarks Bar" });
  const copy = (n) => ({ ...n });
  const need = (id) => {
    const n = nodes.get(String(id));
    if (!n) throw new Error(`No node with id ${id}`);
    return n;
  };
  const kids = (pid) =>
    [...nodes.values()].filter((n) => n.parentId === pid).sort((a, b) => a.index - b.index);
  const reindex = (pid) => kids(pid).forEach((n, i) => (n.index = i));
  const dropTree = (id) => {
    for (const k of kids(id)) dropTree(k.id);
    nodes.delete(id);
  };
  return {
    async get(id) {
      return [copy(need(id))];
    },
    async getChildren(id) {
      need(id);
      return kids(String(id)).map(copy);
    },
    async create({ parentId = "1", index, title = "", url } = {}) {
      need(parentId);
      const siblings = kids(parentId);
      const at = index === undefined ? siblings.length : Math.min(index, siblings.length);
      siblings.filter((n) => n.index >= at).forEach((n) => n.index++);
      const node = { id: String(nextId++), parentId, index: at, title };
      if (url !== undefined) node.url = url;
      nodes.set(node.id, node);
      return copy(node);
    },
    async update(id, changes) {
      const n = need(id);
      if (changes.title !== undefined) n.title = changes.title;
      if (changes.url !== undefined) n.url = changes.url;
      return copy(n);
    },
    async move(id, { parentId, index } = {}) {
      const n = need(id);
      const oldParent = n.parentId;
      const newParent = parentId ?? oldParent;
      need(newParent);
      if (newParent === oldParent && index !== undefined) {
        // Chrome: index refers to the pre-removal list.
        if (index === n.index || index === n.index + 1) return copy(n);
        if (index > n.index) index--;
      }
      n.parentId = undefined; // detach so siblings exclude it
      reindex(oldParent);
      const siblings = kids(newParent);
      const at = index === undefined ? siblings.length : Math.min(index, siblings.length);
      siblings.filter((s) => s.index >= at).forEach((s) => s.index++);
      n.parentId = newParent;
      n.index = at;
      reindex(newParent);
      return copy(n);
    },
    async remove(id) {
      const n = need(id);
      if (kids(n.id).length) throw new Error("Can't remove non-empty folder");
      nodes.delete(n.id);
      reindex(n.parentId);
    },
    async removeTree(id) {
      const n = need(id);
      dropTree(n.id);
      reindex(n.parentId);
    },
  };
}

export function makeTabsApi({ windowId = 1 } = {}) {
  const tabs = new Map();
  const groups = new Map();
  let nextTab = 1;
  let nextGroup = 1;
  let clock = 1;
  const copy = (o) => ({ ...o });
  const needTab = (id) => {
    const t = tabs.get(id);
    if (!t) throw new Error(`No tab with id: ${id}.`);
    return t;
  };
  const needGroup = (id) => {
    const g = groups.get(id);
    if (!g) throw new Error(`No group with id: ${id}.`);
    return g;
  };
  const activate = (t) => {
    for (const o of tabs.values()) if (o.windowId === t.windowId) o.active = false;
    t.active = true;
    t.lastAccessed = clock++;
    const g = groups.get(t.groupId);
    if (g) g.collapsed = false; // Chrome auto-expands
  };
  const pruneGroups = () => {
    for (const g of [...groups.values()])
      if (![...tabs.values()].some((t) => t.groupId === g.id)) groups.delete(g.id);
  };
  const tabsApi = {
    async query(f = {}) {
      return [...tabs.values()]
        .filter((t) =>
          ["windowId", "groupId", "active", "pinned"].every((k) => f[k] === undefined || t[k] === f[k]))
        .map(copy);
    },
    async get(id) {
      return copy(needTab(id));
    },
    async create({ windowId: w = windowId, url = "chrome://newtab/", active = true, pinned = false, pendingUrl } = {}) {
      const t = { id: nextTab++, windowId: w, url, groupId: -1, pinned, active: false, lastAccessed: clock++ };
      if (pendingUrl !== undefined) t.pendingUrl = pendingUrl;
      tabs.set(t.id, t);
      if (active) activate(t);
      return copy(t);
    },
    async update(id, props = {}) {
      const t = needTab(id);
      if (props.url !== undefined) t.url = props.url;
      if (props.pinned !== undefined) {
        t.pinned = props.pinned;
        if (props.pinned) {
          t.groupId = -1; // real Chrome ungroups a tab when it is pinned
          pruneGroups();
        }
      }
      if (props.active) activate(t);
      return copy(t);
    },
    async remove(ids) {
      for (const id of Array.isArray(ids) ? ids : [ids]) {
        const t = needTab(id);
        tabs.delete(id);
        // Chrome activates another tab in the window when the active one closes
        if (t.active) {
          const rest = [...tabs.values()].filter((o) => o.windowId === t.windowId);
          if (rest.length) activate(rest.reduce((a, b) => (b.lastAccessed > a.lastAccessed ? b : a)));
        }
      }
      pruneGroups();
    },
    // Moving a tab to another window takes it out of its group, as Chrome does.
    async move(id, { windowId: w, index } = {}) {
      const t = needTab(id);
      if (w !== undefined && w !== t.windowId) {
        t.windowId = w;
        t.groupId = -1;
        pruneGroups();
      }
      if (index !== undefined) t.index = index;
      return copy(t);
    },
    async group({ tabIds, groupId, createProperties } = {}) {
      const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
      ids.forEach(needTab);
      let g;
      if (groupId !== undefined) g = needGroup(groupId);
      else {
        const w = createProperties?.windowId ?? tabs.get(ids[0]).windowId;
        g = { id: nextGroup++, windowId: w, title: "", color: "grey", collapsed: false };
        groups.set(g.id, g);
      }
      for (const id of ids) needTab(id).groupId = g.id;
      pruneGroups();
      return g.id;
    },
  };
  const tabGroupsApi = {
    async query(f = {}) {
      return [...groups.values()]
        .filter((g) => ["windowId", "title", "color", "collapsed"].every((k) => f[k] === undefined || g[k] === f[k]))
        .map(copy);
    },
    async get(id) {
      return copy(needGroup(id));
    },
    async update(id, props = {}) {
      const g = needGroup(id);
      if (props.collapsed) {
        const hasActive = [...tabs.values()].some((t) => t.groupId === id && t.active && t.windowId === g.windowId);
        if (hasActive) throw new Error("Cannot collapse a group that contains the active tab.");
      }
      for (const k of ["title", "color", "collapsed"]) if (props[k] !== undefined) g[k] = props[k];
      return copy(g);
    },
  };
  const focused = [];
  const windowsApi = {
    async get(id) {
      return { id, type: "normal", focused: focused.at(-1) === id };
    },
    async update(id, props = {}) {
      if (props.focused) focused.push(id);
      return { id, focused: focused.at(-1) === id };
    },
    focusedLog: focused,
  };
  return { tabs: tabsApi, tabGroups: tabGroupsApi, windows: windowsApi };
}

function makeArea() {
  const data = {};
  return {
    async get(keys) {
      if (keys == null) return { ...data };
      if (typeof keys === "string") keys = [keys];
      const out = {};
      if (Array.isArray(keys)) {
        for (const k of keys) if (k in data) out[k] = data[k];
      } else {
        for (const [k, d] of Object.entries(keys)) out[k] = k in data ? data[k] : d;
      }
      return out;
    },
    async set(items) {
      Object.assign(data, items);
    },
  };
}

export function makeStorage() {
  return { local: makeArea(), session: makeArea() };
}
