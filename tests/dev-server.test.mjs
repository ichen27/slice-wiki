// The local preview: the built app, and the app's server code answering as one of five members.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startPreview } from "../scripts/dev-server.mjs";

test("the preview serves the app and saves for the member it is acting as", async () => {
  const preview = await startPreview({ port: 0, database: ":memory:" });
  try {
    const ask = (path, who, init = {}) =>
      fetch(preview.url + path, {
        redirect: "manual",
        ...init,
        headers: { ...(who ? { cookie: `as=${who}` } : {}), "content-type": "application/json" },
      });
    assert.match(await (await ask("/", "ana")).text(), /<div id="app">/);
    assert.deepEqual(await (await ask("/__slice/me", "ben")).json(), {
      id: "m-ben",
      name: "Ben",
      manager: false,
      preview: false,
      powers: [],
      app: { id: "wiki", name: "Wiki" },
      slice: "https://sliceos.app",
    });
    assert.equal((await (await ask("/__slice/me", "mo")).json()).manager, true);
    // The server code is told who is asking, and whether they run the app.
    assert.equal((await (await ask("/api/home", "ana")).json()).mine, "~ana");
    assert.deepEqual((await (await ask("/api/home", "mo")).json()).me, { id: "m-mo", name: "Mo", manager: true });
    const made = await ask("/api/pages", "ana", { method: "POST", body: JSON.stringify({ branch: "mine", title: "Hello", body: "Words." }) });
    assert.equal(made.status, 200);
    assert.equal((await (await ask("/api/read/~ana/hello", "ben")).json()).page.body, "Words.");
    // Every screen is the same page, which works out which screen to show.
    assert.equal((await ask("/page?b=~ana&p=hello", "ana")).status, 200);
    assert.equal((await ask("/search", "ana")).status, 200);

    // Choosing who to act as sets the cookie and goes home. Nobody else can be chosen.
    const chosen = await ask("/__local/as/dee");
    assert.deepEqual([chosen.status, chosen.headers.get("location")], [302, "/"]);
    assert.match(chosen.headers.get("set-cookie"), /^as=dee;/);
    assert.equal((await ask("/__local/as/mallory")).status, 404);
    assert.equal((await (await ask("/__slice/me", "mallory")).json()).name, "Ana");

    assert.equal((await ask("/__slice/count", "ana", { method: "POST", body: "{}" })).status, 204);
    assert.equal((await ask("/nothing.png", "ana")).status, 404);
  } finally {
    await preview.close();
  }
});
