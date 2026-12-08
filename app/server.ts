// Slice Wiki's server code: the branches, the pages, every version of each page, and who may
// read and change what.
//
// Slice OS runs this file with a database of the app's own, and tells it who is asking on every
// request. It can import "@slice/server" and nothing else, not even the app's own files, so
// `slugify` and the reading of [[links]] repeat parts/wiki.js; tests/server.test.mjs checks
// that the two agree.
//
// The rules (the design, under "Who can do what"):
//   - A posted page is read by everyone who can open the app. A draft is read and changed by
//     the person who started it, and by nobody else, the app's owners and editors included.
//   - A shared branch: anyone adds pages and changes posted pages, unless a page is locked.
//   - A personal branch: only its owner adds or changes anything. Everyone has one.
//   - Locking a page, archiving a posted page in a shared branch, and renaming or archiving a
//     shared branch are for the app's owners and editors ("managers").
//   - A save names the version it started from. If the page has changed since, it is refused.
//   - A member's AI, through the tools at the end, may do what that member may do and no more.
//     What it writes is marked as written through an AI.
// Every address below asks what the person may do before it reads or writes, and every refusal
// has a test.
import { refuse, serve } from "@slice/server";

const MOST_TITLE = 200;
const MOST_BODY = 50_000;
const MOST_NAME = 60;
const MOST_ABOUT = 300;
const MOST_NOTE = 200;
const MOST_BRANCHES = 300;
const MOST_PAGES = 2000;
const MOST_LISTED = 500;
const MOST_LINKS = 90;
const MOST_VERSIONS = 200;
const MOST_TAGS = 30;
const MOST_ALIASES = 10;
const MOST_FOLDER = 120;
const MOST_MARKS = 200;
/** How much of the wiki one browser is sent at once, for its file list, switcher and graph. */
// The index answers within Slice OS's 50 ms: 1,500 pages took about 25 ms here, database included.
const MOST_INDEX = 2000;
const MOST_INDEX_ROWS = 10_000;
/** A tool's answer is at most 64 KB at Slice OS, so a long page is read in parts this big. */
const PART_CHARACTERS = 30_000;
const PART_BYTES = 45_000;

const NO_PAGE = "This page does not exist, or it is a draft that is not yours.";
const NO_BRANCH = "This branch does not exist.";
const NOT_YOURS = "Only its owner can write in a personal branch.";
const DRAFT_NOT_YOURS = "Only the person who started a draft can change it.";
const LOCKED = "This page is locked. Only the people who run the wiki can change it.";
const ARCHIVED = "This page is archived. Restore it before changing it.";
const BRANCH_ARCHIVED = "This branch is archived.";
const MANAGERS_ONLY = "Only the people who run the wiki can do that.";
const NEEDS_TITLE = `A page needs a title of up to ${MOST_TITLE} characters, with at least one letter or number.`;
const TOO_LONG = `A page holds up to ${MOST_BODY.toLocaleString("en-US")} characters. Split this one into two pages.`;
const NEEDS_VERSION = 'Say which version you started from, as "rev".';
const NAME_TAKEN = "A page with that name is already in this branch. Choose another title.";
const BAD_FOLDER = `A folder is up to four names with "/" between them, ${MOST_FOLDER} characters in all.`;

type Me = { id: string; name: string; manager: boolean };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const now = () => new Date().toISOString();
const shown = (name: unknown) => (typeof name === "string" && name.trim()) || "A member";

/** A title as the name in a page's address: "Case interviews" is "case-interviews". */
function slugify(title: string): string {
  return title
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

/** Where a [[link]] points: a page's name, and its branch when the link names one. */
function target(written: string): { branch: string; slug: string } {
  const page = written.split("#")[0];
  const cut = page.indexOf("/");
  if (cut < 0) return { branch: "", slug: slugify(page) };
  const branch = page.slice(0, cut).trim();
  return { branch: (branch.startsWith("~") ? "~" : "") + slugify(branch), slug: slugify(page.slice(cut + 1)) };
}

/** Every [[link]] in a page, once each. Links inside code are counted too, which harms nothing. */
function linksIn(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(/\[\[([^[\]\n|]{1,300})(?:\|[^[\]\n]*)?\]\]/g)) {
    if (match[1].trim()) found.add(match[1].trim());
    if (found.size === MOST_LINKS) break;
  }
  return [...found];
}

/**
 * The properties at the top of a page: "name: value" lines between two "---" lines. A value is
 * one thing, "[a, b]", or "- a" lines under the name. Repeats parts/wiki.js.
 */
function properties(body: string): { values: Record<string, string[]>; rest: string } {
  const values: Record<string, string[]> = {};
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(body);
  if (!match) return { values, rest: body };
  const clean = (text: string) => text.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  let name = "";
  for (const line of match[1].split("\n")) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    const pair = /^([A-Za-z][A-Za-z0-9 _-]{0,40}):(.*)$/.exec(line);
    if (item && name) values[name].push(clean(item[1]));
    else if (pair) {
      name = pair[1].trim().toLowerCase();
      const said = pair[2].trim();
      const list = /^\[(.*)\]$/.exec(said);
      values[name] = (list ? list[1].split(",") : said ? [said] : []).map(clean).filter(Boolean);
    } else name = "";
  }
  return { values, rest: body.slice(match[0].length) };
}

/** A page's tags: "#tag" in its words, and its "tags" property. Lower case, once each. */
function tagsIn(body: string): string[] {
  const { values, rest } = properties(body);
  const found = new Set<string>();
  const add = (written: string) => {
    const tag = written.replace(/^#/, "").toLowerCase().replace(/^\/+|\/+$/g, "");
    if (tag && tag.length <= 60 && /^[\p{L}\p{N}_\/-]+$/u.test(tag) && /[^\d\/]/.test(tag) && found.size < MOST_TAGS) found.add(tag);
  };
  for (const said of [...(values.tags ?? []), ...(values.tag ?? [])]) for (const one of said.split(/[\s,]+/)) add(one);
  const prose = rest.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, " ").replace(/`[^`\n]*`/g, " ");
  for (const match of prose.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_\/-]+)/gu)) add(match[1]);
  return [...found];
}

/** Other names a page answers to in [[links]]: its "aliases" property. */
function aliasesIn(body: string): string[] {
  const { values } = properties(body);
  return [...(values.aliases ?? []), ...(values.alias ?? [])].filter((one) => one.length <= MOST_TITLE).slice(0, MOST_ALIASES);
}

/** A folder inside a branch, as "Guides/Onboarding", or "" for none. */
function folderFrom(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string") throw refuse(400, BAD_FOLDER);
  const parts = value
    .split("/")
    .map((part) => part.replace(/[\x00-\x1f]/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const folder = parts.join("/");
  if (parts.length > 4 || folder.length > MOST_FOLDER || parts.some((part) => part.length > MOST_NAME)) throw refuse(400, BAD_FOLDER);
  return folder;
}

// The tables are made the first time each database is seen. Slice OS hands the same one to every
// request, so this runs once each time the code starts. Requests that arrive while it runs wait for
// the same run; if it fails, the next request tries again.
const made = new WeakMap<object, Promise<void>>();
function ready(db: any): Promise<void> {
  let run = made.get(db);
  if (!run) {
    run = makeTables(db);
    made.set(db, run);
    run.catch(() => made.delete(db));
  }
  return run;
}

async function hasFolder(db: any) {
  try {
    await db.prepare("SELECT folder FROM pages LIMIT 1").first();
    return true;
  } catch {
    return false;
  }
}

async function makeTables(db: any) {
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS branches (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, about TEXT NOT NULL, kind TEXT NOT NULL, owner_id TEXT, made_by TEXT NOT NULL, made_by_name TEXT NOT NULL, made_at TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0)",
    ),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS branches_owner ON branches (owner_id) WHERE owner_id IS NOT NULL"),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS pages (id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, slug TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, rev INTEGER NOT NULL, locked INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, made_by TEXT NOT NULL, made_by_name TEXT NOT NULL, made_at TEXT NOT NULL, changed_by TEXT NOT NULL, changed_by_name TEXT NOT NULL, changed_at TEXT NOT NULL, changed_ai INTEGER NOT NULL DEFAULT 0, posted_at TEXT, save TEXT NOT NULL, UNIQUE (branch_id, slug))",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS pages_changed ON pages (changed_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS pages_slug ON pages (slug)"),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS revisions (page_id TEXT NOT NULL, rev INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, by_id TEXT NOT NULL, by_name TEXT NOT NULL, ai INTEGER NOT NULL, at TEXT NOT NULL, note TEXT NOT NULL, PRIMARY KEY (page_id, rev))",
    ),
    db.prepare("CREATE TABLE IF NOT EXISTS links (from_page TEXT NOT NULL, to_branch TEXT NOT NULL, to_slug TEXT NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS links_from ON links (from_page)"),
    db.prepare("CREATE INDEX IF NOT EXISTS links_to ON links (to_slug)"),
    db.prepare("CREATE TABLE IF NOT EXISTS tags (page_id TEXT NOT NULL, tag TEXT NOT NULL, PRIMARY KEY (page_id, tag))"),
    db.prepare("CREATE INDEX IF NOT EXISTS tags_tag ON tags (tag)"),
    // Other names a page answers to: its aliases, and the names it had before it was renamed.
    db.prepare("CREATE TABLE IF NOT EXISTS names (branch_id TEXT NOT NULL, slug TEXT NOT NULL, page_id TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (branch_id, slug, page_id))"),
    db.prepare("CREATE INDEX IF NOT EXISTS names_page ON names (page_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS names_slug ON names (slug)"),
    db.prepare("CREATE TABLE IF NOT EXISTS marks (member_id TEXT NOT NULL, page_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (member_id, page_id))"),
  ]);
  // Folders came after the first pages were written, so the column is added to the table as it is.
  // Another copy of this code may add it at the same moment; then the column is there all the same.
  if (await hasFolder(db)) return;
  try {
    await db.prepare("ALTER TABLE pages ADD COLUMN folder TEXT NOT NULL DEFAULT ''").run();
  } catch (error) {
    if (!(await hasFolder(db))) throw error;
  }
}

// A page with its branch, as every question about a page reads it.
const PAGE =
  "p.id, p.slug, p.title, p.folder, p.state, p.rev, p.locked, p.archived, p.made_by, p.made_by_name, p.made_at, p.changed_by, p.changed_by_name, p.changed_at, p.changed_ai, p.posted_at, p.save, b.id AS branch_id, b.slug AS branch, b.name AS branch_name, b.kind AS branch_kind, b.owner_id AS branch_owner, b.archived AS branch_archived";
const FROM = "FROM pages p JOIN branches b ON b.id = p.branch_id";
/** What a list shows someone: posted pages, and their own drafts. Bind the person's ID. */
const LISTED = "p.archived = 0 AND b.archived = 0 AND (p.state = 'posted' OR p.made_by = ?)";

/** A draft is its author's alone. Anything else archived is for whoever may archive it. */
const mayArchive = (me: Me, row: any) =>
  row.state === "draft" ? row.made_by === me.id : me.manager || (row.branch_kind === "personal" && row.branch_owner === me.id);
const maySee = (me: Me, row: any) =>
  (row.state === "posted" || row.made_by === me.id) && (!row.archived || mayArchive(me, row)) && (!row.branch_archived || me.manager);
/** Why this person may not change this page, or null when they may. */
function whyNot(me: Me, row: any): string | null {
  if (row.branch_archived) return BRANCH_ARCHIVED;
  if (row.archived) return ARCHIVED;
  if (row.branch_kind === "personal") return row.branch_owner === me.id ? null : NOT_YOURS;
  if (row.state === "draft") return row.made_by === me.id ? null : DRAFT_NOT_YOURS;
  return row.locked && !me.manager ? LOCKED : null;
}

const brief = (row: any) => ({
  id: row.id,
  branch: row.branch,
  branchName: row.branch_name,
  slug: row.slug,
  title: row.title,
  folder: row.folder ?? "",
  state: row.state,
  rev: row.rev,
  locked: Boolean(row.locked),
  archived: Boolean(row.archived),
  by: { id: row.changed_by, name: shown(row.changed_by_name) },
  at: row.changed_at,
  ai: Boolean(row.changed_ai),
  madeBy: { id: row.made_by, name: shown(row.made_by_name) },
  madeAt: row.made_at,
  postedAt: row.posted_at ?? null,
});

const branchBrief = (row: any) => ({
  slug: row.slug,
  name: row.name,
  about: row.about,
  kind: row.kind,
  owner: row.owner_id ? { id: row.owner_id, name: shown(row.made_by_name) } : null,
  archived: Boolean(row.archived),
  pages: row.pages ?? 0,
  at: row.at ?? null,
});

/** The person's own branch, made the first time it is asked for. */
async function mine(db: any, me: Me) {
  if (!me.id) throw refuse(403, "Slice OS did not say who is asking.");
  const have = await db.prepare("SELECT * FROM branches WHERE owner_id = ?").bind(me.id).first();
  if (have) return have;
  const base = `~${slugify(me.name) || "member"}`;
  const taken = await db.prepare("SELECT slug FROM branches WHERE slug = ? OR slug LIKE ?").bind(base, `${base}-%`).all();
  const used = new Set(taken.results.map((row: any) => row.slug));
  let slug = base;
  for (let count = 2; used.has(slug); count++) slug = `${base}-${count}`;
  await db
    .prepare(
      "INSERT INTO branches (id, slug, name, about, kind, owner_id, made_by, made_by_name, made_at) VALUES (?, ?, ?, '', 'personal', ?, ?, ?, ?) ON CONFLICT DO NOTHING",
    )
    .bind(crypto.randomUUID(), slug, shown(me.name), me.id, me.id, shown(me.name), now())
    .run();
  return db.prepare("SELECT * FROM branches WHERE owner_id = ?").bind(me.id).first();
}

/** A branch by its name in addresses. "mine" is the asker's own. An archived one is for managers. */
async function branchAt(db: any, me: Me, slug: unknown) {
  if (slug === "mine") return mine(db, me);
  const row = typeof slug === "string" ? await db.prepare("SELECT * FROM branches WHERE slug = ?").bind(slug).first() : null;
  if (!row || (row.archived && !me.manager)) throw refuse(404, NO_BRANCH);
  return row;
}

async function pageAt(db: any, me: Me, branch: unknown, slug: unknown) {
  const within = branch === "mine" ? (await mine(db, me)).slug : branch;
  const row =
    typeof within === "string" && typeof slug === "string"
      ? await db.prepare(`SELECT ${PAGE}, p.body ${FROM} WHERE b.slug = ? AND p.slug = ?`).bind(within, slug).first()
      : null;
  if (row && maySee(me, row)) return row;
  // An alias, or the name the page had before it was renamed.
  const other =
    (!row || row.archived) && typeof within === "string" && typeof slug === "string"
      ? await db
          // Only among pages this person can read, so that someone else's draft with the same
          // alias never stands in the way. A name the page had before comes ahead of an alias.
          .prepare(
            `SELECT ${PAGE}, p.body FROM names n JOIN branches nb ON nb.id = n.branch_id JOIN pages p ON p.id = n.page_id JOIN branches b ON b.id = p.branch_id
            WHERE nb.slug = ? AND n.slug = ? AND ${LISTED} ORDER BY (n.kind = 'was') DESC, p.changed_at DESC LIMIT 1`,
          )
          .bind(within, slug, me.id)
          .first()
      : null;
  // A page that does not exist and a draft that is someone else's look the same from here on.
  if (!other || !maySee(me, other)) throw refuse(404, NO_PAGE);
  return other;
}

async function pageById(db: any, me: Me, id: string) {
  const row = await db.prepare(`SELECT ${PAGE}, p.body ${FROM} WHERE p.id = ?`).bind(id).first();
  if (!row || !maySee(me, row)) throw refuse(404, NO_PAGE);
  return row;
}

function titleFrom(value: unknown): string {
  const title = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!title || title.length > MOST_TITLE || !slugify(title)) throw refuse(400, NEEDS_TITLE);
  return title;
}
function bodyFrom(value: unknown): string {
  if (typeof value !== "string") throw refuse(400, "Send the page's words as text.");
  const body = value.replace(/\r\n?/g, "\n");
  if (body.length > MOST_BODY) throw refuse(400, TOO_LONG);
  return body;
}
const noteFrom = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MOST_NOTE) : "");

/** Keeps what a page's words say about it: the pages it links to, its tags and its aliases. */
async function setDerived(db: any, row: { id: string; branch_id: string; slug: string }, body: string) {
  const targets = linksIn(body)
    .map(target)
    .filter((one) => one.slug);
  const statements = [db.prepare("DELETE FROM links WHERE from_page = ?").bind(row.id)];
  // Thirty at a time: a statement binds at most 100 values at Slice OS.
  for (let at = 0; at < targets.length; at += 30) {
    const some = targets.slice(at, at + 30);
    statements.push(
      db
        .prepare(`INSERT INTO links (from_page, to_branch, to_slug) VALUES ${some.map(() => "(?, ?, ?)").join(", ")}`)
        .bind(...some.flatMap((one) => [row.id, one.branch, one.slug])),
    );
  }
  const tags = tagsIn(body);
  statements.push(db.prepare("DELETE FROM tags WHERE page_id = ?").bind(row.id));
  if (tags.length > 0)
    statements.push(db.prepare(`INSERT OR IGNORE INTO tags (page_id, tag) VALUES ${tags.map(() => "(?, ?)").join(", ")}`).bind(...tags.flatMap((tag) => [row.id, tag])));
  const aliases = [...new Set(aliasesIn(body).map(slugify))].filter((one) => one && one !== row.slug);
  statements.push(db.prepare("DELETE FROM names WHERE page_id = ? AND kind = 'alias'").bind(row.id));
  if (aliases.length > 0)
    statements.push(
      db
        .prepare(`INSERT OR IGNORE INTO names (branch_id, slug, page_id, kind) VALUES ${aliases.map(() => "(?, ?, ?, 'alias')").join(", ")}`)
        .bind(...aliases.flatMap((one) => [row.branch_id, one, row.id])),
    );
  await db.batch(statements);
}

async function createPage(db: any, me: Me, input: Record<string, unknown>, ai: boolean) {
  const branch = await branchAt(db, me, input.branch);
  if (branch.archived) throw refuse(403, BRANCH_ARCHIVED);
  if (branch.kind === "personal" && branch.owner_id !== me.id) throw refuse(403, NOT_YOURS);
  const title = titleFrom(input.title);
  const body = bodyFrom(input.body ?? "");
  const folder = folderFrom(input.folder);
  const slug = slugify(title);
  const id = crypto.randomUUID();
  const at = now();
  const state = input.draft === true ? "draft" : "posted";
  await db.batch([
    // Added only while the branch has room and the name is free, in the one statement.
    db
      .prepare(
        `INSERT INTO pages (id, branch_id, slug, title, body, folder, state, rev, made_by, made_by_name, made_at, changed_by, changed_by_name, changed_at, changed_ai, posted_at, save)
        SELECT ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE (SELECT COUNT(*) FROM pages WHERE branch_id = ?) < ${MOST_PAGES}
        ON CONFLICT (branch_id, slug) DO NOTHING`,
      )
      .bind(id, branch.id, slug, title, body, folder, state, me.id, shown(me.name), at, me.id, shown(me.name), at, ai ? 1 : 0, state === "posted" ? at : null, id, branch.id),
    db
      .prepare(
        "INSERT INTO revisions (page_id, rev, title, body, by_id, by_name, ai, at, note) SELECT id, 1, title, body, changed_by, changed_by_name, changed_ai, changed_at, ? FROM pages WHERE id = ?",
      )
      .bind(noteFrom(input.note), id),
  ]);
  const row = await db.prepare(`SELECT ${PAGE}, p.body ${FROM} WHERE b.id = ? AND p.slug = ?`).bind(branch.id, slug).first();
  if (!row) throw refuse(409, `A branch holds up to ${MOST_PAGES.toLocaleString("en-US")} pages, and this one is full.`);
  // Someone else's draft can hold the name, so the refusal does not say whose page it is.
  if (row.id !== id) throw refuse(409, NAME_TAKEN);
  await setDerived(db, row, body);
  return row;
}

async function changePage(db: any, me: Me, row: any, input: Record<string, unknown>, ai: boolean) {
  const why = whyNot(me, row);
  if (why) throw refuse(403, why);
  const title = input.title === undefined ? row.title : titleFrom(input.title);
  const body = bodyFrom(input.body);
  if (!Number.isInteger(input.rev)) throw refuse(400, NEEDS_VERSION);
  const changedSince = (current: any) =>
    refuse(409, `${shown(current.changed_by_name)} changed this page after you opened it. It is now version ${current.rev}.`);
  if (input.rev !== row.rev) throw changedSince(row);
  const state = row.state === "draft" && input.post === true ? "posted" : row.state;
  if (title === row.title && body === row.body && state === row.state) return row;
  // A page is linked to by its name, so a new title is a new name. The old one still leads here.
  const slug = title === row.title ? row.slug : slugify(title);
  const save = crypto.randomUUID();
  const at = now();
  const statements = [
    db
      .prepare(
        "UPDATE pages SET title = ?, slug = ?, body = ?, state = ?, rev = rev + 1, changed_by = ?, changed_by_name = ?, changed_at = ?, changed_ai = ?, posted_at = CASE WHEN ? = 'posted' AND posted_at IS NULL THEN ? ELSE posted_at END, save = ? WHERE id = ? AND rev = ?",
      )
      .bind(title, slug, body, state, me.id, shown(me.name), at, ai ? 1 : 0, state, at, save, row.id, row.rev),
    // The version is kept only if this save was the one that changed the page.
    db
      .prepare(
        "INSERT INTO revisions (page_id, rev, title, body, by_id, by_name, ai, at, note) SELECT id, rev, title, body, changed_by, changed_by_name, changed_ai, changed_at, ? FROM pages WHERE id = ? AND save = ?",
      )
      .bind(noteFrom(input.note), row.id, save),
  ];
  if (slug !== row.slug)
    statements.push(
      db.prepare("INSERT OR IGNORE INTO names (branch_id, slug, page_id, kind) SELECT ?, ?, id, 'was' FROM pages WHERE id = ? AND save = ?").bind(row.branch_id, row.slug, row.id, save),
    );
  try {
    await db.batch(statements);
  } catch (error) {
    if (/UNIQUE/i.test(String((error as Error)?.message))) throw refuse(409, NAME_TAKEN);
    throw error;
  }
  const after = await pageById(db, me, row.id);
  if (after.save !== save) throw changedSince(after);
  await setDerived(db, after, body);
  return after;
}

async function branchList(db: any, me: Me) {
  const { results } = await db
    .prepare(
      `SELECT b.*,
        (SELECT COUNT(*) FROM pages p WHERE p.branch_id = b.id AND p.archived = 0 AND p.state = 'posted') AS pages,
        (SELECT MAX(p.changed_at) FROM pages p WHERE p.branch_id = b.id AND p.archived = 0 AND p.state = 'posted') AS at
      FROM branches b WHERE b.archived = 0 OR ? ORDER BY b.kind DESC, b.name COLLATE NOCASE LIMIT ${MOST_BRANCHES * 4}`,
    )
    .bind(me.manager ? 1 : 0)
    .all();
  // A personal branch with nothing posted is shown to its owner only: most people never post.
  return results.filter((row: any) => row.kind === "shared" || row.pages > 0 || row.owner_id === me.id).map(branchBrief);
}

async function createBranch(db: any, me: Me, input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
  const slug = slugify(name);
  if (!slug || name.length > MOST_NAME)
    throw refuse(400, `A branch needs a name of up to ${MOST_NAME} characters, with at least one letter or number.`);
  if (slug === "mine") throw refuse(400, '"Mine" already means your own branch. Choose another name.');
  const about = typeof input.about === "string" ? input.about.replace(/\s+/g, " ").trim() : "";
  if (about.length > MOST_ABOUT) throw refuse(400, `Say what a branch is for in up to ${MOST_ABOUT} characters.`);
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO branches (id, slug, name, about, kind, owner_id, made_by, made_by_name, made_at)
      SELECT ?, ?, ?, ?, 'shared', NULL, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM branches WHERE kind = 'shared') < ${MOST_BRANCHES}
      ON CONFLICT (slug) DO NOTHING`,
    )
    .bind(id, slug, name, about, me.id, shown(me.name), now())
    .run();
  const row = await db.prepare("SELECT * FROM branches WHERE slug = ?").bind(slug).first();
  if (!row) throw refuse(409, `The wiki holds up to ${MOST_BRANCHES} shared branches.`);
  if (row.id !== id) throw refuse(409, "A branch with that name already exists. Choose another name.");
  return row;
}

async function pagesIn(db: any, me: Me, branch: any) {
  const order = branch.kind === "personal" ? "COALESCE(p.posted_at, p.made_at) DESC" : "p.title COLLATE NOCASE";
  const { results } = await db
    .prepare(`SELECT ${PAGE} ${FROM} WHERE b.id = ? AND p.archived = 0 AND (p.state = 'posted' OR p.made_by = ?) ORDER BY ${order} LIMIT ${MOST_LISTED}`)
    .bind(branch.id, me.id)
    .all();
  return results.map(brief);
}

/** Words every result must hold, with "tag:name" and "branch:name" to narrow them. */
async function search(db: any, me: Me, query: unknown, branch: unknown) {
  const words = (typeof query === "string" ? query : "").trim().split(/\s+/).filter(Boolean);
  const tags = words
    .filter((word) => /^tag:#?./i.test(word))
    .map((word) => word.replace(/^tag:#?/i, "").toLowerCase())
    .slice(0, 3);
  const named = words.find((word) => /^branch:./i.test(word))?.slice(7);
  const terms = words.filter((word) => !/^(tag|branch):/i.test(word)).slice(0, 5);
  if (terms.length === 0 && tags.length === 0) return [];
  const like = (term: string) => `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  const where = typeof branch === "string" && branch ? branch : named;
  const within = where ? (where === "mine" ? (await mine(db, me)).slug : where) : null;
  const first = terms[0] ?? "";
  const asked = [
    ...terms.map(() => "(p.title LIKE ? ESCAPE '\\' OR p.body LIKE ? ESCAPE '\\')"),
    // A tag, and the tags nested under it: "tag:clients" finds #clients/retail too.
    ...tags.map(() => "EXISTS (SELECT 1 FROM tags t WHERE t.page_id = p.id AND (t.tag = ? OR t.tag LIKE ? ESCAPE '\\'))"),
  ];
  const { results } = await db
    .prepare(
      `SELECT ${PAGE},
        substr(p.body, max(1, instr(lower(p.body), lower(?)) - 80), 260) AS near,
        (p.title LIKE ? ESCAPE '\\') AS in_title
      ${FROM} WHERE ${LISTED} ${within ? "AND b.slug = ?" : ""}
        AND ${asked.join(" AND ")}
      ORDER BY in_title DESC, p.changed_at DESC LIMIT 30`,
    )
    .bind(
      first,
      like(first),
      me.id,
      ...(within ? [within] : []),
      ...terms.flatMap((term) => [like(term), like(term)]),
      ...tags.flatMap((tag) => [tag, `${tag.replace(/[\\%_]/g, "\\$&")}/%`]),
    )
    .all();
  return results.map((row: any) => ({ ...brief(row), near: String(row.near ?? "").replace(/\s+/g, " ").trim() }));
}

async function recent(db: any, me: Me, limit: number, branch: string | null = null) {
  const { results } = await db
    .prepare(`SELECT ${PAGE} ${FROM} WHERE p.archived = 0 AND b.archived = 0 AND p.state = 'posted' ${branch ? "AND b.slug = ?" : ""} ORDER BY p.changed_at DESC LIMIT ?`)
    .bind(...(branch ? [branch] : []), limit)
    .all();
  return results.map(brief);
}

async function linksHere(db: any, row: any) {
  // A page is linked to by its name, by an alias, and by the names it had before.
  const other = (await db.prepare("SELECT slug FROM names WHERE page_id = ? LIMIT 20").bind(row.id).all()).results.map((one: any) => one.slug);
  const slugs = [row.slug, ...other];
  // A link that names no branch points here when it is written in this branch, or in a branch
  // that has no page of this name of its own.
  const { results } = await db
    .prepare(
      `SELECT DISTINCT ${PAGE} FROM links l JOIN pages p ON p.id = l.from_page JOIN branches b ON b.id = p.branch_id
      WHERE l.to_slug IN (${slugs.map(() => "?").join(", ")}) AND p.id != ? AND p.archived = 0 AND b.archived = 0 AND p.state = 'posted'
        AND (l.to_branch = ? OR (l.to_branch = '' AND (p.branch_id = ? OR NOT EXISTS (
          SELECT 1 FROM pages q WHERE q.branch_id = p.branch_id AND q.slug = l.to_slug AND q.archived = 0 AND q.state = 'posted'))))
      ORDER BY p.changed_at DESC LIMIT 50`,
    )
    .bind(...slugs, row.id, row.branch, row.branch_id)
    .all();
  return results.map(brief);
}

/** For each [[link]] in the page, the page it leads to, or null when nobody has written it. */
async function linksOut(db: any, me: Me, row: any) {
  const written = linksIn(row.body);
  const wanted = written.map(target);
  const slugs = [...new Set(wanted.map((one) => one.slug).filter(Boolean))];
  const found: any[] =
    slugs.length === 0
      ? []
      : (
          await db
            .prepare(`SELECT p.slug, p.title, b.slug AS branch ${FROM} WHERE ${LISTED} AND p.slug IN (${slugs.map(() => "?").join(", ")}) ORDER BY p.changed_at DESC`)
            .bind(me.id, ...slugs)
            .all()
        ).results;
  // What no page is named may be an alias, or the name a page had before.
  const missing = slugs.filter((slug) => !found.some((one) => one.slug === slug));
  const otherwise: any[] =
    missing.length === 0
      ? []
      : (
          await db
            .prepare(
              `SELECT n.slug AS said, p.slug, p.title, b.slug AS branch FROM names n JOIN pages p ON p.id = n.page_id JOIN branches b ON b.id = p.branch_id
              WHERE ${LISTED} AND n.slug IN (${missing.map(() => "?").join(", ")}) ORDER BY p.changed_at DESC`,
            )
            .bind(me.id, ...missing)
            .all()
        ).results;
  const known = [...found.map((one) => ({ ...one, said: one.slug })), ...otherwise];
  const links: Record<string, { branch: string; slug: string; title: string } | null> = {};
  written.forEach((text, index) => {
    const { branch, slug } = wanted[index];
    const named = known.filter((one) => one.said === slug);
    // The branch the link names; or this page's own branch; or, failing that, any other.
    const page = branch ? named.find((one) => one.branch === branch) : (named.find((one) => one.branch === row.branch) ?? named[0]);
    links[text] = page ? { branch: page.branch, slug: page.slug, title: page.title } : null;
  });
  return links;
}

/** Where a name is first written plainly in a page's words: not in code, a link, an address or the properties. */
function mentionAt(body: string, name: string): { at: number; text: string } | null {
  const kept: [number, number][] = [];
  for (const match of body.matchAll(/^---\n[\s\S]*?\n---|```[\s\S]*?```|`[^`\n]*`|!?\[\[[^\]\n]*\]\]|\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/\S+/g))
    kept.push([match.index as number, (match.index as number) + match[0].length]);
  const lower = body.toLowerCase();
  const want = name.toLowerCase();
  const edge = (char: string | undefined) => !char || !/[\p{L}\p{N}]/u.test(char);
  for (let at = lower.indexOf(want); at >= 0; at = lower.indexOf(want, at + 1)) {
    const end = at + want.length;
    if (edge(body[at - 1]) && edge(body[end]) && !kept.some(([from, to]) => at < to && end > from)) return { at, text: body.slice(at, end) };
  }
  return null;
}

/** The names a page can be mentioned by: its title and its aliases, three letters or more. */
const namesOf = (row: any) => [row.title, ...aliasesIn(row.body)].filter((name: string) => name.trim().length >= 3).slice(0, 4);

/** A part of a page's words that fits in one tool answer, and where the next part starts. */
function part(body: string, from: unknown) {
  const start = Number.isInteger(from) && (from as number) > 0 ? Math.min(from as number, body.length) : 0;
  let text = body.slice(start, start + PART_CHARACTERS);
  const bytes = (value: string) => new TextEncoder().encode(JSON.stringify(value)).length;
  while (bytes(text) > PART_BYTES) text = text.slice(0, Math.floor(text.length * 0.8));
  const next = start + text.length;
  return { text, next: next < body.length ? next : null };
}

const address = (row: any) => `/page?b=${encodeURIComponent(row.branch)}&p=${encodeURIComponent(row.slug)}`;
/** A page as a member's AI is told of it. */
const told = (row: any) => ({
  branch: row.branch,
  page: row.slug,
  title: row.title,
  folder: row.folder ?? "",
  state: row.state,
  rev: row.rev,
  changedBy: row.by?.name ?? shown(row.changed_by_name),
  changedAt: row.at ?? row.changed_at,
  changedThroughAi: row.ai ?? Boolean(row.changed_ai),
  address: address(row),
});

export default serve({
  api: {
    "GET /api/home": async ({ me, db }) => {
      await ready(db);
      const own = await mine(db, me);
      const [posts, drafts] = await db.batch([
        db.prepare(
          `SELECT ${PAGE} ${FROM} WHERE p.archived = 0 AND b.archived = 0 AND p.state = 'posted' AND b.kind = 'personal' ORDER BY p.posted_at DESC LIMIT 12`,
        ),
        db.prepare(`SELECT ${PAGE} ${FROM} WHERE p.archived = 0 AND b.archived = 0 AND p.state = 'draft' AND p.made_by = ? ORDER BY p.changed_at DESC LIMIT 50`).bind(me.id),
      ]);
      return {
        me: { id: me.id, name: shown(me.name), manager: me.manager },
        mine: own.slug,
        branches: await branchList(db, me),
        recent: await recent(db, me, 20),
        posts: posts.results.map(brief),
        drafts: drafts.results.map(brief),
      };
    },

    "POST /api/branches": async ({ me, db, body }) => {
      await ready(db);
      return { branch: branchBrief(await createBranch(db, me, isObject(body) ? body : {})) };
    },

    "GET /api/branches/:slug": async ({ me, db, params }) => {
      await ready(db);
      const branch = await branchAt(db, me, params.slug);
      const owner = branch.kind === "personal" && branch.owner_id === me.id;
      const archived =
        me.manager || owner
          ? (await db.prepare(`SELECT ${PAGE} ${FROM} WHERE b.id = ? AND p.archived = 1 AND p.state = 'posted' ORDER BY p.changed_at DESC LIMIT 100`).bind(branch.id).all()).results.map(brief)
          : [];
      return {
        branch: branchBrief(branch),
        pages: await pagesIn(db, me, branch),
        archived,
        can: { add: !branch.archived && (branch.kind === "shared" || owner), manage: branch.kind === "shared" ? me.manager : owner || me.manager },
      };
    },

    "PATCH /api/branches/:slug": async ({ me, db, params, body }) => {
      await ready(db);
      const branch = await branchAt(db, me, params.slug);
      const sent = isObject(body) ? body : {};
      const owner = branch.kind === "personal" && branch.owner_id === me.id;
      if (!me.manager && !owner) throw refuse(403, branch.kind === "personal" ? NOT_YOURS : MANAGERS_ONLY);
      let { name, about, archived } = branch;
      if (sent.about !== undefined) {
        about = typeof sent.about === "string" ? sent.about.replace(/\s+/g, " ").trim() : "";
        if (about.length > MOST_ABOUT) throw refuse(400, `Say what a branch is for in up to ${MOST_ABOUT} characters.`);
      }
      if (sent.name !== undefined || sent.archived !== undefined) {
        // A personal branch carries its owner's name and cannot be put away.
        if (branch.kind === "personal") throw refuse(400, "A personal branch keeps its owner's name and cannot be archived.");
        if (sent.name !== undefined) {
          name = typeof sent.name === "string" ? sent.name.replace(/\s+/g, " ").trim() : "";
          if (!name || name.length > MOST_NAME) throw refuse(400, `A branch needs a name of up to ${MOST_NAME} characters.`);
        }
        if (sent.archived !== undefined) archived = sent.archived === true ? 1 : 0;
      }
      // The name in addresses stays, so links to the branch's pages keep working.
      await db.prepare("UPDATE branches SET name = ?, about = ?, archived = ? WHERE id = ?").bind(name, about, archived, branch.id).run();
      return { branch: branchBrief({ ...branch, name, about, archived }) };
    },

    "GET /api/read/:branch/:slug": async ({ me, db, params }) => {
      await ready(db);
      const row = await pageAt(db, me, params.branch, params.slug);
      const why = whyNot(me, row);
      return {
        page: { ...brief(row), body: row.body },
        can: {
          change: !why,
          why,
          archive: mayArchive(me, row),
          lock: me.manager && row.branch_kind === "shared" && row.state === "posted",
        },
        linksHere: row.state === "posted" ? await linksHere(db, row) : [],
        links: await linksOut(db, me, row),
        tags: tagsIn(row.body),
        siblings: await pagesIn(db, me, { id: row.branch_id, kind: row.branch_kind }),
      };
    },

    "POST /api/pages": async ({ me, db, body }) => {
      await ready(db);
      return { page: brief(await createPage(db, me, isObject(body) ? body : {}, false)) };
    },

    "PUT /api/pages/:id": async ({ me, db, params, body }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      return { page: brief(await changePage(db, me, row, isObject(body) ? body : {}, false)) };
    },

    "POST /api/pages/:id/state": async ({ me, db, params, body }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      const sent = isObject(body) ? body : {};
      let { locked, archived } = row;
      if (sent.locked !== undefined) {
        if (!me.manager) throw refuse(403, MANAGERS_ONLY);
        if (row.branch_kind !== "shared" || row.state !== "posted") throw refuse(400, "Only a posted page in a shared branch can be locked.");
        locked = sent.locked === true ? 1 : 0;
      }
      if (sent.archived !== undefined) {
        if (!mayArchive(me, row)) throw refuse(403, row.branch_kind === "personal" ? NOT_YOURS : MANAGERS_ONLY);
        archived = sent.archived === true ? 1 : 0;
      }
      await db.prepare("UPDATE pages SET locked = ?, archived = ? WHERE id = ?").bind(locked, archived, row.id).run();
      return { page: brief({ ...row, locked, archived }) };
    },

    "GET /api/pages/:id/history": async ({ me, db, params }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      const { results } = await db
        .prepare(`SELECT rev, title, by_id, by_name, ai, at, note, length(body) AS size FROM revisions WHERE page_id = ? ORDER BY rev DESC LIMIT ${MOST_VERSIONS}`)
        .bind(row.id)
        .all();
      return {
        page: brief(row),
        versions: results.map((one: any) => ({
          rev: one.rev,
          title: one.title,
          by: { id: one.by_id, name: shown(one.by_name) },
          ai: Boolean(one.ai),
          at: one.at,
          note: one.note,
          size: one.size,
        })),
      };
    },

    "GET /api/pages/:id/history/:rev": async ({ me, db, params }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      const one = /^\d{1,9}$/.test(params.rev)
        ? await db.prepare("SELECT rev, title, body, by_id, by_name, ai, at, note FROM revisions WHERE page_id = ? AND rev = ?").bind(row.id, Number(params.rev)).first()
        : null;
      if (!one) throw refuse(404, "This page has no such version.");
      return { rev: one.rev, title: one.title, body: one.body, by: { id: one.by_id, name: shown(one.by_name) }, ai: Boolean(one.ai), at: one.at, note: one.note };
    },

    // Everything one browser needs to list, find and draw the wiki: every page the person can
    // see, by name, with what links to what. The pages' words are not here.
    "GET /api/index": async ({ me, db }) => {
      await ready(db);
      const own = await mine(db, me);
      const seen = `JOIN pages p ON p.id = x.page_id JOIN branches b ON b.id = p.branch_id WHERE ${LISTED}`;
      const [pages, links, tags, names, marks] = await db.batch([
        db.prepare(`SELECT ${PAGE} ${FROM} WHERE ${LISTED} ORDER BY p.changed_at DESC LIMIT ${MOST_INDEX + 1}`).bind(me.id),
        db.prepare(`SELECT x.from_page AS page_id, x.to_branch, x.to_slug FROM links x JOIN pages p ON p.id = x.from_page JOIN branches b ON b.id = p.branch_id WHERE ${LISTED} LIMIT ${MOST_INDEX_ROWS}`).bind(me.id),
        db.prepare(`SELECT x.page_id, x.tag FROM tags x ${seen} LIMIT ${MOST_INDEX_ROWS}`).bind(me.id),
        db.prepare(`SELECT x.page_id, x.slug FROM names x ${seen} LIMIT ${MOST_INDEX_ROWS}`).bind(me.id),
        db.prepare("SELECT page_id FROM marks WHERE member_id = ? ORDER BY at").bind(me.id),
      ]);
      const group = (rows: any[], key: string) => {
        const by: Record<string, string[]> = {};
        for (const row of rows) (by[row.page_id] ??= []).push(row[key]);
        return by;
      };
      const tagged = group(tags.results, "tag");
      const called = group(names.results, "slug");
      return {
        me: { id: me.id, name: shown(me.name), manager: me.manager },
        mine: own.slug,
        branches: await branchList(db, me),
        pages: pages.results.slice(0, MOST_INDEX).map((row: any) => ({
          id: row.id,
          branch: row.branch,
          slug: row.slug,
          title: row.title,
          folder: row.folder ?? "",
          draft: row.state === "draft",
          locked: Boolean(row.locked),
          at: row.changed_at,
          by: shown(row.changed_by_name),
          ai: Boolean(row.changed_ai),
          tags: tagged[row.id] ?? [],
          names: called[row.id] ?? [],
        })),
        links: links.results.map((row: any) => [row.page_id, row.to_branch, row.to_slug]),
        marks: marks.results.map((row: any) => row.page_id),
        more: pages.results.length > MOST_INDEX,
      };
    },

    "POST /api/pages/:id/move": async ({ me, db, params, body }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      const why = whyNot(me, row);
      if (why) throw refuse(403, why);
      const folder = folderFrom(isObject(body) ? body.folder : "");
      await db.prepare("UPDATE pages SET folder = ? WHERE id = ?").bind(folder, row.id).run();
      return { page: brief({ ...row, folder }) };
    },

    // Pages that write this page's name in plain words without linking to it.
    "GET /api/pages/:id/mentions": async ({ me, db, params }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      const names = namesOf(row);
      if (names.length === 0 || row.state !== "posted") return { mentions: [] };
      const like = (term: string) => `%${term.replace(/[\\%_]/g, "\\$&")}%`;
      const { results } = await db
        .prepare(
          `SELECT ${PAGE}, p.body ${FROM} WHERE ${LISTED} AND p.id != ? AND (${names.map(() => "p.body LIKE ? ESCAPE '\\'").join(" OR ")})
            AND p.id NOT IN (SELECT from_page FROM links WHERE to_slug = ?) ORDER BY p.changed_at DESC LIMIT 25`,
        )
        .bind(me.id, row.id, ...names.map(like), row.slug)
        .all();
      const mentions: any[] = [];
      for (const one of results) {
        for (const name of names) {
          const found = mentionAt(one.body, name);
          if (!found) continue;
          const near = one.body.slice(Math.max(0, found.at - 70), found.at + name.length + 70).replace(/\s+/g, " ").trim();
          mentions.push({ ...brief(one), name, near, can: !whyNot(me, one) });
          break;
        }
      }
      return { mentions };
    },

    // Turns one plain mention into a link, in the page that mentions this one.
    "POST /api/pages/:id/mentions": async ({ me, db, params, body }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      const sent = isObject(body) ? body : {};
      const from = await pageById(db, me, String(sent.from ?? ""));
      const name = namesOf(row).find((one) => one === sent.name) ?? row.title;
      const found = mentionAt(from.body, name);
      if (!found) throw refuse(409, "That page no longer mentions this one in plain words.");
      const to = from.branch === row.branch ? row.title : `${row.branch}/${row.title}`;
      const link = to === found.text ? `[[${to}]]` : `[[${to}|${found.text}]]`;
      const words = from.body.slice(0, found.at) + link + from.body.slice(found.at + found.text.length);
      return { page: brief(await changePage(db, me, from, { body: words, rev: from.rev, note: `Linked a mention of ${row.title}` }, false)) };
    },

    // Adds one page's words to the end of another and puts the first away. Its name leads to the other.
    "POST /api/pages/:id/merge": async ({ me, db, params, body }) => {
      await ready(db);
      const row = await pageById(db, me, params.id);
      const into = await pageById(db, me, String((isObject(body) ? body.into : "") ?? ""));
      if (row.id === into.id) throw refuse(400, "Choose another page to merge this one into.");
      if (row.archived) throw refuse(403, ARCHIVED);
      if (!mayArchive(me, row)) throw refuse(403, row.branch_kind === "personal" ? NOT_YOURS : MANAGERS_ONLY);
      const words = `${into.body.replace(/\s+$/, "")}\n\n## ${row.title}\n\n${properties(row.body).rest.trim()}\n`;
      const after = await changePage(db, me, into, { body: words, rev: into.rev, note: `Merged in ${row.title}` }, false);
      await db.batch([
        db.prepare("UPDATE pages SET archived = 1 WHERE id = ?").bind(row.id),
        db.prepare("UPDATE OR IGNORE names SET page_id = ? WHERE page_id = ?").bind(into.id, row.id),
        db.prepare("INSERT OR IGNORE INTO names (branch_id, slug, page_id, kind) VALUES (?, ?, ?, 'was')").bind(row.branch_id, row.slug, into.id),
      ]);
      return { page: brief(after) };
    },

    // A person's bookmarks are their own: nobody else sees them.
    "POST /api/marks": async ({ me, db, body }) => {
      await ready(db);
      const sent = isObject(body) ? body : {};
      const row = await pageById(db, me, String(sent.page ?? ""));
      if (sent.on === false) await db.prepare("DELETE FROM marks WHERE member_id = ? AND page_id = ?").bind(me.id, row.id).run();
      else
        await db
          .prepare(`INSERT OR IGNORE INTO marks (member_id, page_id, at) SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM marks WHERE member_id = ?) < ${MOST_MARKS}`)
          .bind(me.id, row.id, now(), me.id)
          .run();
      const { results } = await db.prepare("SELECT page_id FROM marks WHERE member_id = ? ORDER BY at").bind(me.id).all();
      return { marks: results.map((one: any) => one.page_id) };
    },

    "GET /api/search": async ({ me, db, url }) => {
      await ready(db);
      return { results: await search(db, me, url.searchParams.get("q"), url.searchParams.get("branch")) };
    },
  },

  // What a member's AI can do. Each is listed in app.json under the same name. `me` is the
  // member whose AI is calling, so every rule above applies to it unchanged.
  tools: {
    search: async (input, { me, db }) => {
      await ready(db);
      const results = await search(db, me, input.query, input.branch);
      return { results: results.map((row: any) => ({ ...told(row), near: row.near })) };
    },

    read_page: async (input, { me, db }) => {
      await ready(db);
      const row = await pageAt(db, me, input.branch, input.page);
      const here = row.state === "posted" ? await linksHere(db, row) : [];
      return {
        ...told(row),
        ...part(row.body, input.from),
        locked: Boolean(row.locked),
        linkedFrom: here.map((one: any) => ({ branch: one.branch, page: one.slug, title: one.title })),
      };
    },

    list_branches: async (_input, { me, db }) => {
      await ready(db);
      const own = await mine(db, me);
      return {
        yours: own.slug,
        branches: (await branchList(db, me)).map((one: any) => ({
          branch: one.slug,
          name: one.name,
          about: one.about,
          kind: one.kind,
          owner: one.owner?.name ?? null,
          pages: one.pages,
          lastChanged: one.at,
        })),
      };
    },

    list_pages: async (input, { me, db }) => {
      await ready(db);
      const branch = await branchAt(db, me, input.branch);
      return { branch: branch.slug, name: branch.name, pages: (await pagesIn(db, me, branch)).map(told) };
    },

    recent_changes: async (input, { me, db }) => {
      await ready(db);
      const limit = Number.isInteger(input.limit) ? Math.min(Math.max(input.limit as number, 1), 50) : 20;
      const branch = typeof input.branch === "string" && input.branch ? (await branchAt(db, me, input.branch)).slug : null;
      return { changes: (await recent(db, me, limit, branch)).map(told) };
    },

    page_history: async (input, { me, db }) => {
      await ready(db);
      const row = await pageAt(db, me, input.branch, input.page);
      const { results } = await db
        .prepare("SELECT rev, by_name, ai, at, note, length(body) AS size FROM revisions WHERE page_id = ? ORDER BY rev DESC LIMIT 50")
        .bind(row.id)
        .all();
      return {
        ...told(row),
        versions: results.map((one: any) => ({ rev: one.rev, by: shown(one.by_name), throughAi: Boolean(one.ai), at: one.at, note: one.note, characters: one.size })),
      };
    },

    write_page: async (input, { me, db }) => {
      await ready(db);
      if (typeof input.page === "string" && input.page) {
        const row = await pageAt(db, me, input.branch, input.page);
        const after = await changePage(db, me, row, { title: input.title, body: input.text, rev: input.rev, note: input.note, post: input.draft === false }, true);
        if (input.folder === undefined) return { saved: told(after) };
        const folder = folderFrom(input.folder);
        await db.prepare("UPDATE pages SET folder = ? WHERE id = ?").bind(folder, after.id).run();
        return { saved: told({ ...after, folder }) };
      }
      return { saved: told(await createPage(db, me, { branch: input.branch, title: input.title, body: input.text, folder: input.folder, draft: input.draft, note: input.note }, true)) };
    },

    append_to_page: async (input, { me, db }) => {
      await ready(db);
      const added = typeof input.text === "string" ? input.text.trim() : "";
      if (!added) throw refuse(400, "Send the words to add as text.");
      // The page is read and saved here in one go; if someone saves in between, once more.
      for (let tries = 0; ; tries++) {
        const row = await pageAt(db, me, input.branch, input.page);
        const body = row.body.trim() ? `${row.body.replace(/\s+$/, "")}\n\n${added}` : added;
        try {
          return { saved: told(await changePage(db, me, row, { body, rev: row.rev, note: input.note }, true)) };
        } catch (error) {
          if (tries > 0 || !/changed this page after/.test((error as Error).message)) throw error;
        }
      }
    },

    page_links: async (input, { me, db }) => {
      await ready(db);
      const row = await pageAt(db, me, input.branch, input.page);
      const here = row.state === "posted" ? await linksHere(db, row) : [];
      const out = await linksOut(db, me, row);
      return {
        ...told(row),
        tags: tagsIn(row.body),
        linkedFrom: here.map((one: any) => ({ branch: one.branch, page: one.slug, title: one.title })),
        linksTo: Object.entries(out).map(([written, page]) => (page ? { written, branch: page.branch, page: page.slug, title: page.title } : { written, missing: true })),
      };
    },

    list_tags: async (input, { me, db }) => {
      await ready(db);
      const tag = typeof input.tag === "string" ? input.tag.replace(/^#/, "").toLowerCase().trim() : "";
      if (tag) return { tag, pages: (await search(db, me, `tag:${tag}`, null)).map(told) };
      const { results } = await db
        .prepare(`SELECT t.tag, COUNT(*) AS pages FROM tags t JOIN pages p ON p.id = t.page_id JOIN branches b ON b.id = p.branch_id WHERE ${LISTED} GROUP BY t.tag ORDER BY pages DESC, t.tag LIMIT 300`)
        .bind(me.id)
        .all();
      return { tags: results.map((one: any) => ({ tag: one.tag, pages: one.pages })) };
    },

    create_branch: async (input, { me, db }) => {
      await ready(db);
      const branch = await createBranch(db, me, input);
      return { branch: branch.slug, name: branch.name, about: branch.about };
    },
  },
});
