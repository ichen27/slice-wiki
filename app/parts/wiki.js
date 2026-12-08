// Names, addresses and words the screens share. No page in here, so it is tested directly
// (tests/wiki.test.mjs). `slugify` and `target` are repeated in server.ts, which can import
// nothing of the app's; tests/server.test.mjs checks the two agree.

/** A title as the name in a page's address: "Case interviews" is "case-interviews". */
export function slugify(title) {
  return String(title ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    // Put back together what was only taken apart to drop an accent, such as Japanese sounds.
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

/**
 * Where a [[link]] points: "Timeline" is a page in the same branch (or, failing that, any
 * branch); "recruiting/Timeline" names the branch; "~ana/Notes" is in Ana's own branch. What
 * follows a # is a heading on the page.
 */
export function target(written) {
  const [page, ...rest] = String(written ?? "").split("#");
  const heading = slugify(rest.join("#"));
  const cut = page.indexOf("/");
  if (cut < 0) return { branch: "", slug: slugify(page), title: page.trim(), heading };
  const branch = page.slice(0, cut).trim();
  const title = page.slice(cut + 1).trim();
  return { branch: (branch.startsWith("~") ? "~" : "") + slugify(branch), slug: slugify(title), title, heading };
}

const query = (values) =>
  Object.entries(values)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");

/** A heading's place on its page. Headings are given "h-" names so none can take a name the app uses. */
export const headingId = (id) => `h-${id}`;
export const pageAddress = (branch, slug, heading = "") => `/page?${query({ b: branch, p: slug })}${heading ? `#${headingId(heading)}` : ""}`;
export const branchAddress = (slug) => `/branch?${query({ b: slug })}`;
/** The screen for writing a page that does not exist yet, with its title filled in. */
export const newAddress = (branch, title = "") => `/new?${query({ b: branch, t: title })}`;
export const searchAddress = (words = "") => (words ? `/search?${query({ q: words })}` : "/search");

/**
 * Where a [[link]] on a page leads. `links` is the server's answer for that page: for each
 * link as written, the page it found, or null when nobody has written it yet. A link to a
 * page that is not written leads to writing it, in the branch the link names or this one.
 */
export function linkFor(written, links, branch) {
  const found = links && Object.hasOwn(links, written) ? links[written] : undefined;
  const to = target(written);
  if (found) return { address: pageAddress(found.branch, found.slug, to.heading), missing: false };
  // Until the server has answered, a link goes where it would if the page is there.
  if (found === undefined) return { address: pageAddress(to.branch || branch, to.slug, to.heading), missing: false };
  return { address: newAddress(to.branch || branch, to.title), missing: true };
}

/** A member's name as shown. Slice OS can give an empty one. */
export const shownName = (name) => (typeof name === "string" && name.trim()) || "A member";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** When something happened, in a few words: "just now", "5 minutes ago", "yesterday", "Dec 3". */
export function ago(iso, now = new Date()) {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const date = `${MONTHS[then.getMonth()]} ${then.getDate()}`;
  return then.getFullYear() === now.getFullYear() ? date : `${date}, ${then.getFullYear()}`;
}

/** "Changed by Ana 5 minutes ago", and that it was through her AI when it was. */
export const changedLine = (page, now = new Date()) =>
  `${page.rev === 1 ? "Written" : "Changed"} by ${shownName(page.by?.name)}${page.ai ? ", through their AI," : ""} ${ago(page.at, now)}`;

/** The words to show for a count: plural(2, "page") is "2 pages". */
export const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How many words a page has, for the line under the editor. */
export const wordCount = (text) => (String(text ?? "").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length;

/**
 * Wraps the chosen text in a mark, or puts the mark's example where the cursor is. Returns the
 * new text and what to select in it, for the buttons above the editor.
 */
export function wrap(text, start, end, before, after = before, example = "") {
  const chosen = text.slice(start, end) || example;
  return {
    text: text.slice(0, start) + before + chosen + after + text.slice(end),
    start: start + before.length,
    end: start + before.length + chosen.length,
  };
}

/** Starts each chosen line with a mark, such as "- " or "> ". */
export function prefixLines(text, start, end, mark) {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const stop = text.indexOf("\n", Math.max(end, from));
  const to = stop < 0 ? text.length : stop;
  const lines = text.slice(from, to).split("\n").map((line) => mark + line);
  const put = lines.join("\n");
  return { text: text.slice(0, from) + put + text.slice(to), start: from + mark.length, end: from + put.length };
}
