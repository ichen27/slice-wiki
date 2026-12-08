// The demo: its made-up wiki is what the server makes of it, its search finds what the server's
// would, it never writes, and the "Try this" steps on the demo page are true of it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, test } from "node:test";
import { ask, inDemo, setDemo } from "../app/parts/api.js";
import { NOT_SAVED, demoAsk, demoSearch, moved } from "../app/parts/demo.js";
import { ANSWERS, MADE } from "../app/parts/demo-wiki.js";
import { demoFile, makeDemo } from "../scripts/demo-wiki.mjs";

const index = ANSWERS["GET /api/index"];
const page = (title) => index.pages.find((one) => one.title === title);
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  setDemo(false);
});

test("app/parts/demo-wiki.js is what scripts/demo-wiki.mjs makes from the server code now", async () => {
  assert.equal(await readFile(new URL("../app/parts/demo-wiki.js", import.meta.url), "utf8"), await demoFile());
});

test("the demo's search finds what the server's search finds, in the same order", async () => {
  const { ask: server } = await makeDemo();
  for (const query of ["interview", "tag:clients", "case branch:recruiting", "rubric totals", "THE", "tag:recruiting", "store visits", "nothing-like-this"]) {
    const want = (await server("GET", `/api/search?q=${encodeURIComponent(query)}`)).body.results;
    assert.deepEqual(demoSearch(query), want, query);
  }
  const want = (await server("GET", "/api/search?q=the&branch=mine")).body.results;
  assert.deepEqual(demoSearch("the", "mine"), want);
});

test("the demo writes nothing, and says so", async () => {
  for (const [method, path] of [["POST", "/api/pages"], ["PUT", `/api/pages/${page("Coffee chats").id}`], ["POST", "/api/marks"], ["PATCH", "/api/branches/recruiting"]])
    await assert.rejects(demoAsk(method, path), (error) => error.status === 403 && error.message === NOT_SAVED);
  await assert.rejects(demoAsk("GET", "/api/read/recruiting/handoff-checklist"), (error) => error.status === 404 && /does not exist/.test(error.message));
  await assert.rejects(demoAsk("GET", "/api/branches/nowhere"), (error) => error.status === 404 && error.message === "This branch does not exist.");
});

test("while the demo is on, ask() answers from it and never reaches the server", async () => {
  globalThis.fetch = () => assert.fail("The demo asked the server.");
  setDemo(true);
  assert.equal(inDemo(), true);
  assert.equal((await ask("GET", "/api/index")).pages.length, index.pages.length);
  await assert.rejects(ask("POST", "/api/pages", { title: "x" }), (error) => error.message === NOT_SAVED);
});

test("every time in an answer moves up to now, keeping the gaps between them", async () => {
  const now = Date.parse("2027-03-01T12:00:00.000Z");
  const fresh = await demoAsk("GET", "/api/index", now);
  const by = now - Date.parse(MADE);
  fresh.pages.forEach((one, at) => assert.equal(Date.parse(one.at), Date.parse(index.pages[at].at) + by));
  assert.ok(Date.parse(fresh.pages[0].at) <= now && now - Date.parse(fresh.pages[0].at) < 3 * 60 * 60 * 1000);
  assert.deepEqual(moved({ title: "2026 plans", at: "2026-11-01T00:00:00.000Z" }, 1000), { title: "2026 plans", at: "2026-11-01T00:00:01.000Z" });
  // The file's own answers are not changed.
  assert.equal(ANSWERS["GET /api/index"], index);
});

test("the Try this steps are true of the demo", () => {
  assert.equal(index.me.name, "Priya Nair");
  assert.deepEqual(index.branches.filter((one) => one.kind === "shared").map((one) => one.name).sort(), ["Client playbooks", "Recruiting"]);
  assert.equal(index.branches.filter((one) => one.kind === "personal").length, 3);
  assert.deepEqual(index.marks.map((id) => index.pages.find((one) => one.id === id).title), ["Recruiting timeline", "Project kickoff"]);
  assert.ok(page("Notes from the store visits").draft);
  assert.ok(page("Decision night").locked);
  const home = ANSWERS["GET /api/home"];
  assert.ok(home.recent.length > 5 && home.posts.length >= 2);
  const timeline = ANSWERS["GET /api/read/recruiting/recruiting-timeline"];
  assert.ok(timeline.linksHere.length > 0 && Object.keys(timeline.links).length >= 4);
  const mentions = ANSWERS[`GET /api/pages/${page("Scoring rubric").id}/mentions`].mentions;
  assert.deepEqual(mentions.map((one) => one.title), ["Decision night"]);
  const cases = ANSWERS["GET /api/read/recruiting/case-interviews"].page.body;
  assert.match(cases, /!\[\[Scoring rubric\]\]/);
  assert.match(cases, /\[\^1\]:/);
  assert.match(cases, /- \[ \]/);
  const versions = ANSWERS[`GET /api/pages/${page("Case interviews").id}/history`].versions;
  assert.equal(versions.length, 3);
  assert.equal(new Set(versions.map((one) => one.by.name)).size, 3);
  assert.ok(index.links.some(([, , slug]) => slug === "handoff-checklist") && !page("Handoff checklist"));
  assert.ok(demoSearch("tag:clients").length >= 3);
});

test("the demo has its own address, and the wiki still lists one section", async () => {
  const app = JSON.parse(await readFile(new URL("../app/app.json", import.meta.url), "utf8"));
  assert.equal(app.sections.length, 1);
  assert.match(await readFile(new URL("../app/screens/demo.tsx", import.meta.url), "utf8"), /export default Workspace/);
});
