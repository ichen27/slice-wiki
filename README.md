# Slice Wiki

The knowledge base for [Slice Consulting](https://sliceos.app): pages written in Markdown and read formatted, a branch for every subject and one for every member, a history of every page, and tools that let a member's AI read and write it. It runs on Slice OS as a member app.

![A page being read: the branch's pages on the left, the page in the middle, its outline and the pages that link to it on the right](docs/images/page-desktop.png)

| Writing, with the preview beside it | On a phone |
| --- | --- |
| ![The editor: Markdown on the left, the formatted page on the right](docs/images/edit-desktop.png) | ![A page on a phone](docs/images/page-phone.png) |

More pictures are indexed in [docs/images](docs/images/README.md).

## What it does

- **Pages in Markdown, read formatted.** Headings, lists, to-dos, tables, code, quotes and links. Editing shows the source with a live preview beside it.
- **Branches.** A shared branch is a subject everyone writes about, such as Recruiting. Every member also has a branch of their own, where only they post. New posts show on the front page.
- **Links between pages.** `[[Page name]]`, as in Obsidian. A link to a page nobody has written leads to writing it, and every page lists the pages that link to it.
- **Nothing is lost.** Every save is kept as a version that can be read and put back. If two people save the same page, the second is asked which to keep.
- **Drafts.** A draft is seen by its author alone until it is posted.
- **Search** across titles and text.
- **Tools for a member's AI.** Search, read, list, write, append and start a branch, under the same rules as the member. What an AI writes is marked as such.

The members' guide is [app/guide.md](app/guide.md). The design, with the rules for who can do what, is [docs/design.md](docs/design.md).

## Status and limits

Version 1, built December 7, 2026. See [Published](AGENTS.md#published) for what is live at Slice OS and what has been checked there.

- **No pictures or attachments.** A member app has nowhere to keep files and cannot load a picture from another site, so a picture written in Markdown is shown as a link.
- **Everything posted is visible to every member who can open the app.** There are no branches restricted to a team.
- **A page holds up to 50,000 characters,** a branch 2,000 pages, the wiki 300 shared branches.
- **Markdown is read by this app's own reader** ([app/parts/markdown.js](app/parts/markdown.js)), because a member app can load no library. It does not read HTML (shown as typed), code set in by four spaces, or footnotes. As in Obsidian, a new line breaks the line.
- **A page's address is set by its first title** and does not change when it is retitled. Renaming does not rewrite links elsewhere; they keep working because the address stays.
- **Search matches whole words or parts of words as typed,** without ranking beyond putting title matches first, and returns thirty pages at most.
- **Two people cannot write one page at the same moment.** The second save is refused and asks; there is no live co-editing.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
git clone https://github.com/ichen27/slice-wiki.git
cd slice-wiki
npm ci
npm run dev
```

Open <http://127.0.0.1:4178/>. The preview builds `app/` the way Slice OS does, runs `app/server.ts` against a SQLite file in `.local/`, and answers as a made-up member, Ana. Open `/__local` to be Ben, Cy or Dee, or Mo, who runs the wiki and so can lock and archive. Use a second browser or a private window to be two people at once. The first page load fetches Slice OS's kit (React and its look) from the public Slice OS repository into `.kit/`. Delete `.local/` to start with nothing saved.

## Check your changes

```sh
bash ci/run.sh
```

This parses every script, runs the tests (the Markdown reader, the server's rules, the helpers, the local preview), checks that `app/` is something Slice OS accepts, builds the publish bundle, and runs four tests in Chromium against the preview. The same command runs on every pull request.

## What is here

| Path | What it is |
| --- | --- |
| `app/` | The app as Slice OS takes it |
| `app/server.ts` | The database tables, every rule about who reads and writes what, and the tools for a member's AI |
| `app/parts/markdown.js`, `render.tsx` | Reading Markdown into a tree, and drawing the tree |
| `app/parts/` | The editor, lists, navigation, and helpers shared by screens |
| `app/screens/` | One file per screen: `home`, `search`, `mine`, `branch`, `page`, `new` |
| `app/app.json`, `guide.md`, `icon.svg` | The app's name, sections and AI tools; the members' guide; the icon |
| `scripts/` | Local preview, checks against Slice OS's limits, bundling, publishing, screenshots |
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

## Contributing and reporting problems

Open an [issue](https://github.com/ichen27/slice-wiki/issues) with what you did, what you expected and what happened; for a page that reads wrongly, include the Markdown. Changes come as pull requests from a branch: write a test first for anything in `app/parts/`, `app/server.ts` or `scripts/`, and run `bash ci/run.sh` before opening one. [AGENTS.md](AGENTS.md) has the conventions.

## License

[MIT](LICENSE). The copy of Slice OS's server kit in `vendor/` is MIT as well; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
