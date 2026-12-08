import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_FILE_BYTES, buildApp, findProblems, readAppFiles } from "../scripts/app-files.mjs";

const file = (path, text) => ({ path, body: Buffer.from(text) });
const about = (extra = {}) =>
  file("app.json", JSON.stringify({ shape: 1, name: "Test", description: "A test app.", ...extra }));
const HOME = 'import { Page } from "@slice/kit";\nexport default function Home() {\n  return <Page title="Hi" />;\n}\n';
const good = () => [about(), file("guide.md", "# Test\n"), file("screens/home.tsx", HOME)];

test("the app in this repository is something Slice OS would accept", async () => {
  assert.deepEqual(findProblems(await readAppFiles()), []);
});

test("a small app in the shape has no problems", () => {
  assert.deepEqual(findProblems(good()), []);
});

test("an app without app.json is not in the shape", () => {
  assert.match(findProblems(good().slice(1)).join("\n"), /app\.json is missing/);
});

test("an app without a first screen is refused", () => {
  assert.match(findProblems(good().slice(0, 2)).join("\n"), /screens\/home\.tsx is missing/);
});

test("index.html is Slice OS's to write, so sending one is a problem", () => {
  const problems = findProblems([...good(), file("index.html", "<p>hi</p>")]);
  assert.match(problems.join("\n"), /index\.html: Slice OS writes this file/);
});

test("importing a library other than React and the kit is a problem, with the file and the line", () => {
  const files = [...good(), file("parts/chart.ts", 'const a = 1;\nimport { scale } from "d3";\nexport { a, scale };\n')];
  assert.match(findProblems(files).join("\n"), /parts\/chart\.ts, line 2: "d3" cannot be imported/);
});

test("importing one of the app's own files needs its whole name", () => {
  const files = [
    ...good(),
    file("parts/a.js", "export const a = 1;\n"),
    file("parts/b.js", 'import { a } from "./a";\nexport const b = a;\n'),
  ];
  assert.match(findProblems(files).join("\n"), /parts\/b\.js, line 1: the app has no file "parts\/a"/);
});

test("an import of one of the app's own files by its whole name is fine", () => {
  const files = [
    ...good(),
    file("parts/a.js", "export const a = 1;\n"),
    file("parts/b.js", 'import { a } from "./a.js";\nexport const b = a;\n'),
  ];
  assert.deepEqual(findProblems(files), []);
});

test("code that does not parse is a problem, not a crash", () => {
  const problems = findProblems([...good(), file("parts/broken.ts", "export const = ;\n")]);
  assert.match(problems.join("\n"), /parts\/broken\.ts/);
});

test("a file over Slice OS's size limit is a problem", () => {
  const problems = findProblems([...good(), file("parts/big.js", "//" + "x".repeat(MAX_FILE_BYTES))]);
  assert.match(problems.join("\n"), /parts\/big\.js: \d+ bytes; the limit is/);
});

test("an app has one stylesheet, named app.css", () => {
  assert.match(findProblems([...good(), file("styles/extra.css", "p{}")]).join("\n"), /styles\/extra\.css/);
  assert.deepEqual(findProblems([...good(), file("app.css", "p{}")]), []);
});

test("a file type the shape does not have is a problem", () => {
  assert.match(findProblems([...good(), file("LICENSE.txt", "x")]).join("\n"), /LICENSE\.txt/);
});

test("code that loads or calls another site is a problem", () => {
  const files = [...good(), file("parts/far.js", 'export const get = () => fetch("https://example.com/a");\n')];
  assert.match(findProblems(files).join("\n"), /parts\/far\.js: loads or calls another site/);
});

test("a section of the bar has to name a screen the app has", () => {
  const files = [about({ sections: [{ screen: "tasks", label: "Tasks" }] }), ...good().slice(1)];
  assert.match(findProblems(files).join("\n"), /app\.json: the section "Tasks" names a screen the app does not have/);
});

test("app.json holds only what the shape allows", () => {
  const files = [about({ id: "test" }), ...good().slice(1)];
  assert.match(findProblems(files).join("\n"), /app\.json: "id" does not belong/);
});

test("building an app gives the page, the entry and each file of code as JavaScript", () => {
  const built = buildApp([...good(), file("app.css", "p{}")]);
  const text = (path) => built.find((item) => item.path === path)?.body.toString("utf8");
  assert.match(text("index.html"), /<script type="importmap">.*"@slice\/kit":"\/__slice\/kit\/1\/kit\.js"/);
  assert.match(text("index.html"), /href="\/app\.css"/);
  assert.match(text("app.entry.js"), /import \* as screen0 from "\/screens\/home\.tsx";/);
  assert.match(text("app.entry.js"), /start\(\{\n {2}"home": screen0,\n\}, \{"name":"Test"/);
  const home = text("screens/home.tsx");
  assert.ok(!home.includes("<Page"), "the markup is built into plain JavaScript");
  assert.match(home, /from "react\/jsx-runtime"/);
});

// ---- server code ----

const app = (extra = []) => [...good(), ...extra];
const server = (text) => file("server.ts", text);
const GOOD_SERVER = 'import { serve } from "@slice/server";\nexport default serve({});\n';

test("server.ts is allowed and is never served", () => {
  const files = app([server(GOOD_SERVER)]);
  assert.deepEqual(findProblems(files), []);
  assert.equal(buildApp(files).some((item) => item.path === "server.ts"), false);
});

test("server.ts may import only @slice/server", () => {
  const files = app([file("parts/week.js", "export const a = 1;\n"), server('import { a } from "./parts/week.js";\nexport const b = a;\n' + GOOD_SERVER)]);
  assert.match(findProblems(files).join("\n"), /server\.ts, line 1: server code can import only "@slice\/server"/);
});

test("server.ts must export something by default", () => {
  const problems = findProblems(app([server('import { serve } from "@slice/server";\nserve({});\n')]));
  assert.match(problems.join("\n"), /server\.ts.*export default/);
});

test("a screen cannot import @slice/server or server.ts", () => {
  const screen = file("screens/home.tsx", 'import "@slice/server";\nexport default () => null;\n');
  assert.notDeepEqual(findProblems([about(), file("guide.md", "# Test\n"), screen]), []);
  const reaching = file("screens/home.tsx", 'import "../server.ts";\nexport default () => null;\n');
  assert.match(findProblems([about(), file("guide.md", "# Test\n"), reaching, server(GOOD_SERVER)]).join("\n"), /screens\/home\.tsx, line 1: .*server\.ts/);
});

test("no other server file, and nothing under api/", () => {
  for (const path of ["worker.js", "server.js", "api/data.json"])
    assert.notDeepEqual(findProblems(app([file(path, "{}")])), [], path);
});

test("app.json may list what the app counts and its tools", () => {
  const files = [about({ events: [{ name: "joined", label: "Joined" }], tools: [] }), ...good().slice(1)];
  assert.deepEqual(findProblems(files), []);
});

test("a tool says what it does in up to 600 characters, and an app has at most 12 tools", () => {
  const tool = (name, description) => ({ name, description, readOnly: true });
  const check = (tools) => findProblems([about({ tools }), ...good().slice(1)]).join("\n");
  assert.equal(check([tool("fine", "a".repeat(600))]), "");
  // Slice OS refused a publish over this: "say what it does in up to 600 characters".
  assert.match(check([tool("long", "a".repeat(601))]), /Tool "long": say what it does in up to 600 characters/);
  assert.match(check([tool("empty", " ")]), /Tool "empty"/);
  assert.match(check(Array.from({ length: 13 }, (_, at) => tool(`t${at}`, "Does a thing."))), /at most 12 tools/);
});
