// Reads the app's folder, checks it against what Slice OS accepts for an app in "the shape", and
// builds it the way Slice OS does. The checks, the local preview and the bundle sent to Slice OS
// all use this file, so they agree on what the app is.
//
// The rules are Slice OS's, from sliceconsultingsu/slice-launcher (docs/member-apps.md, and
// platform/src/app-shape/ for the build). Slice OS's own check at publishing is the one that
// counts; this one exists to find a problem before then. Update it when Slice OS's rules change.
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { transform } from "sucrase";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const APP_DIR = join(ROOT, "app");

// Slice OS's limits for one slice_app_publish call.
export const MAX_FILES = 50;
export const MAX_FILE_BYTES = 512 * 1024;
export const MAX_BUNDLE_BYTES = 1024 * 1024;
export const MAX_GUIDE = 20_000;
const MAX_ICON_BYTES = 32 * 1024;
const MOST_SECTIONS = 5;
// Slice OS's limits on the tools an app offers a member's AI.
const MOST_TOOLS = 12;
const MOST_TOOL_WORDS = 600;

/** Where React and the kit are answered, at every app's own address. */
export const KIT = "/__slice/kit/1";
/** The one file of server code an app can have, and the one library it may import. */
const SERVER_FILE = "server.ts";
const SERVER_LIBRARY = "@slice/server";
/** What an app's code may import besides its own files, and the kit file each one is. */
const LIBRARIES = {
  react: "react.js",
  "react/jsx-runtime": "react.js",
  "react-dom/client": "react.js",
  "@slice/kit": "kit.js",
};
const ICONS = [
  "home", "people", "person", "list", "chart", "calendar", "search", "settings", "star",
  "folder", "chat", "check", "clock", "document", "grid", "map", "book", "briefcase",
];

export const JAVASCRIPT = "text/javascript; charset=utf-8";
const CODE = ["ts", "tsx", "js", "jsx"];
/** What a file that is not code is served as, by its ending. */
export const KEPT = {
  json: "application/json; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff2: "font/woff2",
};
const BINARY = ["png", "jpg", "jpeg", "gif", "webp", "ico", "woff2"];

const ending = (path) => /\.([A-Za-z0-9]+)$/.exec(path)?.[1].toLowerCase() ?? "";
const isCode = (path) => CODE.includes(ending(path));
export const isText = (path) => !BINARY.includes(ending(path));
const screenName = (path) => /^screens\/([a-z][a-z0-9-]*)\.(?:tsx|jsx)$/.exec(path)?.[1] ?? null;

/** Every file under app/, as { path, body } with forward-slash paths relative to app/. */
export async function readAppFiles() {
  const entries = await readdir(APP_DIR, { recursive: true, withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name === ".DS_Store") continue;
    const full = join(entry.parentPath, entry.name);
    files.push({ path: relative(APP_DIR, full).split(sep).join("/"), body: await readFile(full) });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** A problem with one file, said with the file's name (and the line, when there is one). */
class Problem extends Error {}

/** One file of source built to JavaScript, with the same tool and settings as Slice OS. */
export function compile(path, text) {
  const kind = ending(path);
  try {
    return transform(text, {
      transforms: [
        ...(kind === "ts" || kind === "tsx" ? ["typescript"] : []),
        ...(kind === "tsx" || kind === "jsx" ? ["jsx"] : []),
      ],
      jsxRuntime: "automatic",
      production: true,
      preserveDynamicImport: true,
      filePath: path,
    }).code;
  } catch (error) {
    const at = error?.loc?.line;
    const what = String(error?.message ?? "it could not be read")
      .replace(/^Error transforming [^:]*: /, "")
      .replace(/ \(\d+:\d+\)$/, "");
    throw new Problem(`${path}${at ? `, line ${at}` : ""}: ${what}.`);
  }
}

/** The file a relative import means, from the file it is written in. Null when it leaves the app. */
function resolve(from, specifier) {
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/");
}

/** Refuses a built file that imports anything but the app's own files, React and the kit. */
function checkImports(path, built, paths) {
  let tree;
  try {
    tree = parse(built, { ecmaVersion: "latest", sourceType: "module", locations: true });
  } catch (error) {
    const at = error?.loc?.line;
    throw new Problem(`${path}${at ? `, line ${at}` : ""}: this is not JavaScript the browser can run.`);
  }
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const imports =
      node.type === "ImportDeclaration" ||
      node.type === "ImportExpression" ||
      ((node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") && node.source);
    if (imports) {
      const where = `${path}, line ${node.loc?.start.line ?? 0}`;
      const named = node.source?.type === "Literal" && typeof node.source.value === "string";
      if (!named) throw new Problem(`${where}: import() needs the file's name written out as plain text.`);
      const specifier = node.source.value;
      if (path === SERVER_FILE) {
        if (specifier !== SERVER_LIBRARY)
          throw new Problem(`${where}: server code can import only "${SERVER_LIBRARY}", not "${specifier}". It cannot import the app's own files.`);
      } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
        const target = resolve(path, specifier);
        if (target === null) throw new Problem(`${where}: "${specifier}" is outside the app.`);
        if (target === SERVER_FILE)
          throw new Problem(`${where}: ${SERVER_FILE} runs at Slice OS, so a page cannot import it.`);
        if (!paths.has(target))
          throw new Problem(`${where}: the app has no file "${target}". Write the file's whole name, ending included.`);
        if (!isCode(target)) throw new Problem(`${where}: "${target}" is not code, so it cannot be imported.`);
      } else if (!Object.hasOwn(LIBRARIES, specifier))
        throw new Problem(`${where}: "${specifier}" cannot be imported. An app can use react and @slice/kit, and its own files, and nothing else.`);
    }
    for (const [key, value] of Object.entries(node))
      if (key !== "loc" && value && typeof value === "object") visit(value);
  };
  visit(tree);
  if (path === SERVER_FILE) {
    const byDefault = tree.body.some(
      (node) =>
        node.type === "ExportDefaultDeclaration" ||
        (node.type === "ExportNamedDeclaration" && node.specifiers.some((item) => item.exported?.name === "default")),
    );
    if (!byDefault) throw new Problem(`${SERVER_FILE}: server code must export default what serve() returns.`);
  }
}

/** What app.json says, checked: { about, problems }. `about` is null when it cannot be read. */
function readAbout(files, screens) {
  const file = files.find((item) => item.path === "app.json");
  if (!file) return { about: null, problems: ["app.json is missing: an app in the shape says so with one."] };
  let about;
  try {
    about = JSON.parse(file.body.toString("utf8"));
  } catch {
    return { about: null, problems: ["app.json is not valid JSON."] };
  }
  const problems = [];
  for (const key of Object.keys(about))
    if (!["shape", "name", "description", "sections", "powers", "events", "tools"].includes(key))
      problems.push(`app.json: "${key}" does not belong. It holds shape, name, description, sections, powers, events and tools.`);
  if (about.shape !== 1) problems.push('app.json: "shape" must be 1.');
  if (typeof about.name !== "string" || about.name.trim() === "" || about.name.length > 80)
    problems.push("app.json: name must be 1 to 80 characters.");
  if (typeof about.description !== "string" || about.description.trim() === "" || about.description.length > 200)
    problems.push("app.json: description must be 1 to 200 characters.");
  const sections = about.sections ?? [];
  if (!Array.isArray(sections) || sections.length > MOST_SECTIONS || (about.sections && sections.length === 0))
    problems.push(`app.json: "sections" lists 1 to ${MOST_SECTIONS} sections.`);
  else
    for (const section of sections) {
      if (typeof section.label !== "string" || section.label.trim() === "" || section.label.length > 24)
        problems.push("app.json: a section's label must be 1 to 24 characters.");
      if (!screens.has(section.screen))
        problems.push(`app.json: the section "${section.label}" names a screen the app does not have (${section.screen}).`);
      if (section.icon !== undefined && !ICONS.includes(section.icon))
        problems.push(`app.json: "${section.icon}" is not one of the kit's icons.`);
    }
  const tools = about.tools ?? [];
  if (!Array.isArray(tools) || tools.length > MOST_TOOLS) problems.push(`app.json: "tools" lists at most ${MOST_TOOLS} tools.`);
  else
    for (const tool of tools)
      if (typeof tool?.description !== "string" || tool.description.trim() === "" || tool.description.length > MOST_TOOL_WORDS)
        problems.push(`app.json, "tools": Tool "${tool?.name}": say what it does in up to ${MOST_TOOL_WORDS} characters, for the AI that will call it.`);
  return { about, problems };
}

/** The problems that would make Slice OS, or a browser under its rules, refuse the app. */
export function findProblems(files) {
  const problems = [];
  const paths = new Set(files.map((file) => file.path));
  const screens = new Set(files.map((file) => screenName(file.path)).filter(Boolean));
  problems.push(...readAbout(files, screens).problems);
  if (!paths.has("screens/home.tsx")) problems.push("screens/home.tsx is missing: an app needs a first screen.");
  const guide = files.find((file) => file.path === "guide.md")?.body.toString("utf8") ?? "";
  if (guide.trim() === "" || guide.length > MAX_GUIDE)
    problems.push(`guide.md: must have text, up to ${MAX_GUIDE} characters.`);
  if (files.length > MAX_FILES) problems.push(`${files.length} files; the limit is ${MAX_FILES}.`);
  const total = files.reduce((sum, file) => sum + file.body.length, 0);
  if (total > MAX_BUNDLE_BYTES) problems.push(`${total} bytes in all; the limit is ${MAX_BUNDLE_BYTES}.`);

  for (const file of files) {
    const { path } = file;
    const kind = ending(path);
    const named = path === "app.json" || path === "guide.md";
    if (path.toLowerCase() === "index.html" || path.toLowerCase() === "app.entry.js") {
      problems.push(`${path}: Slice OS writes this file for every app. Leave it out.`);
      continue;
    }
    if (/^api(\/|$)/i.test(path)) {
      problems.push(`${path}: addresses under api/ are kept for the app's server code.`);
      continue;
    }
    if (/^(server\.(ts|js)|worker\.js)$/i.test(path) && path !== SERVER_FILE) {
      problems.push(`${path}: an app keeps its server code in one file named ${SERVER_FILE}.`);
      continue;
    }
    if (!named && !isCode(path) && !(kind in KEPT)) {
      problems.push(`${path}: not a file an app in the shape can have.`);
      continue;
    }
    if (kind === "css" && path !== "app.css")
      problems.push(`${path}: an app has one stylesheet of its own, named app.css.`);
    if (path.startsWith("screens/") && isCode(path) && screenName(path) === null)
      problems.push(`${path}: not a screen. A screen is one .tsx file directly in screens/.`);
    if (file.body.length > MAX_FILE_BYTES)
      problems.push(`${path}: ${file.body.length} bytes; the limit is ${MAX_FILE_BYTES}.`);
    if (path === "icon.svg") {
      const icon = file.body.toString("utf8");
      if (file.body.length > MAX_ICON_BYTES) problems.push("icon.svg: larger than 32 KB.");
      if (/<\s*(text|style|script|image|a|foreignObject|use)\b/i.test(icon))
        problems.push("icon.svg: an icon is made of shapes only.");
    }
    if (isCode(path) || kind === "css" || kind === "svg") {
      const text = file.body.toString("utf8");
      // An app's pages may load and call only their own address. A plain link to another site is
      // allowed, so only things a page would load or call are looked for.
      const outside =
        /(?:\b(?:src|action)\s*=\s*["']?|<link\b[^>]*\bhref\s*=\s*["']?|url\(\s*["']?|@import\s+["']|\bfetch\(\s*["'`]|\bfrom\s+["']|\bimport\(\s*["'`])\s*(?:https?:)?\/\//i;
      if (outside.test(text)) problems.push(`${path}: loads or calls another site.`);
    }
    if (isCode(path))
      try {
        checkImports(path, compile(path, file.body.toString("utf8")), paths);
      } catch (error) {
        if (!(error instanceof Problem)) throw error;
        problems.push(error.message);
      }
  }
  return problems;
}

const escape = (value) =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * The app as Slice OS serves it: each file of code built to JavaScript at its own path, the other
 * files as they are, and the two files Slice OS writes itself (the page and the entry). For the
 * local preview; what is sent to Slice OS is the source, which it builds again.
 */
export function buildApp(files) {
  const problems = findProblems(files);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const paths = new Set(files.map((file) => file.path));
  const about = JSON.parse(files.find((file) => file.path === "app.json").body.toString("utf8"));
  const screens = files
    .flatMap((file) => (screenName(file.path) ? [{ name: screenName(file.path), path: file.path }] : []))
    .sort((a, b) => Number(b.name === "home") - Number(a.name === "home") || a.name.localeCompare(b.name));
  const built = [];
  for (const file of files) {
    // Server code runs at Slice OS and is never served to a browser.
    if (file.path === "app.json" || file.path === "guide.md" || file.path === SERVER_FILE) continue;
    if (isCode(file.path))
      built.push({ path: file.path, type: JAVASCRIPT, body: Buffer.from(compile(file.path, file.body.toString("utf8"))) });
    else built.push({ path: file.path, type: KEPT[ending(file.path)], body: file.body });
  }
  const imports = Object.fromEntries(Object.entries(LIBRARIES).map(([name, file]) => [name, `${KIT}/${file}`]));
  built.push({
    path: "index.html",
    type: "text/html; charset=utf-8",
    body: Buffer.from(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(about.name)}</title>
    <script type="importmap">${JSON.stringify({ imports })}</script>
    <link rel="stylesheet" href="${KIT}/kit.css" />${paths.has("app.css") ? '\n    <link rel="stylesheet" href="/app.css" />' : ""}
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/app.entry.js"></script>
  </body>
</html>
`),
  });
  const icon = ["icon.svg", "icon.png"].find((path) => paths.has(path));
  const said = JSON.stringify({
    name: about.name,
    ...(icon ? { icon: `/${icon}` } : {}),
    sections: about.sections ?? [{ screen: "home", label: "Home", icon: "home" }],
  }).replace(/</g, "\\u003c");
  const lines = screens.map((screen, at) => `import * as screen${at} from ${JSON.stringify(`/${screen.path}`)};`);
  const map = screens.map((screen, at) => `  ${JSON.stringify(screen.name)}: screen${at},`);
  built.push({
    path: "app.entry.js",
    type: JAVASCRIPT,
    body: Buffer.from(`import { start } from "@slice/kit";\n${lines.join("\n")}\n\nstart({\n${map.join("\n")}\n}, ${said});\n`),
  });
  return built;
}
