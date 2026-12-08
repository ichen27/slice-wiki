// Reads a page's Markdown into a tree of plain objects. parts/render.tsx draws the tree, so
// nothing a person types reaches the browser as HTML. Written here because an app at Slice OS
// can load no library. Tested in tests/markdown.test.mjs.
//
// What it reads: headings (# and underlined), paragraphs, **bold**, *italic*, ~~struck~~,
// `code`, fenced code, quotes, bulleted, numbered and task lists (nested), tables, rules, links,
// bare web addresses, pictures (shown as links), [[links to pages]], and the block of properties
// Obsidian keeps at the top of a note. As in Obsidian, a new line breaks the line.
// What it does not: HTML (shown as typed), code set in by four spaces, footnotes.
//
// Blocks: { t: "h", level, id, c } { t: "p", c } { t: "code", lang, text } { t: "quote", c }
//   { t: "list", ordered, start, items: [{ task, c }] } { t: "table", align, head, rows }
//   { t: "hr" } { t: "meta", text }
// Inside a line: a string, or { t: "strong" | "em" | "del", c } { t: "codespan", text }
//   { t: "link", href, c } { t: "wiki", target, label } { t: "image", alt, src } { t: "br" }

/** How deep quotes, lists and marks may nest before the rest is read as plain text. */
const MOST_DEPTH = 6;
/** How far ahead a mark's other end is looked for, so a long page of stray marks reads quickly. */
const MOST_SPAN = 3000;
const MOST_LABEL = 1000;
const MOST_ADDRESS = 2000;
const MOST_TARGET = 300;

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}>/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])(?:[ \t]+(.*)|[ \t]*)$/;
const TABLE_RULE = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const PUNCTUATION = /[!-/:-@[-`{-~]/;
const LETTER = /[\p{L}\p{N}]/u;
const SPACE = /\s/;

/**
 * An address a link may go to, or null. The web, mail, and places inside the app; never
 * anything that would run code.
 */
export function safeHref(href) {
  const clean = String(href ?? "").replace(/[\u0000-\u0020\u007f]/g, "");
  if (!clean) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(clean);
  if (scheme) return ["http", "https", "mailto"].includes(scheme[1].toLowerCase()) ? clean : null;
  if (clean.startsWith("#")) return clean;
  return clean.startsWith("/") && !clean.startsWith("//") && !clean.startsWith("/\\") ? clean : null;
}

/** The words of a line, without its marks. */
export function plain(nodes) {
  let text = "";
  for (const node of nodes) {
    if (typeof node === "string") text += node;
    else if (node.t === "br") text += " ";
    else if (node.t === "codespan") text += node.text;
    else if (node.t === "wiki") text += node.label;
    else if (node.t === "image") text += node.alt;
    else if (node.c) text += plain(node.c);
  }
  return text;
}

const leading = (line) => /^ */.exec(line)[0].length;
/** The line without up to `count` of the spaces it starts with. */
const strip = (line, count) => line.slice(Math.min(count, leading(line)));

/** Where a run of exactly `length` backticks starts at or after `from`, or -1. */
function findTicks(text, from, length) {
  const end = Math.min(text.length, from + MOST_SPAN);
  let at = from;
  while (at < end) {
    if (text[at] !== "`") {
      at++;
      continue;
    }
    let run = 1;
    while (text[at + run] === "`") run++;
    if (run === length) return at;
    at += run;
  }
  return -1;
}

/** Where the mark opened just before `from` is closed, or -1. `want` is 1 or 2 of `mark`. */
function findClose(text, from, mark, want) {
  const end = Math.min(text.length, from + MOST_SPAN);
  let at = from;
  while (at < end) {
    const char = text[at];
    if (char === "\\") {
      at += 2;
      continue;
    }
    if (char === "`") {
      let run = 1;
      while (text[at + run] === "`") run++;
      const close = findTicks(text, at + run, run);
      at = close < 0 ? at + run : close + run;
      continue;
    }
    if (char !== mark) {
      at++;
      continue;
    }
    let run = 1;
    while (text[at + run] === mark) run++;
    const after = text[at + run] ?? " ";
    const closes = at > from && !SPACE.test(text[at - 1]) && (mark !== "_" || !LETTER.test(after));
    if (closes && want === 2 && run >= 2) return at + run - 2;
    // One mark closes one, and so does the last of three: *a **b***.
    if (closes && want === 1 && run % 2 === 1) return at + run - 1;
    at += run;
  }
  return -1;
}

/** Reads [label](address "title") with `at` on the "[". Null when it is not a link. */
function readLink(text, at) {
  let depth = 0;
  let labelEnd = -1;
  const stop = Math.min(text.length, at + MOST_LABEL);
  for (let index = at; index < stop; index++) {
    const char = text[index];
    if (char === "\\") index++;
    else if (char === "[") depth++;
    else if (char === "]" && --depth === 0) {
      labelEnd = index;
      break;
    }
  }
  if (labelEnd < 0 || text[labelEnd + 1] !== "(") return null;
  let index = labelEnd + 2;
  const blank = () => {
    while (text[index] === " " || text[index] === "\t" || text[index] === "\n") index++;
  };
  blank();
  const start = index;
  const limit = Math.min(text.length, start + MOST_ADDRESS);
  let href;
  if (text[index] === "<") {
    while (index < limit && text[index] !== ">" && text[index] !== "\n") index++;
    if (text[index] !== ">") return null;
    href = text.slice(start + 1, index++);
  } else {
    let open = 0;
    while (index < limit && !SPACE.test(text[index])) {
      if (text[index] === "(") open++;
      else if (text[index] === ")" && open-- === 0) break;
      index++;
    }
    href = text.slice(start, index);
  }
  blank();
  const quote = text[index];
  if (quote === '"' || quote === "'") {
    const close = text.indexOf(quote, index + 1);
    if (close < 0 || close - index > 500) return null;
    index = close + 1;
    blank();
  }
  if (text[index] !== ")") return null;
  return { labelEnd, href, end: index + 1 };
}

/**
 * Reads the marks inside a line or a paragraph. `bare` is false inside a link's own words,
 * where a web address is not made into a second link.
 */
function inline(text, depth = 0, bare = true) {
  const out = [];
  let words = "";
  const add = (node) => {
    if (typeof node === "string") words += node;
    else {
      if (words) out.push(words);
      words = "";
      out.push(node);
    }
  };
  const length = text.length;
  let at = 0;
  while (at < length) {
    const char = text[at];
    if (char === "\\") {
      const next = text[at + 1];
      // A backslash at the end of a line: the new line that follows breaks it.
      if (next === "\n") at++;
      else if (next !== undefined && PUNCTUATION.test(next)) {
        words += next;
        at += 2;
      } else {
        words += char;
        at++;
      }
      continue;
    }
    if (char === "\n") {
      words = words.replace(/[ \t]+$/, "");
      add({ t: "br" });
      at++;
      while (text[at] === " " || text[at] === "\t") at++;
      continue;
    }
    if (char === "`") {
      let run = 1;
      while (text[at + run] === "`") run++;
      const close = findTicks(text, at + run, run);
      if (close < 0) {
        words += text.slice(at, at + run);
        at += run;
        continue;
      }
      let code = text.slice(at + run, close).replace(/\n/g, " ");
      if (code.length > 1 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
      add({ t: "codespan", text: code });
      at = close + run;
      continue;
    }
    // [[Page]], [[branch/Page|other words]], and Obsidian's ![[Page]], which is a link here.
    const embedded = char === "!" && text.startsWith("[[", at + 1);
    if (embedded || (char === "[" && text[at + 1] === "[")) {
      const open = at + (embedded ? 3 : 2);
      const close = text.slice(open, open + MOST_TARGET + 2).indexOf("]]");
      const inner = close < 0 ? "" : text.slice(open, open + close);
      if (close >= 0 && !/[\n[\]]/.test(inner)) {
        const bar = inner.indexOf("|");
        const target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
        if (target) {
          add({ t: "wiki", target, label: (bar < 0 ? "" : inner.slice(bar + 1).trim()) || target });
          at = open + close + 2;
          continue;
        }
      }
    }
    if (char === "!" && text[at + 1] === "[") {
      const link = readLink(text, at + 1);
      if (link) {
        add({ t: "image", alt: text.slice(at + 2, link.labelEnd), src: safeHref(link.href) });
        at = link.end;
        continue;
      }
    }
    if (char === "[") {
      const link = readLink(text, at);
      if (link) {
        const label = text.slice(at + 1, link.labelEnd);
        const said = depth < MOST_DEPTH ? inline(label, depth + 1, false) : [label];
        const href = safeHref(link.href);
        if (href) add({ t: "link", href, c: said });
        // A link that would go nowhere safe is shown as its words.
        else said.forEach(add);
        at = link.end;
        continue;
      }
    }
    if (char === "<" && bare) {
      const found = /^<(https?:\/\/[^\s<>]+)>/.exec(text.slice(at, at + MOST_ADDRESS));
      if (found) {
        add({ t: "link", href: found[1], c: [found[1]] });
        at += found[0].length;
        continue;
      }
    }
    if (bare && char === "h" && (text.startsWith("http://", at) || text.startsWith("https://", at)) && !LETTER.test(text[at - 1] ?? " ")) {
      let address = /^https?:\/\/[^\s<>]*/.exec(text.slice(at, at + MOST_ADDRESS))[0];
      // What ends a sentence, or closes brackets opened before the address, is not part of it.
      const count = (mark) => address.split(mark).length - 1;
      while (/[.,;:!?'"*_~]$/.test(address) || (address.endsWith(")") && count("(") < count(")"))) address = address.slice(0, -1);
      if (address.length > "https://".length) {
        add({ t: "link", href: address, c: [address] });
        at += address.length;
        continue;
      }
    }
    if (char === "*" || char === "_" || char === "~") {
      let run = 1;
      while (text[at + run] === char) run++;
      const want = run >= 2 ? 2 : char === "~" ? 0 : 1;
      const opens =
        want > 0 && depth < MOST_DEPTH && !SPACE.test(text[at + run] ?? " ") && (char !== "_" || !LETTER.test(text[at - 1] ?? " "));
      const close = opens ? findClose(text, at + want, char, want) : -1;
      if (close >= 0) {
        add({ t: want === 1 ? "em" : char === "~" ? "del" : "strong", c: inline(text.slice(at + want, close), depth + 1, bare) });
        at = close + want;
      } else {
        words += text.slice(at, at + run);
        at += run;
      }
      continue;
    }
    words += char;
    at++;
  }
  if (words) out.push(words);
  return out;
}

/** The cells of one line of a table. */
function splitRow(line) {
  const cells = [];
  let cell = "";
  const text = line.trim().replace(/^\|/, "");
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "\\" && text[index + 1] === "|") {
      cell += "|";
      index++;
    } else if (text[index] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else cell += text[index];
  }
  if (cell.trim()) cells.push(cell.trim());
  return cells;
}

const hasBar = (line) => /(^|[^\\])\|/.test(line);

/** True for a list item that may start a list in the middle of a paragraph. */
function interrupts(line) {
  const item = ITEM.exec(line);
  return Boolean(item && item[3] && (!/\d/.test(item[2]) || /^1[.)]$/.test(item[2])));
}

const startsBlock = (line) =>
  FENCE.test(line) || Boolean(HEADING.exec(line)?.[2]) || RULE.test(line) || QUOTE.test(line) || interrupts(line);

function heading(level, text, ids) {
  const c = inline(text);
  const base =
    plain(c)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "part";
  const seen = (ids.get(base) ?? 0) + 1;
  ids.set(base, seen);
  return { t: "h", level, id: seen === 1 ? base : `${base}-${seen}`, c };
}

/** Reads one list starting at `lines[from]`. Returns the list and the line after it. */
function readList(lines, from, ids, depth) {
  const first = ITEM.exec(lines[from]);
  const ordered = /\d/.test(first[2]);
  const items = [];
  let at = from;
  while (at < lines.length) {
    const item = ITEM.exec(lines[at]);
    if (!item || /\d/.test(item[2]) !== ordered) break;
    const indent = item[1].length;
    const width = indent + item[2].length + 1;
    const mine = [item[3] ?? ""];
    at++;
    while (at < lines.length) {
      const line = lines[at];
      if (!line.trim()) {
        // Blank lines stay in the item only when what follows them is set in under it.
        let next = at;
        while (next < lines.length && !lines[next].trim()) next++;
        if (next === lines.length || leading(lines[next]) <= indent) break;
        for (; at < next; at++) mine.push("");
        continue;
      }
      if (leading(line) > indent) mine.push(strip(line, width));
      // Not set in: another block ends the item, and other words carry on its paragraph.
      else if (ITEM.test(line) || startsBlock(line) || !mine[mine.length - 1].trim()) break;
      else mine.push(line.trim());
      at++;
    }
    const box = /^\[([ xX])\][ \t]+/.exec(mine[0]);
    if (box) mine[0] = mine[0].slice(box[0].length);
    items.push({ task: box ? box[1] !== " " : null, c: blocks(mine, ids, depth + 1) });
    // Blank lines between two items of the same list do not end it.
    let next = at;
    while (next < lines.length && !lines[next].trim()) next++;
    if (next === at) continue;
    const sibling = next < lines.length ? ITEM.exec(lines[next]) : null;
    if (!sibling || /\d/.test(sibling[2]) !== ordered) break;
    at = next;
  }
  return [{ t: "list", ordered, start: ordered ? Number.parseInt(first[2], 10) : 1, items }, at];
}

function blocks(lines, ids, depth) {
  const out = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at];
    if (!line.trim()) {
      at++;
      continue;
    }
    if (depth >= MOST_DEPTH) {
      // Nested as deep as is read: the rest is one paragraph.
      out.push({ t: "p", c: inline(lines.slice(at).map((one) => one.trim()).join("\n").trim(), MOST_DEPTH) });
      break;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1];
      const closes = new RegExp(`^ {0,3}${mark[0]}{${mark.length},}[ \\t]*$`);
      const indent = leading(line);
      const body = [];
      at++;
      while (at < lines.length && !closes.test(lines[at])) body.push(strip(lines[at++], indent));
      at++;
      out.push({ t: "code", lang: fence[2] ?? "", text: body.join("\n") });
      continue;
    }
    const title = HEADING.exec(line);
    if (title?.[2]) {
      out.push(heading(title[1].length, title[2], ids));
      at++;
      continue;
    }
    if (RULE.test(line)) {
      out.push({ t: "hr" });
      at++;
      continue;
    }
    if (QUOTE.test(line)) {
      const inner = [];
      while (at < lines.length && QUOTE.test(lines[at])) inner.push(lines[at++].replace(/^ {0,3}> ?/, ""));
      out.push({ t: "quote", c: blocks(inner, ids, depth + 1) });
      continue;
    }
    if (ITEM.test(line)) {
      const [list, next] = readList(lines, at, ids, depth);
      out.push(list);
      at = next;
      continue;
    }
    if (hasBar(line) && at + 1 < lines.length && TABLE_RULE.test(lines[at + 1])) {
      const head = splitRow(line);
      const rule = splitRow(lines[at + 1]);
      if (head.length > 0 && head.length === rule.length) {
        const rows = [];
        at += 2;
        while (at < lines.length && lines[at].trim() && hasBar(lines[at])) {
          const cells = splitRow(lines[at++]);
          rows.push(head.map((_, index) => inline(cells[index] ?? "")));
        }
        out.push({
          t: "table",
          align: rule.map((cell) => (cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : cell.startsWith(":") ? "left" : null)),
          head: head.map((cell) => inline(cell)),
          rows,
        });
        continue;
      }
    }
    const said = [line.trim()];
    at++;
    let underlined = null;
    while (at < lines.length && lines[at].trim()) {
      const under = UNDERLINE.exec(lines[at]);
      if (under) {
        underlined = under[1][0] === "=" ? 1 : 2;
        at++;
        break;
      }
      if (startsBlock(lines[at])) break;
      said.push(lines[at++].trim());
    }
    if (underlined) out.push(heading(underlined, said.join(" "), ids));
    else out.push({ t: "p", c: inline(said.join("\n")) });
  }
  return out;
}

/** A page's Markdown as a tree of blocks. Anything that is not text is read as an empty page. */
export function parse(source) {
  let lines = (typeof source === "string" ? source : "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    // A tab at the start of a line counts as four spaces.
    .map((line) => line.replace(/^[ \t]+/, (space) => space.replace(/\t/g, "    ")));
  const out = [];
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) {
      out.push({ t: "meta", text: lines.slice(1, end).join("\n") });
      lines = lines.slice(end + 1);
    }
  }
  return out.concat(blocks(lines, new Map(), 0));
}

/** The page's own headings, for the outline beside it. */
export const outline = (tree) =>
  tree.filter((block) => block.t === "h").map((block) => ({ level: block.level, id: block.id, text: plain(block.c) }));

/** Every page this Markdown links to with [[ ]], once each, in the order written. */
export function wikiLinks(source) {
  const found = new Set();
  const walk = (nodes) => {
    for (const node of nodes) {
      if (typeof node === "string") continue;
      if (node.t === "wiki") found.add(node.target);
      if (node.t === "list") node.items.forEach((item) => walk(item.c));
      else if (node.t === "table") [node.head, ...node.rows].forEach((row) => row.forEach(walk));
      else if (node.c) walk(node.c);
    }
  };
  walk(parse(source));
  return [...found];
}
