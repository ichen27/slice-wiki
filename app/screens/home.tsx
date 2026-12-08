// The front page: what changed lately, what people posted in their own branches, and the
// branches themselves.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Button, Dialog, Empty, Field, Notice, Page, Section, TextArea } from "@slice/kit";
import { ask } from "../parts/api.js";
import { Actions, PageRows, branchLabel } from "../parts/lists.tsx";
import type { Branch, Brief } from "../parts/lists.tsx";
import { To, open } from "../parts/nav.tsx";
import { ago, branchAddress, newAddress, plural, searchAddress } from "../parts/wiki.js";

type Front = { me: { id: string }; mine: string; branches: Branch[]; recent: Brief[]; posts: Brief[]; drafts: Brief[] };

export default function Home() {
  const [front, setFront] = useState<Front | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [words, setWords] = useState("");
  // The dialog for a new branch.
  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [refused, setRefused] = useState("");
  const [busy, setBusy] = useState(false);

  // Read when the screen opens, and again when the person comes back to this tab, since other
  // people write while they are away.
  useEffect(() => {
    let showing = true;
    ask("GET", "/api/home").then(
      (answer) => {
        if (!showing) return;
        setFront(answer);
        setError("");
      },
      (failed) => showing && setError(failed.message),
    );
    return () => {
      showing = false;
    };
  }, [tries]);
  useEffect(() => {
    const again = () => document.visibilityState === "visible" && setTries((count) => count + 1);
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, []);

  function find(event: FormEvent) {
    event.preventDefault();
    if (words.trim()) open(searchAddress(words.trim()));
  }
  async function make() {
    setBusy(true);
    try {
      const { branch } = await ask("POST", "/api/branches", { name, about });
      setMaking(false);
      open(branchAddress(branch.slug));
    } catch (failed) {
      setRefused((failed as Error).message);
    }
    setBusy(false);
  }

  const shared = front?.branches.filter((branch) => branch.kind === "shared") ?? [];
  const personal = front?.branches.filter((branch) => branch.kind === "personal") ?? [];
  const card = (branch: Branch) => (
    <To key={branch.slug} to={branchAddress(branch.slug)} className="wk-card">
      <strong>{branchLabel(branch, branch.slug === front?.mine)}</strong>
      {branch.about && <span className="wk-soft wk-clip">{branch.about}</span>}
      <span className="wk-soft">
        {plural(branch.pages, branch.kind === "personal" ? "post" : "page")}
        {branch.at ? ` · changed ${ago(branch.at)}` : ""}
        {branch.archived ? " · archived" : ""}
      </span>
    </To>
  );

  return (
    <Page
      title="Wiki"
      actions={
        <>
          <Button
            kind="secondary"
            onClick={() => {
              setName("");
              setAbout("");
              setRefused("");
              setMaking(true);
            }}
          >
            New branch
          </Button>
          <Button onClick={() => open(newAddress(""))}>New page</Button>
        </>
      }
    >
      {error && <Notice kind="error">{error}</Notice>}
      <form className="wk-find" role="search" onSubmit={find}>
        <input type="search" aria-label="Search the wiki" placeholder="Search the wiki" value={words} onChange={(event) => setWords(event.target.value)} />
        <Button kind="secondary" type="submit">
          Search
        </Button>
      </form>
      {front && front.drafts.length > 0 && (
        <Section title="Your drafts">
          <PageRows pages={front.drafts} />
        </Section>
      )}
      {front && front.recent.length === 0 && (
        <Empty title="Nothing is written yet">
          <p>Start a branch for a subject, such as Recruiting or Client playbooks, and write its first page. Or post in your own branch.</p>
        </Empty>
      )}
      {front && front.recent.length > 0 && (
        <Section title="Recent changes">
          <PageRows pages={front.recent} />
        </Section>
      )}
      {front && front.posts.length > 0 && (
        <Section title="From people's own branches">
          <PageRows pages={front.posts} />
        </Section>
      )}
      {front && (
        <Section title="Branches">
          {shared.length === 0 && <p className="wk-soft">No shared branches yet. Anyone can start one.</p>}
          <div className="wk-cards">{shared.map(card)}</div>
          <h3 className="wk-sub">People</h3>
          <div className="wk-cards">{personal.map(card)}</div>
        </Section>
      )}
      <Dialog open={making} title="New branch" onClose={() => setMaking(false)}>
        {refused && <Notice kind="error">{refused}</Notice>}
        <Field label="Name" value={name} onChange={setName} maxLength={60} note="A subject everyone writes about together, such as Recruiting." />
        <TextArea label="What it is for" value={about} onChange={setAbout} maxLength={300} rows={3} />
        <Actions>
          <Button kind="secondary" onClick={() => setMaking(false)}>
            Cancel
          </Button>
          <Button disabled={busy || !name.trim()} onClick={make}>
            Start branch
          </Button>
        </Actions>
      </Dialog>
    </Page>
  );
}
