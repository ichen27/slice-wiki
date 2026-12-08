// Names, addresses and words the screens share.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aliasesIn,
  ago,
  branchAddress,
  changedLine,
  dayName,
  fillTemplate,
  fuzzy,
  graphAddress,
  isTag,
  linkFor,
  newAddress,
  pageAddress,
  plural,
  prefixLines,
  properties,
  searchAddress,
  slugify,
  tagsIn,
  target,
  tidyFolder,
  wordCount,
  wrap,
} from "../app/parts/wiki.js";

test("a title becomes a name for addresses", () => {
  assert.equal(slugify("Case interviews"), "case-interviews");
  assert.equal(slugify("  Q&A: Résumés (2026)  "), "q-a-resumes-2026");
  assert.equal(slugify("日本語 ページ"), "日本語-ページ");
  assert.equal(slugify("!!!"), "");
  assert.equal(slugify(null), "");
  assert.equal(slugify("a".repeat(79) + " b c"), "a".repeat(79));
});

test("a link names a page, and may name its branch and a heading", () => {
  assert.deepEqual(target("Case interviews"), { branch: "", slug: "case-interviews", title: "Case interviews", heading: "" });
  assert.deepEqual(target("recruiting/Timeline#Week one"), { branch: "recruiting", slug: "timeline", title: "Timeline", heading: "week-one" });
  assert.deepEqual(target("~Ana B/My notes"), { branch: "~ana-b", slug: "my-notes", title: "My notes", heading: "" });
});

test("addresses carry the branch and the page", () => {
  assert.equal(pageAddress("recruiting", "case-interviews"), "/page?b=recruiting&p=case-interviews");
  assert.equal(pageAddress("~ana", "q-a", "part-two"), "/page?b=~ana&p=q-a#h-part-two");
  assert.equal(branchAddress("client playbooks"), "/branch?b=client%20playbooks");
  assert.equal(newAddress("recruiting", "Offer letters & more"), "/new?b=recruiting&t=Offer%20letters%20%26%20more");
  assert.equal(newAddress(""), "/new?");
  assert.equal(searchAddress("case study"), "/search?q=case%20study");
  assert.equal(searchAddress(), "/search");
});

test("a link leads to the page the server found, or to writing it", () => {
  const links = { Timeline: { branch: "ops", slug: "timeline" }, "Not written": null, "ops/Also not#x": null };
  assert.deepEqual(linkFor("Timeline", links, "recruiting"), { address: "/page?b=ops&p=timeline", missing: false });
  assert.deepEqual(linkFor("Not written", links, "recruiting"), { address: "/new?b=recruiting&t=Not%20written", missing: true });
  assert.deepEqual(linkFor("ops/Also not#x", links, "recruiting"), { address: "/new?b=ops&t=Also%20not", missing: true });
  // Before the server has answered, as in the editor's preview of a link just typed.
  assert.deepEqual(linkFor("Just typed#Part", links, "recruiting"), { address: "/page?b=recruiting&p=just-typed#h-part", missing: false });
  assert.deepEqual(linkFor("toString", null, "recruiting"), { address: "/page?b=recruiting&p=tostring", missing: false });
});

test("when something happened, in a few words", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const at = (iso) => ago(iso, now);
  assert.equal(at("2026-12-07T11:59:40Z"), "just now");
  assert.equal(at("2026-12-07T11:59:00Z"), "1 minute ago");
  assert.equal(at("2026-12-07T11:15:00Z"), "45 minutes ago");
  assert.equal(at("2026-12-07T10:59:00Z"), "1 hour ago");
  assert.equal(at("2026-12-06T13:00:00Z"), "23 hours ago");
  assert.equal(at("2026-12-06T11:00:00Z"), "yesterday");
  assert.equal(at("2026-12-03T12:00:00Z"), "4 days ago");
  assert.match(at("2026-11-12T12:00:00Z"), /^Nov 1[12]$/);
  assert.match(at("2025-11-12T12:00:00Z"), /^Nov 1[12], 2025$/);
  assert.equal(at("not a date"), "");
  assert.equal(changedLine({ rev: 1, by: { name: "Ana" }, ai: false, at: "2026-12-07T11:59:40Z" }, now), "Written by Ana just now");
  assert.equal(changedLine({ rev: 3, by: { name: "" }, ai: true, at: "2026-12-06T11:00:00Z" }, now), "Changed by A member, through their AI, yesterday");
});

test("counting", () => {
  assert.equal(plural(1, "page"), "1 page");
  assert.equal(plural(0, "page"), "0 pages");
  assert.equal(wordCount("It's a well-known fact: 3 words? No."), 7);
  assert.equal(wordCount(""), 0);
});

test("the editor's buttons wrap the chosen words, or put an example at the cursor", () => {
  assert.deepEqual(wrap("make this bold", 5, 9, "**", "**", "bold"), { text: "make **this** bold", start: 7, end: 11 });
  assert.deepEqual(wrap("ab", 1, 1, "[[", "]]", "Page name"), { text: "a[[Page name]]b", start: 3, end: 12 });
  assert.deepEqual(prefixLines("one\ntwo\nthree", 5, 9, "- "), { text: "one\n- two\n- three", start: 6, end: 17 });
  assert.deepEqual(prefixLines("one", 0, 0, "## "), { text: "## one", start: 3, end: 6 });
  assert.deepEqual(prefixLines("one\n", 4, 4, "> "), { text: "one\n> ", start: 6, end: 6 });
});

test("a new page's address may carry the folder it goes in", () => {
  assert.equal(newAddress("recruiting", "", "Interviews/Cases"), "/new?b=recruiting&f=Interviews%2FCases");
  assert.equal(newAddress("~ana", "2026-12-07", "Daily"), "/new?b=~ana&t=2026-12-07&f=Daily");
  assert.equal(graphAddress(), "/graph");
});

test("properties are the name: value lines between two --- lines at the very top", () => {
  const { values, rest } = properties('---\ntags: [a, "b c"]\naliases:\n  - One name\n  - Another\nOwner: Ana\nempty:\n---\nThe page.');
  assert.deepEqual(values, { tags: ["a", "b c"], aliases: ["One name", "Another"], owner: ["Ana"], empty: [] });
  assert.equal(rest, "The page.");
  // Not at the top, or never closed, is ordinary text.
  assert.deepEqual(properties("Words\n---\na: b\n---"), { values: {}, rest: "Words\n---\na: b\n---" });
  assert.deepEqual(properties("---\na: b").values, {});
  assert.deepEqual(properties(null), { values: {}, rest: "" });
});

test("a page's tags come from its words and its properties, once each, in lower case", () => {
  assert.deepEqual(tagsIn("---\ntags: [Clients, #retail]\n---\nSee #Clients/Retail and (#q1). Not a#b, not #123, not `#code`.\n\n```\n#fenced\n```"), ["clients", "retail", "clients/retail", "q1"]);
  assert.deepEqual(tagsIn("# A heading is not a tag"), []);
  assert.equal(isTag("2026"), false);
  assert.equal(isTag("y2026"), true);
  assert.equal(isTag("a b"), false);
  assert.equal(isTag("a".repeat(61)), false);
});

test("aliases are the other names a page answers to", () => {
  assert.deepEqual(aliasesIn("---\naliases: [Case round, Cases]\nalias: The case\n---\n"), ["Case round", "Cases", "The case"]);
  assert.deepEqual(aliasesIn("No properties"), []);
  assert.equal(aliasesIn(`---\naliases: [${Array.from({ length: 14 }, (_, at) => `n${at}`).join(", ")}]\n---\n`).length, 10);
});

test("a few letters find a name, and a closer match scores higher", () => {
  assert.equal(fuzzy("xyz", "Daily notes"), -1);
  assert.ok(fuzzy("dn", "Daily notes") > 0);
  assert.ok(fuzzy("daily", "Daily notes") > fuzzy("dn", "Daily notes"));
  assert.ok(fuzzy("case", "Case bank") > fuzzy("case", "Campus bookstore"));
  assert.ok(fuzzy("notes", "Notes") > fuzzy("notes", "Daily notes"));
  assert.equal(fuzzy("", "Anything"), 0);
});

test("a daily note is named for the day, and a template is filled in", () => {
  const then = new Date(2026, 11, 7, 9, 5);
  assert.equal(dayName(then), "2026-12-07");
  assert.equal(fillTemplate("# {{title}}\n{{ date }} at {{TIME}} {{other}}", "Monday", then), "# Monday\n2026-12-07 at 09:05 {{other}}");
  // A template's own properties stay with the template.
  assert.equal(fillTemplate("---\ntags: [template]\n---\nHello {{title}}", "X", then), "Hello X");
});

test("a folder as written is tidied", () => {
  assert.equal(tidyFolder("  Guides // Onboarding/ "), "Guides/Onboarding");
  assert.equal(tidyFolder("/"), "");
  assert.equal(tidyFolder(null), "");
});
