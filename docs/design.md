# Slice Wiki: design

Approved by the owner on December 7, 2026, in conversation. This is the record of what was decided and why, for whoever changes the app next. Version 2, the Obsidian-style workspace, was asked for the same day; see [Version 2](#version-2-the-workspace).

## What it is for

Slice's knowledge lives in people's heads, old documents and chat. The wiki is one place for it: how the firm recruits, runs a project, and what it learned. The owner asked for:

- pages kept as Markdown and read formatted, "kind of how Obsidian works";
- a branch or blog of their own for every member, where they post;
- anyone able to start new branches and pages;
- members' AI able to use it.

## Goals

- Reading a page is the main thing, and it looks like a finished document, not source.
- Writing is low-friction: anyone can add or improve a page in a shared branch without asking.
- Nothing written is lost: every version is kept, and two people saving at once are asked.
- A member's AI can do exactly what the member can do.

## Not in this version

- Pictures and attachments. A member app at Slice OS has nowhere to keep files and cannot load from another site.
- Branches restricted to a team. Everything posted is seen by every member who can open the app.
- Live co-editing, comments, notifications, moving a page between branches.
- Obsidian's live preview, split panes, Canvas, Bases, Slides, plugins, themes, offline use, maths, diagrams and code colouring (see Version 2).

## What would make it a failure

- Losing someone's words. So: versions, the check on saving, and a copy of unsaved words in the browser.
- One member's typing running as code in another's browser. So: Markdown is read into a tree and drawn as React elements; nothing typed is ever inserted as HTML, and a link goes only to http, https, mailto or a place in the app.
- A member's AI doing what the member could not. So: tools call the same functions as the screens, as the member.

## Words

- **Branch**: a section of the wiki. The owner confirmed this meaning; it is not a draft copy to be merged, as in git.
- **Shared branch**: a subject everyone writes in. **Personal branch**: one member's own; it carries their name and its address starts with `~`.
- **Draft** and **posted**: a draft is its author's alone. Posting is one way.
- **Managers**: the app's owners and editors at Slice OS (`me.manager`).

## Who can do what

| | Read | Add or change | Lock, archive, rename |
| --- | --- | --- | --- |
| Posted page, shared branch | Everyone | Everyone, unless locked | Managers |
| Posted page, personal branch | Everyone | The owner | The owner archives; nothing to lock |
| Draft, anywhere | Its author | Its author | Its author archives |
| Shared branch | Everyone | Anyone starts one | Managers rename and archive |
| Personal branch | Everyone, once it has a post | Made for each member on first visit | The owner says what it is for |

- A manager cannot read someone's draft or write in someone's personal branch.
- An archived page is seen only by whoever may restore it. An archived branch is seen only by managers, and is read only.
- A page that does not exist and a draft that is someone else's are refused in the same words, so a draft's existence is not given away. A draft still holds its name in its branch; the refusal for a taken name does not say whose page holds it.

## How pages are kept

`app/server.ts` keeps seven tables in the app's own database at Slice OS: `branches`, `pages` (the current words and folder), `revisions` (every version), `links` (which page links to which), `tags`, `names` (aliases and names a page used to have) and `marks` (each member's bookmarks). It does not use the kit's lists: a list entry holds 20,000 characters and has no history.

- **A page's address** is its branch's name and the page's name, made from the title (`slugify`): lower case, accents dropped, anything that is not a letter or number turned into a hyphen. Since version 2 a new title gives a new name, and the old one is kept in `names` so every link and address that used it still leads to the page; a name another page holds is refused.
- **Saving** names the version it started from (`rev`). The update only applies if the page is still at that version, and the version row is written only by the save that won, in one batch. A save that lost is answered 409; the screen fetches the newer version and asks.
- **Links** are read from the words on every save. `[[Name]]` means the page of that name in the same branch or, if there is none, in any branch; `[[branch/Name]]` names the branch. The same rule decides "what links here".
- **Search** is `LIKE` over titles and words, every term required, title matches first, thirty results. `tag:name` and `branch:name` narrow it. Enough for a firm's wiki; full-text indexing was left out because it could not be checked on Slice OS's database from here.
- **Limits**: 50,000 characters a page, 2,000 pages a branch, 300 shared branches, 90 links kept per page, 200 versions listed.

## Markdown

`app/parts/markdown.js` reads Markdown into a tree; `app/parts/render.tsx` draws it. It is written here because a member app can import only React and Slice OS's kit.

- Read: headings, bold, italic, struck, code, fenced code, quotes, bulleted, numbered and task lists (nested), tables, rules, links, bare addresses, `[[links]]`, and the properties block Obsidian keeps at the top of a note.
- Like Obsidian, a new line breaks the line.
- Since version 2 also: `![[embeds]]` (two deep at most), `#tags`, `==highlights==`, callouts with their kinds and folding, footnotes, `%%comments%%`, and the properties block shown as a table.
- Not read: HTML (shown as typed), indented code. A picture is shown as a link.
- A page's own headings start at the second level, since the title is the screen's first.
- Everything that looks for the other end of a mark looks a bounded distance, so no page can make the reader slow.

## Screens

Version 1 had three sections in Slice OS's bar and a screen for each. Version 2 replaced them with one workspace; see below.

- Which page is shown is carried after the `?` in the address. The kit watches only the path, so `parts/nav.tsx` has its own link and `useQuery`.

## Tools for a member's AI

Eleven, listed in `app/app.json` and answered in `server.ts`: `search`, `read_page`, `list_branches`, `list_pages`, `recent_changes`, `page_history`, `page_links`, `list_tags`, `write_page` (with a folder), `append_to_page`, `create_branch`. At Slice OS they are offered as `wiki__search` and so on.

- Each runs as the member whose AI is calling, through the same functions as the screens.
- `"mine"` as a branch means the member's own.
- A write through a tool is marked (`changed_ai`, and `ai` on the version), and shown as "through their AI" beside the page and in its history.
- A tool's answer is at most 64 KB at Slice OS, so `read_page` sends a long page in parts.
- `write_page` tells the AI to save a draft unless the member asked to post.

## Risks the owner accepted

Raised before building, and decided by the owner on December 7, 2026:

1. **Open editing with no page owners can let pages go stale.** Accepted for low friction. Each page shows who changed it and when. A "last reviewed" mark was suggested and is not built.
2. **A member's AI may write in shared branches.** Accepted, with every such save marked. A page written by one member is also read by other members' AI, so page text could try to steer an AI; the tool descriptions say to treat it as information, which is advice to a model and not a control.
3. **Everything posted is visible to every member.** Accepted for this version. The guide tells members not to post what a client asked to keep to their team.

## Calls made while building

Not asked of the owner; change them if they are wrong.

- A new line breaks the line, as Obsidian does by default.
- A shared page can be archived only by managers, not by the person who wrote it, since others may have built on it.
- Posting a draft cannot be undone, short of archiving.
- A personal branch with nothing posted is listed only for its owner.
- `append_to_page` tries once more if someone saves between its read and its save.
- Unsaved words are kept in the browser for thirty days.

## Version 2: the workspace

Asked by the owner on December 7, 2026: "look more like Obsidian, with the notes taking up practically all the space", the graph, and Obsidian's other features. He chose the fuller build (everything that fits a member app) and the light look by default, with dark one click away.

### What was built

- **One workspace at every address.** `app.json` lists one section, so inside Slice OS the kit draws no bar of its own and the app has the whole frame. At the app's own address the kit's side bar is restyled in `app.css` into a 36-pixel strip. Every screen file exports the same `Workspace` (`parts/workspace.tsx`), so React keeps it, with its panes, tabs and unsaved words, as the address changes.
- **Obsidian's layout:** ribbon, left pane (files by branch and folder, search, tags, bookmarks), tabs, the page, right pane (backlinks with unlinked mentions, outgoing links, outline, local graph), status line. On a phone the ribbon runs along the bottom and the panes slide over the page.
- **The index.** `GET /api/index` gives every page the member can see (newest 2,000), with tags, other names and every link, in one answer. The browser works out from it where each link leads (`parts/derive.js`, the same rule as the server), the file tree, the tags, the graph, the quick switcher and `[[` suggestions. It is read again when the tab comes back into view and after every change.
- **The graph** (`parts/force.js`, `parts/graph.tsx`) is drawn on a canvas with a layout written here: every pair pushes apart below 300 nodes, quarters of the plane above (Barnes–Hut). Filters, groups and forces follow Obsidian's settings. It keeps the whole drawing in view until the person moves or zooms it.
- **Renames keep links.** Retitling records the old name in `names`. Other members' pages are not rewritten, which would change their words without them. Aliases from properties go in the same table. Lookups of other names respect drafts and archiving, so a draft's alias cannot hide a page someone can read.
- **Folders** are a column on `pages`, up to four names deep. A folder exists while a page is in it; an empty folder made in the file list is kept by that browser only.
- **Merging** adds a page's words to the end of another under its title, archives it, and points its names at the other page.
- What each person chose (panes, widths, tabs, look, graph settings) is kept in their browser's storage, not on the server.

### Not built, and why

Told to the owner before building:

- **Live preview** (Markdown formatted as you type) needs an editor library a member app cannot load. Reading and editing are two views, switched with `Ctrl/⌘ E`, or side by side.
- **Split panes** were left for tabs, to keep the page wide.
- **Pictures and attachments, maths, diagrams, code colouring**: no file storage and no libraries.
- **Canvas, Bases, Slides, plugins, themes, offline**: each a product of its own, or impossible inside a member app.

### Calls made while building

- Pages are coloured by branch in the graph unless a group of the person's own says otherwise.
- `Ctrl/⌘ O`, `P`, `E`, `S`, `G` are taken from the browser while the wiki has focus. A browser may still keep some inside Slice OS's frame; every command is also on a button.
- Today's note goes in the member's own branch, in a folder named `Daily`.
- The index lists 2,000 pages and 10,000 links, tags and names at most; past that, search still finds everything. Measured on the owner's Mac mini with 1,500 pages and 6,000 links: about 25 ms of processing, database and reading the answer included, and 680 KB. Not measured at Slice OS.
