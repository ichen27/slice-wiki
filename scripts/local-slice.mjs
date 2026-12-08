// Runs the app's server code on this computer, for the tests and the local preview.
//
// At Slice OS, app/server.ts is built into one module with Slice OS's server kit in front of it
// and runs as a Worker with a database of the app's own (Cloudflare D1). That cannot be run here.
// This file does the nearest thing: it builds server.ts the same way, against a copy of the kit
// (vendor/slice-server, see THIRD-PARTY-NOTICES.md), and hands it a SQLite database behind the
// same four calls. What only Slice OS can show is checked on a preview there.
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { APP_DIR, ROOT, compile } from "./app-files.mjs";

/** The most values Cloudflare D1 lets one statement bind. */
const MOST_VALUES = 100;

/** The app's server code, built: { fetch(request, { DB }) }. */
export async function loadServer() {
  const dir = await mkdtemp(join(tmpdir(), "slice-wiki-server-"));
  const kit = await readFile(join(ROOT, "vendor", "slice-server", "index.ts"), "utf8");
  await writeFile(join(dir, "slice-server.mjs"), compile("index.ts", kit));
  const source = compile("server.ts", await readFile(join(APP_DIR, "server.ts"), "utf8"));
  await writeFile(join(dir, "server.mjs"), source.replace(/(from\s*)["']@slice\/server["']/g, '$1"./slice-server.mjs"'));
  return (await import(pathToFileURL(join(dir, "server.mjs")).href)).default;
}

/** A SQLite database behind the calls server code is given. Like D1's, each returns a promise. */
export function localDatabase(file = ":memory:") {
  const db = new DatabaseSync(file);
  const plain = (row) => (row ? { ...row } : null);
  const statement = (sql, values = []) => ({
    bind(...given) {
      if (given.length > MOST_VALUES) throw new Error(`D1 allows ${MOST_VALUES} values in one statement.`);
      return statement(sql, given);
    },
    async first() {
      return plain(db.prepare(sql).get(...values));
    },
    async all() {
      return this.now();
    },
    /** The same as all(), at once, so a batch runs without letting another request in between. */
    now() {
      return { results: db.prepare(sql).all(...values).map(plain) };
    },
    async run() {
      db.prepare(sql).run(...values);
      return { success: true };
    },
  });
  return {
    prepare: (sql) => statement(sql),
    /** Every statement or none, as D1 does, and no other request's statements in between. */
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const one of statements) results.push(one.now());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}

/** Asks the server code as one member, with the headers Slice OS adds to every request. */
export function asMember(server, db, member) {
  return async (method, path, body) => {
    const response = await server.fetch(
      new Request(`https://wiki.test${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Slice-Member-Id": member.id,
          "X-Slice-Member-Name": encodeURIComponent(member.name),
          "X-Slice-Manager": member.manager ? "true" : "false",
          "X-Slice-Powers": (member.powers ?? []).join(","),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { DB: db },
    );
    return { status: response.status, body: await response.json() };
  };
}
