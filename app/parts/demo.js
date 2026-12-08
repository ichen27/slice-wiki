// The demo: a made-up firm's wiki, answered in this browser. While the demo is on, parts/api.js
// sends every question here instead of to the server. The answers are the server's own, made by
// scripts/demo-wiki.mjs into parts/demo-wiki.js, with every time in them moved up to now. Nothing
// is ever written: every change is refused with NOT_SAVED. Tested in tests/demo.test.mjs.
import { ANSWERS, MADE, REFUSALS } from "./demo-wiki.js";

export const NOT_SAVED = "This is the demo, so nothing is saved. Leave the demo to write in the wiki.";

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
/** A copy of an answer with every time in it moved forward by `by` milliseconds. */
export function moved(value, by) {
  if (typeof value === "string") return TIME.test(value) ? new Date(Date.parse(value) + by).toISOString() : value;
  if (Array.isArray(value)) return value.map((each) => moved(each, by));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, moved(each, by)]));
  return value;
}

const refuse = (status, message) => Object.assign(new Error(message), { status });

/** Every page of the demo once, with its words, as reading it answers. */
function pages() {
  const seen = new Map();
  for (const [address, answer] of Object.entries(ANSWERS))
    if (address.startsWith("GET /api/read/") && !seen.has(answer.page.id)) seen.set(answer.page.id, { ...answer.page, tags: answer.tags });
  return [...seen.values()];
}

/**
 * What the server's search would find in the demo: every word in the title or the words, every
 * `tag:` on the page or a tag inside it, and `branch:` or `branch` narrowing to one branch. Titles
 * that match come first, then the newest. The same rules as search() in server.ts.
 */
export function demoSearch(query, branch) {
  const words = (typeof query === "string" ? query : "").trim().split(/\s+/).filter(Boolean);
  const tags = words.filter((word) => /^tag:#?./i.test(word)).map((word) => word.replace(/^tag:#?/i, "").toLowerCase()).slice(0, 3);
  const named = words.find((word) => /^branch:./i.test(word))?.slice(7);
  const terms = words.filter((word) => !/^(tag|branch):/i.test(word)).slice(0, 5).map((term) => term.toLowerCase());
  if (terms.length === 0 && tags.length === 0) return [];
  const where = typeof branch === "string" && branch ? branch : named;
  const within = where === "mine" ? ANSWERS["GET /api/index"].mine : where;
  const first = terms[0] ?? "";
  return pages()
    .filter((page) => !page.archived && (page.state === "posted" || page.madeBy.id === ANSWERS["GET /api/index"].me.id))
    .filter((page) => !within || page.branch === within)
    .filter((page) => terms.every((term) => page.title.toLowerCase().includes(term) || page.body.toLowerCase().includes(term)))
    .filter((page) => tags.every((tag) => page.tags.some((one) => one === tag || one.startsWith(`${tag}/`))))
    .map((page) => ({ page, inTitle: page.title.toLowerCase().includes(first) }))
    .sort((a, b) => Number(b.inTitle) - Number(a.inTitle) || (a.page.at < b.page.at ? 1 : a.page.at > b.page.at ? -1 : 0))
    .slice(0, 30)
    .map(({ page }) => {
      const { body, tags: _tags, ...brief } = page;
      // As SQLite's substr(body, max(1, instr(lower(body), lower(first)) - 80), 260).
      const start = Math.max(1, body.toLowerCase().indexOf(first) + 1 - 80) - 1;
      return { ...brief, near: body.slice(start, start + 260).replace(/\s+/g, " ").trim() };
    });
}

/** What the server would answer, as parts/api.js's ask() gives it: an answer, or an Error with a status. */
export async function demoAsk(method, path, now = Date.now()) {
  if (method !== "GET") throw refuse(403, NOT_SAVED);
  const by = now - Date.parse(MADE);
  const url = new URL(path, "http://wiki.invalid");
  if (url.pathname === "/api/search") return moved({ results: demoSearch(url.searchParams.get("q"), url.searchParams.get("branch")) }, by);
  const answer = ANSWERS[`GET ${path}`];
  if (answer) return moved(answer, by);
  throw refuse(404, path.startsWith("/api/branches/") ? REFUSALS.branch : REFUSALS.page);
}
