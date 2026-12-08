// A page, as the middle of the workspace shows it: read, written, renamed, moved, merged, and
// every version of it. Also the screen for a page not yet written.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button, Dialog, Notice, track } from "@slice/kit";
import { ask, forgetPages, forgetUnsaved, keepUnsaved, readAddress, readPage, unsaved } from "./api.js";
import { Editor, MOST_BODY } from "./editor.tsx";
import { Icon, IconButton } from "./icons.tsx";
import { outline, parse } from "./markdown.js";
import { To, onTold, open, swap } from "./nav.tsx";
import { Formatted, Tag } from "./render.tsx";
import { here, loadIndex, nameTab, openBox, prefer, reveal, setMark, setNote, useWiki } from "./store.js";
import { ago, branchAddress, changedLine, dayName, fillTemplate, pageAddress, shownName, tidyFolder, wordCount } from "./wiki.js";

type Whole = any;
type Read = { page: Whole; can: { change: boolean; why: string | null; archive: boolean; lock: boolean }; linksHere: any[]; links: Record<string, unknown>; siblings: any[]; tags: string[] };
type Version = { rev: number; title: string; by: { name: string }; ai: boolean; at: string; note: string; size: number };

export const branchName = (page: { branch: string; branchName: string }, mine?: string) =>
  page.branch === mine ? "My branch" : page.branch.startsWith("~") ? `${shownName(page.branchName)}'s branch` : page.branchName;

/** Tells the bar along the bottom how long the words are, and whether they are saved. */
const count = (body: string, state: string) =>
  window.dispatchEvent(new CustomEvent("wiki:count", { detail: { words: wordCount(body), characters: body.length, state } }));

export function Actions({ children }: { children: ReactNode }) {
  return <div className="wk-actions">{children}</div>;
}

/** The pages kept in a folder named Templates, offered to put into the page being written. */
export function chooseTemplate(index: any, title: string) {
  const templates = (index?.pages ?? []).filter((page: any) => /^templates(\/|$)/i.test(page.folder));
  openBox({
    title: "Insert a template",
    placeholder: templates.length > 0 ? "Choose a template…" : "No templates yet: keep them in a folder named Templates",
    choices: templates.map((page: any) => ({
      id: page.id,
      label: page.title,
      hint: page.branch,
      run: () =>
        readPage(page.branch, page.slug).then((answer: any) => window.dispatchEvent(new CustomEvent("wiki:insert", { detail: fillTemplate(answer.page.body, title) })), () => null),
    })),
  });
}

/** The editor for a page that exists. A save that meets someone else's change stops to ask. */
function Editing({ data, onDone, onCancel }: { data: Read; onDone: (page: Whole) => void; onCancel: () => void }) {
  const { page } = data;
  const { prefs, index } = useWiki();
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
    const timer = setTimeout(() => count(body, changed ? "Not saved" : "Editing"), 200);
    return () => clearTimeout(timer);
  }, [title, body, base]);
  // Closing the tab with words unsaved asks first.
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  useEffect(() => onTold((what) => what === "template" && chooseTemplate(index, title)));

  async function save(more: Record<string, unknown> = {}, from = base) {
    if (busy) return;
    setBusy(true);
    setSaid("");
    try {
      const answer = await ask("PUT", `/api/pages/${page.id}`, { title, body, rev: from, note, ...more });
      forgetUnsaved(page.id);
      track("page_saved");
      onDone(answer.page);
      return;
    } catch (failed) {
      const refusal = failed as Error & { status: number };
      // Someone saved first. Their version is fetched so the person can choose.
      const latest = refusal.status === 409 && /changed this page/.test(refusal.message) ? await ask("GET", readAddress(page.branch, page.slug)).catch(() => null) : null;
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
  const ready = !busy && Boolean(title.trim()) && body.length <= MOST_BODY;
  return (
    <div className="wk-note wk-note-editing">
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
      <input
        className="wk-title-input"
        aria-label="Title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={200}
        placeholder="Title"
        title="A new title is a new name. Links to the old name still lead here."
      />
      <Editor
        body={body}
        onBody={setBody}
        branch={page.branch}
        links={data.links}
        split={prefs.split}
        onSave={() => ready && !theirs && save()}
        beside={theirs && comparing ? { title: `${shownName(theirs.by.name)}'s version`, children: <Formatted source={theirs.body} branch={page.branch} links={data.links} /> } : null}
        tools={
          <>
            <IconButton icon="split" label="Show the page beside the words" on={prefs.split} size={16} onClick={() => prefer({ split: !prefs.split })} />
            <input className="wk-input wk-why" aria-label="What changed (optional)" placeholder="What changed (optional)" value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
            <Button kind="secondary" onClick={cancel}>
              Cancel
            </Button>
            {draft && (
              <Button kind="secondary" disabled={!ready} onClick={() => save()}>
                Save draft
              </Button>
            )}
            <Button disabled={!ready || Boolean(theirs)} onClick={() => save(draft ? { post: true } : {})}>
              {draft ? "Post" : "Save"}
            </Button>
          </>
        }
      />
    </div>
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
      (answer: any) => showing && setVersions(answer.versions),
      (failed: Error) => showing && setSaid(failed.message),
    );
    return () => {
      showing = false;
    };
  }, []);

  const view = (rev: number) => ask("GET", `/api/pages/${page.id}/history/${rev}`).then(setShown, (failed: Error) => setSaid(failed.message));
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
        <ul className="wk-versions">
          {(versions ?? []).map((one) => (
            <li key={one.rev}>
              <button type="button" className="wk-textbutton" onClick={() => view(one.rev)}>
                Version {one.rev}
                {one.rev === page.rev ? " (now)" : ""}
              </button>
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

/** The row above a page: back and forward, where the page is, and what can be done with it. */
export function Bar({ crumbs, children }: { crumbs: ReactNode; children?: ReactNode }) {
  return (
    <div className="wk-bar">
      <span className="wk-bar-move">
        <IconButton icon="back" label="Back" size={16} onClick={() => window.history.back()} />
        <IconButton icon="forward" label="Forward" size={16} onClick={() => window.history.forward()} />
      </span>
      <span className="wk-crumbs">{crumbs}</span>
      <span className="wk-bar-tools">{children}</span>
    </div>
  );
}

export function Note({ branch, slug }: { branch: string; slug: string }) {
  const { index, wiki } = useWiki();
  const [data, setData] = useState<Read | null>(null);
  const [failed, setFailed] = useState<{ status: number; message: string } | null>(null);
  const [tries, setTries] = useState(0);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const [menu, setMenu] = useState(false);
  const [said, setSaid] = useState("");
  const [copied, setCopied] = useState(false);
  const menuBox = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    let showing = true;
    ask("GET", readAddress(branch, slug)).then(
      (answer: Read) => {
        if (!showing) return;
        const tree = parse(answer.page.body);
        setData(answer);
        setFailed(null);
        setNote({ data: answer, outline: outline(tree) });
        // An old name or an alias brought the person here: the address becomes the page's own.
        const address = pageAddress(answer.page.branch, answer.page.slug);
        if (answer.page.slug !== slug || (answer.page.branch !== branch && branch !== "mine")) swap(address + window.location.hash);
        nameTab(here(), answer.page.title);
        count(answer.page.body, "");
        // Words left unsaved here are picked up where they were left.
        const left = unsaved(answer.page.id);
        if (left && left.rev === answer.page.rev && answer.can.change && (left.body !== answer.page.body || left.title !== answer.page.title)) setEditing(true);
        const part = window.location.hash.slice(1);
        if (part) setTimeout(() => document.getElementById(decodeURIComponent(part))?.scrollIntoView(), 50);
      },
      (refusal: Error & { status: number }) => showing && setFailed({ status: refusal.status, message: refusal.message }),
    );
    return () => {
      showing = false;
    };
  }, [branch, slug, tries]);
  useEffect(() => () => setNote(null), []);
  useEffect(() => {
    if (!menu) return;
    const away = (event: MouseEvent) => !menuBox.current?.contains(event.target as Node) && setMenu(false);
    const key = (event: KeyboardEvent) => event.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);

  const reload = () => {
    forgetPages();
    loadIndex();
    setTries((now) => now + 1);
  };
  const page = data?.page;
  async function change(does: () => Promise<unknown>) {
    setSaid("");
    setMenu(false);
    try {
      await does();
      reload();
    } catch (refusal) {
      setSaid((refusal as Error).message);
    }
  }
  const state = (values: Record<string, boolean>) => change(() => ask("POST", `/api/pages/${page.id}/state`, values));
  const marked = Boolean(page && wiki?.marks.has(page.id));

  function startEdit() {
    if (!data) return;
    if (data.can.change) setEditing(true);
    else setSaid(data.can.why ?? "You cannot change this page.");
  }
  function move() {
    const folders = new Set<string>((index?.pages ?? []).filter((one: any) => one.branch === page.branch && one.folder).map((one: any) => one.folder));
    openBox({
      title: `Move ${page.title} to a folder`,
      placeholder: "Choose a folder, or type a new one…",
      choices: [
        { id: "", label: "No folder", hint: branchName(page, index?.mine), run: () => change(() => ask("POST", `/api/pages/${page.id}/move`, { folder: "" })) },
        ...[...folders].sort().map((folder) => ({ id: folder, label: folder, run: () => change(() => ask("POST", `/api/pages/${page.id}/move`, { folder })).then(() => reveal(page.branch, folder)) })),
      ],
      free: (typed: string) => {
        const folder = tidyFolder(typed);
        return folder && !folders.has(folder) ? { id: `new ${folder}`, label: folder, hint: "A new folder", run: () => change(() => ask("POST", `/api/pages/${page.id}/move`, { folder })).then(() => reveal(page.branch, folder)) } : null;
      },
    });
  }
  function merge() {
    openBox({
      title: `Merge ${page.title} into another page`,
      placeholder: "Choose the page that takes these words…",
      choices: (index?.pages ?? [])
        .filter((one: any) => one.id !== page.id)
        .map((one: any) => ({
          id: one.id,
          label: one.title,
          hint: one.branch,
          run: async () => {
            try {
              await ask("POST", `/api/pages/${page.id}/merge`, { into: one.id });
              forgetPages();
              loadIndex();
              open(pageAddress(one.branch, one.slug));
            } catch (refusal) {
              setSaid((refusal as Error).message);
            }
          },
        })),
    });
  }
  async function copy() {
    setMenu(false);
    try {
      await navigator.clipboard.writeText(window.location.origin + pageAddress(page.branch, page.slug));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setSaid("The link could not be copied. Copy it from the address above.");
    }
  }
  useEffect(() =>
    onTold((what) => {
      if (what === "reload") return reload();
      if (!data) return;
      if (what === "edit") return editing ? null : startEdit();
      if (what === "read") return setEditing(false);
      if (what === "toggle") return editing ? setEditing(false) : startEdit();
      if (what === "history") return setHistory(true);
      if (what === "move") return data.can.change ? move() : setSaid(data.can.why ?? "");
      if (what === "merge") return merge();
      if (what === "copy") return void copy();
      if (what === "mark") return void setMark(page.id, !marked);
    }),
  );

  if (failed)
    return (
      <div className="wk-view">
        <Bar crumbs={<To to={branchAddress(branch)} className="wk-crumb">{branch}</To>} />
        <div className="wk-note">
          {failed.status === 404 ? (
            <div className="wk-nothing">
              <h1 className="wk-title">{slug.replace(/-/g, " ")}</h1>
              <p>Nobody has written this page, or it is a draft that is not yours, or it was archived.</p>
              <Actions>
                <Button onClick={() => open(`/new?b=${encodeURIComponent(branch)}&t=${encodeURIComponent(slug.replace(/-/g, " "))}`)}>Write it</Button>
                <Button kind="secondary" onClick={() => open(branchAddress(branch))}>
                  See the branch
                </Button>
              </Actions>
            </div>
          ) : (
            <Notice kind="error">
              {failed.message}{" "}
              <button type="button" className="wk-textbutton" onClick={() => setTries(tries + 1)}>
                Try again
              </button>
            </Notice>
          )}
        </div>
      </div>
    );
  if (!data || !page) return <div className="wk-view" aria-busy="true" />;

  const crumbs = (
    <>
      <To to={branchAddress(page.branch)} className="wk-crumb">
        {branchName(page, index?.mine)}
      </To>
      {page.folder.split("/").filter(Boolean).map((part: string, at: number) => (
        <span key={at} className="wk-crumb wk-crumb-folder">
          {part}
        </span>
      ))}
      <span className="wk-crumb wk-crumb-here">{page.title}</span>
    </>
  );
  return (
    <div className="wk-view">
      <Bar crumbs={crumbs}>
        {copied && <span className="wk-soft wk-small">Link copied</span>}
        <IconButton icon="star" label={marked ? "Remove the bookmark" : "Bookmark this page"} on={marked} size={16} onClick={() => setMark(page.id, !marked)} />
        {editing ? (
          <IconButton icon="book" label="Read (the words you changed stay until you save or cancel)" size={16} onClick={() => setEditing(false)} />
        ) : (
          <IconButton icon="pencil" label={data.can.change ? "Edit" : (data.can.why ?? "You cannot change this page")} size={16} onClick={startEdit} />
        )}
        <span className="wk-menu-holder" ref={menuBox}>
          <IconButton icon="more" label="More" size={16} aria-expanded={menu} onClick={() => setMenu(!menu)} />
          {menu && (
            <ul className="wk-menu" role="menu">
              {data.can.change && (
                <li>
                  <button type="button" role="menuitem" onClick={() => (setMenu(false), setEditing(true))}>
                    Rename
                  </button>
                </li>
              )}
              {data.can.change && (
                <li>
                  <button type="button" role="menuitem" onClick={() => (setMenu(false), move())}>
                    Move to a folder
                  </button>
                </li>
              )}
              {data.can.archive && !page.archived && (
                <li>
                  <button type="button" role="menuitem" onClick={() => (setMenu(false), merge())}>
                    Merge into another page
                  </button>
                </li>
              )}
              <li>
                <button type="button" role="menuitem" onClick={() => (setMenu(false), setHistory(true))}>
                  History
                </button>
              </li>
              <li>
                <button type="button" role="menuitem" onClick={copy}>
                  Copy link
                </button>
              </li>
              {data.can.lock && (
                <li>
                  <button type="button" role="menuitem" onClick={() => state({ locked: !page.locked })}>
                    {page.locked ? "Unlock" : "Lock"}
                  </button>
                </li>
              )}
              {data.can.archive && (
                <li>
                  <button type="button" role="menuitem" onClick={() => state({ archived: !page.archived })}>
                    {page.archived ? "Restore" : "Archive"}
                  </button>
                </li>
              )}
            </ul>
          )}
        </span>
      </Bar>
      {said && (
        <div className="wk-said">
          <Notice kind="error">{said}</Notice>
        </div>
      )}
      {editing ? (
        <Editing
          key={`${page.id} ${page.rev}`}
          data={data}
          onCancel={() => setEditing(false)}
          onDone={(saved) => {
            setEditing(false);
            // A new title is a new name, and so a new address.
            if (saved.slug !== page.slug) swap(pageAddress(saved.branch, saved.slug));
            reload();
          }}
        />
      ) : (
        <div className="wk-scroll">
          <article className="wk-note">
            {page.archived && (
              <Notice>
                This page is archived. Only the people who can restore it see it.{" "}
                {data.can.archive && (
                  <button type="button" className="wk-textbutton" onClick={() => state({ archived: false })}>
                    Restore it
                  </button>
                )}
              </Notice>
            )}
            {page.state === "draft" && !page.archived && <Notice>A draft. Only you can see it. Edit it and choose Post when it is ready.</Notice>}
            <h1 className="wk-title">{page.title}</h1>
            <p className="wk-byline">
              {changedLine(page)}
              {page.locked && (
                <span className="wk-badge">
                  <Icon name="lock" size={11} /> locked
                </span>
              )}
              {page.state === "draft" && <span className="wk-badge">draft</span>}
            </p>
            <Formatted source={page.body} branch={page.branch} links={data.links} />
            {data.tags.length > 0 && (
              <p className="wk-note-tags">
                {data.tags.map((tag) => (
                  <Tag key={tag} name={tag} />
                ))}
              </p>
            )}
          </article>
        </div>
      )}
      {history && (
        <History
          data={data}
          onClose={() => setHistory(false)}
          onChanged={() => {
            setHistory(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

/** The screen for a page that is not written yet. */
export function NewNote({ branch, title: wanted, folder: within }: { branch: string; title: string; folder: string }) {
  const { index, prefs } = useWiki();
  const kept = useMemo(() => {
    const found = unsaved("new");
    return found && (!wanted || found.title === wanted) && (found.body || found.title) ? found : null;
  }, []);
  const [title, setTitle] = useState<string>(kept?.title ?? wanted);
  const [body, setBody] = useState<string>(kept?.body ?? "");
  const [where, setWhere] = useState(branch);
  const [folder, setFolder] = useState(within);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const places = (index?.branches ?? []).filter((one: any) => !one.archived && (one.kind === "shared" || one.slug === index.mine));
  const chosen = where === "mine" ? index?.mine : where;
  const folders = [...new Set<string>((index?.pages ?? []).filter((one: any) => one.branch === chosen && one.folder).map((one: any) => one.folder))].sort();

  useEffect(() => {
    nameTab(here(), "New page");
    setNote(null);
  }, []);
  useEffect(() => {
    if (title || body) keepUnsaved("new", { title, body, rev: 0 });
    const timer = setTimeout(() => count(body, "Not saved"), 200);
    return () => clearTimeout(timer);
  }, [title, body]);
  // A daily note starts from the page named "Daily note" in a Templates folder, when there is one.
  useEffect(() => {
    if (kept || body || wanted !== dayName() || !index) return;
    const template = index.pages.find((page: any) => /^templates(\/|$)/i.test(page.folder) && page.slug === "daily-note");
    if (template) readPage(template.branch, template.slug).then((answer: any) => setBody((now) => now || fillTemplate(answer.page.body, wanted)), () => null);
  }, [index]);
  useEffect(() => onTold((what) => what === "template" && chooseTemplate(index, title)));

  async function save(draft: boolean) {
    if (busy) return;
    setBusy(true);
    setSaid("");
    try {
      const { page } = await ask("POST", "/api/pages", { branch: where, title, body, folder: tidyFolder(folder), draft });
      forgetUnsaved("new");
      forgetPages();
      loadIndex();
      track("page_saved");
      reveal(page.branch, page.folder);
      swap(pageAddress(page.branch, page.slug));
    } catch (refusal) {
      setSaid((refusal as Error).message);
      setBusy(false);
    }
  }
  const ready = !busy && Boolean(title.trim()) && body.length <= MOST_BODY;
  return (
    <div className="wk-view">
      <Bar crumbs={<span className="wk-crumb wk-crumb-here">New page</span>} />
      <div className="wk-note wk-note-editing">
        {said && <Notice kind="error">{said}</Notice>}
        {kept && !said && <Notice>These are words you wrote before and did not save. Cancel drops them.</Notice>}
        <input className="wk-title-input" aria-label="Title" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} placeholder="Title" />
        <div className="wk-where">
          <label>
            <span>Branch</span>
            <select value={chosen ?? ""} onChange={(event) => setWhere(event.target.value)} aria-label="Branch">
              {places.map((one: any) => (
                <option key={one.slug} value={one.slug}>
                  {one.slug === index.mine ? "My branch" : one.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Folder</span>
            <input className="wk-input" list="wk-folders" value={folder} onChange={(event) => setFolder(event.target.value)} placeholder="None" aria-label="Folder (optional)" maxLength={120} />
            <datalist id="wk-folders">
              {folders.map((one) => (
                <option key={one} value={one} />
              ))}
            </datalist>
          </label>
        </div>
        <Editor
          body={body}
          onBody={setBody}
          branch={chosen ?? branch}
          split={prefs.split}
          onSave={() => ready && save(false)}
          tools={
            <>
              <IconButton icon="split" label="Show the page beside the words" on={prefs.split} size={16} onClick={() => prefer({ split: !prefs.split })} />
              <Button
                kind="secondary"
                onClick={() => {
                  forgetUnsaved("new");
                  window.history.back();
                }}
              >
                Cancel
              </Button>
              <Button kind="secondary" disabled={!ready} onClick={() => save(true)}>
                Save as draft
              </Button>
              <Button disabled={!ready} onClick={() => save(false)}>
                Post
              </Button>
            </>
          }
        />
      </div>
    </div>
  );
}
