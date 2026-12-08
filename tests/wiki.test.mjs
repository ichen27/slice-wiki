// Names, addresses and words the screens share.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, branchAddress, changedLine, linkFor, newAddress, pageAddress, plural, prefixLines, searchAddress, slugify, target, wordCount, wrap } from "../app/parts/wiki.js";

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
