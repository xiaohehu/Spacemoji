import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBookmarks } from "./fakes.js";
import {
  ensureRoot, listSpaces, createSpace, renameSpace, deleteSpace,
  listPins, addPin, movePin, removePin, listFavorites, addFavorite, moveFavorite, tidyFavorites,
  listPinTree, createPinFolder, moveNode, pinIdsInTree,
} from "../src/lib/bookmarks.js";

const pin = (t) => ({ title: t, url: `https://${t.toLowerCase()}.com/` });
const titles = async (api, id) => (await listPins(api, id)).map((p) => p.title);

test("ensureRoot creates folder when missing", async () => {
  const api = makeBookmarks();
  const id = await ensureRoot(api);
  const kids = await api.getChildren("1");
  assert.equal(kids.length, 1);
  assert.equal(kids[0].title, "Spaces");
  assert.equal(kids[0].id, id);
  assert.equal(await ensureRoot(api), id);
  assert.equal((await api.getChildren("1")).length, 1);
});

test("listSpaces returns folders with parsed emoji", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  await createSpace(api, root, "🎮 娱乐");
  await createSpace(api, root, "Work");
  await api.create({ parentId: root, title: "x", url: "https://x.com/" });
  const spaces = await listSpaces(api, root);
  assert.equal(spaces.length, 2);
  assert.equal(spaces[0].emoji, "🎮");
  assert.equal(spaces[0].name, "娱乐");
  assert.equal(spaces[0].index, 0);
  assert.equal(spaces[1].emoji, "📁");
  assert.equal(spaces[1].index, 1);
});

test("createSpace returns Space; renameSpace updates title", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const s = await createSpace(api, root, "💻 Code");
  assert.deepEqual(s, { id: s.id, title: "💻 Code", emoji: "💻", name: "Code", index: 0 });
  await renameSpace(api, s.id, "🎵 Music");
  assert.equal((await listSpaces(api, root))[0].title, "🎵 Music");
});

test("addPin appends and at index", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const s = await createSpace(api, root, "Work");
  await addPin(api, s.id, pin("A"));
  await addPin(api, s.id, pin("B"));
  const c = await addPin(api, s.id, pin("C"), 1);
  assert.equal(c.title, "C");
  assert.equal(c.url, "https://c.com/");
  assert.deepEqual(await titles(api, s.id), ["A", "C", "B"]);
});

test("movePin reorders", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const s = await createSpace(api, root, "Work");
  await addPin(api, s.id, pin("A"));
  await addPin(api, s.id, pin("B"));
  const c = await addPin(api, s.id, pin("C"));
  await movePin(api, c.id, s.id, 0);
  assert.deepEqual(await titles(api, s.id), ["C", "A", "B"]);
  const [first] = await listPins(api, s.id);
  await movePin(api, first.id, s.id, 3); // to end
  assert.deepEqual(await titles(api, s.id), ["A", "B", "C"]);
});

test("movePin to another space", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const s1 = await createSpace(api, root, "One");
  const s2 = await createSpace(api, root, "Two");
  const a = await addPin(api, s1.id, pin("A"));
  await addPin(api, s2.id, pin("B"));
  await movePin(api, a.id, s2.id, 0);
  assert.deepEqual(await titles(api, s1.id), []);
  assert.deepEqual(await titles(api, s2.id), ["A", "B"]);
});

test("pin index is raw index among pins and folders", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const s = await createSpace(api, root, "Work");
  await addPin(api, s.id, pin("A"));
  await api.create({ parentId: s.id, title: "sub" }); // bookmark idx 1
  await addPin(api, s.id, pin("B"));
  const c = await addPin(api, s.id, pin("C"), 1); // raw idx 1 = before "sub"
  assert.deepEqual(await titles(api, s.id), ["A", "C", "B"]);
  const kids = await api.getChildren(s.id);
  assert.deepEqual(kids.map((k) => k.title), ["A", "C", "sub", "B"]);
  await movePin(api, c.id, s.id, 0); // before A
  assert.deepEqual((await api.getChildren(s.id)).map((k) => k.title), ["C", "A", "sub", "B"]);
});

test("removePin removes one pin", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const s = await createSpace(api, root, "Work");
  const a = await addPin(api, s.id, pin("A"));
  await addPin(api, s.id, pin("B"));
  await removePin(api, a.id);
  assert.deepEqual(await titles(api, s.id), ["B"]);
});

test("deleteSpace removes pins too", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const s = await createSpace(api, root, "Work");
  const a = await addPin(api, s.id, pin("A"));
  await deleteSpace(api, s.id);
  assert.deepEqual(await listSpaces(api, root), []);
  await assert.rejects(api.get(a.id));
});

test("listFavorites returns root URL bookmarks only", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  await createSpace(api, root, "💻 Code");
  await addPin(api, root, pin("Mail"));
  await addPin(api, root, pin("Cal"));
  assert.deepEqual((await listFavorites(api, root)).map((f) => f.title), ["Mail", "Cal"]);
  assert.equal((await listSpaces(api, root)).length, 1);
});

test("addFavorite lands above Space folders, after existing favorites", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  await createSpace(api, root, "💻 Code");
  const a = await addFavorite(api, root, pin("A"));
  const b = await addFavorite(api, root, pin("B"), 5);
  let kids = await api.getChildren(root);
  assert.deepEqual(kids.map((k) => k.title), ["A", "B", "💻 Code"]);
  const c = await addFavorite(api, root, pin("C"), 0);
  assert.deepEqual((await api.getChildren(root)).map((k) => k.title), ["C", "A", "B", "💻 Code"]);
  await moveFavorite(api, c.id, root, 9);
  assert.deepEqual((await api.getChildren(root)).map((k) => k.title), ["A", "B", "C", "💻 Code"]);
  // a pin moved from a Space into favorites also lands above the folders
  const space = (await listSpaces(api, root))[0];
  const p = await addPin(api, space.id, pin("P"));
  await moveFavorite(api, p.id, root, 9);
  assert.deepEqual((await api.getChildren(root)).map((k) => k.title), ["A", "B", "C", "P", "💻 Code"]);
});

test("tidyFavorites lifts favorites added below Space folders, keeping their order", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  await addPin(api, root, pin("A"));
  await createSpace(api, root, "💻 Code");
  await addPin(api, root, pin("B")); // e.g. added on the phone, at the bottom
  await createSpace(api, root, "🎮 Fun");
  await addPin(api, root, pin("C"));
  assert.equal(await tidyFavorites(api, root), 2);
  assert.deepEqual((await api.getChildren(root)).map((k) => k.title), ["A", "B", "C", "💻 Code", "🎮 Fun"]);
  assert.equal(await tidyFavorites(api, root), 0); // already tidy: no moves
});

async function nestedFixture() {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const sp = (await createSpace(api, root, "Work")).id;
  await addPin(api, sp, pin("A"));
  const F = await createPinFolder(api, sp, "F");
  await addPin(api, F.id, pin("B"));
  const G = await createPinFolder(api, F.id, "G");
  await addPin(api, G.id, pin("C"));
  await addPin(api, sp, pin("D"));
  return { api, root, sp, F, G };
}

test("listPins includes nested pins depth-first", async () => {
  const { api, sp } = await nestedFixture();
  assert.deepEqual(await titles(api, sp), ["A", "B", "C", "D"]);
});

test("listFavorites ignores Space contents", async () => {
  const { api, root } = await nestedFixture();
  await addFavorite(api, root, pin("M"));
  assert.deepEqual((await listFavorites(api, root)).map((p) => p.title), ["M"]);
});

test("listPinTree shapes folders", async () => {
  const { api, sp, F, G } = await nestedFixture();
  const t = await listPinTree(api, sp);
  assert.equal(t.length, 3);
  assert.equal(t[0].title, "A");
  assert.equal(t[0].folder, undefined);
  assert.equal(t[1].folder, true);
  assert.equal(t[1].id, F.id);
  assert.deepEqual(t[1].children.map((n) => n.title), ["B", "G"]);
  assert.equal(t[1].children[1].folder, true);
  assert.equal(t[1].children[1].id, G.id);
  assert.deepEqual(t[1].children[1].children.map((n) => n.title), ["C"]);
  assert.equal(t[2].title, "D");
});

test("addPin index counts folders", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const sp = (await createSpace(api, root, "W")).id;
  await addPin(api, sp, pin("A"));
  await createPinFolder(api, sp, "F");
  await addPin(api, sp, pin("D"));
  await addPin(api, sp, pin("X"), 2);
  assert.deepEqual((await api.getChildren(sp)).map((n) => n.title), ["A", "F", "X", "D"]);
});

test("movePin into folder and back", async () => {
  const { api, sp, F } = await nestedFixture();
  const A = (await listPins(api, sp)).find((p) => p.title === "A");
  await movePin(api, A.id, F.id);
  assert.deepEqual((await api.getChildren(F.id)).map((n) => n.title), ["B", "G", "A"]);
  await movePin(api, A.id, sp, 0);
  assert.deepEqual((await api.getChildren(sp)).map((n) => n.title), ["A", "F", "D"]);
});

test("moveNode refuses own descendant", async () => {
  const { api, root, sp, F, G } = await nestedFixture();
  const before = JSON.stringify(await listPinTree(api, sp));
  assert.equal(await moveNode(api, F.id, G.id), false);
  assert.equal(await moveNode(api, F.id, F.id), false);
  assert.equal(JSON.stringify(await listPinTree(api, sp)), before);
  const other = (await createSpace(api, root, "Other")).id;
  assert.equal(await moveNode(api, F.id, other), true);
  assert.deepEqual(await titles(api, other), ["B", "C"]);
  assert.deepEqual(await titles(api, sp), ["A", "D"]);
});

test("pinIdsInTree collects descendants", async () => {
  const { api, sp } = await nestedFixture();
  const tree = await listPinTree(api, sp);
  const ids = (await listPins(api, sp)).filter((p) => ["B", "C"].includes(p.title)).map((p) => p.id);
  assert.deepEqual(pinIdsInTree(tree[1]).sort(), ids.sort());
  assert.deepEqual(pinIdsInTree({ id: "9", url: "https://x.com/" }), ["9"]);
  // shape of chrome removeInfo.node: folder with children, no url
  assert.deepEqual(pinIdsInTree({ id: "1", children: [{ id: "2", url: "u" }, { id: "3", children: [{ id: "4", url: "u" }] }] }), ["2", "4"]);
});

test("addPin/movePin clamp an out-of-range index", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  const sp = (await createSpace(api, root, "W")).id;
  await addPin(api, sp, pin("A"));
  const b = await addPin(api, sp, pin("B"), 99);
  const c = await addPin(api, sp, pin("C"));
  await movePin(api, c.id, sp, 99);
  assert.deepEqual((await api.getChildren(sp)).map((n) => n.title), ["A", "B", "C"]);
  assert.ok(b.id);
});

import { moveSpace } from "../src/lib/bookmarks.js";

test("moveSpace reorders Space folders and leaves favorites first", async () => {
  const api = makeBookmarks();
  const root = await ensureRoot(api);
  await api.create({ parentId: root, title: "Gmail", url: "https://mail.google.com/" });
  const s = [];
  for (const t of ["A", "B", "C"]) s.push(await createSpace(api, root, t));
  const order = async () => (await listSpaces(api, root)).map((x) => x.title);
  await moveSpace(api, root, s[0].id, 3); // A to the end
  assert.deepEqual(await order(), ["B", "C", "A"]);
  await moveSpace(api, root, s[0].id, 0); // back to the front
  assert.deepEqual(await order(), ["A", "B", "C"]);
  await moveSpace(api, root, s[2].id, 1); // C before B
  assert.deepEqual(await order(), ["A", "C", "B"]);
  await moveSpace(api, root, s[1].id, 2); // B onto its own spot: no-op
  assert.deepEqual(await order(), ["A", "C", "B"]);
  assert.equal((await api.getChildren(root))[0].title, "Gmail");
});
