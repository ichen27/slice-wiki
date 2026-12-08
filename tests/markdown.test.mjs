// What a page's Markdown is read as. The reader makes a tree of plain objects, which
// parts/render.tsx draws; nothing a person types is ever handed to the browser as HTML.
import assert from "node:assert/strict";
import { test } from "node:test";
import { outline, parse, safeHref, wikiLinks } from "../app/parts/markdown.js";

const p = (...c) => ({ t: "p", c });

test("plain text is one paragraph, and an empty page is nothing", () => {
  assert.deepEqual(parse("Hello there."), [p("Hello there.")]);
  assert.deepEqual(parse(""), []);
  assert.deepEqual(parse(null), []);
  assert.deepEqual(parse("\n\n  \n"), []);
});

test("a blank line starts a new paragraph, and a new line breaks the line as in Obsidian", () => {
  assert.deepEqual(parse("One\n\nTwo"), [p("One"), p("Two")]);
  assert.deepEqual(parse("One  \nTwo\\\nThree"), [p("One", { t: "br" }, "Two", { t: "br" }, "Three")]);
});

test("headings have a level and an address of their own, and repeats are numbered", () => {
  assert.deepEqual(parse("# Getting started\n## Getting started ##\n####### seven"), [
    { t: "h", level: 1, id: "getting-started", c: ["Getting started"] },
    { t: "h", level: 2, id: "getting-started-2", c: ["Getting started"] },
    p("####### seven"),
  ]);
  assert.deepEqual(parse("Title\n===\n\nPart\n---"), [
    { t: "h", level: 1, id: "title", c: ["Title"] },
    { t: "h", level: 2, id: "part", c: ["Part"] },
  ]);
  assert.deepEqual(parse("#hashtag"), [p({ t: "tag", name: "hashtag" })]);
});

test("bold, italic, struck and code", () => {
  assert.deepEqual(parse("a **b** *c* ~~d~~ `e*f*`"), [
    p("a ", { t: "strong", c: ["b"] }, " ", { t: "em", c: ["c"] }, " ", { t: "del", c: ["d"] }, " ", { t: "codespan", text: "e*f*" }),
  ]);
  assert.deepEqual(parse("***both***"), [p({ t: "strong", c: [{ t: "em", c: ["both"] }] })]);
  assert.deepEqual(parse("*a **b** c*"), [p({ t: "em", c: ["a ", { t: "strong", c: ["b"] }, " c"] })]);
  assert.deepEqual(parse("__bold__ and _it_"), [p({ t: "strong", c: ["bold"] }, " and ", { t: "em", c: ["it"] })]);
});

test("marks that are not marks stay as typed", () => {
  assert.deepEqual(parse("2 * 3 * 4"), [p("2 * 3 * 4")]);
  assert.deepEqual(parse("snake_case_name"), [p("snake_case_name")]);
  assert.deepEqual(parse("a \\*star\\* and a lone * and ** too"), [p("a *star* and a lone * and ** too")]);
  assert.deepEqual(parse("an unclosed `tick"), [p("an unclosed `tick")]);
  assert.deepEqual(parse("`` a ` b ``"), [p({ t: "codespan", text: "a ` b" })]);
});

test("HTML is text, never markup", () => {
  assert.deepEqual(parse('<script>alert(1)</script> <img src=x onerror="y">'), [
    p('<script>alert(1)</script> <img src=x onerror="y">'),
  ]);
});

test("links go to the web, to mail and inside the app, and nowhere else", () => {
  assert.deepEqual(parse("[Slice](https://sliceos.app) and [me](mailto:a@b.co)"), [
    p({ t: "link", href: "https://sliceos.app", c: ["Slice"] }, " and ", { t: "link", href: "mailto:a@b.co", c: ["me"] }),
  ]);
  assert.deepEqual(parse('[a **b**](https://x.test/a_(b) "title")'), [
    p({ t: "link", href: "https://x.test/a_(b)", c: ["a ", { t: "strong", c: ["b"] }] }),
  ]);
  // A link that would run code is shown as its words.
  assert.deepEqual(parse("[click](javascript:alert(1))"), [p("click")]);
  assert.deepEqual(parse("[click](data:text/html,x)"), [p("click")]);
  assert.deepEqual(parse("[not a link] (x)"), [p("[not a link] (x)")]);
  assert.equal(safeHref("https://a.test"), "https://a.test");
  assert.equal(safeHref("/page?b=x"), "/page?b=x");
  assert.equal(safeHref("#part"), "#part");
  assert.equal(safeHref(" JavaScript:alert(1)"), null);
  assert.equal(safeHref("//evil.test"), null);
  assert.equal(safeHref("vbscript:x"), null);
});

test("a web address typed bare is a link, without the full stop after it", () => {
  assert.deepEqual(parse("See https://sliceos.app/a?b=1. Then <https://x.test>"), [
    p("See ", { t: "link", href: "https://sliceos.app/a?b=1", c: ["https://sliceos.app/a?b=1"] }, ". Then ", {
      t: "link",
      href: "https://x.test",
      c: ["https://x.test"],
    }),
  ]);
  assert.deepEqual(parse("(https://x.test/a)"), [p("(", { t: "link", href: "https://x.test/a", c: ["https://x.test/a"] }, ")")]);
});

test("a picture cannot be loaded from another site, so it is shown as a link", () => {
  assert.deepEqual(parse("![A chart](https://x.test/c.png)"), [p({ t: "image", alt: "A chart", src: "https://x.test/c.png" })]);
});

test("double brackets link to another page, with other words when given", () => {
  assert.deepEqual(parse("See [[Case interviews]] and [[recruiting/Timeline|the timeline]]."), [
    p("See ", { t: "wiki", target: "Case interviews", label: "Case interviews" }, " and ", {
      t: "wiki",
      target: "recruiting/Timeline",
      label: "the timeline",
    }, "."),
  ]);
  assert.deepEqual(parse("![[Embedded]] [[ ]] [[a\nb]]"), [
    p({ t: "embed", target: "Embedded", label: "Embedded" }, " [[ ]] [[a", { t: "br" }, "b]]"),
  ]);
  assert.deepEqual(wikiLinks("[[A]] `[[not]]` [[B|b]] [[A]]\n```\n[[code]]\n```"), ["A", "B"]);
});

test("fenced code is kept exactly, with its language", () => {
  assert.deepEqual(parse("```js\nconst a = **1**;\n\n  [[x]]\n```\nafter"), [
    { t: "code", lang: "js", text: "const a = **1**;\n\n  [[x]]" },
    p("after"),
  ]);
  assert.deepEqual(parse("~~~\nopen to the end"), [{ t: "code", lang: "", text: "open to the end" }]);
});

test("quotes hold anything, and a rule is a line of dashes", () => {
  assert.deepEqual(parse("> One\n> > Two\n\n---\n***"), [
    { t: "quote", c: [p("One"), { t: "quote", c: [p("Two")] }] },
    { t: "hr" },
    { t: "hr" },
  ]);
});

test("lists: bullets, numbers, tasks, and lists inside lists", () => {
  assert.deepEqual(parse("- one\n- two\n  - inner\n- three"), [
    {
      t: "list",
      ordered: false,
      start: 1,
      items: [
        { task: null, c: [p("one")] },
        { task: null, c: [p("two"), { t: "list", ordered: false, start: 1, items: [{ task: null, c: [p("inner")] }] }] },
        { task: null, c: [p("three")] },
      ],
    },
  ]);
  assert.deepEqual(parse("3. three\n4. four\n\ntext"), [
    { t: "list", ordered: true, start: 3, items: [{ task: null, c: [p("three")] }, { task: null, c: [p("four")] }] },
    p("text"),
  ]);
  assert.deepEqual(parse("- [ ] to do\n- [x] done"), [
    { t: "list", ordered: false, start: 1, items: [{ task: false, c: [p("to do")] }, { task: true, c: [p("done")] }] },
  ]);
  // A bullet after numbers is another list.
  assert.equal(parse("1. a\n- b").length, 2);
  // An item with a second paragraph.
  assert.deepEqual(parse("- one\n\n  more\n- two")[0].items[0].c, [p("one"), p("more")]);
  // A year at the start of a line does not start a list in the middle of a paragraph.
  assert.deepEqual(parse("It was\n2020. A long year."), [p("It was", { t: "br" }, "2020. A long year.")]);
});

test("tables, with a side for each column", () => {
  assert.deepEqual(parse("| Name | Hours |\n|:--|--:|\n| Ana | **3** |\n| Ben \\| Cy | 4 |\nafter"), [
    {
      t: "table",
      align: ["left", "right"],
      head: [["Name"], ["Hours"]],
      rows: [
        [["Ana"], [{ t: "strong", c: ["3"] }]],
        [["Ben | Cy"], ["4"]],
      ],
    },
    p("after"),
  ]);
  // Without the line of dashes it is only text.
  assert.equal(parse("a | b\nc | d")[0].t, "p");
});

test("what Obsidian keeps at the top of a note is set apart", () => {
  assert.deepEqual(parse("---\ntags: [a]\n---\n# Title"), [
    { t: "meta", text: "tags: [a]", values: { tags: ["a"] } },
    { t: "h", level: 1, id: "title", c: ["Title"] },
  ]);
});

test("the outline is the page's headings", () => {
  assert.deepEqual(outline(parse("# A *b*\ntext\n## C `d`\n> # quoted")), [
    { level: 1, id: "a-b", text: "A b" },
    { level: 2, id: "c-d", text: "C d" },
  ]);
});

test("nothing typed can make the reader loop or run out of room", () => {
  const deep = ">".repeat(200) + " deep";
  assert.ok(parse(deep).length > 0);
  const long = ("- a\n" + "  ".repeat(40) + "- b\n").repeat(50) + "*".repeat(5000) + "[".repeat(5000);
  const began = Date.now();
  assert.ok(parse(long).length > 0);
  assert.ok(Date.now() - began < 2000, "reading took too long");
});

test("highlights, tags and comments, as Obsidian writes them", () => {
  assert.deepEqual(parse("A ==bright *idea*== here."), [p("A ", { t: "mark", c: ["bright ", { t: "em", c: ["idea"] }] }, " here.")]);
  assert.deepEqual(parse("a == b == c and a==b"), [p("a == b == c and a==b")]);
  assert.deepEqual(parse("See #clients/retail and (#Q4) but not a#b, #123 or `#code`."), [
    p("See ", { t: "tag", name: "clients/retail" }, " and (", { t: "tag", name: "Q4" }, ") but not a#b, #123 or ", { t: "codespan", text: "#code" }, "."),
  ]);
  assert.deepEqual(parse("Kept %%not this%% kept."), [p("Kept  kept.")]);
  assert.deepEqual(parse("Before\n\n%%\nA note to ourselves.\n\n# Not a heading\n%%\n\nAfter"), [p("Before"), p("After")]);
  assert.deepEqual(parse("A block with a name. ^intro-1"), [p("A block with a name.")]);
});

test("a quote that names a kind is a callout, and may fold", () => {
  assert.deepEqual(parse("> [!tip] Use the *template*\n> It saves time.\n> - one"), [
    {
      t: "callout",
      kind: "tip",
      title: ["Use the ", { t: "em", c: ["template"] }],
      fold: null,
      c: [p("It saves time."), { t: "list", ordered: false, start: 1, items: [{ task: null, c: [p("one")] }] }],
    },
  ]);
  assert.deepEqual(parse("> [!WARNING]-\n> Careful."), [{ t: "callout", kind: "warning", title: ["Warning"], fold: "closed", c: [p("Careful.")] }]);
  assert.equal(parse("> [!faq]+ Open")[0].fold, "open");
  assert.equal(parse("> [not a callout]\n> text")[0].t, "quote");
});

test("a page shown inside another stands alone; in a line it is part of the line", () => {
  assert.deepEqual(parse("![[Offer letters]]"), [{ t: "embed", target: "Offer letters", label: "Offer letters" }]);
  assert.deepEqual(parse("See ![[ops/Timeline|the dates]] here."), [p("See ", { t: "embed", target: "ops/Timeline", label: "the dates" }, " here.")]);
  assert.deepEqual(wikiLinks("![[A]] and [[B]]\n\n> [!note] [[C]]\n> [[D]][^1]\n\n[^1]: [[E]]"), ["A", "B", "C", "D", "E"]);
});

test("footnotes are numbered as the page first points to them, and listed at its end", () => {
  const tree = parse("Second[^b] and first[^a], again[^b], lost[^zz].\n\n[^a]: The *first*.\n[^b]: The second,\n  carried on.\n[^unused]: Never pointed to.");
  assert.deepEqual(tree, [
    p("Second", { t: "fnref", id: "b", n: 1 }, " and first", { t: "fnref", id: "a", n: 2 }, ", again", { t: "fnref", id: "b", n: 1 }, ", lost", { t: "fnref", id: "zz", n: 0 }, "."),
    {
      t: "footnotes",
      items: [
        { id: "b", n: 1, c: ["The second,", { t: "br" }, "carried on."] },
        { id: "a", n: 2, c: ["The ", { t: "em", c: ["first"] }, "."] },
      ],
    },
  ]);
  // Reading one page leaves nothing behind for the next.
  assert.deepEqual(parse("Plain[^a]."), [p("Plain", { t: "fnref", id: "a", n: 0 }, ".")]);
});

test("properties are read as names and values", () => {
  const [meta, ...rest] = parse("---\ntags: [clients, Q4]\naliases:\n  - The plan\n  - \"Plan B\"\nowner: Ana\nempty:\n---\nWords.");
  assert.deepEqual(meta.values, { tags: ["clients", "Q4"], aliases: ["The plan", "Plan B"], owner: ["Ana"], empty: [] });
  assert.deepEqual(rest, [p("Words.")]);
  // A rule at the top of a page with no closing line is a rule, not properties.
  assert.equal(parse("---\nJust words.")[0].t, "hr");
});
