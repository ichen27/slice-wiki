// The boxes that open over the workspace to find something by typing a few letters of it:
// the quick switcher (pages), the command palette (things to do), and a choice a screen asks
// for, such as which page to merge into.
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { open, openBeside } from "./nav.tsx";
import { findPages, openBox, useWiki } from "./store.js";
import { fuzzy, newAddress, pageAddress } from "./wiki.js";

export type Choice = { id: string; label: string; hint?: string; run: (beside: boolean) => void };
/** A choice a screen asks the person to make: `choices` to pick from, and `free` for what is typed when none fits. */
export type Asked = { title: string; placeholder: string; choices: Choice[]; free?: (typed: string) => Choice | null };

function Box({ title, placeholder, find, foot }: { title: string; placeholder: string; find: (typed: string) => Choice[]; foot: string }) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement | null>(null);
  // Worked out afresh each time: what there is to find changes while the box is open, as pages load.
  const found = find(typed);
  useEffect(() => setAt(0), [typed]);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const pick = (choice: Choice | undefined, beside: boolean) => {
    if (!choice) return;
    openBox(null);
    choice.run(beside);
  };
  function keys(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (found.length > 0) setAt((at + (event.key === "ArrowDown" ? 1 : -1) + found.length) % found.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(found[at], event.metaKey || event.ctrlKey);
    } else if (event.key === "Escape") {
      event.preventDefault();
      openBox(null);
    }
  }
  return (
    <div className="wk-box-back" onMouseDown={(event) => event.target === event.currentTarget && openBox(null)}>
      <div className="wk-box" role="dialog" aria-label={title} aria-modal="true">
        <input className="wk-box-input" autoFocus value={typed} onChange={(event) => setTyped(event.target.value)} onKeyDown={keys} placeholder={placeholder} aria-label={title} />
        <ul className="wk-box-list" ref={list} role="listbox" aria-label={title}>
          {found.map((choice, index) => (
            <li key={choice.id} role="option" aria-selected={index === at}>
              <button type="button" className={index === at ? "wk-box-on" : undefined} onMouseMove={() => setAt(index)} onClick={(event) => pick(choice, event.metaKey || event.ctrlKey)}>
                <span>{choice.label}</span>
                {choice.hint && <span className="wk-box-hint">{choice.hint}</span>}
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="wk-box-none">Nothing found.</li>}
        </ul>
        <p className="wk-box-foot">{foot}</p>
      </div>
    </div>
  );
}

const best = (choices: Choice[], typed: string) =>
  typed.trim()
    ? choices
        .map((choice) => ({ choice, score: fuzzy(typed, choice.label) }))
        .filter((one) => one.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((one) => one.choice)
    : choices;

/** Whichever box is open. `commands` is everything the command palette offers. */
export function Boxes({ commands, branch }: { commands: Choice[]; branch: string }) {
  const { box, index } = useWiki();
  if (!box) return null;
  if (box === "switch") {
    const find = (typed: string): Choice[] => {
      const pages: Choice[] = findPages(index?.pages ?? [], typed, 40).map((page: any) => ({
        id: page.id,
        label: page.title,
        hint: `${page.branch}${page.folder ? `/${page.folder}` : ""}${page.draft ? " · draft" : ""}`,
        run: (beside: boolean) => (beside ? openBeside : open)(pageAddress(page.branch, page.slug)),
      }));
      const name = typed.trim();
      // What is typed and names no page is offered as a page to write.
      if (name && !(index?.pages ?? []).some((page: any) => page.title.toLowerCase() === name.toLowerCase()))
        pages.push({ id: "new", label: name, hint: "Write this page", run: (beside) => (beside ? openBeside : open)(newAddress(branch, name)) });
      return pages;
    };
    return <Box title="Find or write a page" placeholder="Find or write a page…" find={find} foot="↑↓ to move · Enter to open · Ctrl or ⌘ Enter for a new tab · Esc to close" />;
  }
  if (box === "commands") return <Box title="Commands" placeholder="Type a command…" find={(typed) => best(commands, typed)} foot="↑↓ to move · Enter to run · Esc to close" />;
  const asked = box as Asked;
  const find = (typed: string) => {
    const found = best(asked.choices, typed);
    const free = asked.free?.(typed.trim());
    return free ? [...found, free] : found;
  };
  return <Box title={asked.title} placeholder={asked.placeholder} find={find} foot="↑↓ to move · Enter to choose · Esc to close" />;
}
