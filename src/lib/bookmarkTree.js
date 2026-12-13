// Pure: the bookmark tree offered for import, minus the Spaces root, non-http(s) bookmarks
// (bookmarklets, data:, chrome://) and any folder left empty.
const isWeb = (url) => /^https?:\/\//i.test(url);

export function importableTree(tree, excludeId) {
  const out = [];
  for (const n of tree ?? []) {
    if (n.id === excludeId) continue;
    if (n.url !== undefined) {
      if (isWeb(n.url)) out.push({ id: n.id, title: n.title, url: n.url });
      continue;
    }
    const children = importableTree(n.children ?? [], excludeId);
    if (children.length) out.push({ id: n.id, title: n.title, children });
  }
  return out;
}
