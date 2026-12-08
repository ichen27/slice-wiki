// How a screen asks the server, and how unsaved words are kept in the browser.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ask, forgetUnsaved, keepUnsaved, readAddress, unsaved } from "../app/parts/api.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete globalThis.localStorage;
});
const answers = (status, body) => {
  globalThis.fetch = async (path, init) => {
    answers.last = { path, ...init };
    return new Response(body === undefined ? "not json" : JSON.stringify(body), { status });
  };
};

test("an answer is handed back, and what was sent is JSON", async () => {
  answers(200, { ok: true });
  assert.deepEqual(await ask("PUT", "/api/pages/1", { body: "x" }), { ok: true });
  assert.deepEqual([answers.last.path, answers.last.method, answers.last.body], ["/api/pages/1", "PUT", '{"body":"x"}']);
  await ask("GET", "/api/home");
  assert.equal(answers.last.body, undefined);
});

test("a refusal is an error in the server's own words, with its status", async () => {
  answers(409, { error: "Ben changed this page after you opened it." });
  await assert.rejects(ask("PUT", "/x", {}), (error) => error.status === 409 && error.message === "Ben changed this page after you opened it.");
  answers(500);
  await assert.rejects(ask("GET", "/x"), (error) => error.status === 500 && /could not do that just now/.test(error.message));
  globalThis.fetch = async () => {
    throw new TypeError("offline");
  };
  await assert.rejects(ask("GET", "/x"), (error) => error.status === 0 && /Could not reach the wiki/.test(error.message));
});

test("a page is read at an address that carries its branch and name", () => {
  assert.equal(readAddress("~ana", "q-a"), "/api/read/~ana/q-a");
  assert.equal(readAddress("a/b", "日本"), "/api/read/a%2Fb/%E6%97%A5%E6%9C%AC");
});

test("unsaved words are kept in this browser until saved, and dropped when old", () => {
  const held = new Map();
  globalThis.localStorage = { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => held.set(key, value), removeItem: (key) => held.delete(key) };
  assert.equal(unsaved("p1"), null);
  keepUnsaved("p1", { title: "T", body: "Words", rev: 2 });
  const kept = unsaved("p1");
  assert.deepEqual([kept.title, kept.body, kept.rev], ["T", "Words", 2]);
  assert.equal(unsaved("p1", Date.now() + 31 * 24 * 60 * 60 * 1000), null);
  assert.equal(held.size, 0, "an old copy is removed");
  keepUnsaved("p1", { title: "T", body: "Words" });
  forgetUnsaved("p1");
  assert.equal(unsaved("p1"), null);
  held.set("wiki:unsaved:p2", "{not json");
  assert.equal(unsaved("p2"), null);
});

test("with storage switched off, writing goes on without the copy", () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("denied");
    },
  });
  keepUnsaved("p1", { body: "x" });
  assert.equal(unsaved("p1"), null);
  forgetUnsaved("p1");
});
