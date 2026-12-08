// A local stand-in for the app's address at Slice OS. It builds app/ the way Slice OS does and
// serves it with the same browser rules; answers /__slice/me as one of five made-up members;
// runs app/server.ts against a SQLite file (see local-slice.mjs); and serves Slice OS's kit
// (React, the kit's components and its look) from a copy fetched once from the public Slice OS
// repository into .kit/.
//
// Usage: npm run dev [-- --port 4178] [--database <file or :memory:>] [--refresh-kit]
// Then open /__local to choose which member this browser is. Two browsers, or one and a private
// window, can be two members at once.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { APP_DIR, KIT, ROOT, buildApp, readAppFiles } from "./app-files.mjs";
import { loadServer, localDatabase } from "./local-slice.mjs";

/** The made-up members. Mo runs the app, as one of its owners or editors does at Slice OS. */
export const MEMBERS = {
  ana: { id: "m-ana", name: "Ana" },
  ben: { id: "m-ben", name: "Ben" },
  cy: { id: "m-cy", name: "Cy" },
  dee: { id: "m-dee", name: "Dee" },
  mo: { id: "m-mo", name: "Mo", manager: true },
};

// Where Slice OS keeps the files it answers under /__slice/kit/1/ at every app's address.
const SOURCE = "https://raw.githubusercontent.com/sliceconsultingsu/slice-launcher/main/platform/public";
const KIT_FILES = {
  "react.js": ["slice-kit/1/react.js", "text/javascript; charset=utf-8"],
  "kit.js": ["slice-kit/1/kit.js", "text/javascript; charset=utf-8"],
  "kit.css": ["slice-kit/1/kit.css", "text/css; charset=utf-8"],
  "dm-sans-latin-wght-normal.woff2": ["fonts/dm-sans/dm-sans-latin-wght-normal.woff2", "font/woff2"],
  "dm-sans-latin-ext-wght-normal.woff2": ["fonts/dm-sans/dm-sans-latin-ext-wght-normal.woff2", "font/woff2"],
};
const KIT_DIR = join(ROOT, ".kit");

// Copied from Slice OS (platform/src/member-apps/front-door.ts, APP_POLICY).
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const JSON_TYPE = "application/json; charset=utf-8";
const TEXT = "text/plain; charset=utf-8";

/** The member a request's cookie names. Ana when it names nobody. */
function actingAs(request) {
  const named = /(?:^|;\s*)as=([a-z]+)/.exec(request.headers.cookie ?? "")?.[1];
  return Object.hasOwn(MEMBERS, named ?? "") ? MEMBERS[named] : MEMBERS.ana;
}

const chooser = (me) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wiki, local preview</title>
<body style="font: 16px/1.5 system-ui; max-width: 32rem; margin: 3rem auto; padding: 0 1rem">
<h1 style="font-size: 1.25rem">Wiki, local preview</h1>
<p>This browser is <strong>${me.name}</strong>. Be someone else:</p>
<ul>${Object.entries(MEMBERS)
  .map(([key, member]) => `<li><a href="/__local/as/${key}">${member.name}</a>${member.manager ? ", who runs the wiki" : ""}</li>`)
  .join("")}</ul>
<p><a href="/">Open the app</a></p>`;

/**
 * Starts the preview. `port` 0 takes any free port; `database` is a SQLite file, or ":memory:".
 * `refreshKit` fetches Slice OS's kit again, after its look has changed.
 */
export async function startPreview({ port = 4178, database = join(ROOT, ".local", "wiki.sqlite"), refreshKit = false } = {}) {
  if (database !== ":memory:") await mkdir(dirname(database), { recursive: true });
  const db = localDatabase(database);

  // The kit is fetched when a page first asks for it, so nothing here needs the network until
  // a browser opens the app.
  const fetched = new Set();
  async function kitFile(name) {
    const kept = join(KIT_DIR, name);
    if (!refreshKit || fetched.has(name)) {
      const have = await readFile(kept).catch(() => null);
      if (have) return have;
    }
    const response = await fetch(`${SOURCE}/${KIT_FILES[name][0]}`);
    if (!response.ok) throw new Error(`Could not fetch Slice OS's ${name} (${response.status}).`);
    const body = Buffer.from(await response.arrayBuffer());
    await mkdir(KIT_DIR, { recursive: true });
    await writeFile(kept, body);
    fetched.add(name);
    return body;
  }

  // The server code is built again when server.ts changes, so an edit shows on the next request.
  let loaded = { changed: 0, server: null };
  async function serverCode() {
    const { mtimeMs } = await stat(join(APP_DIR, "server.ts"));
    if (mtimeMs !== loaded.changed) loaded = { changed: mtimeMs, server: await loadServer() };
    return loaded.server;
  }

  const listener = createServer(async (request, response) => {
    const send = (status, type, body, more = {}) => {
      response.writeHead(status, {
        "Content-Type": type,
        "Content-Security-Policy": POLICY,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        ...more,
      });
      response.end(body);
    };
    const url = new URL(request.url, "http://localhost");
    const path = url.pathname;
    const me = actingAs(request);
    try {
      if (path === "/__local") return send(200, "text/html; charset=utf-8", chooser(me));
      if (path.startsWith("/__local/as/")) {
        const who = path.slice("/__local/as/".length);
        if (!Object.hasOwn(MEMBERS, who)) return send(404, TEXT, "Not found");
        return send(302, TEXT, "", { Location: "/", "Set-Cookie": `as=${who}; Path=/; SameSite=Lax` });
      }
      if (path === "/__slice/me")
        return send(200, JSON_TYPE, JSON.stringify({ id: me.id, name: me.name, manager: Boolean(me.manager), preview: false, powers: [], app: { id: "wiki", name: "Wiki" }, slice: "https://sliceos.app" }));
      if (path === "/__slice/organization")
        return send(
          200,
          JSON_TYPE,
          JSON.stringify({
            semester: "Fall 2026",
            positionNames: {},
            roleNames: {},
            positions: [],
            projects: [
              {
                id: "p1",
                client: "Example client",
                semester: "Fall 2026",
                team: Object.values(MEMBERS).map((member) => ({ memberId: member.id, name: member.name, role: "consultant" })),
              },
            ],
          }),
        );
      // Slice OS counts what people do in apps; here that goes nowhere.
      if (path === "/__slice/count") return send(204, TEXT, "");
      if (path === "/__slice/seen.js") return send(200, "text/javascript; charset=utf-8", "");
      if (path.startsWith(KIT + "/")) {
        const name = path.slice(KIT.length + 1);
        if (!Object.hasOwn(KIT_FILES, name)) return send(404, TEXT, "Not found");
        return send(200, KIT_FILES[name][1], await kitFile(name));
      }
      if (path.startsWith("/api/")) {
        // What Slice OS does before the app's server code sees a request: it says who is asking.
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const answer = await (
          await serverCode()
        ).fetch(
          new Request(url.href, {
            method: request.method,
            headers: {
              "Content-Type": "application/json",
              "X-Slice-Member-Id": me.id,
              "X-Slice-Member-Name": encodeURIComponent(me.name),
              "X-Slice-Manager": me.manager ? "true" : "false",
              "X-Slice-Powers": "",
            },
            body: ["GET", "HEAD"].includes(request.method) ? undefined : Buffer.concat(chunks),
          }),
          { DB: db },
        );
        return send(answer.status, JSON_TYPE, await answer.text());
      }
      // Built on every request, so an edit shows on reload.
      const built = buildApp(await readAppFiles());
      const file = built.find((item) => item.path === path.slice(1));
      if (file) return send(200, file.type, file.body);
      // Every other address without a file ending is a screen, which the page works out itself.
      if (!/\.[a-z0-9]+$/i.test(path)) {
        const page = built.find((item) => item.path === "index.html");
        return send(200, page.type, page.body);
      }
      send(404, TEXT, "Not found");
    } catch (error) {
      // What Slice OS would refuse at publishing, shown where the app would be.
      send(500, TEXT, `The app does not build:\n\n${error.message}\n`);
    }
  });

  await new Promise((resolve, reject) => listener.once("error", reject).listen(port, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${listener.address().port}`,
    async close() {
      listener.closeAllConnections();
      await new Promise((resolve) => listener.close(resolve));
      db.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      port: { type: "string", default: "4178" },
      // A SQLite file to save to, or ":memory:" to keep nothing after it stops.
      database: { type: "string" },
      "refresh-kit": { type: "boolean", default: false },
    },
  });
  const preview = await startPreview({ port: Number(values.port), database: values.database, refreshKit: values["refresh-kit"] });
  console.log(`The wiki is at ${preview.url}/ as Ana. Choose another member at ${preview.url}/__local`);
}
