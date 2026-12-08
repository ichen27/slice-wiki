// The pane on the left: the wiki's branches as folders with their pages inside, a search, the
// tags, and the person's own bookmarks.
import { useEffect, useState } from "react";
import { ask, forgetPages } from "./api.js";
import { opened } from "./derive.js";
import { Icon, IconButton } from "./icons.tsx";
import { To, open } from "./nav.tsx";
import { showTag } from "./render.tsx";
import { loadIndex, openBox, prefer, setMark, setWords, tagTree, tree, useWiki } from "./store.js";
import { branchAddress, newAddress, pageAddress, plural, tidyFolder } from "./wiki.js";

type Here = { branch: string; slug: string; folder: string } | null;

const PANES = [
  { id: "files", icon: "files", label: "Files" },
  { id: "search", icon: "search", label: "Search" },
  { id: "tags", icon: "tag", label: "Tags" },
  { id: "marks", icon: "star", label: "Bookmarks" },
];

/** A branch's name as the file list shows it: a person's own is "My branch". */
export const branchLabel = (branch: any, mine: string) => (branch.slug === mine ? "My branch" : branch.name);

function PageRow({ page, here, depth }: { page: any; here: Here; depth: number }) {
  const current = here?.branch === page.branch && here.slug === page.slug;
  return (
    <li>
      <To
        to={pageAddress(page.branch, page.slug)}
        className={current ? "wk-row wk-row-on" : "wk-row"}
        style={{ paddingLeft: 10 + depth * 14 + 18 }}
        draggable
        onDragStart={(event: any) => event.dataTransfer.setData("text/wiki-page", `${page.id} ${page.branch}`)}
        aria-current={current ? "page" : undefined}
      >
        <span className="wk-row-name">{page.title}</span>
        {page.draft && <span className="wk-badge">draft</span>}
        {page.locked && <Icon name="lock" size={12} />}
      </To>
    </li>
  );
}

function Folder({ branch, node, here, depth, canAdd }: { branch: any; node: any; here: Here; depth: number; canAdd: boolean }) {
  const { prefs } = useWiki();
  const [over, setOver] = useState(false);
  const key = node.path ? `f:${branch.slug}/${node.path}` : `b:${branch.slug}`;
  const isOpen = prefs.open[key] ?? false;
  const toggle = () => prefer((now: any) => ({ open: { ...now.open, [key]: !isOpen } }));
  async function drop(event: any) {
    event.preventDefault();
    setOver(false);
    const [id, from] = String(event.dataTransfer.getData("text/wiki-page")).split(" ");
    // A page moves between the folders of its own branch. Its branch is part of its name.
    if (!id || from !== branch.slug) return;
    await ask("POST", `/api/pages/${id}/move`, { folder: node.path }).catch(() => null);
    forgetPages();
    loadIndex();
  }
  return (
    <>
      <div
        className={over ? "wk-row wk-row-folder wk-row-over" : "wk-row wk-row-folder"}
        style={{ paddingLeft: 10 + depth * 14 }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("text/wiki-page")) {
            event.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <button type="button" className="wk-row-toggle" onClick={toggle} aria-expanded={isOpen}>
          <Icon name={isOpen ? "down" : "side"} size={14} />
          <span className="wk-row-name">{node.label ?? node.name}</span>
        </button>
        {canAdd && <IconButton icon="plus" label={`New page in ${node.label ?? node.name}`} size={14} onClick={() => open(newAddress(branch.slug, "", node.path))} />}
      </div>
      {isOpen && (
        <ul className="wk-tree">
          {node.folders.map((folder: any) => (
            <li key={folder.path}>
              <Folder branch={branch} node={folder} here={here} depth={depth + 1} canAdd={canAdd} />
            </li>
          ))}
          {node.pages.map((page: any) => (
            <PageRow key={page.id} page={page} here={here} depth={depth + 1} />
          ))}
          {node.folders.length === 0 && node.pages.length === 0 && (
            <li className="wk-row-none" style={{ paddingLeft: 10 + (depth + 1) * 14 + 18 }}>
              Nothing here yet
            </li>
          )}
        </ul>
      )}
    </>
  );
}

function Files({ here }: { here: Here }) {
  const { index, prefs } = useWiki();
  if (!index) return <p className="wk-pane-note">Reading the wiki…</p>;
  const within = here?.branch ?? index.mine;
  const mayAdd = (branch: any) => !branch.archived && (branch.kind === "shared" || branch.slug === index.mine);
  const branches = [...index.branches].sort((a: any, b: any) => (a.kind === b.kind ? (a.slug === index.mine ? -1 : b.slug === index.mine ? 1 : a.name.localeCompare(b.name)) : a.kind === "shared" ? -1 : 1));
  const collapse = () => prefer({ open: {} });
  function newFolder() {
    const branch = branches.find((one: any) => one.slug === within && mayAdd(one)) ?? branches.find((one: any) => one.slug === index.mine);
    openBox({
      title: `New folder in ${branchLabel(branch, index.mine)}`,
      placeholder: `Name the folder in ${branchLabel(branch, index.mine)}…`,
      choices: [],
      free: (typed: string) => {
        const path = tidyFolder(typed);
        return path
          ? {
              id: "folder",
              label: path,
              hint: "Make this folder",
              run: () =>
                prefer((now: any) => ({
                  folders: [...now.folders.filter((one: any) => !(one.branch === branch.slug && one.path === path)), { branch: branch.slug, path }].slice(-40),
                  open: { ...now.open, ...opened(branch.slug, path) },
                })),
            }
          : null;
      },
    });
  }
  const shared = branches.filter((one: any) => one.kind === "shared");
  const people = branches.filter((one: any) => one.kind !== "shared");
  const draw = (branch: any) => {
    const pages = index.pages.filter((page: any) => page.branch === branch.slug);
    const empty = prefs.folders.filter((one: any) => one.branch === branch.slug).map((one: any) => one.path);
    const root = { ...tree(pages, empty), label: branchLabel(branch, index.mine) };
    return (
      <li key={branch.slug} className="wk-branch">
        <Folder branch={branch} node={root} here={here} depth={0} canAdd={mayAdd(branch)} />
      </li>
    );
  };
  return (
    <>
      <div className="wk-pane-tools">
        <IconButton icon="note" label="New page" size={16} onClick={() => open(newAddress(within, "", here?.folder ?? ""))} />
        <IconButton icon="folderPlus" label="New folder" size={16} onClick={newFolder} />
        <IconButton icon="branch" label="New branch" size={16} onClick={() => window.dispatchEvent(new CustomEvent("wiki:do", { detail: "branch" }))} />
        <IconButton icon="collapse" label="Close every folder" size={16} onClick={collapse} />
      </div>
      <nav aria-label="Files" className="wk-files">
        <p className="wk-pane-head">Branches</p>
        <ul className="wk-tree">{shared.map(draw)}</ul>
        {shared.length === 0 && <p className="wk-pane-note">No shared branches yet. Anyone can start one.</p>}
        <p className="wk-pane-head">People</p>
        <ul className="wk-tree">{people.map(draw)}</ul>
      </nav>
      {index.more && <p className="wk-pane-note">The wiki has more pages than are listed here. Search finds the rest.</p>}
    </>
  );
}

function Search() {
  const { words } = useWiki();
  const [found, setFound] = useState<any[] | null>(null);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!words.trim()) return setFound(null);
    let showing = true;
    const timer = setTimeout(() => {
      ask("GET", `/api/search?q=${encodeURIComponent(words.trim())}`).then(
        (answer: any) => showing && (setFound(answer.results), setSaid("")),
        (failed: Error) => showing && setSaid(failed.message),
      );
    }, 220);
    return () => {
      showing = false;
      clearTimeout(timer);
    };
  }, [words]);
  return (
    <div className="wk-search">
      <input className="wk-input" type="search" autoFocus placeholder="Search the wiki…" aria-label="Search the wiki" value={words} onChange={(event) => setWords(event.target.value)} />
      {!words.trim() && (
        <p className="wk-pane-note">
          Every word must be in the page. Narrow it with <code>tag:name</code> or <code>branch:name</code>.
        </p>
      )}
      {said && <p className="wk-pane-note">{said}</p>}
      {found && <p className="wk-pane-head">{found.length === 30 ? "The first 30 results" : plural(found.length, "result")}</p>}
      <ul className="wk-results">
        {(found ?? []).map((page) => (
          <li key={page.id}>
            <To to={pageAddress(page.branch, page.slug)} className="wk-result" page={`${page.branch}/${page.slug}`}>
              <span className="wk-result-title">{page.title}</span>
              <span className="wk-result-where">{page.branchName}</span>
              {page.near && <span className="wk-result-near">{page.near}</span>}
            </To>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TagRows({ nodes, depth }: { nodes: any[]; depth: number }) {
  return (
    <ul className="wk-tree">
      {nodes.map((node) => (
        <li key={node.tag}>
          <button type="button" className="wk-row" style={{ paddingLeft: 12 + depth * 14 }} onClick={() => showTag(node.tag)}>
            <span className="wk-row-name">#{node.name}</span>
            <span className="wk-row-count">{node.count}</span>
          </button>
          {node.under.length > 0 && <TagRows nodes={node.under} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}

function Tags() {
  const { wiki } = useWiki();
  const tags = wiki ? tagTree(wiki.tags) : [];
  if (tags.length === 0)
    return (
      <p className="wk-pane-note">
        No tags yet. Write <code>#a-tag</code> in a page, or list tags in its properties.
      </p>
    );
  return <TagRows nodes={tags} depth={0} />;
}

function Marks({ here }: { here: Here }) {
  const { index, wiki } = useWiki();
  const pages = (index?.marks ?? []).map((id: string) => wiki?.byId.get(id)).filter(Boolean);
  if (pages.length === 0) return <p className="wk-pane-note">Nothing bookmarked. The star above a page keeps it here. Only you see your bookmarks.</p>;
  return (
    <ul className="wk-tree">
      {pages.map((page: any) => (
        <li key={page.id} className="wk-mark-row">
          <To to={pageAddress(page.branch, page.slug)} className={here?.branch === page.branch && here.slug === page.slug ? "wk-row wk-row-on" : "wk-row"} style={{ paddingLeft: 12 }}>
            <span className="wk-row-name">{page.title}</span>
          </To>
          <IconButton icon="close" label={`Remove the bookmark on ${page.title}`} size={13} onClick={() => setMark(page.id, false)} />
        </li>
      ))}
    </ul>
  );
}

export function LeftPane({ here }: { here: Here }) {
  const { prefs } = useWiki();
  const pane = prefs.left.pane;
  const show = (id: string) => prefer((now: any) => ({ left: { ...now.left, pane: id } }));
  return (
    <aside className="wk-left" style={{ width: prefs.left.width }} aria-label="Files and search">
      <div className="wk-pane-tabs" role="tablist" aria-label="Left pane">
        {PANES.map((one) => (
          <IconButton key={one.id} icon={one.icon} label={one.label} on={pane === one.id} size={16} role="tab" aria-selected={pane === one.id} onClick={() => show(one.id)} />
        ))}
      </div>
      <div className="wk-pane-body">
        {pane === "files" && <Files here={here} />}
        {pane === "search" && <Search />}
        {pane === "tags" && <Tags />}
        {pane === "marks" && <Marks here={here} />}
      </div>
    </aside>
  );
}

/** A link to a branch's own page, for the top of a note. */
export function BranchLink({ slug, name }: { slug: string; name: string }) {
  return (
    <To to={branchAddress(slug)} className="wk-crumb">
      {name}
    </To>
  );
}
