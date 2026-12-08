// The graph: which pages and links are in it, and where each one settles. Nothing here draws;
// parts/graph.tsx does. Written here because an app at Slice OS can load no library. Tested in
// tests/force.test.mjs.

/** True when a page is one the words ask for: every word in its title, "tag:x", or "branch:x". */
export function wanted(page, words) {
  const terms = String(words ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return terms.every((term) => {
    if (term.startsWith("tag:")) {
      const tag = term.slice(4).replace(/^#/, "");
      return page.tags.some((one) => one === tag || one.startsWith(`${tag}/`));
    }
    if (term.startsWith("branch:")) return page.branch === term.slice(7);
    if (term.startsWith("folder:")) return page.folder.toLowerCase().startsWith(term.slice(7));
    return page.title.toLowerCase().includes(term);
  });
}

/**
 * The graph to draw. `wiki` is what parts/store.js worked out from the index; `set` is the
 * graph's settings; `centre` is a page's ID for the graph around one page, to `set.depth` links
 * away. Returns nodes { id, label, kind: "page" | "missing" | "tag", page, links, group } and
 * links as pairs of places in the nodes.
 */
export function graphOf(index, wiki, set, centre = null) {
  const nodes = new Map();
  const pairs = [];
  const add = (id, node) => {
    if (!nodes.has(id)) nodes.set(id, { id, links: 0, group: -1, ...node });
    return nodes.get(id);
  };
  const shown = index.pages.filter((page) => centre !== null || wanted(page, set.words));
  for (const page of shown) add(page.id, { label: page.title, kind: "page", page });
  for (const [from, to] of wiki.edges) if (nodes.has(from) && nodes.has(to)) pairs.push([from, to]);
  if (!set.existing)
    for (const one of wiki.missing) {
      if (!nodes.has(one.from)) continue;
      const id = `?${one.branch}/${one.slug}`;
      add(id, { label: one.slug.replace(/-/g, " "), kind: "missing", branch: one.branch, slug: one.slug });
      pairs.push([one.from, id]);
    }
  if (set.tags)
    for (const page of shown)
      for (const tag of page.tags) {
        add(`#${tag}`, { label: `#${tag}`, kind: "tag", tag });
        pairs.push([page.id, `#${tag}`]);
      }

  let keep = null;
  if (centre !== null) {
    // The pages within so many links of the one in the middle, whichever way the links point.
    const beside = new Map();
    for (const [a, b] of pairs) {
      if (!beside.has(a)) beside.set(a, []);
      if (!beside.has(b)) beside.set(b, []);
      beside.get(a).push(b);
      beside.get(b).push(a);
    }
    keep = new Set(nodes.has(centre) ? [centre] : []);
    let edge = [...keep];
    for (let depth = 0; depth < Math.max(1, set.depth) && edge.length > 0; depth++) {
      const next = [];
      for (const id of edge)
        for (const other of beside.get(id) ?? [])
          if (!keep.has(other)) {
            keep.add(other);
            next.push(other);
          }
      edge = next;
    }
  }
  const linked = new Set(pairs.flat());
  const list = [...nodes.values()].filter((node) => (keep ? keep.has(node.id) : set.orphans || linked.has(node.id)));
  const place = new Map(list.map((node, at) => [node.id, at]));
  const links = [];
  const seen = new Set();
  for (const [a, b] of pairs) {
    if (!place.has(a) || !place.has(b) || seen.has(`${a} ${b}`)) continue;
    seen.add(`${a} ${b}`);
    links.push([place.get(a), place.get(b)]);
    // A node grows with what links to it.
    list[place.get(b)].links++;
  }
  // A group is the first of the person's own that asks for the page; failing that, its branch.
  const branches = [...new Set(index.pages.map((page) => page.branch))].sort();
  for (const node of list) {
    if (node.kind !== "page") continue;
    const own = (set.groups ?? []).findIndex((group) => group.words.trim() && wanted(node.page, group.words));
    node.group = own >= 0 ? own : null;
    node.branchAt = branches.indexOf(node.page.branch);
  }
  return { nodes: list, links };
}

/** Puts nodes with no place yet on a spiral around the middle, so none start on top of another. */
export function place(nodes, old = new Map()) {
  nodes.forEach((node, at) => {
    const was = old.get(node.id);
    if (was) Object.assign(node, { x: was.x, y: was.y, vx: 0, vy: 0 });
    else {
      const turn = at * 2.399963;
      const far = 14 * Math.sqrt(at + 1);
      Object.assign(node, { x: Math.cos(turn) * far, y: Math.sin(turn) * far, vx: 0, vy: 0 });
    }
  });
  return nodes;
}

// ---- pushing apart: every pair when there are few, and by quarters of the plane when many ----

function quarters(nodes) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const node of nodes) {
    if (node.x < x0) x0 = node.x;
    if (node.y < y0) y0 = node.y;
    if (node.x > x1) x1 = node.x;
    if (node.y > y1) y1 = node.y;
  }
  const size = Math.max(x1 - x0, y1 - y0, 1) + 1;
  const root = { x: x0, y: y0, size, mass: 0, cx: 0, cy: 0, kids: null, node: null };
  const put = (cell, node, depth) => {
    if (cell.mass === 0 && !cell.kids) {
      cell.node = node;
    } else {
      if (!cell.kids && depth < 24) {
        const half = cell.size / 2;
        cell.kids = [0, 1, 2, 3].map((at) => ({ x: cell.x + (at % 2) * half, y: cell.y + (at > 1 ? half : 0), size: half, mass: 0, cx: 0, cy: 0, kids: null, node: null }));
        const first = cell.node;
        cell.node = null;
        if (first) put(cell.kids[(first.x >= cell.x + half ? 1 : 0) + (first.y >= cell.y + half ? 2 : 0)], first, depth + 1);
      }
      if (cell.kids) {
        const half = cell.size / 2;
        put(cell.kids[(node.x >= cell.x + half ? 1 : 0) + (node.y >= cell.y + half ? 2 : 0)], node, depth + 1);
      }
    }
    cell.cx = (cell.cx * cell.mass + node.x) / (cell.mass + 1);
    cell.cy = (cell.cy * cell.mass + node.y) / (cell.mass + 1);
    cell.mass++;
  };
  for (const node of nodes) put(root, node, 0);
  return root;
}

function push(node, x, y, mass, strength) {
  let dx = node.x - x;
  let dy = node.y - y;
  let far = dx * dx + dy * dy;
  if (far < 1) {
    // On top of one another: nudge apart, the same way every time.
    dx = ((node.at % 7) - 3) / 7 || 0.1;
    dy = ((node.at % 5) - 2) / 5 || 0.1;
    far = 1;
  }
  const force = (strength * mass) / far;
  node.vx += dx * force;
  node.vy += dy * force;
}

function apart(nodes, strength) {
  if (nodes.length <= 300) {
    for (let a = 0; a < nodes.length; a++)
      for (let b = 0; b < nodes.length; b++) if (a !== b) push(nodes[a], nodes[b].x, nodes[b].y, 1, strength);
    return;
  }
  const root = quarters(nodes);
  for (const node of nodes) {
    const stack = [root];
    while (stack.length > 0) {
      const cell = stack.pop();
      if (cell.mass === 0 || cell.node === node) continue;
      const dx = node.x - cell.cx;
      const dy = node.y - cell.cy;
      // A far quarter pushes as one; a near one is looked into.
      if (!cell.kids || cell.size * cell.size < 0.8 * (dx * dx + dy * dy)) push(node, cell.cx, cell.cy, cell.mass, strength);
      else stack.push(...cell.kids);
    }
  }
}

/**
 * Moves every node one step: linked nodes pull together to a length, all nodes push apart, and
 * all lean to the middle. `set` holds centre, repel, link and distance, each from 0 to 1.
 * `heat` falls from 1 as the graph settles. A node with `held` true stays where it is put.
 */
export function step(nodes, links, set, heat) {
  const length = 30 + 170 * set.distance;
  const pull = 0.02 + 0.3 * set.link;
  const strength = (40 + 900 * set.repel) * heat;
  const lean = (0.002 + 0.05 * set.centre) * heat;
  nodes.forEach((node, at) => {
    node.at = at;
  });
  apart(nodes, strength);
  for (const [a, b] of links) {
    const from = nodes[a];
    const to = nodes[b];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const far = Math.sqrt(dx * dx + dy * dy) || 1;
    const force = ((far - length) / far) * pull * heat;
    from.vx += dx * force;
    from.vy += dy * force;
    to.vx -= dx * force;
    to.vy -= dy * force;
  }
  for (const node of nodes) {
    node.vx -= node.x * lean;
    node.vy -= node.y * lean;
    if (node.held) {
      node.vx = 0;
      node.vy = 0;
      continue;
    }
    node.vx *= 0.6;
    node.vy *= 0.6;
    // No step is so long that a node leaps across the graph.
    const speed = Math.sqrt(node.vx * node.vx + node.vy * node.vy);
    const most = 60;
    if (speed > most) {
      node.vx *= most / speed;
      node.vy *= most / speed;
    }
    node.x += node.vx;
    node.y += node.vy;
  }
}

/** How big a node is drawn: bigger the more that links to it. */
export const radius = (node, size = 1) => (3 + Math.min(Math.sqrt(node.links) * 1.6, 9)) * (0.6 + size * 0.8);
