// Rows of pages and the screen for one branch, shared by the screens that list pages.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Badge, Button, Dialog, Empty, Field, Notice, Page, Section, TextArea } from "@slice/kit";
import { ask } from "./api.js";
import { To, open } from "./nav.tsx";
import { branchAddress, changedLine, newAddress, pageAddress, plural, shownName } from "./wiki.js";

export type Brief = {
  id: string;
  branch: string;
  branchName: string;
  slug: string;
  title: string;
  state: "draft" | "posted";
  rev: number;
  locked: boolean;
  archived: boolean;
  by: { id: string; name: string };
  at: string;
  ai: boolean;
  postedAt: string | null;
};
export type Branch = {
  slug: string;
  name: string;
  about: string;
  kind: "shared" | "personal";
  owner: { id: string; name: string } | null;
  archived: boolean;
  pages: number;
  at: string | null;
};

/** What a branch is called where it is listed: a personal one by whose it is. */
export const branchLabel = (branch: { kind?: string; name: string }, mine = false) =>
  branch.kind === "personal" ? (mine ? "My branch" : `${shownName(branch.name)}'s branch`) : branch.name;

/** The small marks beside a page's title: a draft, a locked page, an archived one. */
export function Marks({ page }: { page: { state: string; locked: boolean; archived: boolean } }) {
  return (
    <>
      {page.state === "draft" && <Badge kind="pending">Draft</Badge>}
      {page.locked && <Badge>Locked</Badge>}
      {page.archived && <Badge>Archived</Badge>}
    </>
  );
}

/** Pages, one to a row: the title, where it is, and who changed it when. */
export function PageRows({ pages, where = true }: { pages: Brief[]; where?: boolean }) {
  return (
    <ul className="wk-rows">
      {pages.map((page) => (
        <li key={page.id}>
          <span className="wk-row-title">
            <To to={pageAddress(page.branch, page.slug)} className="wk-row-link">
              {page.title}
            </To>
            <Marks page={page} />
          </span>
          <span className="wk-soft">
            {where && (
              <>
                <To to={branchAddress(page.branch)} className="wk-quiet">
                  {page.branch.startsWith("~") ? `${shownName(page.branchName)}'s branch` : page.branchName}
                </To>
                {" · "}
              </>
            )}
            {changedLine(page)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A dialog's row of buttons. */
export const Actions = ({ children }: { children?: ReactNode }) => <div className="wk-actions">{children}</div>;

/** One branch: what it is for and its pages. `slug` is its name in addresses, or "mine". */
export function BranchView({ slug }: { slug: string }) {
  const [data, setData] = useState<{ branch: Branch; pages: Brief[]; archived: Brief[]; can: { add: boolean; manage: boolean } } | null>(null);
  const [failed, setFailed] = useState<{ status: number; message: string } | null>(null);
  const [tries, setTries] = useState(0);
  const [managing, setManaging] = useState(false);
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let showing = true;
    ask("GET", `/api/branches/${encodeURIComponent(slug)}`).then(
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
  }, [slug, tries]);

  if (failed)
    return (
      <Page title={failed.status === 404 ? "Branch not found" : "Wiki"}>
        {failed.status === 404 ? (
          <Empty title="There is no branch here">
            <p>It may have been archived, or the link may be mistyped.</p>
            <To to="/">Back to the wiki's front page</To>
          </Empty>
        ) : (
          <Notice kind="error">{failed.message}</Notice>
        )}
      </Page>
    );
  if (!data) return <Page title=" " />;

  const { branch, pages, archived, can } = data;
  const personal = branch.kind === "personal";
  const own = personal && can.add;

  function manage() {
    setName(branch.name);
    setAbout(branch.about);
    setSaid("");
    setManaging(true);
  }
  async function change(sent: Record<string, unknown>) {
    setBusy(true);
    try {
      await ask("PATCH", `/api/branches/${encodeURIComponent(branch.slug)}`, sent);
      setManaging(false);
      setTries((count) => count + 1);
    } catch (error) {
      setSaid((error as Error).message);
    }
    setBusy(false);
  }
  async function restore(page: Brief) {
    try {
      await ask("POST", `/api/pages/${page.id}/state`, { archived: false });
      setTries((count) => count + 1);
    } catch (error) {
      setSaid((error as Error).message);
    }
  }

  return (
    <Page
      title={branchLabel(branch, own)}
      actions={
        <>
          {can.manage && (
            <Button kind="secondary" onClick={manage}>
              {personal ? "Describe" : "Manage"}
            </Button>
          )}
          {can.add && <Button onClick={() => open(newAddress(branch.slug))}>{personal ? "New post" : "New page"}</Button>}
        </>
      }
    >
      {branch.archived && <Notice>This branch is archived. Only the people who run the wiki see it, and nothing in it can be changed.</Notice>}
      {said && !managing && <Notice kind="error">{said}</Notice>}
      <p className="wk-lede">
        {branch.about || (personal ? (own ? "Your own branch. Only you can post here, and everyone can read what you post." : "A personal branch. Only its owner posts here.") : "A shared branch. Anyone can add a page or improve one.")}
      </p>
      {pages.length === 0 ? (
        <Empty title={personal ? "Nothing posted yet" : "No pages yet"}>
          <p>{can.add ? (personal ? "Write your first post. A draft stays private until you post it." : "Write the first page in this branch.") : "Check back later."}</p>
        </Empty>
      ) : (
        <Section title={plural(pages.length, personal ? "post" : "page")}>
          <PageRows pages={pages} where={false} />
        </Section>
      )}
      {archived.length > 0 && (
        <Section title="Archived">
          <ul className="wk-rows">
            {archived.map((page) => (
              <li key={page.id}>
                <span className="wk-row-title">
                  <To to={pageAddress(page.branch, page.slug)} className="wk-row-link">
                    {page.title}
                  </To>
                </span>
                <Button kind="secondary" onClick={() => restore(page)}>
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Dialog open={managing} title={personal ? "Describe your branch" : "Manage this branch"} onClose={() => setManaging(false)}>
        {said && <Notice kind="error">{said}</Notice>}
        {!personal && <Field label="Name" value={name} onChange={setName} maxLength={60} note="Links to its pages keep working when the name changes." />}
        <TextArea label="What it is for" value={about} onChange={setAbout} maxLength={300} rows={3} />
        <Actions>
          {!personal && (
            <Button kind="secondary" disabled={busy} onClick={() => change({ archived: !branch.archived })}>
              {branch.archived ? "Bring it back" : "Archive this branch"}
            </Button>
          )}
          <Button disabled={busy} onClick={() => change(personal ? { about } : { name, about })}>
            Save
          </Button>
        </Actions>
      </Dialog>
    </Page>
  );
}
