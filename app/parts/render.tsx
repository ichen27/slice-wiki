// Draws a page from the tree parts/markdown.js reads it into. Everything a person typed is
// drawn as text inside elements made here, so no markup of theirs reaches the browser.
import { Fragment, useMemo } from "react";
import type { ReactNode } from "react";
import { parse } from "./markdown.js";
import { To } from "./nav.tsx";
import { headingId, linkFor } from "./wiki.js";

/** Where the page is, and where the server found each of its [[links]] to lead. */
type Around = { branch: string; links?: Record<string, unknown> | null };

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
      case "codespan":
        return <code key={index}>{node.text}</code>;
      case "link":
        // A place inside the wiki moves without loading the page; anywhere else opens beside it.
        return node.href.startsWith("/") ? (
          <To key={index} to={node.href} className="wk-link">
            {line(node.c, around)}
          </To>
        ) : (
          <a key={index} className="wk-link" href={node.href} {...(node.href.startsWith("#") ? {} : { target: "_blank", rel: "noreferrer noopener" })}>
            {line(node.c, around)}
          </a>
        );
      case "wiki": {
        const { address, missing } = linkFor(node.target, around.links, around.branch);
        return (
          <To key={index} to={address} className={missing ? "wk-link wk-missing" : "wk-link"} title={missing ? "Not written yet. Open it to write it." : undefined}>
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
              <a className="wk-link" href={node.src} target="_blank" rel="noreferrer noopener">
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

function blocks(tree: any[], around: Around): ReactNode[] {
  return tree.map((block, index) => {
    switch (block.t) {
      case "h": {
        // The page's title is the screen's one first-level heading, so a "#" here is a second.
        const Tag = HEADINGS[block.level - 1];
        return (
          <Tag key={index} id={headingId(block.id)} className={`wk-h${block.level}`}>
            {line(block.c, around)}
          </Tag>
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
      case "hr":
        return <hr key={index} />;
      case "meta":
        return (
          <details key={index} className="wk-meta">
            <summary>Properties</summary>
            <pre>{block.text}</pre>
          </details>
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
export function Formatted({ source, tree, branch, links }: { source?: string; tree?: any[]; branch: string; links?: Record<string, unknown> | null }) {
  const read = useMemo(() => tree ?? parse(source ?? ""), [tree, source]);
  if (read.length === 0) return <p className="wk-soft">Nothing is written here yet.</p>;
  return <div className="wk-prose">{blocks(read, { branch, links })}</div>;
}
