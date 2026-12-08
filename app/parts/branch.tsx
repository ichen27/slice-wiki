// A branch's own page: what it is for and what is in it. And the box for starting a branch.
import { useEffect, useState } from "react";
import { Button, Dialog, Field, Notice, TextArea } from "@slice/kit";
import { ask, forgetPages } from "./api.js";
import { To, open } from "./nav.tsx";
import { Actions } from "./note.tsx";
import { here, loadIndex, nameTab, reveal, setNote, useWiki } from "./store.js";
import { branchAddress, changedLine, newAddress, pageAddress, plural } from "./wiki.js";

export function NewBranch({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  async function make() {
    setBusy(true);
    setSaid("");
    try {
      const { branch } = await ask("POST", "/api/branches", { name, about });
      await loadIndex();
      reveal(branch.slug);
      onClose();
      open(branchAddress(branch.slug));
    } catch (refusal) {
      setSaid((refusal as Error).message);
      setBusy(false);
    }
  }
  return (
    <Dialog open title="Start a branch" onClose={onClose}>
      <p className="wk-soft">A branch is a shared part of the wiki for one subject, such as Recruiting. Anyone can add pages to it.</p>
      {said && <Notice kind="error">{said}</Notice>}
      <Field label="Name" value={name} onChange={setName} maxLength={60} autoFocus />
      <TextArea label="What it is for (optional)" value={about} onChange={setAbout} rows={2} maxLength={300} />
      <Actions>
        <Button kind="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={busy || !name.trim()} onClick={make}>
          Start the branch
        </Button>
      </Actions>
    </Dialog>
  );
}

export function BranchView({ slug }: { slug: string }) {
  const { index } = useWiki();
  const [data, setData] = useState<any>(null);
  const [said, setSaid] = useState("");
  const [tries, setTries] = useState(0);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  useEffect(() => {
    let showing = true;
    setNote(null);
    ask("GET", `/api/branches/${encodeURIComponent(slug)}`).then(
      (answer: any) => {
        if (!showing) return;
        setData(answer);
        setSaid("");
        nameTab(here(), answer.branch.slug === index?.mine ? "My branch" : answer.branch.name);
      },
      (refusal: Error) => showing && setSaid(refusal.message),
    );
    return () => {
      showing = false;
    };
  }, [slug, tries]);
  if (!data) return <div className="wk-view">{said && <div className="wk-note"><Notice kind="error">{said}</Notice></div>}</div>;
  const { branch, pages, archived, can } = data;
  const own = branch.slug === index?.mine;
  const shared = branch.kind === "shared";
  async function change(values: Record<string, unknown>) {
    setSaid("");
    try {
      await ask("PATCH", `/api/branches/${encodeURIComponent(branch.slug)}`, values);
      setEditing(false);
      forgetPages();
      loadIndex();
      setTries(tries + 1);
    } catch (refusal) {
      setSaid((refusal as Error).message);
    }
  }
  const restore = (id: string) =>
    ask("POST", `/api/pages/${id}/state`, { archived: false }).then(
      () => (loadIndex(), setTries(tries + 1)),
      (refusal: Error) => setSaid(refusal.message),
    );
  return (
    <div className="wk-view">
      <div className="wk-scroll">
        <div className="wk-note">
          {said && <Notice kind="error">{said}</Notice>}
          {branch.archived && <Notice>This branch is archived. Only the people who run the wiki see it.</Notice>}
          <h1 className="wk-title">{own ? "My branch" : shared ? branch.name : `${branch.name}'s branch`}</h1>
          <p className="wk-byline">
            {shared ? "A shared branch. Anyone can add pages and change them." : own ? "Your own branch. Only you can post here, and everyone can read what you post." : "A personal branch. Only its owner writes here."}
            {" · "}
            {plural(pages.length, "page")}
          </p>
          {branch.about && <p>{branch.about}</p>}
          <Actions>
            {can.add && <Button onClick={() => open(newAddress(branch.slug))}>New page</Button>}
            {can.manage && (
              <Button
                kind="secondary"
                onClick={() => {
                  setName(branch.name);
                  setAbout(branch.about);
                  setEditing(true);
                }}
              >
                {shared ? "Rename or describe" : "Describe"}
              </Button>
            )}
            {can.manage && shared && (
              <Button kind="secondary" onClick={() => change({ archived: !branch.archived })}>
                {branch.archived ? "Restore the branch" : "Archive the branch"}
              </Button>
            )}
          </Actions>
          <ul className="wk-pagelist">
            {pages.map((page: any) => (
              <li key={page.id}>
                <To to={pageAddress(page.branch, page.slug)} className="wk-link" page={`${page.branch}/${page.slug}`}>
                  {page.title}
                </To>
                {page.state === "draft" && <span className="wk-badge">draft</span>}
                <span className="wk-soft">
                  {page.folder ? `${page.folder} · ` : ""}
                  {changedLine(page)}
                </span>
              </li>
            ))}
          </ul>
          {pages.length === 0 && <p className="wk-soft">Nothing is written here yet.</p>}
          {archived.length > 0 && (
            <>
              <h2 className="wk-h3">Archived</h2>
              <ul className="wk-pagelist">
                {archived.map((page: any) => (
                  <li key={page.id}>
                    <span>{page.title}</span>
                    <button type="button" className="wk-textbutton" onClick={() => restore(page.id)}>
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
      {editing && (
        <Dialog open title={shared ? "Rename or describe this branch" : "Describe your branch"} onClose={() => setEditing(false)}>
          {shared && <Field label="Name" value={name} onChange={setName} maxLength={60} note="The branch's address stays the same, so links to its pages keep working." />}
          <TextArea label="What it is for" value={about} onChange={setAbout} rows={2} maxLength={300} />
          <Actions>
            <Button kind="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button onClick={() => change(shared ? { name, about } : { about })}>Save</Button>
          </Actions>
        </Dialog>
      )}
    </div>
  );
}
