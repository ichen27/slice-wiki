// How a screen asks the app's server code, and how words not yet saved are kept in this
// browser. Tested in tests/api.test.mjs.

/**
 * Asks the app's own server. Resolves with the answer; rejects with an Error whose message is a
 * sentence to show the person and whose `status` is the answer's status, or 0 when no answer came.
 */
export async function ask(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("Could not reach the wiki. Check your connection and try again."), { status: 0 });
  }
  const answer = await response.json().catch(() => null);
  if (response.ok && answer !== null) return answer;
  const said = answer && typeof answer.error === "string" && answer.error;
  throw Object.assign(new Error(said || "The wiki could not do that just now. Try again."), { status: response.status });
}

/** The address a page is read from. */
export const readAddress = (branch, slug) => `/api/read/${encodeURIComponent(branch)}/${encodeURIComponent(slug)}`;

// A page read a moment ago is not asked for again: resting on a link, a page shown inside
// another, and the panes beside a page all read through here. Saving anything forgets them all.
const pages = new Map();
export function readPage(branch, slug) {
  const key = `${branch}/${slug}`;
  const have = pages.get(key);
  if (have && Date.now() - have.at < 60_000) return have.answer;
  const answer = ask("GET", readAddress(branch, slug));
  pages.set(key, { at: Date.now(), answer });
  answer.catch(() => pages.delete(key));
  if (pages.size > 200) pages.delete(pages.keys().next().value);
  return answer;
}
export const forgetPages = () => pages.clear();

// Words being written are kept in this browser until they are saved, so a closed tab or a
// lost connection does not lose them. Nobody else sees them and they are on no other device.
const KEY = "wiki:unsaved:";
const store = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // Storage switched off.
    return null;
  }
};

/** Keeps what is being written under a name, such as a page's ID. */
export function keepUnsaved(name, words) {
  try {
    store()?.setItem(KEY + name, JSON.stringify({ ...words, at: Date.now() }));
  } catch {
    // Full, or switched off: writing goes on without the copy.
  }
}

/** What was being written under a name, or null. A copy older than thirty days is dropped. */
export function unsaved(name, now = Date.now()) {
  try {
    const kept = JSON.parse(store()?.getItem(KEY + name) ?? "null");
    if (!kept || typeof kept.body !== "string" || typeof kept.at !== "number") return null;
    if (now - kept.at > 30 * 24 * 60 * 60 * 1000) {
      forgetUnsaved(name);
      return null;
    }
    return kept;
  } catch {
    return null;
  }
}

export function forgetUnsaved(name) {
  try {
    store()?.removeItem(KEY + name);
  } catch {
    // Nothing was kept.
  }
}
