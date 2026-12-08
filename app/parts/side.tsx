// The pane on the right, about the page that is open: what links to it and what mentions it,
// what it links to, its headings, and the graph around it.
import { useEffect, useState } from "react";
import { ask, forgetPages } from "./api.js";
import { Graph } from "./graph.tsx";
import { IconButton } from "./icons.tsx";
import { To } from "./nav.tsx";
import { loadIndex, prefer, useWiki } from "./store.js";
import { headingId, newAddress, pageAddress, plural, target } from "./wiki.js";

const PANES = [
  { id: "links", icon: "link", label: "Backlinks" },
  { id: "out", icon: "linkOut", label: "Outgoing links" },
  { id: "outline", icon: "list", label: "Outline" },
  { id: "graph", icon: "graph", label: "Local graph" },
];

function PageLink({ page }: { page: any }) {
  return (
    <To to={pageAddress(page.branch, page.slug)} className="wk-result" page={`${page.branch}/${page.slug}`}>
      <span className="wk-result-title">{page.title}</span>
      {page.branchName && <span className="wk-result-where">{page.branchName}</span>}
      {page.near && <span className="wk-result-near">{page.near}</span>}
    </To>
  );
}

function Backlinks({ data }: { data: any }) {
  const [mentions, setMentions] = useState<any[] | null>(null);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const id = data.page.id;
  useEffect(() => {
    setMentions(null);
    setSaid("");
  }, [id, data.page.rev]);
  const find = () => {
    setBusy(true);
    ask("GET", `/api/pages/${id}/mentions`)
      .then(
        (answer: any) => setMentions(answer.mentions),
        (failed: Error) => setSaid(failed.message),
      )
      .finally(() => setBusy(false));
  };
  async function link(mention: any) {
    setBusy(true);
    try {
      await ask("POST", `/api/pages/${id}/mentions`, { from: mention.id, name: mention.name });
      forgetPages();
      loadIndex();
      // The page now has one more link to it.
      window.dispatchEvent(new CustomEvent("wiki:do", { detail: "reload" }));
    } catch (failed) {
      setSaid((failed as Error).message);
    }
    setBusy(false);
  }
  return (
    <>
      <p className="wk-pane-head">Linked mentions · {data.linksHere.length}</p>
      {data.linksHere.length === 0 && <p className="wk-pane-note">No page links here yet.</p>}
      <ul className="wk-results">
        {data.linksHere.map((page: any) => (
          <li key={page.id}>
            <PageLink page={page} />
          </li>
        ))}
      </ul>
      <p className="wk-pane-head">Unlinked mentions{mentions ? ` · ${mentions.length}` : ""}</p>
      {said && <p className="wk-pane-note">{said}</p>}
      {mentions === null ? (
        <button type="button" className="wk-textbutton" disabled={busy} onClick={find}>
          Look for pages that name this one without linking
        </button>
      ) : (
        mentions.length === 0 && <p className="wk-pane-note">No page names this one in plain words.</p>
      )}
      <ul className="wk-results">
        {(mentions ?? []).map((mention) => (
          <li key={mention.id} className="wk-mention">
            <PageLink page={mention} />
            {mention.can && (
              <button type="button" className="wk-textbutton" disabled={busy} onClick={() => link(mention)}>
                Link
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Outgoing({ data }: { data: any }) {
  const written = Object.entries(data.links ?? {}) as [string, any][];
  const found = written.filter(([, page]) => page);
  const missing = written.filter(([, page]) => !page);
  return (
    <>
      <p className="wk-pane-head">Links · {found.length}</p>
      {found.length === 0 && <p className="wk-pane-note">This page links to no other page.</p>}
      <ul className="wk-results">
        {found.map(([said, page]) => (
          <li key={said}>
            <PageLink page={page} />
          </li>
        ))}
      </ul>
      {missing.length > 0 && <p className="wk-pane-head">Not written yet · {missing.length}</p>}
      <ul className="wk-results">
        {missing.map(([said]) => {
          const to = target(said);
          return (
            <li key={said}>
              <To to={newAddress(to.branch || data.page.branch, to.title)} className="wk-result wk-missing">
                <span className="wk-result-title">{to.title}</span>
              </To>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Outline({ outline }: { outline: any[] }) {
  if (outline.length === 0) return <p className="wk-pane-note">No headings. A line that starts with # is a heading.</p>;
  const least = Math.min(...outline.map((one) => one.level));
  return (
    <ul className="wk-tree">
      {outline.map((one) => (
        <li key={one.id}>
          <button type="button" className="wk-row" style={{ paddingLeft: 12 + (one.level - least) * 14 }} onClick={() => document.getElementById(headingId(one.id))?.scrollIntoView({ behavior: "smooth" })}>
            <span className="wk-row-name">{one.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function RightPane() {
  const { prefs, note } = useWiki();
  const pane = prefs.right.pane;
  const show = (id: string) => prefer((now: any) => ({ right: { ...now.right, pane: id } }));
  return (
    <aside className="wk-right" style={{ width: prefs.right.width }} aria-label="About this page">
      <div className="wk-pane-tabs" role="tablist" aria-label="Right pane">
        {PANES.map((one) => (
          <IconButton key={one.id} icon={one.icon} label={one.label} on={pane === one.id} size={16} role="tab" aria-selected={pane === one.id} onClick={() => show(one.id)} />
        ))}
      </div>
      <div className={pane === "graph" && note ? "wk-pane-body wk-pane-graph" : "wk-pane-body"}>
        {!note && <p className="wk-pane-note">Open a page to see what links to it, what it links to, and its headings.</p>}
        {note && pane === "links" && <Backlinks data={note.data} />}
        {note && pane === "out" && <Outgoing data={note.data} />}
        {note && pane === "outline" && <Outline outline={note.outline} />}
        {note && pane === "graph" && <Graph centre={note.data.page.id} small />}
      </div>
    </aside>
  );
}

/** How many pages link to the open one, for the bar along the bottom. */
export const backlinksLine = (note: any) => (note ? plural(note.data.linksHere.length, "backlink") : "");
