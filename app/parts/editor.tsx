// Where a page is written: its Markdown, with the page as it will read beside it when asked.
// Typing "[[" offers the wiki's pages, and "/" at the start of a word offers things to put in.
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Formatted } from "./render.tsx";
import { findPages, useWiki } from "./store.js";
import { dayName, prefixLines, wrap } from "./wiki.js";

export const MOST_BODY = 50_000;

type Change = { text: string; start: number; end: number };
type Run = (text: string, start: number, end: number) => Change;
/** Puts words in where the cursor is, in place of anything chosen. */
const put =
  (words: string, select?: [number, number]): Run =>
  (text, start, end) => ({
    text: text.slice(0, start) + words + text.slice(end),
    start: start + (select ? select[0] : words.length),
    end: start + (select ? select[1] : words.length),
  });

/** The buttons above the words: what each is called, and what it does to the chosen text. */
const MARKS: { label: string; hint: string; run: Run }[] = [
  { label: "B", hint: "Bold", run: (text, start, end) => wrap(text, start, end, "**", "**", "bold") },
  { label: "I", hint: "Italic", run: (text, start, end) => wrap(text, start, end, "*", "*", "italic") },
  { label: "H", hint: "Heading", run: (text, start, end) => prefixLines(text, start, end, "## ") },
  { label: "==", hint: "Highlight", run: (text, start, end) => wrap(text, start, end, "==", "==", "highlight") },
  { label: "List", hint: "Bulleted list", run: (text, start, end) => prefixLines(text, start, end, "- ") },
  { label: "1.", hint: "Numbered list", run: (text, start, end) => prefixLines(text, start, end, "1. ") },
  { label: "[ ]", hint: "To-do", run: (text, start, end) => prefixLines(text, start, end, "- [ ] ") },
  { label: "Quote", hint: "Quote", run: (text, start, end) => prefixLines(text, start, end, "> ") },
  { label: "Code", hint: "Code", run: (text, start, end) => wrap(text, start, end, "`", "`", "code") },
  { label: "Link", hint: "Link to a web address", run: (text, start, end) => wrap(text, start, end, "[", "](https://)", "words") },
  { label: "[[ ]]", hint: "Link to another page of the wiki", run: (text, start, end) => wrap(text, start, end, "[[", "]]", "Page name") },
];

/** What typing "/" offers. */
const INSERTS: { label: string; run: Run }[] = [
  { label: "Heading 1", run: put("# ") },
  { label: "Heading 2", run: put("## ") },
  { label: "Heading 3", run: put("### ") },
  { label: "Bulleted list", run: put("- ") },
  { label: "Numbered list", run: put("1. ") },
  { label: "To-do", run: put("- [ ] ") },
  { label: "Quote", run: put("> ") },
  { label: "Callout", run: put("> [!note] Title\n> ", [10, 15]) },
  { label: "Code block", run: put("```\n\n```", [4, 4]) },
  { label: "Table", run: put("| Column | Column |\n| --- | --- |\n|  |  |", [2, 8]) },
  { label: "Divider", run: put("\n---\n") },
  { label: "Highlight", run: put("==highlight==", [2, 11]) },
  { label: "Footnote", run: put("[^1]\n\n[^1]: ", [13, 13]) },
  { label: "Link to a page", run: put("[[") },
  { label: "Show a page here", run: put("![[") },
  { label: "Tag", run: put("#") },
  { label: "Properties", run: put("---\ntags: []\naliases: []\n---\n", [11, 11]) },
  { label: "Today's date", run: (text, start, end) => put(dayName())(text, start, end) },
  { label: "Comment", run: put("%%  %%", [3, 3]) },
];

/** Where the cursor is inside a box of words, measured by laying the same words out unseen. */
function cursorPoint(field: HTMLTextAreaElement, at: number) {
  const look = getComputedStyle(field);
  const copy = document.createElement("div");
  for (const name of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "tabSize"] as const)
    copy.style[name] = look[name];
  Object.assign(copy.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px", whiteSpace: "pre-wrap", overflowWrap: "break-word", width: `${field.clientWidth}px`, boxSizing: "border-box" });
  copy.textContent = field.value.slice(0, at);
  const mark = document.createElement("span");
  mark.textContent = ".";
  copy.append(mark);
  document.body.append(copy);
  const point = { x: mark.offsetLeft, y: mark.offsetTop + mark.offsetHeight - field.scrollTop };
  copy.remove();
  return point;
}

type Offer = { kind: "page" | "insert"; from: number; typed: string; x: number; y: number; at: number };

export function Editor({
  body,
  onBody,
  branch,
  links,
  onSave,
  beside,
  split,
  tools,
}: {
  body: string;
  onBody: (body: string) => void;
  branch: string;
  links?: Record<string, unknown> | null;
  /** Called for Ctrl+S or Cmd+S. */
  onSave?: () => void;
  /** Shown in place of the preview, such as someone else's version to compare with. */
  beside?: { title: string; children: ReactNode } | null;
  /** True to show the page as it will read beside the words. */
  split: boolean;
  /** Buttons that sit at the end of the row above the words. */
  tools?: ReactNode;
}) {
  const { index, wiki } = useWiki();
  const area = useRef<HTMLTextAreaElement | null>(null);
  // What to select once the words a button changed have been drawn.
  const select = useRef<{ start: number; end: number } | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  // The preview follows a moment behind the typing, so a long page does not slow the keys.
  const [shownBody, setShownBody] = useState(body);
  useEffect(() => {
    const timer = setTimeout(() => setShownBody(body), 150);
    return () => clearTimeout(timer);
  }, [body]);
  useEffect(() => {
    if (!select.current || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(select.current.start, select.current.end);
    select.current = null;
    look();
  });
  // Another part of the workspace, such as a template being put in, asks through this.
  useEffect(() => {
    const insert = (event: Event) => apply(put((event as CustomEvent).detail));
    window.addEventListener("wiki:insert", insert);
    return () => window.removeEventListener("wiki:insert", insert);
  });

  function apply(run: Run, from?: number) {
    const field = area.current;
    if (!field) return;
    const change = run(body, from ?? field.selectionStart, field.selectionEnd);
    select.current = { start: change.start, end: change.end };
    onBody(change.text);
  }

  const found =
    offer?.kind === "page"
      ? findPages(index?.pages ?? [], offer.typed, 8)
      : offer
        ? INSERTS.filter((one) => one.label.toLowerCase().includes(offer.typed.toLowerCase())).slice(0, 9)
        : [];

  /** Looks at what was typed just before the cursor, and offers pages or things to put in. */
  function look() {
    const field = area.current;
    if (!field || field.selectionStart !== field.selectionEnd) return setOffer(null);
    const at = field.selectionStart;
    const before = field.value.slice(Math.max(0, at - 80), at);
    const page = /!?\[\[([^\[\]\n|#]{0,60})$/.exec(before);
    const insert = page ? null : /(?:^|\s)\/([A-Za-z' ]{0,18})$/.exec(before);
    const hit = page ?? insert;
    if (!hit) return setOffer(null);
    const from = at - hit[1].length - (page ? 0 : 1);
    const point = cursorPoint(field, from);
    setOffer((was) => ({ kind: page ? "page" : "insert", from, typed: hit[1], x: Math.min(point.x, field.clientWidth - 260), y: point.y, at: was && was.typed === hit[1] ? was.at : 0 }));
  }

  function take(at: number) {
    const field = area.current;
    if (!offer || !field || !found[at]) return;
    const end = field.selectionStart;
    if (offer.kind === "insert") {
      const run = (found[at] as (typeof INSERTS)[number]).run;
      // The "/" and what was typed after it go, and the thing is put in their place.
      const change = run(body.slice(0, offer.from) + body.slice(end), offer.from, offer.from);
      select.current = { start: change.start, end: change.end };
      onBody(change.text);
    } else {
      const page = found[at] as any;
      // A page in another branch is named with its branch when the name alone would lead elsewhere.
      const alone = wiki?.find({ branch }, "", page.slug) === page;
      const name = alone ? page.title : `${page.branch}/${page.title}`;
      const closed = body.slice(end, end + 2) === "]]";
      const text = body.slice(0, offer.from) + name + (closed ? "" : "]]") + body.slice(end);
      const cursor = offer.from + name.length + 2;
      select.current = { start: cursor, end: cursor };
      onBody(text);
    }
    setOffer(null);
  }

  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (offer && found.length > 0) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        return setOffer({ ...offer, at: (offer.at + step + found.length) % found.length });
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        return take(offer.at);
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        return setOffer(null);
      }
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "s") {
      event.preventDefault();
      onSave?.();
    } else if (key === "b" || key === "i") {
      event.preventDefault();
      apply(MARKS[key === "b" ? 0 : 1].run);
    }
  }

  const over = body.length > MOST_BODY;
  const shown = split || Boolean(beside);
  return (
    <div className={shown ? "wk-editor wk-editor-split" : "wk-editor"}>
      <div className="wk-marks" role="toolbar" aria-label="Formatting">
        {MARKS.map((mark) => (
          <button key={mark.hint} type="button" className="wk-mark" title={mark.hint} aria-label={mark.hint} onClick={() => apply(mark.run)}>
            {mark.label}
          </button>
        ))}
        <span className="wk-marks-end">{tools}</span>
      </div>
      <div className="wk-editor-panes">
        <div className="wk-write">
          <textarea
            ref={area}
            className="wk-words"
            aria-label="The page, in Markdown"
            value={body}
            onChange={(event) => onBody(event.target.value)}
            onKeyDown={keys}
            onKeyUp={(event) => !["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(event.key) && look()}
            onClick={look}
            onBlur={() => setTimeout(() => setOffer(null), 150)}
            spellCheck
            placeholder={"Write in Markdown.\n\n[[ links to a page of the wiki, and offers them as you type.\n/ at the start of a word offers headings, lists, callouts and more."}
          />
          {offer && found.length > 0 && (
            <ul className="wk-offer" role="listbox" aria-label={offer.kind === "page" ? "Pages" : "Things to put in"} style={{ left: offer.x, top: offer.y + 6 }}>
              {found.map((one: any, at: number) => (
                <li key={offer.kind === "page" ? one.id : one.label} role="option" aria-selected={at === offer.at}>
                  <button type="button" className={at === offer.at ? "wk-offer-on" : undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => take(at)}>
                    {offer.kind === "page" ? (
                      <>
                        {one.title} <span className="wk-soft">{one.branch}</span>
                      </>
                    ) : (
                      one.label
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {over && <p className="wk-count wk-over">{body.length.toLocaleString("en-US")} characters. A page holds 50,000: split this one into two pages.</p>}
        </div>
        {shown && (
          <div className="wk-preview">
            {beside && <p className="wk-pane-title">{beside.title}</p>}
            {beside ? beside.children : <Formatted source={shownBody} branch={branch} links={links} />}
          </div>
        )}
      </div>
    </div>
  );
}
