// The server's rules: who reads and changes which page. Every refusal is tested here.
// The server code runs as scripts/local-slice.mjs describes: built as Slice OS builds it, with a
// SQLite database in memory, one per test.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { aliasesIn, properties, slugify, tagsIn, target } from "../app/parts/wiki.js";
import { asMember, loadServer, localDatabase } from "../scripts/local-slice.mjs";

const server = await loadServer();

const NO_PAGE = "This page does not exist, or it is a draft that is not yours.";
const NO_BRANCH = "This branch does not exist.";
const NOT_YOURS = "Only its owner can write in a personal branch.";
const LOCKED = "This page is locked. Only the people who run the wiki can change it.";
const MANAGERS_ONLY = "Only the people who run the wiki can do that.";
const refused = (status, error) => ({ status, body: { error } });

/** A database of its own, three members and Mo, who runs the app. */
function start() {
  const db = localDatabase();
  const member = (id, name, manager = false) => {
    const ask = asMember(server, db, { id, name, manager });
    ask.tool = (name, input = {}) => ask("POST", `/__slice/tools/${name}`, input);
    return ask;
  };
  return { db, ana: member("m-ana", "Ana"), ben: member("m-ben", "Ben"), cy: member("m-cy", "Cy"), mo: member("m-mo", "Mo", true) };
}

/** A shared branch Ana started, and a posted page in it. */
async function begun(ana, title = "Case interviews", body = "How we run them.") {
  await ana("POST", "/api/branches", { name: "Recruiting", about: "How we hire." });
  const { page } = (await ana("POST", "/api/pages", { branch: "recruiting", title, body })).body;
  return page;
}
const read = async (who, branch, slug) => (await who("GET", `/api/read/${branch}/${slug}`)).body;

test("everyone gets a branch of their own the first time they open the wiki", async () => {
  const { db, ana, ben } = start();
  const home = (await ana("GET", "/api/home")).body;
  assert.deepEqual(home.me, { id: "m-ana", name: "Ana", manager: false });
  assert.equal(home.mine, "~ana");
  assert.deepEqual(home.branches, [
    { slug: "~ana", name: "Ana", about: "", kind: "personal", owner: { id: "m-ana", name: "Ana" }, archived: false, pages: 0, at: null },
  ]);
  assert.deepEqual([home.recent, home.posts, home.drafts], [[], [], []]);
  // Asked again, it is the same branch. Someone else's empty branch is not listed.
  assert.equal((await ana("GET", "/api/home")).body.mine, "~ana");
  assert.deepEqual((await ben("GET", "/api/home")).body.branches.map((one) => one.slug), ["~ben"]);
  // Two people with one name get two branches.
  const other = asMember(server, db, { id: "m-ana-2", name: "Ana" });
  assert.equal((await other("GET", "/api/home")).body.mine, "~ana-2");
  const nameless = asMember(server, db, { id: "m-x", name: "" });
  assert.equal((await nameless("GET", "/api/home")).body.mine, "~member");
});

test("anyone starts a shared branch, with a name nobody else has taken", async () => {
  const { ana, ben } = start();
  const made = await ana("POST", "/api/branches", { name: "  Client   playbooks ", about: "What worked." });
  assert.equal(made.status, 200);
  assert.deepEqual(made.body.branch, {
    slug: "client-playbooks",
    name: "Client playbooks",
    about: "What worked.",
    kind: "shared",
    owner: null,
    archived: false,
    pages: 0,
    at: null,
  });
  const NEEDS_NAME = "A branch needs a name of up to 60 characters, with at least one letter or number.";
  assert.deepEqual(await ben("POST", "/api/branches", {}), refused(400, NEEDS_NAME));
  assert.deepEqual(await ben("POST", "/api/branches", { name: "!!!" }), refused(400, NEEDS_NAME));
  assert.deepEqual(await ben("POST", "/api/branches", { name: "x".repeat(61) }), refused(400, NEEDS_NAME));
  assert.deepEqual(await ben("POST", "/api/branches", { name: "Mine" }), refused(400, '"Mine" already means your own branch. Choose another name.'));
  assert.deepEqual(await ben("POST", "/api/branches", { name: "Ok", about: "x".repeat(301) }), refused(400, "Say what a branch is for in up to 300 characters."));
  assert.deepEqual(
    await ben("POST", "/api/branches", { name: "client playbooks!" }),
    refused(409, "A branch with that name already exists. Choose another name."),
  );
  // Shared branches come first in everyone's list.
  assert.deepEqual((await ben("GET", "/api/home")).body.branches.map((one) => one.slug), ["client-playbooks", "~ben"]);
});

test("a page is added to a shared branch by anyone, and read by everyone", async () => {
  const { ana, ben } = start();
  const page = await begun(ana);
  assert.equal(page.slug, "case-interviews");
  assert.deepEqual(
    { branch: page.branch, state: page.state, rev: page.rev, by: page.by, ai: page.ai, locked: page.locked },
    { branch: "recruiting", state: "posted", rev: 1, by: { id: "m-ana", name: "Ana" }, ai: false, locked: false },
  );
  assert.match(page.postedAt, /^\d{4}-\d{2}-\d{2}T/);
  const seen = await read(ben, "recruiting", "case-interviews");
  assert.equal(seen.page.body, "How we run them.");
  assert.deepEqual(seen.can, { change: true, why: null, archive: false, lock: false });
  assert.deepEqual(seen.siblings.map((one) => one.slug), ["case-interviews"]);
  assert.equal((await ben("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "" })).status, 200);
  const branch = (await ana("GET", "/api/branches/recruiting")).body;
  assert.deepEqual(branch.pages.map((one) => one.title), ["Case interviews", "Timeline"]);
  assert.deepEqual(branch.can, { add: true, manage: false });
  const home = (await ben("GET", "/api/home")).body;
  assert.deepEqual(home.recent.map((one) => one.slug), ["timeline", "case-interviews"]);
  assert.equal(home.branches[0].pages, 2);
});

test("a page that cannot be added is refused in words", async () => {
  const { ana, ben } = start();
  await begun(ana);
  const NEEDS_TITLE = "A page needs a title of up to 200 characters, with at least one letter or number.";
  assert.deepEqual(await ben("POST", "/api/pages", { branch: "recruiting", body: "x" }), refused(400, NEEDS_TITLE));
  assert.deepEqual(await ben("POST", "/api/pages", { branch: "recruiting", title: "???", body: "x" }), refused(400, NEEDS_TITLE));
  assert.deepEqual(await ben("POST", "/api/pages", { branch: "recruiting", title: "x".repeat(201), body: "x" }), refused(400, NEEDS_TITLE));
  assert.deepEqual(await ben("POST", "/api/pages", { branch: "recruiting", title: "Long", body: 5 }), refused(400, "Send the page's words as text."));
  assert.deepEqual(
    await ben("POST", "/api/pages", { branch: "recruiting", title: "Long", body: "x".repeat(50_001) }),
    refused(400, "A page holds up to 50,000 characters. Split this one into two pages."),
  );
  assert.deepEqual(await ben("POST", "/api/pages", { branch: "nowhere", title: "A", body: "" }), refused(404, NO_BRANCH));
  assert.deepEqual(await ben("POST", "/api/pages", { title: "A", body: "" }), refused(404, NO_BRANCH));
  assert.deepEqual(
    await ben("POST", "/api/pages", { branch: "recruiting", title: "case  INTERVIEWS!", body: "" }),
    refused(409, "A page with that name is already in this branch. Choose another title."),
  );
  assert.deepEqual(await ben("GET", "/api/read/recruiting/nothing"), refused(404, NO_PAGE));
  assert.deepEqual(await ben("GET", "/api/branches/nowhere"), refused(404, NO_BRANCH));
});

test("only its owner writes in a personal branch, and everyone reads what is posted there", async () => {
  const { ana, ben, mo } = start();
  await ana("GET", "/api/home");
  const { page } = (await ana("POST", "/api/pages", { branch: "mine", title: "What I learned", body: "One." })).body;
  assert.equal(page.branch, "~ana");
  assert.deepEqual(await ben("POST", "/api/pages", { branch: "~ana", title: "Hello", body: "" }), refused(403, NOT_YOURS));
  assert.deepEqual(await mo("POST", "/api/pages", { branch: "~ana", title: "Hello", body: "" }), refused(403, NOT_YOURS));
  const seen = await read(ben, "~ana", "what-i-learned");
  assert.equal(seen.page.body, "One.");
  assert.deepEqual(seen.can, { change: false, why: NOT_YOURS, archive: false, lock: false });
  assert.deepEqual(await ben("PUT", `/api/pages/${page.id}`, { body: "Two.", rev: 1 }), refused(403, NOT_YOURS));
  assert.deepEqual(await mo("PUT", `/api/pages/${page.id}`, { body: "Two.", rev: 1 }), refused(403, NOT_YOURS));
  assert.deepEqual((await read(ana, "mine", "what-i-learned")).can, { change: true, why: null, archive: true, lock: false });
  // Once something is posted the branch is in everyone's list, and the post is on the front page.
  const home = (await ben("GET", "/api/home")).body;
  assert.deepEqual(home.branches.map((one) => one.slug), ["~ana", "~ben"]);
  assert.deepEqual(home.posts.map((one) => one.title), ["What I learned"]);
  assert.deepEqual((await ben("GET", "/api/branches/~ana")).body.can, { add: false, manage: false });
  assert.deepEqual((await ana("GET", "/api/branches/mine")).body.can, { add: true, manage: true });
});

test("a draft is its author's alone until it is posted", async () => {
  const { ana, ben, mo } = start();
  await begun(ana);
  const { page } = (await ben("POST", "/api/pages", { branch: "recruiting", title: "Offers", body: "Rough.", draft: true })).body;
  assert.deepEqual([page.state, page.postedAt], ["draft", null]);
  for (const other of [ana, mo]) {
    assert.deepEqual(await other("GET", "/api/read/recruiting/offers"), refused(404, NO_PAGE));
    assert.deepEqual(await other("PUT", `/api/pages/${page.id}`, { body: "Mine now.", rev: 1 }), refused(404, NO_PAGE));
    assert.deepEqual(await other("GET", `/api/pages/${page.id}/history`), refused(404, NO_PAGE));
    assert.deepEqual(await other("POST", `/api/pages/${page.id}/state`, { archived: true }), refused(404, NO_PAGE));
    assert.deepEqual((await other("GET", "/api/branches/recruiting")).body.pages.map((one) => one.slug), ["case-interviews"]);
    assert.deepEqual((await other("GET", "/api/search?q=rough")).body.results, []);
    assert.deepEqual((await other("GET", "/api/home")).body.recent.map((one) => one.slug), ["case-interviews"]);
  }
  // Its name is taken all the same, and the refusal does not say by whom.
  assert.equal((await ana("POST", "/api/pages", { branch: "recruiting", title: "Offers", body: "" })).status, 409);
  assert.deepEqual((await ben("GET", "/api/home")).body.drafts.map((one) => one.slug), ["offers"]);
  assert.deepEqual((await ben("GET", "/api/search?q=rough")).body.results.map((one) => one.slug), ["offers"]);
  assert.deepEqual((await read(ben, "recruiting", "offers")).can, { change: true, why: null, archive: true, lock: false });
  const posted = (await ben("PUT", `/api/pages/${page.id}`, { body: "Ready.", rev: 1, post: true })).body.page;
  assert.deepEqual([posted.state, posted.rev], ["posted", 2]);
  assert.match(posted.postedAt, /^\d{4}/);
  assert.equal((await read(ana, "recruiting", "offers")).page.body, "Ready.");
  // Posted in a shared branch, it is everyone's to change.
  assert.equal((await ana("PUT", `/api/pages/${page.id}`, { body: "Ready. Checked.", rev: 2 })).status, 200);
});

test("a save names the version it started from, and is refused if the page changed since", async () => {
  const { ana, ben } = start();
  const page = await begun(ana);
  const at = `/api/pages/${page.id}`;
  assert.deepEqual(await ben("PUT", at, { body: "x" }), refused(400, 'Say which version you started from, as "rev".'));
  assert.deepEqual(await ben("PUT", at, { body: "x", rev: "1" }), refused(400, 'Say which version you started from, as "rev".'));
  assert.deepEqual(await ben("PUT", at, { rev: 1 }), refused(400, "Send the page's words as text."));
  const saved = (await ben("PUT", at, { title: "Case interview guide", body: "Ben's words.", rev: 1, note: "  Rewrote   it " })).body.page;
  // A new title is a new name; the old one still leads to the page.
  assert.deepEqual([saved.rev, saved.title, saved.slug, saved.by.name], [2, "Case interview guide", "case-interview-guide", "Ben"]);
  assert.equal((await read(ana, "recruiting", "case-interview-guide")).page.id, page.id);
  assert.deepEqual(await ana("PUT", at, { body: "Ana's words.", rev: 1 }), refused(409, "Ben changed this page after you opened it. It is now version 2."));
  assert.equal((await read(ana, "recruiting", "case-interviews")).page.body, "Ben's words.");
  // Saving the same words again is not a new version.
  assert.equal((await ana("PUT", at, { body: "Ben's words.", rev: 2 })).body.page.rev, 2);
  assert.equal((await ana("PUT", at, { body: "Ana's words.", rev: 2 })).body.page.rev, 3);
  assert.deepEqual(await ana("PUT", "/api/pages/no-such-page", { body: "x", rev: 1 }), refused(404, NO_PAGE));
});

test("every version is kept, and an old one can be read and put back", async () => {
  const { ana, ben } = start();
  const page = await begun(ana);
  await ben("PUT", `/api/pages/${page.id}`, { body: "Second.", rev: 1, note: "Shorter" });
  const history = (await ana("GET", `/api/pages/${page.id}/history`)).body;
  assert.deepEqual(
    history.versions.map((one) => [one.rev, one.by.name, one.ai, one.note, one.size]),
    [
      [2, "Ben", false, "Shorter", 7],
      [1, "Ana", false, "", 16],
    ],
  );
  const first = (await ben("GET", `/api/pages/${page.id}/history/1`)).body;
  assert.deepEqual([first.rev, first.title, first.body, first.by.name], [1, "Case interviews", "How we run them.", "Ana"]);
  assert.deepEqual(await ben("GET", `/api/pages/${page.id}/history/9`), refused(404, "This page has no such version."));
  assert.deepEqual(await ben("GET", `/api/pages/${page.id}/history/x`), refused(404, "This page has no such version."));
  // Putting a version back is a save like any other, so it is a new version itself.
  const back = (await ana("PUT", `/api/pages/${page.id}`, { title: first.title, body: first.body, rev: 2, note: "Put back version 1" })).body.page;
  assert.equal(back.rev, 3);
  assert.equal((await read(ben, "recruiting", "case-interviews")).page.body, "How we run them.");
});

test("locking a page is for the people who run the wiki", async () => {
  const { ana, ben, mo } = start();
  const page = await begun(ana);
  const at = `/api/pages/${page.id}`;
  assert.deepEqual(await ben("POST", `${at}/state`, { locked: true }), refused(403, MANAGERS_ONLY));
  assert.equal((await mo("POST", `${at}/state`, { locked: true })).body.page.locked, true);
  assert.deepEqual(await ben("PUT", at, { body: "x", rev: 1 }), refused(403, LOCKED));
  assert.deepEqual((await read(ben, "recruiting", "case-interviews")).can, { change: false, why: LOCKED, archive: false, lock: false });
  assert.deepEqual((await read(mo, "recruiting", "case-interviews")).can, { change: true, why: null, archive: true, lock: true });
  assert.equal((await mo("PUT", at, { body: "The firm's words.", rev: 1 })).body.page.rev, 2);
  assert.equal((await mo("POST", `${at}/state`, { locked: false })).body.page.locked, false);
  assert.equal((await ben("PUT", at, { body: "Ben again.", rev: 2 })).status, 200);
  // A page in a personal branch, or a draft, has nothing to lock.
  const own = (await mo("POST", "/api/pages", { branch: "mine", title: "Notes", body: "" })).body.page;
  const cannot = refused(400, "Only a posted page in a shared branch can be locked.");
  assert.deepEqual(await mo("POST", `/api/pages/${own.id}/state`, { locked: true }), cannot);
  const draft = (await mo("POST", "/api/pages", { branch: "recruiting", title: "Soon", body: "", draft: true })).body.page;
  assert.deepEqual(await mo("POST", `/api/pages/${draft.id}/state`, { locked: true }), cannot);
});

test("archiving: the people who run the wiki, an owner in their own branch, an author for a draft", async () => {
  const { ana, ben, mo } = start();
  const page = await begun(ana);
  const state = `/api/pages/${page.id}/state`;
  // Not even the person who wrote a shared page.
  assert.deepEqual(await ana("POST", state, { archived: true }), refused(403, MANAGERS_ONLY));
  assert.equal((await mo("POST", state, { archived: true })).body.page.archived, true);
  assert.deepEqual(await ben("GET", "/api/read/recruiting/case-interviews"), refused(404, NO_PAGE));
  assert.deepEqual((await ben("GET", "/api/branches/recruiting")).body, {
    branch: { slug: "recruiting", name: "Recruiting", about: "How we hire.", kind: "shared", owner: null, archived: false, pages: 0, at: null },
    pages: [],
    archived: [],
    can: { add: true, manage: false },
  });
  assert.deepEqual((await ben("GET", "/api/search?q=run")).body.results, []);
  assert.deepEqual((await ben("GET", "/api/home")).body.recent, []);
  // The people who run the wiki still see it, cannot change it as it is, and can bring it back.
  const kept = (await mo("GET", "/api/branches/recruiting")).body;
  assert.deepEqual([kept.archived.map((one) => one.slug), kept.can], [["case-interviews"], { add: true, manage: true }]);
  assert.deepEqual(
    await mo("PUT", `/api/pages/${page.id}`, { body: "x", rev: 1 }),
    refused(403, "This page is archived. Restore it before changing it."),
  );
  assert.equal((await mo("POST", state, { archived: false })).body.page.archived, false);
  assert.equal((await read(ben, "recruiting", "case-interviews")).page.title, "Case interviews");

  // In a personal branch the owner archives, and nobody else, the wiki's managers aside.
  const own = (await ana("POST", "/api/pages", { branch: "mine", title: "Old post", body: "" })).body.page;
  assert.deepEqual(await ben("POST", `/api/pages/${own.id}/state`, { archived: true }), refused(403, NOT_YOURS));
  assert.equal((await ana("POST", `/api/pages/${own.id}/state`, { archived: true })).status, 200);
  assert.deepEqual((await ana("GET", "/api/branches/mine")).body.archived.map((one) => one.slug), ["old-post"]);
  assert.deepEqual((await ben("GET", "/api/branches/~ana")).body.archived, []);

  // A draft is put away by its author.
  const draft = (await ben("POST", "/api/pages", { branch: "recruiting", title: "Idea", body: "", draft: true })).body.page;
  assert.equal((await ben("POST", `/api/pages/${draft.id}/state`, { archived: true })).status, 200);
  assert.deepEqual((await ben("GET", "/api/home")).body.drafts, []);
});

test("a shared branch is renamed and archived by the people who run the wiki", async () => {
  const { ana, ben, mo } = start();
  const page = await begun(ana);
  assert.deepEqual(await ana("PATCH", "/api/branches/recruiting", { name: "Hiring" }), refused(403, MANAGERS_ONLY));
  assert.deepEqual(await mo("PATCH", "/api/branches/recruiting", { name: "" }), refused(400, "A branch needs a name of up to 60 characters."));
  assert.deepEqual(await mo("PATCH", "/api/branches/recruiting", { about: "x".repeat(301) }), refused(400, "Say what a branch is for in up to 300 characters."));
  const renamed = (await mo("PATCH", "/api/branches/recruiting", { name: "Hiring", about: "Finding people." })).body.branch;
  // Its name in addresses stays, so links keep working.
  assert.deepEqual([renamed.slug, renamed.name, renamed.about], ["recruiting", "Hiring", "Finding people."]);
  assert.equal((await read(ben, "recruiting", "case-interviews")).page.branchName, "Hiring");

  assert.equal((await mo("PATCH", "/api/branches/recruiting", { archived: true })).body.branch.archived, true);
  assert.deepEqual(await ben("GET", "/api/branches/recruiting"), refused(404, NO_BRANCH));
  assert.deepEqual(await ben("GET", "/api/read/recruiting/case-interviews"), refused(404, NO_PAGE));
  assert.deepEqual(await ben("POST", "/api/pages", { branch: "recruiting", title: "New", body: "" }), refused(404, NO_BRANCH));
  assert.deepEqual((await ben("GET", "/api/home")).body.branches.map((one) => one.slug), ["~ben"]);
  assert.deepEqual((await ben("GET", "/api/home")).body.recent, []);
  assert.deepEqual((await ben("GET", "/api/search?q=run")).body.results, []);
  // The people who run the wiki see it, read only, and bring it back.
  assert.deepEqual((await mo("GET", "/api/home")).body.branches.map((one) => [one.slug, one.archived]), [["recruiting", true], ["~mo", false]]);
  assert.deepEqual(await mo("POST", "/api/pages", { branch: "recruiting", title: "New", body: "" }), refused(403, "This branch is archived."));
  assert.deepEqual(await mo("PUT", `/api/pages/${page.id}`, { body: "x", rev: 1 }), refused(403, "This branch is archived."));
  assert.equal((await mo("PATCH", "/api/branches/recruiting", { archived: false })).status, 200);
  assert.equal((await ben("GET", "/api/branches/recruiting")).status, 200);

  // A personal branch: its owner says what it is for, and that is all that changes.
  await ana("GET", "/api/home");
  assert.deepEqual(await ben("PATCH", "/api/branches/~ana", { about: "x" }), refused(403, NOT_YOURS));
  assert.equal((await ana("PATCH", "/api/branches/mine", { about: "What I am learning." })).body.branch.about, "What I am learning.");
  const fixed = refused(400, "A personal branch keeps its owner's name and cannot be archived.");
  assert.deepEqual(await ana("PATCH", "/api/branches/mine", { name: "Ana's blog" }), fixed);
  assert.deepEqual(await mo("PATCH", "/api/branches/~ana", { archived: true }), fixed);
});

test("links between pages: where each leads, and what links here", async () => {
  const { ana, ben } = start();
  await begun(ana, "Case interviews", "See [[Timeline]], [[ops/Timeline|the ops one]], [[Laptops]], [[Not written]] and [[~ben/Notes#Part two]].");
  await ana("POST", "/api/branches", { name: "Ops" });
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "Back to [[Case interviews]]." });
  await ana("POST", "/api/pages", { branch: "ops", title: "Timeline", body: "Ops dates. Also [[Case interviews]] and [[recruiting/Timeline]]." });
  await ana("POST", "/api/pages", { branch: "ops", title: "Laptops", body: "" });
  await ben("POST", "/api/pages", { branch: "mine", title: "Notes", body: "[[recruiting/Case interviews|cases]]" });
  await ben("POST", "/api/pages", { branch: "mine", title: "Secret", body: "[[recruiting/Case interviews]]", draft: true });

  const page = await read(ben, "recruiting", "case-interviews");
  assert.deepEqual(page.links, {
    // The same branch first; the branch the link names; any branch when this one has none.
    Timeline: { branch: "recruiting", slug: "timeline", title: "Timeline" },
    "ops/Timeline": { branch: "ops", slug: "timeline", title: "Timeline" },
    Laptops: { branch: "ops", slug: "laptops", title: "Laptops" },
    "Not written": null,
    "~ben/Notes#Part two": { branch: "~ben", slug: "notes", title: "Notes" },
  });
  // Ops's Timeline links here by name, having no Case interviews of its own. A draft is not counted.
  assert.deepEqual(page.linksHere.map((one) => `${one.branch}/${one.slug}`).sort(), ["ops/timeline", "recruiting/timeline", "~ben/notes"]);
  // "Timeline" written in Recruiting means Recruiting's, so Ops's Timeline is linked only by name.
  assert.deepEqual((await read(ana, "ops", "timeline")).linksHere.map((one) => one.slug), ["case-interviews"]);
  assert.deepEqual((await read(ana, "recruiting", "timeline")).linksHere.map((one) => `${one.branch}/${one.slug}`).sort(), [
    "ops/timeline",
    "recruiting/case-interviews",
  ]);
  // Links follow the words: once they are gone, so is the link.
  const timeline = (await read(ana, "recruiting", "timeline")).page;
  await ana("PUT", `/api/pages/${timeline.id}`, { body: "No links now.", rev: 1 });
  assert.deepEqual((await read(ben, "recruiting", "case-interviews")).linksHere.map((one) => `${one.branch}/${one.slug}`).sort(), ["ops/timeline", "~ben/notes"]);
});

test("a page with more links than one statement can carry still saves", async () => {
  const { ana } = start();
  const many = Array.from({ length: 140 }, (_, index) => `[[Page ${index}]]`).join(" ");
  const page = await begun(ana, "Index", many);
  assert.equal(page.rev, 1);
  // The first ninety are kept as links; the page's words are whole.
  assert.equal(Object.keys((await read(ana, "recruiting", "index")).links).length, 90);
  assert.equal((await read(ana, "recruiting", "index")).page.body, many);
});

test("search finds words in titles and pages, titles first, and nothing a person may not read", async () => {
  const { ana, ben } = start();
  await begun(ana, "Case interviews", "Start with the market size.\n\nThen 100% of the framework.");
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Market sizing", body: "A worked example." });
  await ana("POST", "/api/pages", { branch: "mine", title: "My notes", body: "market thoughts" });
  const found = (await ben("GET", "/api/search?q=MARKET")).body.results;
  assert.deepEqual(found.map((one) => one.slug).sort(), ["case-interviews", "market-sizing", "my-notes"]);
  assert.equal(found[0].slug, "market-sizing", "a title that matches comes first");
  assert.equal(found.find((one) => one.slug === "case-interviews").near, "Start with the market size. Then 100% of the framework.");
  // Every word must be there, in any order.
  assert.deepEqual((await ben("GET", "/api/search?q=size%20start")).body.results.map((one) => one.slug), ["case-interviews"]);
  assert.deepEqual((await ben("GET", "/api/search?q=size%20banana")).body.results, []);
  // A percent sign is a percent sign.
  assert.deepEqual((await ben("GET", "/api/search?q=100%25")).body.results.map((one) => one.slug), ["case-interviews"]);
  assert.deepEqual((await ben("GET", "/api/search?q=%25")).body.results.map((one) => one.slug), ["case-interviews"]);
  assert.deepEqual((await ben("GET", "/api/search?q=market&branch=~ana")).body.results.map((one) => one.slug), ["my-notes"]);
  assert.deepEqual((await ana("GET", "/api/search?q=market&branch=mine")).body.results.map((one) => one.slug), ["my-notes"]);
  assert.deepEqual((await ben("GET", "/api/search?q=")).body.results, []);
  assert.deepEqual((await ben("GET", "/api/search")).body.results, []);
});

test("a page's name in addresses is the same on the server and in the screens", async () => {
  const { ana } = start();
  await ana("POST", "/api/branches", { name: "Recruiting" });
  const titles = ["Case interviews", "  Q&A: Résumés  (2026) ", "Über—cool_page", "日本語 ページ", "a".repeat(120), "one - two -- three"];
  for (const title of titles) {
    const { page } = (await ana("POST", "/api/pages", { branch: "recruiting", title, body: "" })).body;
    assert.equal(page.slug, slugify(title), title);
    assert.ok(page.slug.length <= 80);
  }
  // And a link as written leads to the same place from both.
  const written = ["Case interviews", "recruiting/Q&A: Résumés (2026)", "~Ana B/Notes#Part two", " ops / Über—cool_page "];
  const { page } = (await ana("POST", "/api/pages", { branch: "mine", title: "Links", body: written.map((one) => `[[${one}]]`).join(" ") })).body;
  const links = (await read(ana, "mine", "links")).links;
  assert.deepEqual(Object.keys(links), written.map((one) => one.trim()));
  assert.deepEqual(links["Case interviews"], { branch: "recruiting", slug: target("Case interviews").slug, title: "Case interviews" });
  assert.deepEqual(links["recruiting/Q&A: Résumés (2026)"], { branch: target(written[1]).branch, slug: target(written[1]).slug, title: "Q&A: Résumés (2026)" });
  assert.equal(page.slug, "links");
});

test("a member's AI reads the wiki through tools, under the same rules", async () => {
  const { ana, ben } = start();
  await begun(ana, "Case interviews", "Start with the market size. See [[Timeline]].");
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "See [[Case interviews]]." });
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Hidden", body: "market", draft: true });

  const branches = (await ben.tool("list_branches")).body;
  assert.equal(branches.yours, "~ben");
  assert.deepEqual(branches.branches.map((one) => [one.branch, one.kind, one.pages]), [["recruiting", "shared", 2], ["~ben", "personal", 0]]);
  const pages = (await ben.tool("list_pages", { branch: "recruiting" })).body;
  assert.deepEqual(pages.pages.map((one) => one.page), ["case-interviews", "timeline"]);
  assert.deepEqual(await ben.tool("list_pages", { branch: "nowhere" }), refused(404, NO_BRANCH));

  const found = (await ben.tool("search", { query: "market" })).body.results;
  assert.deepEqual(found.map((one) => [one.branch, one.page, one.near]), [["recruiting", "case-interviews", "Start with the market size. See [[Timeline]]."]]);

  const page = (await ben.tool("read_page", { branch: "recruiting", page: "case-interviews" })).body;
  assert.deepEqual(
    { ...page, changedAt: null },
    {
      branch: "recruiting",
      page: "case-interviews",
      title: "Case interviews",
      state: "posted",
      rev: 1,
      changedBy: "Ana",
      changedAt: null,
      changedThroughAi: false,
      folder: "",
      address: "/page?b=recruiting&p=case-interviews",
      text: "Start with the market size. See [[Timeline]].",
      next: null,
      locked: false,
      linkedFrom: [{ branch: "recruiting", page: "timeline", title: "Timeline" }],
    },
  );
  assert.deepEqual(await ben.tool("read_page", { branch: "recruiting", page: "hidden" }), refused(404, NO_PAGE));
  assert.deepEqual(await ben.tool("read_page", {}), refused(404, NO_PAGE));
  assert.deepEqual((await ben.tool("recent_changes", { limit: 1 })).body.changes.map((one) => one.page), ["timeline"]);
  assert.equal((await ben.tool("recent_changes", { limit: 999, branch: "recruiting" })).body.changes.length, 2);
  const history = (await ben.tool("page_history", { branch: "recruiting", page: "timeline" })).body;
  assert.deepEqual(history.versions.map((one) => [one.rev, one.by, one.throughAi, one.characters]), [[1, "Ana", false, 24]]);
  assert.equal((await ben.tool("no_such_tool")).status, 404);
});

test("a long page is read by an AI in parts that fit one answer", async () => {
  const { ana } = start();
  const long = "é漢字 words\n".repeat(5000).slice(0, 50_000);
  await begun(ana, "Long", long);
  let from = 0;
  let whole = "";
  let parts = 0;
  while (from !== null) {
    const answer = await ana.tool("read_page", { branch: "recruiting", page: "long", from });
    assert.ok(JSON.stringify(answer.body).length < 64_000 && Buffer.byteLength(JSON.stringify(answer.body)) < 64_000);
    whole += answer.body.text;
    from = answer.body.next;
    assert.ok(++parts < 20);
  }
  assert.equal(whole, long);
  assert.ok(parts > 1);
});

test("what a member's AI writes is marked, and it writes only where the member may", async () => {
  const { ana, ben, mo } = start();
  const first = await begun(ana);
  const made = (await ben.tool("write_page", { branch: "recruiting", title: "Offer letters", text: "A first pass.", note: "Drafted from the old doc" })).body.saved;
  assert.deepEqual(
    { ...made, changedAt: null },
    { branch: "recruiting", page: "offer-letters", title: "Offer letters", folder: "", state: "posted", rev: 1, changedBy: "Ben", changedAt: null, changedThroughAi: true, address: "/page?b=recruiting&p=offer-letters" },
  );
  assert.equal((await read(ana, "recruiting", "offer-letters")).page.ai, true);
  // Changing a page needs the version it read, like anyone's save.
  const change = { branch: "recruiting", page: "case-interviews", text: "Tightened." };
  assert.deepEqual(await ben.tool("write_page", change), refused(400, 'Say which version you started from, as "rev".'));
  assert.equal((await ben.tool("write_page", { ...change, rev: 1 })).body.saved.rev, 2);
  assert.deepEqual(await ben.tool("write_page", { ...change, text: "Again.", rev: 1 }), refused(409, "Ben changed this page after you opened it. It is now version 2."));
  const versions = (await ana("GET", `/api/pages/${first.id}/history`)).body.versions;
  assert.deepEqual(versions.map((one) => [one.rev, one.by.name, one.ai]), [[2, "Ben", true], [1, "Ana", false]]);
  // A person's own save after it is not marked.
  assert.equal((await ben("PUT", `/api/pages/${first.id}`, { body: "By hand.", rev: 2 })).body.page.ai, false);

  // Its own branch is "mine". Someone else's is refused, as it is for the member.
  assert.equal((await ben.tool("write_page", { branch: "mine", title: "Log", text: "Day one.", draft: true })).body.saved.state, "draft");
  assert.equal((await ben.tool("append_to_page", { branch: "mine", page: "log", text: "  Day two.  " })).body.saved.rev, 2);
  assert.equal((await read(ben, "~ben", "log")).page.body, "Day one.\n\nDay two.");
  assert.equal((await ben.tool("write_page", { branch: "mine", page: "log", text: "Day one.\n\nDay two.", rev: 2, draft: false })).body.saved.state, "posted");
  assert.deepEqual(await ana.tool("write_page", { branch: "~ben", title: "Hi", text: "" }), refused(403, NOT_YOURS));
  assert.deepEqual(await ana.tool("append_to_page", { branch: "~ben", page: "log", text: "Hi" }), refused(403, NOT_YOURS));
  assert.deepEqual(await ana.tool("append_to_page", { branch: "~ben", page: "log", text: " " }), refused(400, "Send the words to add as text."));
  assert.deepEqual(await ana.tool("append_to_page", { branch: "~ben", page: "nothing", text: "Hi" }), refused(404, NO_PAGE));
  await mo("POST", `/api/pages/${first.id}/state`, { locked: true });
  assert.deepEqual(await ben.tool("append_to_page", { branch: "recruiting", page: "case-interviews", text: "More." }), refused(403, LOCKED));

  const branch = (await ben.tool("create_branch", { name: "Client playbooks", about: "What worked." })).body;
  assert.deepEqual(branch, { branch: "client-playbooks", name: "Client playbooks", about: "What worked." });
  assert.equal((await ben.tool("create_branch", { name: "Client playbooks" })).status, 409);
});

test("an address the wiki does not have is not found", async () => {
  const { ana } = start();
  assert.equal((await ana("GET", "/api/nothing")).status, 404);
  assert.equal((await ana("DELETE", "/api/pages/x")).status, 404);
});

const BAD_FOLDER = 'A folder is up to four names with "/" between them, 120 characters in all.';
const index = async (who) => (await who("GET", "/api/index")).body;

test("a page sits in a folder of its branch, and is moved by whoever may change it", async () => {
  const { ana, ben, mo } = start();
  await ana("POST", "/api/branches", { name: "Recruiting" });
  const { page } = (await ana("POST", "/api/pages", { branch: "recruiting", title: "Offers", body: "", folder: "  Guides // Hiring/ " })).body;
  assert.equal(page.folder, "Guides/Hiring");
  assert.equal((await read(ben, "recruiting", "offers")).page.folder, "Guides/Hiring");
  for (const folder of ["a/b/c/d/e", "x".repeat(61), 7])
    assert.deepEqual(await ana("POST", "/api/pages", { branch: "recruiting", title: "Other", body: "", folder }), refused(400, BAD_FOLDER));
  assert.equal((await ben("POST", `/api/pages/${page.id}/move`, { folder: "Guides" })).body.page.folder, "Guides");
  assert.equal((await ben("POST", `/api/pages/${page.id}/move`, {})).body.page.folder, "");
  assert.deepEqual(await ben("POST", `/api/pages/${page.id}/move`, { folder: "a/b/c/d/e" }), refused(400, BAD_FOLDER));
  await mo("POST", `/api/pages/${page.id}/state`, { locked: true });
  assert.deepEqual(await ben("POST", `/api/pages/${page.id}/move`, { folder: "Guides" }), refused(403, LOCKED));
  const own = (await ana("POST", "/api/pages", { branch: "mine", title: "Notes", body: "" })).body.page;
  assert.deepEqual(await ben("POST", `/api/pages/${own.id}/move`, { folder: "x" }), refused(403, NOT_YOURS));
  assert.deepEqual(await ben("POST", "/api/pages/nope/move", { folder: "x" }), refused(404, NO_PAGE));
});

test("a renamed page is still found by its old name, and by its aliases", async () => {
  const { ana, ben } = start();
  const page = await begun(ana, "Case interviews", "---\naliases: [Cases, The case round]\n---\nHow we run them.");
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "See [[Case interviews]], [[Cases]] and [[Nothing]]." });
  let links = (await read(ben, "recruiting", "timeline")).links;
  assert.deepEqual(links.Cases, { branch: "recruiting", slug: "case-interviews", title: "Case interviews" });
  assert.equal(links.Nothing, null);
  assert.equal((await read(ben, "recruiting", "the-case-round")).page.id, page.id);

  const renamed = (await ben("PUT", `/api/pages/${page.id}`, { title: "Case round", body: "No aliases now.", rev: 1 })).body.page;
  assert.equal(renamed.slug, "case-round");
  links = (await read(ben, "recruiting", "timeline")).links;
  // The old name leads to the page; the alias went with the words that gave it.
  assert.deepEqual(links["Case interviews"], { branch: "recruiting", slug: "case-round", title: "Case round" });
  assert.equal(links.Cases, null);
  assert.equal((await read(ana, "recruiting", "case-interviews")).page.slug, "case-round");
  assert.deepEqual((await read(ana, "recruiting", "case-round")).linksHere.map((one) => one.slug), ["timeline"]);
  assert.deepEqual(await ana("GET", "/api/read/recruiting/cases"), refused(404, NO_PAGE));
  // Someone's draft that claims the same old name does not stand in anyone else's way.
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Private", body: "---\naliases: [Case interviews]\n---", draft: true });
  assert.equal((await read(ben, "recruiting", "case-interviews")).page.slug, "case-round");
  assert.equal((await read(ana, "recruiting", "case-interviews")).page.slug, "case-round");
  // A new page may take the old name, and then the name is that page's.
  const taken = (await ana("POST", "/api/pages", { branch: "recruiting", title: "Case interviews", body: "A new page." })).body.page;
  assert.equal((await read(ana, "recruiting", "case-interviews")).page.id, taken.id);
  // A page cannot be renamed onto another.
  assert.deepEqual(await ben("PUT", `/api/pages/${page.id}`, { title: "Timeline", body: "x", rev: 2 }), refused(409, "A page with that name is already in this branch. Choose another title."));
  assert.equal((await read(ana, "recruiting", "case-round")).page.rev, 2);
});

test("tags are read from a page's words and its properties, the same on the server and in the screens", async () => {
  const { ana, ben } = start();
  const body = "---\ntags: [Clients, q4]\ntag: one two\n---\nAbout #Clients/Retail and #q4, not #123, a#b or `#code`.\n\n```\n#fenced\n```\n(#last)";
  assert.deepEqual(tagsIn(body), ["clients", "q4", "one", "two", "clients/retail", "last"]);
  assert.deepEqual(aliasesIn("---\naliases:\n  - A\n  - \"B c\"\n---"), ["A", "B c"]);
  assert.deepEqual(properties("no properties").values, {});
  await begun(ana, "Retail", body);
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Other", body: "#q4 only" });
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Mine alone", body: "#q4 #secret", draft: true });
  assert.deepEqual((await read(ben, "recruiting", "retail")).tags, tagsIn(body));
  const found = async (who, q) => (await who("GET", `/api/search?q=${encodeURIComponent(q)}`)).body.results.map((one) => one.slug).sort();
  assert.deepEqual(await found(ben, "tag:q4"), ["other", "retail"]);
  assert.deepEqual(await found(ana, "tag:#q4"), ["mine-alone", "other", "retail"]);
  // A tag finds the tags nested under it, and words narrow it further.
  assert.deepEqual(await found(ben, "tag:clients"), ["retail"]);
  assert.deepEqual(await found(ben, "tag:clients/retail"), ["retail"]);
  assert.deepEqual(await found(ben, "tag:q4 only"), ["other"]);
  assert.deepEqual(await found(ben, "tag:q4 branch:~ben"), []);
  assert.deepEqual(await found(ben, "tag:secret"), []);
  const tags = (await ben.tool("list_tags")).body.tags;
  assert.deepEqual(tags.slice(0, 1), [{ tag: "q4", pages: 2 }]);
  assert.ok(!tags.some((one) => one.tag === "secret"));
  assert.deepEqual((await ben.tool("list_tags", { tag: "#Q4" })).body.pages.map((one) => one.page).sort(), ["other", "retail"]);
});

test("the index lists what a person can see, with what links to what, and nothing else", async () => {
  const { ana, ben, mo } = start();
  const page = await begun(ana, "Case interviews", "See [[Timeline]] and [[~ana/Notes]]. #hiring");
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "---\naliases: [Dates]\n---\nDates.", folder: "Plans" });
  const draft = (await ana("POST", "/api/pages", { branch: "mine", title: "Notes", body: "[[Secret plan]] #private", draft: true })).body.page;
  const gone = (await ana("POST", "/api/pages", { branch: "recruiting", title: "Old", body: "[[Timeline]]" })).body.page;
  await mo("POST", `/api/pages/${gone.id}/state`, { archived: true });

  const seen = await index(ben);
  assert.deepEqual(seen.me, { id: "m-ben", name: "Ben", manager: false });
  assert.equal(seen.mine, "~ben");
  assert.deepEqual(seen.pages.map((one) => one.slug).sort(), ["case-interviews", "timeline"]);
  const timeline = seen.pages.find((one) => one.slug === "timeline");
  assert.deepEqual(
    { ...timeline, id: "", at: "" },
    { id: "", branch: "recruiting", slug: "timeline", title: "Timeline", folder: "Plans", draft: false, locked: false, at: "", by: "Ana", ai: false, tags: [], names: ["dates"] },
  );
  assert.deepEqual(seen.pages.find((one) => one.id === page.id).tags, ["hiring"]);
  assert.deepEqual(seen.links, [[page.id, "", "timeline"], [page.id, "~ana", "notes"]]);
  assert.deepEqual([seen.marks, seen.more], [[], false]);
  // Its author sees a draft, its tags and its links. Nobody else does.
  const hers = await index(ana);
  assert.ok(hers.pages.some((one) => one.id === draft.id && one.draft && one.tags.includes("private")));
  assert.ok(hers.links.some((one) => one[0] === draft.id && one[2] === "secret-plan"));
  assert.ok(!JSON.stringify(seen).includes("secret") && !JSON.stringify(seen).includes(draft.id));
  assert.ok(!JSON.stringify(await index(mo)).includes(draft.id));
});

test("a plain mention of a page is found, and linked by whoever may change the page that makes it", async () => {
  const { ana, ben } = start();
  const page = await begun(ana, "Case interviews", "---\naliases: [case round]\n---\nHow.");
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "`case interviews` in code, [[Case interviews|linked]] here." });
  const plain = (await ana("POST", "/api/pages", { branch: "recruiting", title: "Prep", body: "Before the Case Interviews, read this. Then the case interviews again." })).body.page;
  const own = (await ana("POST", "/api/pages", { branch: "mine", title: "Diary", body: "Ran a case round today; showcase rounds do not count." })).body.page;
  await ana("POST", "/api/pages", { branch: "mine", title: "Hidden", body: "case interviews", draft: true });

  const mentions = (await ben("GET", `/api/pages/${page.id}/mentions`)).body.mentions;
  assert.deepEqual(mentions.map((one) => [one.slug, one.name, one.can]).sort(), [["diary", "case round", false], ["prep", "Case interviews", true]]);
  assert.match(mentions.find((one) => one.slug === "prep").near, /Before the Case Interviews, read this/);

  assert.deepEqual(await ben("POST", `/api/pages/${page.id}/mentions`, { from: own.id, name: "case round" }), refused(403, NOT_YOURS));
  const linked = (await ben("POST", `/api/pages/${page.id}/mentions`, { from: plain.id })).body.page;
  assert.equal(linked.rev, 2);
  assert.equal((await read(ana, "recruiting", "prep")).page.body, "Before the [[Case interviews|Case Interviews]], read this. Then the case interviews again.");
  // From another branch the link names the branch, so it leads to the same page.
  await ana("POST", `/api/pages/${page.id}/mentions`, { from: own.id, name: "case round" });
  assert.equal((await read(ana, "mine", "diary")).page.body, "Ran a [[recruiting/Case interviews|case round]] today; showcase rounds do not count.");
  assert.deepEqual((await ben("GET", `/api/pages/${page.id}/mentions`)).body.mentions, []);
  assert.deepEqual(await ben("POST", `/api/pages/${page.id}/mentions`, { from: own.id }), refused(409, "That page no longer mentions this one in plain words."));
  assert.deepEqual((await read(ben, "recruiting", "case-interviews")).linksHere.map((one) => one.slug).sort(), ["diary", "prep", "timeline"]);
});

test("merging adds one page's words to another, puts it away, and keeps its name working", async () => {
  const { ana, ben, mo } = start();
  const into = await begun(ana, "Case interviews", "How we run them.");
  const from = (await ana("POST", "/api/pages", { branch: "recruiting", title: "Case tips", body: "---\ntags: [x]\n---\nBe early." })).body.page;
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "[[Case tips]]" });
  // Putting a shared page away is for the people who run the wiki, so merging one is too.
  assert.deepEqual(await ben("POST", `/api/pages/${from.id}/merge`, { into: into.id }), refused(403, MANAGERS_ONLY));
  assert.deepEqual(await mo("POST", `/api/pages/${from.id}/merge`, { into: from.id }), refused(400, "Choose another page to merge this one into."));
  assert.deepEqual(await mo("POST", `/api/pages/${from.id}/merge`, { into: "nope" }), refused(404, NO_PAGE));
  const merged = (await mo("POST", `/api/pages/${from.id}/merge`, { into: into.id })).body.page;
  assert.equal(merged.rev, 2);
  const after = await read(ben, "recruiting", "case-interviews");
  assert.equal(after.page.body, "How we run them.\n\n## Case tips\n\nBe early.\n");
  assert.deepEqual(after.linksHere.map((one) => one.slug), ["timeline"]);
  assert.equal((await read(ben, "recruiting", "case-tips")).page.id, into.id);
  assert.deepEqual((await read(ben, "recruiting", "timeline")).links["Case tips"], { branch: "recruiting", slug: "case-interviews", title: "Case interviews" });
  assert.deepEqual(await mo("POST", `/api/pages/${from.id}/merge`, { into: into.id }), refused(403, "This page is archived. Restore it before changing it."));
});

test("bookmarks are a person's own", async () => {
  const { ana, ben } = start();
  const page = await begun(ana);
  const draft = (await ana("POST", "/api/pages", { branch: "mine", title: "Notes", body: "", draft: true })).body.page;
  assert.deepEqual((await ben("POST", "/api/marks", { page: page.id })).body.marks, [page.id]);
  assert.deepEqual((await ben("POST", "/api/marks", { page: page.id })).body.marks, [page.id]);
  assert.deepEqual((await index(ben)).marks, [page.id]);
  assert.deepEqual((await index(ana)).marks, []);
  assert.deepEqual(await ben("POST", "/api/marks", { page: draft.id }), refused(404, NO_PAGE));
  assert.deepEqual((await ben("POST", "/api/marks", { page: page.id, on: false })).body.marks, []);
});

test("a member's AI sees a page's links and tags, and files a page in a folder", async () => {
  const { ana, ben } = start();
  await begun(ana, "Case interviews", "See [[Timeline]] and [[Nothing yet]]. #hiring");
  await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "After [[Case interviews]]." });
  const links = (await ben.tool("page_links", { branch: "recruiting", page: "case-interviews" })).body;
  assert.deepEqual(links.tags, ["hiring"]);
  assert.deepEqual(links.linkedFrom, [{ branch: "recruiting", page: "timeline", title: "Timeline" }]);
  assert.deepEqual(links.linksTo, [{ written: "Timeline", branch: "recruiting", page: "timeline", title: "Timeline" }, { written: "Nothing yet", missing: true }]);
  const made = (await ben.tool("write_page", { branch: "recruiting", title: "Offers", text: "x", folder: "Guides" })).body.saved;
  assert.equal(made.folder, "Guides");
  assert.equal((await ben.tool("write_page", { branch: "recruiting", page: "offers", text: "y", rev: 1, folder: "Guides/Hiring" })).body.saved.folder, "Guides/Hiring");
  assert.equal((await read(ana, "recruiting", "offers")).page.folder, "Guides/Hiring");
  assert.deepEqual(await ben.tool("write_page", { branch: "recruiting", title: "Bad", text: "", folder: "a/b/c/d/e" }), refused(400, BAD_FOLDER));
});

// The pages table as the first version made it, before pages had folders.
const OLD_PAGES =
  "CREATE TABLE pages (id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, slug TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, rev INTEGER NOT NULL, locked INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, made_by TEXT NOT NULL, made_by_name TEXT NOT NULL, made_at TEXT NOT NULL, changed_by TEXT NOT NULL, changed_by_name TEXT NOT NULL, changed_at TEXT NOT NULL, changed_ai INTEGER NOT NULL DEFAULT 0, posted_at TEXT, save TEXT NOT NULL, UNIQUE (branch_id, slug))";

test("two first requests at once both add the folder column to an older database without failing", async () => {
  const { db, ana, ben } = start();
  await db.prepare(OLD_PAGES).run();
  const answers = await Promise.all([ana("GET", "/api/home"), ben("GET", "/api/home"), ana("GET", "/api/index")]);
  assert.deepEqual(answers.map((answer) => answer.status), [200, 200, 200]);
  const { page } = (await ana("POST", "/api/pages", { branch: "mine", title: "Notes", body: "", folder: "Plans" })).body;
  assert.equal(page.folder, "Plans");

  // Two copies of the code running at once each hold their own handle on the same database.
  const file = join(await mkdtemp(join(tmpdir(), "slice-wiki-race-")), "wiki.db");
  const first = localDatabase(file);
  await first.prepare(OLD_PAGES).run();
  const second = localDatabase(file);
  const both = await Promise.all([
    asMember(server, first, { id: "m-ana", name: "Ana" })("GET", "/api/home"),
    asMember(server, second, { id: "m-ben", name: "Ben" })("GET", "/api/home"),
  ]);
  assert.deepEqual(both.map((answer) => answer.status), [200, 200]);
});
