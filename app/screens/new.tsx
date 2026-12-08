// Writing a page that does not exist yet, at /new?b=<branch>&t=<title>. A [[link]] to a page
// nobody has written leads here with both filled in.
import { useEffect, useState } from "react";
import { Button, Field, Notice, Page, Select, track } from "@slice/kit";
import { ask, forgetUnsaved, keepUnsaved, unsaved } from "../parts/api.js";
import { Editor } from "../parts/editor.tsx";
import { branchLabel } from "../parts/lists.tsx";
import type { Branch } from "../parts/lists.tsx";
import { open, useQuery } from "../parts/nav.tsx";
import { pageAddress } from "../parts/wiki.js";

const KEPT = "new";

export default function New() {
  const query = useQuery();
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [mine, setMine] = useState("");
  const [branch, setBranch] = useState(query.get("b") ?? "");
  const [title, setTitle] = useState(query.get("t") ?? "");
  const [body, setBody] = useState("");
  const [said, setSaid] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let showing = true;
    ask("GET", "/api/home").then(
      (front) => {
        if (!showing) return;
        // Where this person can write: every shared branch, and their own.
        const open = front.branches.filter((one: Branch) => !one.archived && (one.kind === "shared" || one.slug === front.mine));
        setBranches(open);
        setMine(front.mine);
        setBranch((chosen) => (open.some((one: Branch) => one.slug === chosen) ? chosen : front.mine));
      },
      (failed) => showing && setSaid(failed.message),
    );
    // Words from a page that was being written here and never saved.
    const kept = unsaved(KEPT);
    if (kept && !query.get("t")) {
      setTitle(kept.title ?? "");
      setBody(kept.body);
      setNote("These are words you wrote here before and did not save.");
    }
    return () => {
      showing = false;
    };
  }, []);
  useEffect(() => {
    if (body.trim() || title.trim()) keepUnsaved(KEPT, { title, body });
  }, [title, body]);

  async function save(draft: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const { page } = await ask("POST", "/api/pages", { branch, title, body, draft });
      forgetUnsaved(KEPT);
      track("page_saved");
      open(pageAddress(page.branch, page.slug));
    } catch (failed) {
      setSaid((failed as Error).message);
      setBusy(false);
    }
  }

  const personal = branch === mine;
  return (
    <Page
      title="New page"
      fill
      actions={
        <>
          <Button kind="secondary" onClick={() => window.history.back()}>
            Cancel
          </Button>
          <Button kind="secondary" disabled={busy || !title.trim()} onClick={() => save(true)}>
            Save as draft
          </Button>
          <Button disabled={busy || !title.trim()} onClick={() => save(false)}>
            Post
          </Button>
        </>
      }
    >
      {said && <Notice kind="error">{said}</Notice>}
      {note && !said && <Notice>{note}</Notice>}
      <div className="wk-head-fields">
        <Field label="Title" value={title} onChange={setTitle} maxLength={200} autoFocus />
        <Select
          label="Branch"
          value={branch}
          onChange={setBranch}
          options={(branches ?? []).map((one) => ({ value: one.slug, label: branchLabel(one, one.slug === mine) }))}
          note={personal ? "Only you can change what you post here." : "Anyone can improve a page in a shared branch."}
        />
      </div>
      <Editor body={body} onBody={setBody} branch={branch} onSave={() => title.trim() && save(true)} />
      <p className="wk-soft">A draft is seen by you alone until you post it.</p>
    </Page>
  );
}
