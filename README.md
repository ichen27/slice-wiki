# Slice Wiki

The knowledge base for [Slice Consulting](https://sliceos.app), laid out like Obsidian: pages written in Markdown and read formatted, a file list down one side, the page taking most of the window, what links to it down the other, and a graph of how every page connects. A branch for every subject and one for every member, a history of every page, and tools that let a member's AI read and write it. It runs on Slice OS as a member app.

![A page being read: the files on the left, the page in the middle, the pages that link to it on the right](docs/images/page-desktop.png)

| The graph of the whole wiki | Writing, with the page beside the words |
| --- | --- |
| ![Every page as a dot, coloured by branch, with lines for links](docs/images/graph-desktop.png) | ![Markdown on the left, the formatted page on the right](docs/images/edit-split.png) |
| **The dark look** | **On a phone** |
| ![The same page in the dark look](docs/images/page-dark.png) | ![A page on a phone, the ribbon along the bottom](docs/images/page-phone.png) |

More pictures are indexed in [docs/images](docs/images/README.md).

## What it does

- **An Obsidian-style workspace.** A ribbon of buttons, a left pane (files, search, tags, bookmarks), tabs, the page, a right pane (backlinks, outgoing links, outline, the page's own graph), and a line of word and link counts. The panes close and resize; the layout, tabs and look are remembered by each browser. Light by default, dark one click away.
- **Pages in Markdown, read formatted.** Headings, lists, to-dos, tables, code, quotes, links, plus Obsidian's own: `[[links]]`, `![[a page shown inside another]]`, `#tags`, `==highlights==`, `> [!tip]` callouts (folding too), footnotes, `%%comments%%`, and properties at the top of a page (`tags`, `aliases`).
- **The graph.** Every page as a dot, sized by what links to it and coloured by branch, with filters, groups of your own colours, and settings for the forces, as in Obsidian. A page's own graph sits beside it, as deep as you choose.
- **Finding things fast.** `Ctrl/⌘ O` finds a page by a few letters, or writes it if there is none. `Ctrl/⌘ P` lists every command. Resting on a link shows the page it leads to. Search understands `tag:name`.
- **Branches and folders.** A shared branch is a subject everyone writes about; every member also has a branch where only they post. Pages sit in folders inside a branch; drag one onto a folder to move it.
- **Links that survive.** A link to a page nobody has written leads to writing it. A retitled page gets a new address and its old one still leads to it, so nothing that linked to it breaks. Unlinked mentions are found and can be turned into links with one click. A page can be merged into another.
- **Nothing is lost.** Every save is a version that can be read and put back. If two people save the same page, the second is asked which to keep. Unsaved words wait in the browser.
- **Drafts, bookmarks, today's note, templates.** A draft is its author's alone until posted. Bookmarks are each person's own. Today's note opens or starts a page named for the day, from a `Daily note` page in a `Templates` folder when there is one.
- **Tools for a member's AI.** Eleven: search, read, links of a page, tags, list, history, write, append, start a branch, under the same rules as the member. What an AI writes is marked as such.

The members' guide is [app/guide.md](app/guide.md). The design, with the rules for who can do what, is [docs/design.md](docs/design.md).

## Status and limits

Version 2, the workspace, built December 7, 2026, and live at Slice OS (not yet shared). See [Published](AGENTS.md#published) for what is live at Slice OS and what has been checked there.

- **Not in Obsidian's sense:** there is no live preview (the formatted page and the Markdown are two views, switched with `Ctrl/⌘ E`, or side by side), no split panes (tabs instead), no Canvas, Bases, Slides, plugins or themes, and nothing works offline.
- **No pictures or attachments.** A member app has nowhere to keep files and cannot load a picture from another site, so a picture written in Markdown is shown as a link. No maths, diagrams or code colouring either: a member app can load no library.
- **Everything posted is visible to every member who can open the app.** There are no branches restricted to a team.
- **A page holds up to 50,000 characters,** a branch 2,000 pages, the wiki 300 shared branches. The file list and graph know the newest 2,000 pages; search finds the rest.
- **Markdown is read by this app's own reader** ([app/parts/markdown.js](app/parts/markdown.js)). It does not read HTML (shown as typed) or code set in by four spaces. As in Obsidian, a new line breaks the line.
- **Search matches words as typed,** title matches first, thirty pages at most.
- **Two people cannot write one page at the same moment.** The second save is refused and asks; there is no live co-editing.
- **Keys:** inside Slice OS's frame, a browser may keep a few `Ctrl/⌘` keys for itself. Every command is also on a button and in the command list.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
git clone https://github.com/ichen27/slice-wiki.git
cd slice-wiki
npm ci
npm run dev
```

Open <http://127.0.0.1:4178/>. The preview builds `app/` the way Slice OS does, runs `app/server.ts` against a SQLite file in `.local/`, and answers as a made-up member, Ana. Open `/__local` to be Ben, Cy or Dee, or Mo, who runs the wiki and so can lock and archive. Use a second browser or a private window to be two people at once. The first page load fetches Slice OS's kit (React and its look) from the public Slice OS repository into `.kit/`. Delete `.local/` to start with nothing saved. For a wiki with made-up pages already in it, `node scripts/screenshots.mjs --out /tmp/shots` builds one in memory and photographs it.

## Check your changes

```sh
bash ci/run.sh
```

This parses every script, runs the tests (the Markdown reader, the server's rules, the index and graph, the helpers, the local preview), checks that `app/` is something Slice OS accepts, builds the publish bundle, and runs nine tests in Chromium against the preview. The same command runs on every pull request.

## What is here

| Path | What it is |
| --- | --- |
| `app/` | The app as Slice OS takes it |
| `app/server.ts` | The database tables, every rule about who reads and writes what, the index of the wiki, and the tools for a member's AI |
| `app/parts/workspace.tsx` | The window: ribbon, panes, tabs, keys, commands, the line along the bottom |
| `app/parts/note.tsx`, `branch.tsx` | Reading, editing, history and the page's menu; a branch's own page |
| `app/parts/explorer.tsx`, `side.tsx` | The left pane (files, search, tags, bookmarks) and the right (links, outline, local graph) |
| `app/parts/graph.tsx`, `force.js` | Drawing the graph, and laying it out |
| `app/parts/markdown.js`, `render.tsx` | Reading Markdown into a tree, and drawing the tree |
| `app/parts/store.js`, `derive.js` | What the workspace remembers, and what it works out from the index |
| `app/parts/demo.js`, `demo-wiki.js` | The demo: a made-up firm's wiki answered in the browser from the server's own answers, which `scripts/demo-wiki.mjs` makes |
| `app/parts/` (others) | The editor, the boxes that find things, page previews, icons, helpers |
| `app/screens/` | One file per address; each shows the same workspace |
| `app/app.json`, `guide.md`, `icon.svg`, `app.css` | The app's name, its section and AI tools; the members' guide; the icon; the look |
| `scripts/` | Local preview, checks against Slice OS's limits, bundling, publishing, screenshots |
| `skills/wiki-drive-refresh/` | A Slice OS skill: instructions a member's AI follows to bring wiki pages up to date from a shared Google Drive |
| `vendor/slice-server/` | A copy of Slice OS's server kit, for running `server.ts` locally ([notice](THIRD-PARTY-NOTICES.md)) |
| `tests/`, `tests/browser/` | `node --test` files and the Playwright tests |
| `docs/design.md` | The design and the decisions behind it |
| `docs/images/` | Screenshots, made by `node scripts/screenshots.mjs` |

## Publishing

A member app is published through Slice OS's own tools, as the member who runs it. You need an active Slice membership, and to publish under the ID in `slice.json` you need to own that app at Slice OS. To run your own copy, change the ID first.

```sh
node scripts/slice.mjs connect      # once: sign in to Slice in your browser and allow the connection
node scripts/slice.mjs create       # once: reserves the app's ID from slice.json; it is permanent
npm run bundle
node scripts/slice.mjs publish --preview   # only the people who run the app see a preview
node scripts/slice.mjs publish             # live for everyone the app is shared with
```

The connection is kept under `~/.config/slice-wiki/`, readable only by you, never in this repository.

## Keeping pages in step with a shared drive

A wiki that copies facts from documents goes stale. This repository carries a Slice OS skill, [`skills/wiki-drive-refresh`](skills/wiki-drive-refresh/SKILL.md), that tells a member's AI how to bring pages up to date without overwriting anyone's edits. A skill is text an AI reads; nothing in it runs.

A page written from drive documents carries three things:

```
---
drive-checked: 2026-12-08
drive-rev: 3
---
The page's words.

## Sources

- [Name of the document](https://docs.google.com/document/d/ID)
```

- `drive-checked` is the date the page was last compared with its documents.
- `drive-rev` is the version the page had when that comparison was saved.
- **Sources** links each document the page was written from.

Whichever side changed more recently wins, and when both changed a person decides:

| A source document changed since `drive-checked` | The page's version is above `drive-rev` | What the AI does |
| --- | --- | --- |
| Yes | No | Brings the page up to date from the documents |
| No | Yes | Leaves the page and reports the document as behind |
| Yes | Yes | Saves nothing; shows a person both and asks |
| No | No | Nothing |

The AI needs its own way to read the drive (a Google Drive tool or a signed-in browser) as well as its connection to Slice OS. Publish the skill with:

```sh
node scripts/publish-skill.mjs wiki-drive-refresh --create --preview   # once: reserves the ID, stores a preview
node scripts/publish-skill.mjs wiki-drive-refresh --preview            # later versions
```

A person makes a preview live, shares the skill, and adds it to their own AI, on the skill's page at Slice OS.

## Contributing and reporting problems

Open an [issue](https://github.com/ichen27/slice-wiki/issues) with what you did, what you expected and what happened; for a page that reads wrongly, include the Markdown. Changes come as pull requests from a branch: write a test first for anything in `app/parts/`, `app/server.ts` or `scripts/`, and run `bash ci/run.sh` before opening one. [AGENTS.md](AGENTS.md) has the conventions.

## License

[MIT](LICENSE). The copy of Slice OS's server kit in `vendor/` is MIT as well; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Obsidian is a separate product by Dynalist Inc.; this app follows its layout and Markdown conventions and shares no code or artwork with it.
