// What follows from the wiki's index (the server's GET /api/index): where every link leads, the
// tags, a branch's pages as a tree of folders, and which pages a few typed letters find. Plain
// functions with nothing of the browser in them, tested in tests/derive.test.mjs.
import { fuzzy } from "./wiki.js";

/**
 * Works out, from the server's index, where every link leads. A link that names a branch leads
 * there; one that does not leads to the page of that name in its own branch, or failing that
 * the one changed last in any branch. A name is a page's own, an alias, or one it had before.
 */
export function derive(index) {
  const byId = new Map();
  const named = new Map();
  const call = (name, page) => {
    if (!named.has(name)) named.set(name, []);
    named.get(name).push(page);
  };
  // Pages arrive newest first, so the first of a name is the one changed last.
  for (const page of index.pages) {
    byId.set(page.id, page);
    call(page.slug, page);
  }
  for (const page of index.pages) for (const name of page.names) if (!named.get(name)?.some((one) => one.branch === page.branch && one.slug === name)) call(name, page);

  const find = (from, branch, slug) => {
    const all = named.get(slug) ?? [];
    if (branch) return all.find((one) => one.branch === branch) ?? null;
    return all.find((one) => one.branch === from.branch) ?? all[0] ?? null;
  };
  const out = new Map();
  const back = new Map();
  const missing = [];
  const edges = [];
  const seen = new Set();
  for (const [fromId, branch, slug] of index.links) {
    const from = byId.get(fromId);
    if (!from) continue;
    const to = find(from, branch, slug);
    if (!to) {
      missing.push({ from: fromId, branch: branch || from.branch, slug });
      continue;
    }
    if (to.id === fromId || seen.has(`${fromId} ${to.id}`)) continue;
    seen.add(`${fromId} ${to.id}`);
    edges.push([fromId, to.id]);
    if (!out.has(fromId)) out.set(fromId, []);
    out.get(fromId).push(to.id);
    if (!back.has(to.id)) back.set(to.id, []);
    back.get(to.id).push(fromId);
  }
  const tags = new Map();
  for (const page of index.pages)
    for (const tag of page.tags) {
      if (!tags.has(tag)) tags.set(tag, []);
      tags.get(tag).push(page.id);
    }
  return { byId, named, find, out, back, missing, edges, tags, marks: new Set(index.marks) };
}

/**
 * A branch's pages as a tree of folders: { folders: [{ name, path, folders, pages }], pages }.
 * `empty` are folders with no page in them yet. Folders and pages are in order of their names.
 */
export function tree(pages, empty = []) {
  const root = { name: "", path: "", folders: [], pages: [] };
  const at = (path) => {
    let node = root;
    for (const name of path.split("/").filter(Boolean)) {
      let next = node.folders.find((one) => one.name.toLowerCase() === name.toLowerCase());
      if (!next) {
        next = { name, path: node.path ? `${node.path}/${name}` : name, folders: [], pages: [] };
        node.folders.push(next);
      }
      node = next;
    }
    return node;
  };
  // Pages first, so a folder is spelled as its pages spell it.
  for (const page of pages) at(page.folder).pages.push(page);
  for (const path of empty) at(path);
  const order = (node) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    node.pages.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
    node.folders.forEach(order);
  };
  order(root);
  return root;
}

/** Which branch and folders the file list must have open to show a folder: the branch and every folder on the way. */
export function opened(branch, folder = "") {
  const open = { [`b:${branch}`]: true };
  let walked = "";
  for (const part of String(folder).split("/").filter(Boolean)) {
    walked = walked ? `${walked}/${part}` : part;
    open[`f:${branch}/${walked}`] = true;
  }
  return open;
}

/** The pages a typed name finds, best first. Nothing typed gives the pages changed last. */
export function findPages(pages, typed, most = 30) {
  if (!String(typed ?? "").trim()) return pages.slice(0, most);
  return pages
    .map((page) => ({ page, score: Math.max(fuzzy(typed, page.title), ...page.names.map((name) => fuzzy(typed, name.replace(/-/g, " ")) - 20)) }))
    .filter((one) => one.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map((one) => one.page);
}

/** The tags as a tree, "clients/retail" under "clients", each with how many pages carry it. */
export function tagTree(tags) {
  const root = [];
  for (const tag of [...tags.keys()].sort()) {
    let level = root;
    let walked = "";
    for (const part of tag.split("/")) {
      walked = walked ? `${walked}/${part}` : part;
      let node = level.find((one) => one.tag === walked);
      if (!node) {
        // A tag counts the pages under the tags nested in it too.
        const pages = new Set();
        for (const [name, ids] of tags) if (name === walked || name.startsWith(`${walked}/`)) ids.forEach((id) => pages.add(id));
        node = { tag: walked, name: part, count: pages.size, under: [] };
        level.push(node);
      }
      level = node.under;
    }
  }
  return root;
}
