// One page, at /page?b=<branch>&p=<page>: read formatted, with the branch's pages on one side
// and the page's outline and the pages that link to it on the other. Edit turns the same
// screen into the editor.
import { useEffect, useMemo, useState } from "react";
import { Button, Dialog, Empty, Field, Notice, Page, track } from "@slice/kit";
import { ask, forgetUnsaved, keepUnsaved, readAddress, unsaved } from "../parts/api.js";
import { Editor } from "../parts/editor.tsx";
import { Actions, Marks } from "../parts/lists.tsx";
import type { Brief } from "../parts/lists.tsx";
import { outline, parse } from "../parts/markdown.js";
import { To, open, useQuery } from "../parts/nav.tsx";
import { Formatted } from "../parts/render.tsx";
import { ago, branchAddress, changedLine, headingId, newAddress, pageAddress, shownName } from "../parts/wiki.js";

type Whole = Brief & { body: string };
type Read = {
  page: Whole;
  can: { change: boolean; why: string | null; archive: boolean; lock: boolean };
  linksHere: Brief[];
  links: Record<string, unknown>;
  siblings: Brief[];
};
type Version = { rev: number; title: string; by: { name: string }; ai: boolean; at: string; note: string; size: number };

const branchName = (page: { branch: string; branchName: string }) =>
  page.branch.startsWith("~") ? `${shownName(page.branchName)}'s branch` : page.branchName;

/** The editor for a page that exists. A save that meets someone else's change stops to ask. */
function Editing({ data, onDone, onCancel }: { data: Read; onDone: () => void; onCancel: () => void }) {
  const { page } = data;
  // Words written here before and never saved, if they were for this version of the page.
  const kept = useMemo(() => {
    const found = unsaved(page.id);
    return found && found.rev === page.rev && (found.body !== page.body || found.title !== page.title) ? found : null;
  }, []);
  const [title, setTitle] = useState<string>(kept?.title ?? page.title);
  const [body, setBody] = useState<string>(kept?.body ?? page.body);
  const [base, setBase] = useState(page.rev);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [theirs, setTheirs] = useState<Whole | null>(null);
  const [comparing, setComparing] = useState(false);
  const changed = title !== page.title || body !== page.body;

  useEffect(() => {
    if (changed) keepUnsaved(page.id, { title, body, rev: base });
  }, [title, body, base]);
  // Closing the tab with words unsaved asks first.
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  async function save(more: Record<string, unknown> = {}, from = base) {
    if (busy) return;
    setBusy(true);
    setSaid("");
    try {
      await ask("PUT", `/api/pages/${page.id}`, { title, body, rev: from, note, ...more });
      forgetUnsaved(page.id);
      track("page_saved");
      onDone();
      return;
    } catch (failed) {
      const refusal = failed as Error & { status: number };
      // Someone saved first. Their version is fetched so the person can choose.
      const latest = refusal.status === 409 ? await ask("GET", readAddress(page.branch, page.slug)).catch(() => null) : null;
      if (latest) setTheirs(latest.page);
      else setSaid(refusal.message);
    }
    setBusy(false);
  }
  function cancel() {
    forgetUnsaved(page.id);
    onCancel();
  }
  function takeTheirs() {
    if (!theirs) return;
    setTitle(theirs.title);
    setBody(theirs.body);
    setBase(theirs.rev);
    setTheirs(null);
    setComparing(false);
  }

  const draft = page.state === "draft";
  return (
    <Page
      title={`Editing: ${page.title}`}
      fill
      actions={
        <>
          <Button kind="secondary" onClick={cancel}>
            Cancel
          </Button>
          {draft && (
            <Button kind="secondary" disabled={busy || !title.trim()} onClick={() => save()}>
              Save draft
            </Button>
          )}
          <Button disabled={busy || !title.trim() || Boolean(theirs)} onClick={() => save(draft ? { post: true } : {})}>
            {draft ? "Post" : "Save"}
          </Button>
        </>
      }
    >
      {said && <Notice kind="error">{said}</Notice>}
      {kept && !theirs && !said && <Notice>These are words you wrote here before and did not save. Cancel drops them.</Notice>}
      {theirs && (
        <Notice kind="error">
          <strong>{shownName(theirs.by.name)} saved a change to this page while you were writing.</strong> Nothing of yours is lost. Compare the two, then
          choose. Their version stays in the page's history either way.
          <Actions>
            <Button kind="secondary" onClick={() => setComparing(!comparing)}>
              {comparing ? "Show my preview" : "Show their version"}
            </Button>
            <Button kind="secondary" onClick={takeTheirs}>
              Take theirs, drop mine
            </Button>
            <Button disabled={busy} onClick={() => save(draft ? { post: true } : {}, theirs.rev)}>
              Save mine over theirs
            </Button>
          </Actions>
        </Notice>
      )}
      <div className="wk-head-fields">
        <Field label="Title" value={title} onChange={setTitle} maxLength={200} note="The page's address stays the same, so links to it keep working." />
        <Field label="What changed (optional)" value={note} onChange={setNote} maxLength={200} note="Shown in the page's history." />
      </div>
      <Editor
        body={body}
        onBody={setBody}
        branch={page.branch}
        links={data.links}
        onSave={() => title.trim() && !theirs && save()}
        beside={theirs && comparing ? { title: `${shownName(theirs.by.name)}'s version`, children: <Formatted source={theirs.body} branch={page.branch} links={data.links} /> } : null}
      />
    </Page>
  );
}

/** Every version of a page: who saved it and when, and the words of any one of them. */
function History({ data, onClose, onChanged }: { data: Read; onClose: () => void; onChanged: () => void }) {
  const { page, can } = data;
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [shown, setShown] = useState<(Version & { body: string }) | null>(null);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let showing = true;
    ask("GET", `/api/pages/${page.id}/history`).then(
      (answer) => showing && setVersions(answer.versions),
      (failed) => showing && setSaid(failed.message),
    );
    return () => {
      showing = false;
    };
  }, []);

  const view = (rev: number) =>
    ask("GET", `/api/pages/${page.id}/history/${rev}`).then(setShown, (failed) => setSaid(failed.message));
  async function putBack() {
    if (!shown) return;
    setBusy(true);
    try {
      await ask("PUT", `/api/pages/${page.id}`, { title: shown.title, body: shown.body, rev: page.rev, note: `Put back version ${shown.rev}` });
      onChanged();
    } catch (failed) {
      setSaid((failed as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog open title={shown ? `Version ${shown.rev} of ${page.title}` : `History of ${page.title}`} onClose={onClose}>
      {said && <Notice kind="error">{said}</Notice>}
      {shown ? (
        <>
          <p className="wk-soft">
            Saved by {shownName(shown.by.name)}
            {shown.ai ? ", through their AI," : ""} {ago(shown.at)}
            {shown.note ? `: ${shown.note}` : ""}
          </p>
          <div className="wk-version">
            <Formatted source={shown.body} branch={page.branch} links={data.links} />
          </div>
          <Actions>
            <Button kind="secondary" onClick={() => setShown(null)}>
              All versions
            </Button>
            {can.change && shown.rev !== page.rev && (
              <Button disabled={busy} onClick={putBack}>
                Put this version back
              </Button>
            )}
          </Actions>
        </>
      ) : (
        <ul className="wk-rows">
          {(versions ?? []).map((one) => (
            <li key={one.rev}>
              <span className="wk-row-title">
                <button type="button" className="wk-row-link wk-plain" onClick={() => view(one.rev)}>
                  Version {one.rev}
                  {one.rev === page.rev ? " (now)" : ""}
                </button>
              </span>
              <span className="wk-soft">
                {shownName(one.by.name)}
                {one.ai ? ", through their AI," : ""} {ago(one.at)} · {one.size.toLocaleString("en-US")} characters
                {one.note ? ` · ${one.note}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function One({ branch, slug, wanted }: { branch: string; slug: string; wanted: string }) {
  const [data, setData] = useState<Read | null>(null);
  const [failed, setFailed] = useState<{ status: number; message: string } | null>(null);
  const [tries, setTries] = useState(0);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const [said, setSaid] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let showing = true;
    ask("GET", readAddress(branch, slug)).then(
      (answer) => {
        if (!showing) return;
        setData(answer);
        setFailed(null);
      },
      (error) => showing && setFailed(error),
    );
    return () => {
      showing = false;
    };
  }, [tries]);

  const tree = useMemo(() => parse(data?.page.body ?? ""), [data?.page.body]);
  const headings = useMemo(() => outline(tree), [tree]);
  // A link to a heading: go to it once the page is drawn.
  useEffect(() => {
    if (!data || editing || !window.location.hash) return;
    let id = window.location.hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // Used as typed.
    }
    document.getElementById(id)?.scrollIntoView();
  }, [data?.page.id, editing]);

  if (failed)
    return (
      <Page title={failed.status === 404 ? "Not written yet" : "Wiki"}>
        {failed.status === 404 ? (
          <Empty title="There is no page here">
            <p>Nobody has written this page, or it is a draft that is not yours, or it was archived.</p>
            <Actions>
              <Button kind="secondary" onClick={() => open(branch ? branchAddress(branch) : "/")}>
                {branch ? "See the branch" : "Front page"}
              </Button>
              {branch && <Button onClick={() => open(newAddress(branch, wanted || slug.replace(/-/g, " ")))}>Write it</Button>}
            </Actions>
          </Empty>
        ) : (
          <Notice kind="error">{failed.message}</Notice>
        )}
      </Page>
    );
  if (!data) return <Page title=" " fill />;

  const { page, can } = data;
  const again = () => setTries((count) => count + 1);
  if (editing)
    return (
      <Editing
        data={data}
        onCancel={() => setEditing(false)}
        onDone={() => {
          setEditing(false);
          again();
        }}
      />
    );

  async function act(sent: Record<string, unknown>, at = `/api/pages/${page.id}/state`, method = "POST") {
    setSaid("");
    try {
      await ask(method, at, sent);
      again();
    } catch (error) {
      setSaid((error as Error).message);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin + pageAddress(page.branch, page.slug));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setSaid("The link could not be copied. Copy it from the address bar.");
    }
  }

  return (
    <Page
      title={page.title}
      fill
      actions={
        <>
          <Button kind="secondary" onClick={() => setHistory(true)}>
            History
          </Button>
          {page.state === "draft" && can.change && (
            <Button kind="secondary" onClick={() => act({ body: page.body, rev: page.rev, post: true }, `/api/pages/${page.id}`, "PUT")}>
              Post
            </Button>
          )}
          {can.change && <Button onClick={() => setEditing(true)}>Edit</Button>}
        </>
      }
    >
      <p className="wk-crumbs">
        <To to={branchAddress(page.branch)} className="wk-quiet">
          {branchName(page)}
        </To>
        <span className="wk-soft"> · {changedLine(page)}</span> <Marks page={page} />
      </p>
      {said && <Notice kind="error">{said}</Notice>}
      {page.state === "draft" && <Notice>This is a draft. Only you see it until you post it.</Notice>}
      {page.archived && <Notice>This page is archived. Only the people who can restore it see it.</Notice>}
      <div className="wk-read">
        <nav className="wk-side wk-tree" aria-label="Pages in this branch">
          <To to={branchAddress(page.branch)} className="wk-side-title">
            {branchName(page)}
          </To>
          <ul>
            {data.siblings.map((one) => (
              <li key={one.id}>
                <To to={pageAddress(one.branch, one.slug)} className={one.id === page.id ? "wk-side-link wk-here" : "wk-side-link"}>
                  {one.title}
                  {one.state === "draft" ? " (draft)" : ""}
                </To>
              </li>
            ))}
          </ul>
          {(!page.branch.startsWith("~") || can.change) && (
            <To to={newAddress(page.branch)} className="wk-side-link wk-add">
              + New page
            </To>
          )}
        </nav>
        <article className="wk-article">
          <Formatted tree={tree} branch={page.branch} links={data.links} />
        </article>
        <aside className="wk-side wk-aside">
          {headings.length > 1 && (
            <>
              <p className="wk-side-title">On this page</p>
              <ul>
                {headings.map((heading) => (
                  <li key={heading.id} style={{ paddingLeft: `${(Math.min(heading.level, 4) - 1) * 12}px` }}>
                    <a className="wk-side-link" href={`#${headingId(heading.id)}`}>
                      {heading.text}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="wk-side-title">Links here</p>
          {data.linksHere.length === 0 ? (
            <p className="wk-soft">No page links to this one yet.</p>
          ) : (
            <ul>
              {data.linksHere.map((one) => (
                <li key={one.id}>
                  <To to={pageAddress(one.branch, one.slug)} className="wk-side-link">
                    {one.title}
                  </To>
                </li>
              ))}
            </ul>
          )}
          <p className="wk-side-title">This page</p>
          <p className="wk-soft">
            Version {page.rev}. {can.why ?? ""}
          </p>
          <div className="wk-side-actions">
            <Button kind="secondary" onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
            {can.lock && (
              <Button kind="secondary" onClick={() => act({ locked: !page.locked })}>
                {page.locked ? "Unlock" : "Lock"}
              </Button>
            )}
            {can.archive && (
              <Button kind="secondary" onClick={() => act({ archived: !page.archived })}>
                {page.archived ? "Restore" : "Archive"}
              </Button>
            )}
          </div>
        </aside>
      </div>
      {history && (
        <History
          data={data}
          onClose={() => setHistory(false)}
          onChanged={() => {
            setHistory(false);
            again();
          }}
        />
      )}
    </Page>
  );
}

export default function PageScreen() {
  const query = useQuery();
  const branch = query.get("b") ?? "";
  const slug = query.get("p") ?? "";
  // Keyed by the page, so moving from one page to another starts the screen afresh.
  return <One key={`${branch}/${slug}`} branch={branch} slug={slug} wanted={query.get("t") ?? ""} />;
}
