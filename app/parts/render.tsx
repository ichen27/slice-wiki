// Draws a page from the tree parts/markdown.js reads it into. Everything a person typed is
// drawn as text inside elements made here, so no markup of theirs reaches the browser.
import { Fragment, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { readPage } from "./api.js";
import { parse } from "./markdown.js";
import { To } from "./nav.tsx";
import { prefer, setWords } from "./store.js";
import { headingId, linkFor, target } from "./wiki.js";

/** Where the page is, where the server found each of its [[links]] to lead, and how deep inside other pages this one is shown. */
type Around = { branch: string; links?: Record<string, any> | null; depth: number };

/** Shows the pages that carry a tag, in the search pane. */
export function showTag(tag: string) {
  setWords(`tag:${tag}`);
  prefer((prefs: any) => ({ left: { ...prefs.left, open: true, pane: "search" } }));
}

export function Tag({ name }: { name: string }) {
  return (
    <button type="button" className="wk-tag" onClick={() => showTag(name.toLowerCase())}>
      #{name}
    </button>
  );
}

/** Where a [[link]] as written leads: the address, and the page's branch and name when it is written. */
function leads(written: string, around: Around) {
  const { address, missing } = linkFor(written, around.links, around.branch);
  const found = around.links && Object.hasOwn(around.links, written) ? around.links[written] : undefined;
  const to = target(written);
  const page = missing ? null : found ? { branch: found.branch, slug: found.slug } : { branch: to.branch || around.branch, slug: to.slug };
  return { address, missing, page };
}

/** Another page, shown inside this one. Two deep at most; further in, it is a link. */
function Embed({ node, around }: { node: any; around: Around }) {
  const { address, missing, page } = leads(node.target, around);
  const [read, setRead] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  const key = page ? `${page.branch}/${page.slug}` : "";
  useEffect(() => {
    if (!page) return;
    let showing = true;
    setRead(null);
    setFailed(false);
    readPage(page.branch, page.slug).then(
      (answer: any) => showing && setRead(answer),
      () => showing && setFailed(true),
    );
    return () => {
      showing = false;
    };
  }, [key]);
  if (missing || failed)
    return (
      <p className="wk-embed wk-embed-none">
        <To to={address} className="wk-link wk-missing">
          {node.label}
        </To>{" "}
        is not written yet.
      </p>
    );
  return (
    <div className="wk-embed">
      <To to={address} className="wk-embed-title" page={key}>
        {read?.page.title ?? node.label}
      </To>
      {read ? <Formatted source={read.page.body} branch={read.page.branch} links={read.links} depth={around.depth + 1} /> : <p className="wk-soft">Reading…</p>}
    </div>
  );
}

function line(nodes: any[], around: Around): ReactNode[] {
  return nodes.map((node, index) => {
    if (typeof node === "string") return <Fragment key={index}>{node}</Fragment>;
    switch (node.t) {
      case "br":
        return <br key={index} />;
      case "strong":
        return <strong key={index}>{line(node.c, around)}</strong>;
      case "em":
        return <em key={index}>{line(node.c, around)}</em>;
      case "del":
        return <del key={index}>{line(node.c, around)}</del>;
      case "mark":
        return <mark key={index}>{line(node.c, around)}</mark>;
      case "codespan":
        return <code key={index}>{node.text}</code>;
      case "tag":
        return <Tag key={index} name={node.name} />;
      case "fnref":
        // A mark with no footnote written for it is shown as it was typed.
        return node.n ? (
          <sup key={index}>
            <a className="wk-link" href={`#fn-${node.id}`} aria-label={`Footnote ${node.n}`}>
              {node.n}
            </a>
          </sup>
        ) : (
          <Fragment key={index}>[^{node.id}]</Fragment>
        );
      case "link":
        // A place inside the wiki moves without loading the page; anywhere else opens beside it.
        return node.href.startsWith("/") ? (
          <To key={index} to={node.href} className="wk-link">
            {line(node.c, around)}
          </To>
        ) : (
          <a key={index} className="wk-link wk-outside" href={node.href} {...(node.href.startsWith("#") ? {} : { target: "_blank", rel: "noreferrer noopener" })}>
            {line(node.c, around)}
          </a>
        );
      case "embed":
      case "wiki": {
        const { address, missing, page } = leads(node.target, around);
        return (
          <To
            key={index}
            to={address}
            className={missing ? "wk-link wk-missing" : "wk-link"}
            title={missing ? "Not written yet. Open it to write it." : undefined}
            page={page ? `${page.branch}/${page.slug}` : undefined}
          >
            {node.label}
          </To>
        );
      }
      case "image":
        // An app at Slice OS cannot load a picture from another site, so it is a link to it.
        return (
          <span key={index} className="wk-picture">
            Picture:{" "}
            {node.src ? (
              <a className="wk-link wk-outside" href={node.src} target="_blank" rel="noreferrer noopener">
                {node.alt || node.src}
              </a>
            ) : (
              node.alt
            )}
          </span>
        );
      default:
        return null;
    }
  });
}

const HEADINGS = ["h2", "h3", "h4", "h5", "h6", "h6"] as const;
/** The kinds of callout Obsidian knows, and the other names each goes by. */
const KINDS: Record<string, string> = {
  summary: "abstract",
  tldr: "abstract",
  hint: "tip",
  important: "tip",
  check: "success",
  done: "success",
  help: "question",
  faq: "question",
  caution: "warning",
  attention: "warning",
  fail: "failure",
  missing: "failure",
  error: "danger",
  cite: "quote",
};
const KNOWN = ["note", "abstract", "info", "todo", "tip", "success", "question", "warning", "failure", "danger", "bug", "example", "quote"];

function Properties({ values }: { values: Record<string, string[]> }) {
  const names = Object.keys(values);
  if (names.length === 0) return null;
  return (
    <details className="wk-props" open>
      <summary>Properties</summary>
      <dl>
        {names.map((name) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {values[name].length === 0 && <span className="wk-soft">Empty</span>}
              {name === "tags" || name === "tag"
                ? values[name]
                    .flatMap((said) => said.split(/[\s,]+/))
                    .filter(Boolean)
                    .map((tag, at) => <Tag key={at} name={tag.replace(/^#/, "")} />)
                : values[name].map((value, at) => (
                    <span key={at} className={values[name].length > 1 ? "wk-chip" : undefined}>
                      {value}
                    </span>
                  ))}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function blocks(tree: any[], around: Around): ReactNode[] {
  return tree.map((block, index) => {
    switch (block.t) {
      case "h": {
        // The page's title is the screen's one first-level heading, so a "#" here is a second.
        const Heading = HEADINGS[block.level - 1];
        return (
          <Heading key={index} id={around.depth === 0 ? headingId(block.id) : undefined} className={`wk-h${block.level}`}>
            {line(block.c, around)}
          </Heading>
        );
      }
      case "p":
        return <p key={index}>{line(block.c, around)}</p>;
      case "code":
        return (
          <pre key={index} className="wk-code" data-language={block.lang || undefined}>
            <code>{block.text}</code>
          </pre>
        );
      case "quote":
        return <blockquote key={index}>{blocks(block.c, around)}</blockquote>;
      case "callout": {
        const kind = KINDS[block.kind] ?? (KNOWN.includes(block.kind) ? block.kind : "note");
        const title = <span className="wk-callout-title">{line(block.title, around)}</span>;
        const body = block.c.length > 0 && <div className="wk-callout-body">{blocks(block.c, around)}</div>;
        return block.fold ? (
          <details key={index} className="wk-callout" data-kind={kind} open={block.fold === "open"}>
            <summary>{title}</summary>
            {body}
          </details>
        ) : (
          <div key={index} className="wk-callout" data-kind={kind}>
            {title}
            {body}
          </div>
        );
      }
      case "embed":
        return around.depth < 2 ? <Embed key={index} node={block} around={around} /> : <p key={index}>{line([block], around)}</p>;
      case "hr":
        return <hr key={index} />;
      case "meta":
        return <Properties key={index} values={block.values ?? {}} />;
      case "footnotes":
        return (
          <ol key={index} className="wk-footnotes">
            {block.items.map((item: any) => (
              <li key={item.id} id={around.depth === 0 ? `fn-${item.id}` : undefined}>
                {line(item.c, around)}
              </li>
            ))}
          </ol>
        );
      case "list": {
        const items = block.items.map((item: any, at: number) => {
          // An item's first paragraph sits on the item's own line.
          const [first, ...rest] = item.c;
          const lead = first?.t === "p" ? line(first.c, around) : null;
          return (
            <li key={at} className={item.task === null ? undefined : "wk-task"}>
              {item.task !== null && <input type="checkbox" checked={item.task} readOnly disabled aria-label={item.task ? "Done" : "Not done"} />}
              {lead}
              {blocks(lead ? rest : item.c, around)}
            </li>
          );
        });
        return block.ordered ? (
          <ol key={index} start={block.start}>
            {items}
          </ol>
        ) : (
          <ul key={index}>{items}</ul>
        );
      }
      case "table":
        return (
          <div key={index} className="wk-table">
            <table>
              <thead>
                <tr>
                  {block.head.map((cell: any[], at: number) => (
                    <th key={at} style={block.align[at] ? { textAlign: block.align[at] } : undefined}>
                      {line(cell, around)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row: any[][], at: number) => (
                  <tr key={at}>
                    {row.map((cell, column) => (
                      <td key={column} style={block.align[column] ? { textAlign: block.align[column] } : undefined}>
                        {line(cell, around)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      default:
        return null;
    }
  });
}

/** A page's words, formatted. Give `tree` when the page has been read already, or `source`. */
export function Formatted({
  source,
  tree,
  branch,
  links,
  depth = 0,
}: {
  source?: string;
  tree?: any[];
  branch: string;
  links?: Record<string, unknown> | null;
  depth?: number;
}) {
  const read = useMemo(() => tree ?? parse(source ?? ""), [tree, source]);
  if (read.length === 0) return <p className="wk-soft">Nothing is written here yet.</p>;
  return <div className="wk-prose">{blocks(read, { branch, links: links as any, depth })}</div>;
}
