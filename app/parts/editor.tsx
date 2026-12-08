// Where a page is written: its Markdown on one side and the page as it will read on the other.
// On a narrow screen the two take turns.
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Tabs } from "@slice/kit";
import { Formatted } from "./render.tsx";
import { plural, prefixLines, wordCount, wrap } from "./wiki.js";

const MOST_BODY = 50_000;

type Change = { text: string; start: number; end: number };
/** The buttons above the words: what each is called, and what it does to the chosen text. */
const MARKS: { label: string; hint: string; run: (text: string, start: number, end: number) => Change }[] = [
  { label: "B", hint: "Bold", run: (text, start, end) => wrap(text, start, end, "**", "**", "bold") },
  { label: "I", hint: "Italic", run: (text, start, end) => wrap(text, start, end, "*", "*", "italic") },
  { label: "H", hint: "Heading", run: (text, start, end) => prefixLines(text, start, end, "## ") },
  { label: "List", hint: "Bulleted list", run: (text, start, end) => prefixLines(text, start, end, "- ") },
  { label: "1.", hint: "Numbered list", run: (text, start, end) => prefixLines(text, start, end, "1. ") },
  { label: "Quote", hint: "Quote", run: (text, start, end) => prefixLines(text, start, end, "> ") },
  { label: "Code", hint: "Code", run: (text, start, end) => wrap(text, start, end, "`", "`", "code") },
  { label: "Link", hint: "Link to a web address", run: (text, start, end) => wrap(text, start, end, "[", "](https://)", "words") },
  { label: "[[Page]]", hint: "Link to another page of the wiki", run: (text, start, end) => wrap(text, start, end, "[[", "]]", "Page name") },
];

export function Editor({
  body,
  onBody,
  branch,
  links,
  onSave,
  beside,
}: {
  body: string;
  onBody: (body: string) => void;
  branch: string;
  links?: Record<string, unknown> | null;
  /** Called for Ctrl+S or Cmd+S. */
  onSave?: () => void;
  /** Shown in place of the preview, such as someone else's version to compare with. */
  beside?: { title: string; children: ReactNode } | null;
}) {
  const area = useRef<HTMLTextAreaElement | null>(null);
  // What to select once the words a button changed have been drawn.
  const select = useRef<{ start: number; end: number } | null>(null);
  const [side, setSide] = useState("write");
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
  });

  function apply(run: (text: string, start: number, end: number) => Change) {
    const field = area.current;
    if (!field) return;
    const change = run(body, field.selectionStart, field.selectionEnd);
    select.current = { start: change.start, end: change.end };
    onBody(change.text);
  }
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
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
  return (
    <div className="wk-editor" data-side={side}>
      <div className="wk-editor-tabs">
        <Tabs
          label="Write or preview"
          tabs={[
            { id: "write", label: "Write" },
            { id: "preview", label: beside ? beside.title : "Preview" },
          ]}
          value={side}
          onChange={setSide}
        />
      </div>
      <div className="wk-pane wk-pane-write">
        <div className="wk-marks" role="toolbar" aria-label="Formatting">
          {MARKS.map((mark) => (
            <button key={mark.hint} type="button" className="wk-mark" title={mark.hint} aria-label={mark.hint} onClick={() => apply(mark.run)}>
              {mark.label}
            </button>
          ))}
        </div>
        <textarea
          ref={area}
          className="wk-words"
          aria-label="The page, in Markdown"
          value={body}
          onChange={(event) => onBody(event.target.value)}
          onKeyDown={keys}
          spellCheck
          placeholder={"Write in Markdown.\n\n# A heading\n**bold**, *italic*, - a list\n[[Another page]] links to a page of the wiki."}
        />
        <p className={over ? "wk-count wk-over" : "wk-count"}>
          {plural(wordCount(body), "word")} · {body.length.toLocaleString("en-US")} of {MOST_BODY.toLocaleString("en-US")} characters
          {over && ". Too long to save: split it into two pages."}
        </p>
      </div>
      <div className="wk-pane wk-pane-preview">
        <p className="wk-pane-title">{beside ? beside.title : "Preview"}</p>
        <div className="wk-preview">{beside ? beside.children : <Formatted source={shownBody} branch={branch} links={links} />}</div>
      </div>
    </div>
  );
}
