// What the workspace works out from the wiki's index.
import assert from "node:assert/strict";
import { test } from "node:test";
import { derive, findPages, opened, tagTree, tree } from "../app/parts/derive.js";

const page = (id, branch, title, more = {}) => ({ id, branch, slug: title.toLowerCase().replace(/ /g, "-"), title, folder: "", draft: false, tags: [], names: [], ...more });
const INDEX = {
  mine: "~ana",
  pages: [
    page("p1", "recruiting", "Case interviews", { folder: "Interviews", tags: ["interviews", "recruiting/cases"], names: ["case-round"] }),
    page("p2", "recruiting", "Timeline", { tags: ["recruiting/calendar"] }),
    page("p3", "onboarding", "Timeline"),
    page("p4", "onboarding", "Your first week", { names: ["start-here"] }),
    page("p5", "recruiting", "Scoring rubric", { folder: "Interviews" }),
    page("p6", "recruiting", "Coffee chain", { folder: "Interviews/Cases" }),
  ],
  links: [
    ["p1", "", "timeline"],
    ["p4", "", "timeline"],
    ["p4", "recruiting", "case-interviews"],
    ["p4", "recruiting", "case-interviews"],
    ["p2", "", "case-round"],
    ["p5", "", "start-here"],
    ["p1", "", "case-bank"],
    ["p1", "onboarding", "nothing"],
    ["p1", "", "case-interviews"],
    ["gone", "", "timeline"],
  ],
  marks: ["p1"],
};

test("a link leads to the page of that name in its own branch, then to the one changed last anywhere", () => {
  const wiki = derive(INDEX);
  // Each Timeline is found from its own branch.
  assert.deepEqual(wiki.out.get("p1"), ["p2"]);
  assert.ok(wiki.out.get("p4").includes("p3"));
  // A link that names a branch leads there, and is counted once however often it is written.
  assert.deepEqual(wiki.out.get("p4"), ["p3", "p1"]);
  assert.deepEqual(wiki.back.get("p1"), ["p4", "p2"]);
  // An alias and a name a page used to have lead to it, from any branch.
  assert.deepEqual(wiki.out.get("p2"), ["p1"]);
  assert.deepEqual(wiki.out.get("p5"), ["p4"]);
  // A page does not link to itself, and a link from a page that is not listed is left out.
  assert.equal(wiki.edges.some(([from, to]) => from === to), false);
  assert.equal(wiki.edges.some(([from]) => from === "gone"), false);
});

test("links to pages nobody has written are kept apart, with the branch they would be written in", () => {
  const { missing } = derive(INDEX);
  assert.deepEqual(missing, [
    { from: "p1", branch: "recruiting", slug: "case-bank" },
    { from: "p1", branch: "onboarding", slug: "nothing" },
  ]);
});

test("a page's own name wins over another page's alias in the same branch", () => {
  const wiki = derive({ ...INDEX, pages: [...INDEX.pages, page("p7", "recruiting", "Calendar", { names: ["timeline"] })], links: [["p1", "", "timeline"]] });
  assert.deepEqual(wiki.out.get("p1"), ["p2"]);
});

test("tags and bookmarks are gathered", () => {
  const wiki = derive(INDEX);
  assert.deepEqual(wiki.tags.get("interviews"), ["p1"]);
  assert.equal(wiki.marks.has("p1"), true);
  assert.equal(wiki.byId.get("p3").branch, "onboarding");
});

test("tags make a tree, and a tag counts the pages of the tags inside it once", () => {
  const found = tagTree(derive(INDEX).tags);
  assert.deepEqual(
    found.map((one) => [one.tag, one.count]),
    [
      ["interviews", 1],
      ["recruiting", 2],
    ],
  );
  assert.deepEqual(
    found[1].under.map((one) => [one.name, one.tag, one.count]),
    [
      ["calendar", "recruiting/calendar", 1],
      ["cases", "recruiting/cases", 1],
    ],
  );
});

test("a branch's pages make a tree of folders, in order of their names", () => {
  const root = tree(
    INDEX.pages.filter((one) => one.branch === "recruiting"),
    ["Templates", "interviews/Archive"],
  );
  assert.deepEqual(root.pages.map((one) => one.title), ["Timeline"]);
  assert.deepEqual(root.folders.map((one) => one.name), ["Interviews", "Templates"]);
  const interviews = root.folders[0];
  // A folder written with other capitals is the same folder.
  assert.deepEqual(interviews.folders.map((one) => one.path), ["Interviews/Archive", "Interviews/Cases"]);
  assert.deepEqual(interviews.pages.map((one) => one.title), ["Case interviews", "Scoring rubric"]);
  assert.deepEqual(interviews.folders[1].pages.map((one) => one.title), ["Coffee chain"]);
  assert.deepEqual(root.folders[1], { name: "Templates", path: "Templates", folders: [], pages: [] });
});

test("a few typed letters find a page by its title or another of its names", () => {
  const titles = (typed, most) => findPages(INDEX.pages, typed, most).map((one) => one.title);
  // Nothing typed gives the pages as they came: the ones changed last.
  assert.deepEqual(titles("", 2), ["Case interviews", "Timeline"]);
  assert.equal(titles("case")[0], "Case interviews");
  assert.deepEqual(titles("yfw"), ["Your first week"]);
  // "start here" is a name the page used to have.
  assert.deepEqual(titles("start here"), ["Your first week"]);
  assert.deepEqual(titles("zzz"), []);
});

test("showing a folder opens its branch and every folder on the way to it", () => {
  assert.deepEqual(opened("ops", "Guides/New people"), { "b:ops": true, "f:ops/Guides": true, "f:ops/Guides/New people": true });
  assert.deepEqual(opened("~ana"), { "b:~ana": true });
});
