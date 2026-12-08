// Search: every word typed must be in a page's title or its words.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Button, Empty, Notice, Page, Section } from "@slice/kit";
import { ask } from "../parts/api.js";
import { Marks } from "../parts/lists.tsx";
import type { Brief } from "../parts/lists.tsx";
import { To, open, useQuery } from "../parts/nav.tsx";
import { changedLine, pageAddress, plural, searchAddress, shownName } from "../parts/wiki.js";

export default function Search() {
  const asked = useQuery().get("q") ?? "";
  const [words, setWords] = useState(asked);
  const [found, setFound] = useState<(Brief & { near: string })[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setWords(asked);
    if (!asked.trim()) {
      setFound(null);
      return;
    }
    let showing = true;
    ask("GET", `/api/search?q=${encodeURIComponent(asked)}`).then(
      (answer) => {
        if (!showing) return;
        setFound(answer.results);
        setError("");
      },
      (failed) => showing && setError(failed.message),
    );
    return () => {
      showing = false;
    };
  }, [asked]);

  function find(event: FormEvent) {
    event.preventDefault();
    open(searchAddress(words.trim()));
  }

  return (
    <Page title="Search">
      <form className="wk-find" role="search" onSubmit={find}>
        <input type="search" aria-label="Search the wiki" placeholder="Words in a title or a page" value={words} onChange={(event) => setWords(event.target.value)} autoFocus />
        <Button type="submit">Search</Button>
      </form>
      {error && <Notice kind="error">{error}</Notice>}
      {found && found.length === 0 && (
        <Empty title={`Nothing found for "${asked}"`}>
          <p>Every word has to be in the page. Try fewer words, or another one.</p>
        </Empty>
      )}
      {found && found.length > 0 && (
        <Section title={`${plural(found.length, "page")}${found.length === 30 ? ", the first thirty" : ""}`}>
          <ul className="wk-rows">
            {found.map((page) => (
              <li key={page.id}>
                <span className="wk-row-title">
                  <To to={pageAddress(page.branch, page.slug)} className="wk-row-link">
                    {page.title}
                  </To>
                  <Marks page={page} />
                </span>
                {page.near && <span className="wk-near">{page.near}</span>}
                <span className="wk-soft">
                  {page.branch.startsWith("~") ? `${shownName(page.branchName)}'s branch` : page.branchName} · {changedLine(page)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Page>
  );
}
