// What the workspace knows and remembers, kept outside any one screen so that moving between
// the wiki's addresses loses nothing.
//
//   - the index: every page the person can see, by name, with what links to what (the server's
//     GET /api/index), and what is worked out from it: where each link leads, the tags, the tree;
//   - how the person left the workspace, kept in this browser only: which panes are open, which
//     tabs, the look, the graph's settings.
//
// The parts that work things out are plain functions in parts/derive.js.
import { useSyncExternalStore } from "react";
import { ask, forgetPages, inDemo, setDemo } from "./api.js";
import { derive, findPages, opened, tagTree, tree } from "./derive.js";

export { derive, findPages, tagTree, tree };

// The demo keeps how its workspace is left apart, so its tabs never open in the real wiki.
const key = () => (inDemo() ? "wiki:workspace:demo" : "wiki:workspace");
const START = {
  theme: "light",
  left: { open: true, pane: "files", width: 264 },
  right: { open: true, pane: "links", width: 288 },
  // Which branches and folders are open in the file list, by "branch" or "branch/folder".
  open: {},
  tabs: [],
  at: 0,
  // Folders made here that hold no page yet. A folder exists at the server once a page is in it.
  folders: [],
  split: false,
  graph: {
    words: "",
    tags: false,
    orphans: true,
    existing: false,
    arrows: false,
    fade: 0.8,
    size: 1,
    thick: 1,
    centre: 0.5,
    repel: 0.5,
    link: 0.5,
    distance: 0.5,
    depth: 1,
    groups: [],
  },
};

function kept() {
  try {
    const found = JSON.parse(globalThis.localStorage?.getItem(key()) ?? "null");
    if (!found || typeof found !== "object") return START;
    return {
      ...START,
      ...found,
      left: { ...START.left, ...found.left },
      right: { ...START.right, ...found.right },
      graph: { ...START.graph, ...found.graph },
      tabs: Array.isArray(found.tabs) ? found.tabs.filter((tab) => tab && typeof tab.address === "string").slice(0, 12) : [],
    };
  } catch {
    return START;
  }
}

let state = {
  prefs: kept(),
  index: null,
  wiki: null,
  failed: "",
  // The note being shown, as the server answered, for the panes beside it.
  note: null,
  // Words being searched for in the left pane.
  words: "",
  // Which box is open over the workspace: "switch", "commands", or one a screen asked for.
  box: null,
  // Whether this is the made-up wiki of the demo.
  demo: inDemo(),
};
const heard = new Set();
const tell = () => heard.forEach((one) => one());
const set = (patch) => {
  state = { ...state, ...patch };
  tell();
};

export const useWiki = () =>
  useSyncExternalStore(
    (changed) => {
      heard.add(changed);
      return () => heard.delete(changed);
    },
    () => state,
    () => state,
  );
export const wikiNow = () => state;

/** Changes how the workspace is left, and keeps it in this browser. */
export function prefer(patch) {
  const prefs = { ...state.prefs, ...(typeof patch === "function" ? patch(state.prefs) : patch) };
  set({ prefs });
  try {
    globalThis.localStorage?.setItem(key(), JSON.stringify(prefs));
  } catch {
    // Storage full or switched off: the workspace still works, and forgets when closed.
  }
}
/** Opens the file list down to a folder of a branch, so what is in it shows. */
export const reveal = (branch, folder = "") => prefer((now) => ({ open: { ...now.open, ...opened(branch, folder) } }));
export const setNote = (note) => set({ note });
export const setWords = (words) => set({ words });
export const openBox = (box) => set({ box });

// ---- the index ----

let asking = null;
// Goes up each time the workspace switches between the wiki and the demo, so an answer from the
// one that arrives after the switch is not shown in the other.
let turn = 0;
/** Reads the index from the server. Asked again while one is on its way, it waits for that one. */
export function loadIndex() {
  const mine = turn;
  asking ??= ask("GET", "/api/index")
    .then(
      (index) => mine === turn && set({ index, wiki: derive(index), failed: "" }),
      (failed) => mine === turn && set({ failed: failed.message }),
    )
    .finally(() => {
      asking = null;
    });
  return asking;
}

export async function setMark(page, on) {
  const mine = turn;
  const { marks } = await ask("POST", "/api/marks", { page, on });
  if (state.index && mine === turn) {
    const index = { ...state.index, marks };
    set({ index, wiki: derive(index) });
  }
}

/**
 * Opens the demo's made-up wiki in place of the real one, or the real one again. The workspace
 * starts afresh, keeping only the look; the demo always starts with no tabs.
 */
export function switchWiki(on) {
  const theme = state.prefs.theme;
  setDemo(on);
  if (on) {
    try {
      globalThis.localStorage?.removeItem(key());
    } catch {
      // Nothing was kept.
    }
  }
  forgetPages();
  turn += 1;
  asking = null;
  state = { prefs: { ...kept(), theme }, index: null, wiki: null, failed: "", note: null, words: "", box: null, demo: on };
  tell();
  return loadIndex();
}

// ---- tabs ----

/** Where the person is now, as a tab knows it. */
export const here = () => globalThis.location.pathname + globalThis.location.search;

let fresh = false;
/** The next place opened goes in a tab of its own. */
export const inNewTab = () => {
  fresh = true;
};

/** Called whenever the address changes: the tab that is open now shows it. */
export function visit(address) {
  const { tabs, at } = state.prefs;
  if (tabs[at]?.address === address && !fresh) return;
  const have = tabs.findIndex((tab) => tab.address === address);
  if (have >= 0 && !fresh) return prefer({ at: have });
  if (fresh || tabs.length === 0) {
    fresh = false;
    const next = [...tabs, { address, title: "" }].slice(-12);
    return prefer({ tabs: next, at: next.length - 1 });
  }
  prefer({ tabs: tabs.map((tab, index) => (index === at ? { address, title: "" } : tab)) });
}

/** Names the tab that shows an address, once the screen knows what it is showing. */
export function nameTab(address, title) {
  const { tabs } = state.prefs;
  if (tabs.some((tab) => tab.address === address && tab.title !== title))
    prefer({ tabs: tabs.map((tab) => (tab.address === address ? { ...tab, title } : tab)) });
}

/** Closes a tab. Returns the address to show next, or null when the open tab stays. */
export function closeTab(index) {
  const { tabs, at } = state.prefs;
  const next = tabs.filter((_, one) => one !== index);
  if (index !== at) {
    prefer({ tabs: next, at: index < at ? at - 1 : at });
    return null;
  }
  const now = Math.min(index, next.length - 1);
  prefer({ tabs: next, at: Math.max(now, 0) });
  return next[now]?.address ?? "/";
}
