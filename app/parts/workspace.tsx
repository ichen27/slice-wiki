// The whole window, laid out as Obsidian lays out its own: a ribbon of buttons down the left
// edge, a pane of files beside it, the open pages as tabs in the middle with the page under
// them, a pane about that page on the right, and a line of small facts along the bottom.
// Every one of the wiki's addresses shows this same workspace, so moving between them keeps
// the panes, the tabs and whatever was typed.
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Button, Dialog, Notice } from "@slice/kit";
import { ask } from "./api.js";
import { BranchView, NewBranch } from "./branch.tsx";
import { LeftPane } from "./explorer.tsx";
import { Graph } from "./graph.tsx";
import { HoverPreview } from "./hover.tsx";
import { Icon, IconButton } from "./icons.tsx";
import { To, onTold, open, openBeside, tell, useAddress } from "./nav.tsx";
import { Bar, NewNote, Note } from "./note.tsx";
import { Boxes } from "./palette.tsx";
import type { Choice } from "./palette.tsx";
import { RightPane, backlinksLine } from "./side.tsx";
import { closeTab, here, loadIndex, nameTab, openBox, prefer, setNote, setWords, switchWiki, useWiki, visit, wikiNow } from "./store.js";
import { changedLine, dayName, graphAddress, newAddress, pageAddress, plural } from "./wiki.js";

const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");
const MOD = MAC ? "⌘" : "Ctrl ";

/** An address, taken apart: which view it is and which page, branch or words it names. */
export function placeOf(address: string) {
  const url = new URL(address, "http://wiki.invalid");
  const said = (name: string) => url.searchParams.get(name) ?? "";
  return { path: url.pathname.replace(/\/+$/, "") || "/", b: said("b"), p: said("p"), q: said("q"), t: said("t"), f: said("f") };
}

/** What a tab is called before the view under it has said what it shows. */
function tabName(address: string) {
  const at = placeOf(address);
  if (at.path === "/page") return at.p.replace(/-/g, " ") || "Page";
  if (at.path === "/branch") return at.b || "Branch";
  return ({ "/": "Wiki", "/graph": "Graph", "/new": "New page", "/search": "Wiki", "/mine": "My branch", "/demo": "Demo" } as Record<string, string>)[at.path] ?? "Wiki";
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const changed = () => setNarrow(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  return narrow;
}

/** The line between a pane and the page, dragged to make the pane wider or narrower. */
function Resizer({ side }: { side: "left" | "right" }) {
  const start = (event: any) => {
    event.preventDefault();
    const from = event.clientX;
    const width = wikiNow().prefs[side].width;
    const move = (now: PointerEvent) => {
      const by = side === "left" ? now.clientX - from : from - now.clientX;
      prefer((prefs: any) => ({ [side]: { ...prefs[side], width: Math.max(200, Math.min(width + by, 520)) } }));
    };
    const done = () => {
      window.removeEventListener("pointermove", move);
      document.body.classList.remove("wk-dragging");
    };
    document.body.classList.add("wk-dragging");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", done, { once: true });
  };
  return <div className="wk-resizer" role="separator" aria-orientation="vertical" aria-label={`Width of the ${side} pane`} onPointerDown={start} />;
}

function Rows({ pages }: { pages: any[] }) {
  return (
    <ul className="wk-pagelist">
      {pages.map((page) => (
        <li key={page.id}>
          <To to={pageAddress(page.branch, page.slug)} className="wk-link" page={`${page.branch}/${page.slug}`}>
            {page.title}
          </To>
          {page.state === "draft" && <span className="wk-badge">draft</span>}
          <span className="wk-soft">
            {page.branchName} · {changedLine(page)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What an empty tab shows: ways to start, and what changed lately. */
function Home({ does }: { does: Record<string, () => void> }) {
  const { index, demo: inDemo } = useWiki();
  const [front, setFront] = useState<any>(null);
  const [said, setSaid] = useState("");
  useEffect(() => {
    let showing = true;
    nameTab(here(), "Wiki");
    ask("GET", "/api/home").then(
      (answer: any) => showing && setFront(answer),
      (refusal: Error) => showing && setSaid(refusal.message),
    );
    return () => {
      showing = false;
    };
  }, []);
  const branches = index?.branches.filter((one: any) => !one.archived).length ?? 0;
  return (
    <div className="wk-view">
      <Bar crumbs={<span className="wk-crumb wk-crumb-here">Wiki</span>} />
      <div className="wk-scroll">
        <div className="wk-note wk-home">
          <h1 className="wk-title">Slice Wiki</h1>
          <p className="wk-byline">
            {index ? `${plural(index.pages.length, "page")} in ${branches} ${branches === 1 ? "branch" : "branches"}. Everyone at Slice can read and write here.` : "The firm's knowledge base."}
          </p>
          {said && <Notice kind="error">{said}</Notice>}
          <ul className="wk-start">
            <li>
              <button type="button" onClick={does.newPage}>
                <Icon name="note" size={16} /> Write a page
              </button>
            </li>
            <li>
              <button type="button" onClick={does.find}>
                <Icon name="switch" size={16} /> Find a page <kbd>{MOD}O</kbd>
              </button>
            </li>
            <li>
              <button type="button" onClick={does.daily}>
                <Icon name="day" size={16} /> Today's note
              </button>
            </li>
            <li>
              <button type="button" onClick={does.graph}>
                <Icon name="graph" size={16} /> Open the graph <kbd>{MOD}G</kbd>
              </button>
            </li>
            <li>
              <button type="button" onClick={() => open("/demo")}>
                <Icon name="star" size={16} /> {inDemo ? "What to try in the demo" : "See a demo wiki"}
              </button>
            </li>
          </ul>
          {front?.drafts.length > 0 && (
            <>
              <h2 className="wk-h3">Your drafts</h2>
              <Rows pages={front.drafts} />
            </>
          )}
          {front && (
            <>
              <h2 className="wk-h3">Changed lately</h2>
              {front.recent.length > 0 ? <Rows pages={front.recent} /> : <p className="wk-soft">Nothing is written yet. Write the first page.</p>}
            </>
          )}
          {front?.posts.length > 0 && (
            <>
              <h2 className="wk-h3">From people's own branches</h2>
              <Rows pages={front.posts} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** The demo's own page, at /demo: what the made-up wiki is, what to try in it, and the way in or out. */
function DemoView() {
  const { demo } = useWiki();
  useEffect(() => nameTab(here(), "Demo"), []);
  const start = () => {
    switchWiki(true);
    open("/");
  };
  const leave = () => {
    switchWiki(false);
    open("/");
  };
  return (
    <div className="wk-view">
      <Bar crumbs={<span className="wk-crumb wk-crumb-here">Demo</span>} />
      <div className="wk-scroll">
        <div className="wk-note wk-home">
          <h1 className="wk-title">Demo: a made-up firm's wiki</h1>
          <p className="wk-byline">Everyone and everything in it is made up. You can read all of it, and nothing you do there is saved.</p>
          <div className="wk-demo-start">
            {demo ? (
              <>
                <Button onClick={() => open("/")}>Back to the demo wiki</Button>
                <Button kind="secondary" onClick={leave}>
                  Leave the demo
                </Button>
              </>
            ) : (
              <Button onClick={start}>Open the demo wiki</Button>
            )}
          </div>
          <h2 className="wk-h3">What you are looking at</h2>
          <p>
            Slice's wiki as it might look a few weeks into a semester. There are two shared branches that everyone writes in, <strong>Recruiting</strong> and{" "}
            <strong>Client playbooks</strong>, and the own branches of three members, where only their owner posts.
          </p>
          <p>
            You see it as Priya Nair, a made-up member: her two bookmarks, and a draft only she can see. Maya Chen runs the wiki, so she could lock <strong>Decision night</strong>{" "}
            and nobody else can change it.
          </p>
          <h2 className="wk-h3">Try this</h2>
          <ol className="wk-demo-steps">
            <li>On the front page, see what changed lately and the newest posts from people's own branches.</li>
            <li>
              Open <strong>Recruiting timeline</strong>. Rest the pointer on a link to see the start of the page it leads to.
            </li>
            <li>
              In the right pane, see the pages that link to it, then choose <strong>Local graph</strong>.
            </li>
            <li>
              Open <strong>Scoring rubric</strong>. In the right pane, under <strong>Unlinked mentions</strong>, choose to look: Decision night names it without linking
              to it, and <strong>Link</strong> would make it a link.
            </li>
            <li>
              Open <strong>Case interviews</strong>: the rubric is shown inside it, and it has a footnote and a to-do list. Its <strong>⋯</strong> menu has its{" "}
              <strong>History</strong>: three versions by three people.
            </li>
            <li>
              Open the <strong>graph</strong> ({MOD}G): every page as a dot, coloured by branch. <strong>Handoff checklist</strong> is faint, because nobody has written it yet.
            </li>
            <li>
              In the left pane's <strong>Search</strong>, look for <code>tag:clients</code>, or open <strong>Tags</strong>.
            </li>
            <li>Write a page or change one: the editor works, and saving says that the demo keeps nothing.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}

function GraphView() {
  useEffect(() => nameTab(here(), "Graph"), []);
  return (
    <div className="wk-view">
      <Bar crumbs={<span className="wk-crumb wk-crumb-here">Graph</span>} />
      <div className="wk-graph-full">
        <Graph />
      </div>
    </div>
  );
}

const KEYS: [string, string][] = [
  [`${MOD}O`, "Find a page by a few letters of its name, or write a new one"],
  [`${MOD}P`, "Every command, by name"],
  [`${MOD}E`, "Switch between reading and editing"],
  [`${MOD}S`, "Save, while editing"],
  [`${MOD}G`, "The graph"],
  [`${MOD}Shift F`, "Search the words of every page"],
  [`${MOD}click`, "Open a link in a new tab"],
];
const WRITING: [string, string][] = [
  ["[[Page name]]", "A link to a page. Type [[ and pick one."],
  ["[[Page name|shown words]]", "A link that reads differently."],
  ["[[branch/Page name#Heading]]", "A page in another branch, at a heading."],
  ["![[Page name]]", "Shows that page inside this one."],
  ["#tag  #clients/retail", "A tag, and a tag inside another."],
  ["==words==", "Highlighted."],
  ["> [!note] Title", "A callout. Also tip, warning, question, example, quote and more. Add - to start it folded."],
  ["- [ ] thing", "A box to tick."],
  ["Words.[^1]  …  [^1]: The note.", "A footnote."],
  ["---\\ntags: [a, b]\\naliases: [Other name]\\n---", "Properties, at the very top of a page."],
  ["%%words%%", "A comment only people editing see."],
];

function Help({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open title="Keys and writing" onClose={onClose}>
      <h3 className="wk-h3">Keys</h3>
      <dl className="wk-keys">
        {KEYS.map(([key, does]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
      <h3 className="wk-h3">Writing</h3>
      <p className="wk-soft">Pages are Markdown: # headings, **bold**, *italic*, lists, tables, `code`, and links. The wiki adds:</p>
      <dl className="wk-keys wk-keys-wide">
        {WRITING.map(([written, does]) => (
          <div key={written}>
            <dt>
              <code>{written.replace(/\\n/g, " ⏎ ")}</code>
            </dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
      <div className="wk-actions">
        <Button onClick={onClose}>Done</Button>
      </div>
    </Dialog>
  );
}

export function Workspace() {
  const address = useAddress();
  const { prefs, index, wiki, failed, note, demo } = useWiki();
  const at = useMemo(() => placeOf(address), [address]);
  const narrow = useNarrow();
  // On a phone the panes slide over the page, one at a time, and close when a page is chosen.
  const [drawer, setDrawer] = useState<null | "left" | "right">(null);
  const [branching, setBranching] = useState(false);
  const [help, setHelp] = useState(false);
  const [counted, setCounted] = useState({ words: 0, characters: 0, state: "" });

  useEffect(() => {
    loadIndex();
    // Other people write while this tab is in the background.
    const back = () => document.visibilityState === "visible" && loadIndex();
    const count = (event: Event) => setCounted((event as CustomEvent).detail);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("wiki:count", count);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("wiki:count", count);
    };
  }, []);
  // Before the view under the tab draws and names it.
  useLayoutEffect(() => {
    visit(address);
    setDrawer(null);
    if (at.path !== "/page") setNote(null);
    if (at.path === "/search") {
      setWords(at.q);
      prefer((now: any) => ({ left: { ...now.left, open: true, pane: "search" } }));
      if (window.matchMedia("(max-width: 760px)").matches) setDrawer("left");
    }
  }, [address]);
  useLayoutEffect(() => {
    document.documentElement.dataset.wkTheme = prefs.theme;
  }, [prefs.theme]);
  useEffect(() => onTold((what) => what === "branch" && setBranching(true)), []);

  const mine: string = index?.mine ?? "mine";
  const page = at.path === "/page" ? note?.data.page : null;
  const hereBranch: string = page?.branch ?? (["/page", "/branch", "/new"].includes(at.path) ? at.b : "");
  // Where a new page goes: the branch being looked at when the person may write there, or their own.
  const within = index?.branches.find((one: any) => one.slug === hereBranch);
  const writeIn: string = within && !within.archived && (within.kind === "shared" || within.slug === mine) ? within.slug : mine;

  const pane = (side: "left" | "right", name?: string) => {
    if (narrow) {
      if (name) prefer((now: any) => ({ [side]: { ...now[side], pane: name } }));
      return setDrawer(drawer === side && !name ? null : side);
    }
    prefer((now: any) => ({ [side]: { ...now[side], open: name ? true : !now[side].open, ...(name ? { pane: name } : {}) } }));
  };
  const does: Record<string, () => void> = {
    find: () => openBox("switch"),
    commands: () => openBox("commands"),
    newPage: () => open(newAddress(writeIn)),
    daily: () => {
      const today = dayName();
      const have = index?.pages.find((one: any) => one.branch === mine && one.slug === today);
      open(have ? pageAddress(mine, today) : newAddress(mine, today, "Daily"));
    },
    random: () => {
      const pages = index?.pages ?? [];
      const one = pages[Math.floor(Math.random() * pages.length)];
      if (one) open(pageAddress(one.branch, one.slug));
    },
    graph: () => open(graphAddress()),
    search: () => pane("left", "search"),
    theme: () => prefer({ theme: prefs.theme === "dark" ? "light" : "dark" }),
  };

  const commands: Choice[] = useMemo(() => {
    const one = (id: string, label: string, run: () => void, hint = ""): Choice => ({ id, label, hint, run });
    const onPage = page
      ? [
          one("toggle", "Page: switch between reading and editing", () => tell("toggle"), `${MOD}E`),
          one("mark", "Page: bookmark, or remove the bookmark", () => tell("mark")),
          one("history", "Page: show its history", () => tell("history")),
          one("move", "Page: move to a folder", () => tell("move")),
          one("merge", "Page: merge into another page", () => tell("merge")),
          one("copy", "Page: copy a link to it", () => tell("copy")),
          one("template", "Page: insert a template (while editing)", () => tell("template")),
          one("local", "Page: show its local graph", () => pane("right", "graph")),
          one("backlinks", "Page: show what links here", () => pane("right", "links")),
          one("outgoing", "Page: show what it links to", () => pane("right", "out")),
          one("outline", "Page: show its outline", () => pane("right", "outline")),
        ]
      : at.path === "/new"
        ? [one("template", "Page: insert a template", () => tell("template"))]
        : [];
    return [
      one("find", "Find or write a page", does.find, `${MOD}O`),
      one("new", "Write a new page", does.newPage),
      one("daily", "Open today's note", does.daily),
      one("graph", "Open the graph", does.graph, `${MOD}G`),
      one("random", "Open a random page", does.random),
      one("search", "Search the words of every page", does.search, `${MOD}Shift F`),
      ...onPage,
      one("home", "Go to the front page", () => open("/")),
      one("mine", "Go to my branch", () => open("/mine")),
      one("branch", "Start a branch", () => setBranching(true)),
      one("files", "Show the files", () => pane("left", "files")),
      one("tags", "Show the tags", () => pane("left", "tags")),
      one("marks", "Show my bookmarks", () => pane("left", "marks")),
      one("left", "Show or hide the left pane", () => pane("left")),
      one("right", "Show or hide the right pane", () => pane("right")),
      one("theme", prefs.theme === "dark" ? "Use the light look" : "Use the dark look", does.theme),
      one("newtab", "Open a new tab", () => openBeside("/")),
      one("close", "Close this tab", () => shut(prefs.at)),
      one("reload", "Read the wiki again", () => (loadIndex(), tell("reload"))),
      one("help", "Keys and writing", () => setHelp(true)),
    ];
  }, [page?.id, at.path, prefs.theme, prefs.at, index, narrow, drawer, writeIn]);

  function shut(tab: number) {
    const next = closeTab(tab);
    if (next) open(next);
  }

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape" && drawer) return setDrawer(null);
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const run = event.shiftKey
        ? ({ f: does.search } as Record<string, () => void>)[key]
        : ({
            o: () => openBox(wikiNow().box === "switch" ? null : "switch"),
            p: () => openBox(wikiNow().box === "commands" ? null : "commands"),
            e: () => tell("toggle"),
            g: does.graph,
          } as Record<string, () => void>)[key];
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  const leftOpen = narrow ? drawer === "left" : prefs.left.open;
  const rightOpen = narrow ? drawer === "right" : prefs.right.open;
  const where = hereBranch ? { branch: hereBranch, slug: page?.slug ?? "", folder: page?.folder ?? "" } : null;
  const writing = at.path === "/page" || at.path === "/new";
  return (
    // Switching to or from the demo starts every view afresh, so nothing of one wiki shows in the other.
    <div key={demo ? "demo" : "wiki"} className={narrow ? "wk-app wk-narrow" : "wk-app"}>
      <nav className="wk-ribbon" aria-label="Wiki">
        <IconButton icon="left" label="Files, search, tags and bookmarks" on={leftOpen} onClick={() => pane("left")} />
        <IconButton icon="switch" label={`Find or write a page (${MOD}O)`} onClick={does.find} />
        <IconButton icon="graph" label={`Graph (${MOD}G)`} on={at.path === "/graph"} onClick={does.graph} />
        <IconButton icon="note" label="Write a new page" onClick={does.newPage} />
        <IconButton icon="day" label="Today's note" onClick={does.daily} />
        <IconButton icon="dice" label="A random page" onClick={does.random} />
        <IconButton icon="command" label={`Commands (${MOD}P)`} onClick={does.commands} />
        <span className="wk-ribbon-gap" />
        <IconButton icon={prefs.theme === "dark" ? "sun" : "moon"} label={prefs.theme === "dark" ? "Use the light look" : "Use the dark look"} onClick={does.theme} />
        <IconButton icon="help" label="Keys and writing" onClick={() => setHelp(true)} />
        {narrow && <IconButton icon="right" label="About this page" on={rightOpen} onClick={() => pane("right")} />}
      </nav>
      {narrow && drawer && <div className="wk-shade" onClick={() => setDrawer(null)} />}
      {leftOpen && <LeftPane here={where} />}
      {leftOpen && !narrow && <Resizer side="left" />}
      <div className="wk-main">
        {demo && (
          <div className="wk-demo" role="status">
            <span>
              <strong>Demo wiki.</strong> Everyone and everything here is made up, and nothing you do is saved.
            </span>
            <button type="button" className="wk-demo-link" onClick={() => open("/demo")}>
              What to try
            </button>
            <button
              type="button"
              className="wk-demo-link"
              onClick={() => {
                switchWiki(false);
                open("/");
              }}
            >
              Leave the demo
            </button>
          </div>
        )}
        <div className="wk-tabs" role="tablist" aria-label="Open pages">
          {prefs.tabs.map((tab: any, number: number) => (
            <div key={number} className={number === prefs.at ? "wk-tab wk-tab-on" : "wk-tab"}>
              <button type="button" role="tab" aria-selected={number === prefs.at} className="wk-tab-name" onClick={() => open(tab.address)} onAuxClick={(event) => event.button === 1 && shut(number)}>
                {tab.title || tabName(tab.address)}
              </button>
              <IconButton icon="close" label={`Close ${tab.title || tabName(tab.address)}`} size={13} onClick={() => shut(number)} />
            </div>
          ))}
          <IconButton icon="plus" label="New tab" size={16} onClick={() => openBeside("/")} />
          <span className="wk-tabs-gap" />
          {!narrow && <IconButton icon="right" label="Backlinks, links, outline and the local graph" on={rightOpen} size={17} onClick={() => pane("right")} />}
        </div>
        <div className="wk-stage">
          {at.path === "/page" && at.b && at.p ? (
            <Note key={`${at.b}/${at.p}`} branch={at.b} slug={at.p} />
          ) : at.path === "/new" ? (
            <NewNote key={address} branch={at.b || mine} title={at.t} folder={at.f} />
          ) : at.path === "/branch" && at.b ? (
            <BranchView key={at.b} slug={at.b} />
          ) : at.path === "/mine" ? (
            <BranchView key="mine" slug="mine" />
          ) : at.path === "/graph" ? (
            <GraphView />
          ) : at.path === "/demo" ? (
            <DemoView />
          ) : (
            <Home does={does} />
          )}
        </div>
        <div className="wk-status">
          {failed ? <span className="wk-status-bad">The wiki could not be read: {failed}</span> : <span>{index ? plural(index.pages.length, "page") : "Reading the wiki…"}</span>}
          {index?.more && <span>Only the newest pages are listed here. Search finds the rest.</span>}
          <span className="wk-tabs-gap" />
          {writing && counted.state && <span>{counted.state}</span>}
          {page && <span>{backlinksLine(note)}</span>}
          {writing && <span>{plural(counted.words, "word")}</span>}
          {writing && <span>{plural(counted.characters, "character")}</span>}
        </div>
      </div>
      {rightOpen && !narrow && <Resizer side="right" />}
      {rightOpen && <RightPane />}
      <Boxes commands={commands} branch={writeIn} />
      <HoverPreview />
      {branching && <NewBranch onClose={() => setBranching(false)} />}
      {help && <Help onClose={() => setHelp(false)} />}
    </div>
  );
}
