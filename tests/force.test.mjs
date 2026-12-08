// The graph: which pages and links are drawn, and that the layout settles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { derive } from "../app/parts/derive.js";
import { graphOf, place, radius, step, wanted } from "../app/parts/force.js";

const page = (id, branch, title, more = {}) => ({ id, branch, slug: title.toLowerCase().replace(/ /g, "-"), title, folder: "", tags: [], names: [], ...more });
const INDEX = {
  pages: [
    page("a", "ops", "Alpha", { tags: ["plans/q1"], folder: "Guides" }),
    page("b", "ops", "Beta", { tags: ["plans"] }),
    page("c", "ops", "Gamma"),
    page("d", "lab", "Delta"),
    page("e", "lab", "Alone"),
  ],
  links: [
    ["a", "", "beta"],
    ["b", "", "gamma"],
    ["c", "lab", "delta"],
    ["a", "", "unwritten"],
  ],
  marks: [],
};
const SET = { words: "", tags: false, orphans: true, existing: false, depth: 1, groups: [], centre: 0.5, repel: 0.5, link: 0.5, distance: 0.5 };
const draw = (set = {}, centre = null) => {
  const { nodes, links } = graphOf(INDEX, derive(INDEX), { ...SET, ...set }, centre);
  return { nodes, ids: nodes.map((node) => node.id).sort(), links: links.map(([from, to]) => `${nodes[from].id}>${nodes[to].id}`).sort() };
};

test("words, tag: and branch: choose pages", () => {
  const [alpha, beta] = INDEX.pages;
  assert.equal(wanted(alpha, ""), true);
  assert.equal(wanted(alpha, "alp"), true);
  assert.equal(wanted(alpha, "alp zzz"), false);
  // A tag asks for the tags inside it too.
  assert.equal(wanted(alpha, "tag:plans"), true);
  assert.equal(wanted(beta, "tag:#plans/q1"), false);
  assert.equal(wanted(alpha, "branch:ops folder:guides"), true);
  assert.equal(wanted(alpha, "branch:lab"), false);
});

test("the whole graph has every page, the links between them, and the pages not written yet", () => {
  const all = draw();
  assert.deepEqual(all.ids, ["?ops/unwritten", "a", "b", "c", "d", "e"]);
  assert.deepEqual(all.links, ["a>?ops/unwritten", "a>b", "b>c", "c>d"]);
  // A node is as big as the links that lead to it.
  assert.equal(all.nodes.find((node) => node.id === "b").links, 1);
  assert.equal(all.nodes.find((node) => node.id === "a").links, 0);
  assert.ok(radius({ links: 9 }) > radius({ links: 0 }));
});

test("filters take away unwritten pages and orphans, and add tags", () => {
  assert.deepEqual(draw({ existing: true }).ids, ["a", "b", "c", "d", "e"]);
  assert.deepEqual(draw({ orphans: false }).ids, ["?ops/unwritten", "a", "b", "c", "d"]);
  const tagged = draw({ tags: true, existing: true });
  assert.deepEqual(tagged.ids, ["#plans", "#plans/q1", "a", "b", "c", "d", "e"]);
  assert.ok(tagged.links.includes("a>#plans/q1"));
  // Words leave only the pages they find, and the links among those.
  const some = draw({ words: "branch:ops", existing: true });
  assert.deepEqual(some.ids, ["a", "b", "c"]);
  assert.deepEqual(some.links, ["a>b", "b>c"]);
});

test("the graph around one page reaches as many links away as asked, either way", () => {
  assert.deepEqual(draw({ existing: true }, "b").ids, ["a", "b", "c"]);
  assert.deepEqual(draw({ existing: true, depth: 2 }, "b").ids, ["a", "b", "c", "d"]);
  assert.deepEqual(draw({}, "e").ids, ["e"]);
  assert.deepEqual(draw({}, "nowhere").ids, []);
});

test("a group of the person's own colours the pages its words find", () => {
  const { nodes } = draw({ groups: [{ words: "tag:plans", colour: "#f00" }] });
  assert.equal(nodes.find((node) => node.id === "a").group, 0);
  assert.equal(nodes.find((node) => node.id === "d").group, null);
  // Pages of one branch share a colour, and those of another have another.
  assert.notEqual(nodes.find((node) => node.id === "a").branchAt, nodes.find((node) => node.id === "d").branchAt);
});

test("the layout settles: every node somewhere, none on top of another, linked ones a link apart", () => {
  const { nodes, links } = graphOf(INDEX, derive(INDEX), SET);
  place(nodes);
  let heat = 1;
  for (let turn = 0; turn < 400; turn++) {
    step(nodes, links, SET, heat);
    heat *= 0.985;
  }
  for (const node of nodes) assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), `${node.id} has a place`);
  const apart = (one, other) => Math.hypot(one.x - other.x, one.y - other.y);
  for (let one = 0; one < nodes.length; one++) for (let other = one + 1; other < nodes.length; other++) assert.ok(apart(nodes[one], nodes[other]) > 8, "no two nodes share a place");
  const at = (id) => nodes.find((node) => node.id === id);
  // Linked pages rest about a link's length apart: neither on top of each other nor flung away.
  for (const [from, to] of links) {
    const far = apart(nodes[from], nodes[to]);
    assert.ok(far > 50 && far < 260, `${nodes[from].id} and ${nodes[to].id} are ${Math.round(far)} apart`);
  }
  // And it has stopped moving.
  const before = nodes.map((node) => [node.x, node.y]);
  step(nodes, links, SET, heat);
  nodes.forEach((node, index) => assert.ok(Math.hypot(node.x - before[index][0], node.y - before[index][1]) < 0.5, `${node.id} is at rest`));
  // A node keeps its place when the graph is drawn again.
  const again = graphOf(INDEX, derive(INDEX), SET).nodes;
  place(again, new Map(nodes.map((node) => [node.id, node])));
  assert.equal(again.find((node) => node.id === "a").x, at("a").x);
});
