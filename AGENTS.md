# Working on Slice Wiki

Repository: <https://github.com/ichen27/slice-wiki> (public, MIT). A member app for Slice OS. Read `README.md` first, then `docs/design.md`.

## What this is, and its hard limits

- An app in Slice OS's app format: source in `app/`, built by Slice OS. The app never contains an `index.html`, a bar, a settings or sharing screen, or React itself; Slice OS supplies them. The contract is `docs/member-apps.md` and `platform/src/app-shape/` in `sliceconsultingsu/slice-launcher`.
- Screens and parts may import only `react`, `@slice/kit` and the app's own files, by their whole name with the ending. No other library can be installed or loaded. That is why the Markdown reader is written here.
- Server code is one file, `app/server.ts`. It imports `@slice/server` and nothing else, not even the app's own files. So `slugify` and the reading of `[[links]]` are written twice, in `server.ts` and `parts/wiki.js`; a test checks they agree. Change both together.
- The app cannot call another site, load a picture from one, keep a file, send email or run on a timer.
- **Nothing a person types is inserted as HTML.** `parts/markdown.js` makes a tree and `parts/render.tsx` draws it as elements. Never use `dangerouslySetInnerHTML`. A link's address goes through `safeHref`.
- **Every address and tool in `server.ts` checks who is asking before it reads or writes,** and every refusal has a test in `tests/server.test.mjs`. Do not add one without the other. The rules are at the top of `server.ts` and in the design under "Who can do what".
- A tool for a member's AI calls the same function as the screen does, with `ai` true. Do not give a tool a path of its own around the rules.

## Layout

- `app/`: the app as Slice OS takes it.
  - `app.json` (name, one section so Slice OS draws no bar of its own, the eleven tools), `guide.md` (members read it in Slice OS), `icon.svg`, `app.css` (classes prefixed `wk-`; the light and dark looks; the kit's bar restyled as a slim strip).
  - `server.ts`: tables, rules, addresses under `/api/` (among them `/api/index`, the whole wiki in one answer), and tools.
  - `screens/*.tsx`: one per address (`/`, `/page?b=&p=`, `/branch?b=`, `/new?b=&t=&f=`, `/search?q=`, `/mine`, `/graph`, `/demo`). Each only exports `Workspace`, so moving between addresses keeps the workspace. A new address needs a screen file, or the kit loads the page afresh.
  - `parts/` with no page in them, each tested directly: `markdown.js` (Markdown to a tree), `wiki.js` (names, addresses, properties, tags, matching typed letters, templates), `derive.js` (what follows from the index), `force.js` (the graph's layout), `api.js` (asking the server, unsaved words in the browser).
  - `parts/` that draw: `workspace.tsx` (the window, keys, commands), `note.tsx` (reading, editing, history, the page's menu), `branch.tsx`, `explorer.tsx` (left pane), `side.tsx` (right pane), `graph.tsx`, `palette.tsx` (the boxes that find things), `hover.tsx` (page previews), `render.tsx`, `editor.tsx`, `icons.tsx`, `nav.tsx` (links, `useQuery`, `tell` for commands to the open page), `store.js` (what the workspace remembers).
- `scripts/`: `app-files.mjs` (a copy of Slice OS's rules for an app's files, and its build), `check-app.mjs`, `bundle.mjs`, `slice.mjs` (the publisher), `local-slice.mjs` (runs `server.ts` here against SQLite), `dev-server.mjs` (the local preview), `screenshots.mjs`.
- `skills/wiki-drive-refresh/`: a Slice OS skill (text only) that tells a member's AI how to refresh pages from a shared Google Drive. `scripts/publish-skill.mjs` publishes it; `tests/skills.test.mjs` holds it to Slice OS's limits and keeps real drive addresses out of this public repository.
- `vendor/slice-server/`: a copy of Slice OS's server kit. Never edited here; see `THIRD-PARTY-NOTICES.md`.
- `tests/`: `node --test`, one file per part or script. `tests/browser/`: Playwright, nine tests that share one database and run in order.

## Learned while building

- **Write `\u` escapes with care.** An editor turned `/[̀-ͯ]/` into the characters themselves, which are invisible in a diff. `grep -rnP "[\x{0300}-\x{036F}\x{200B}-\x{200F}\x{FEFF}]" app/` should find nothing. Visible non-ASCII in `app/` is only punctuation and key symbols (· … ⌘ ↑ ↓ ⋯ ⏎ − ’).
- **Taking a title apart to drop accents also takes apart other scripts.** Japanese sounds lost their marks until `slugify` put the text back together (`normalize("NFC")`) after dropping Latin accents.
- **Slice OS serves a screen only at its exact address, and only to a browser opening it.** `/page` and `/page?b=…&p=…` draw; `/page/a/b` is "Not found". A script's `fetch` of a screen address also gets 404, so check screens by opening them. The local preview is more forgiving than Slice OS here.
- **The kit's `useScreen()` gives the path only.** A screen that depends on `?b=` reads it with `useQuery` from `parts/nav.tsx`, and is keyed by it so moving between two pages starts the screen afresh.
- **Types are removed, not checked,** by Slice OS and by `npm run check`.
- **The local database refuses a statement with more than 100 values,** as Slice OS's does, so a test catches it. Links are written thirty to a statement.
- **Where a link leads is decided twice:** in `server.ts` (`linksOut`, `linksHere`) and in `parts/derive.js` for the browser. The same page's own name in its own branch, then an alias or old name, then the page of that name changed last in any branch. Change both together.
- **The kit draws a bare frame inside Slice OS only when the app lists at most one section.** That is what gives the workspace the whole frame. Adding a second section brings back Slice OS's side bar.
- **Slice OS refuses an app whose tool description is over 600 characters,** or that has more than 12 tools. `scripts/app-files.mjs` checks both, since preview 2 was first refused for a 664-character `write_page`.
- **The first requests after the code starts can arrive together.** Preview 2's first load at Slice OS failed on one request while another added the `folder` column. `ready()` now shares one run per database, and a column another copy just added counts as added. The local database runs a batch in one step, as D1 does, so tests can send requests at once.
- **The demo never asks the server.** While it is on (`inDemo()` in `parts/api.js`, kept in the tab's session storage), `ask()` answers from `parts/demo.js`, which gives the server's own answers recorded in `parts/demo-wiki.js` with every time moved up to now, finds search results by the same rules as `search()` in `server.ts`, and refuses every change. `switchWiki()` in `store.js` swaps the whole workspace, keeps the demo's tabs under their own key, and `turn` stops a late answer from one wiki showing in the other. `parts/demo-wiki.js` is made, not written: change the pages in `scripts/demo-wiki.mjs` and run `node scripts/demo-wiki.mjs`. A change to the server's answers makes `tests/demo.test.mjs` fail until it is run again, and a change to `search()` must be made in `demoSearch` too. Everyone in it is made up.
- **`app.css` overrides the kit's colours for the dark look** under `html[data-wk-theme="dark"]`, so the kit's buttons and dialogs follow. Check both looks after changing either.

## Setup and checks

Node 22.13 or newer.

```sh
npm ci
bash ci/run.sh     # parse, tests, Slice OS's rules, bundle, browser tests; the same as CI
npm run dev        # the app at http://127.0.0.1:4178/, saving to .local/wiki.sqlite
npm run test:browser   # nine tests in Chromium against the preview, on port 4179
```

The preview acts as Ana, Ben, Cy, Dee or Mo (who runs the wiki). Open `/__local` to choose. It listens on this computer only; from another computer, forward the port over SSH.

Write the test first for anything in `app/parts/`, `app/server.ts` or `scripts/`, and watch it fail. The server runs at Slice OS on Cloudflare D1: keep each request to a few database calls, bind at most 100 values in a statement, and stay inside 50 ms of processing.

## Changes and publishing

- Work on a branch, small commits, open a pull request, merge only after the checks pass. Do not push changes straight to `main`.
- Publish only from `main`, after merging, as the owner and with the owner's connection to Slice OS. Publish a preview first and open it before publishing for real. Never commit the connection's pass or print it.
- Commits are the owner's alone, under the owner's GitHub identity (`ichen27`), with no co-author or tool credit lines.

## Shipping decisions

Recorded December 7, 2026, by the owner:

- **Where it runs:** Slice OS (`sliceos.app`) as a member app. Not deployed to Limelight Labs OS.
- **Repository:** public, MIT license.
- **Name:** descriptive, Slice Wiki. Repository `ichen27/slice-wiki`; app ID `wiki`, if it is free at Slice OS.
- **Announcement:** not decided. The owner skipped the question; ask again before posting anything.

## Published

- **December 7, 2026: the app ID `wiki` was reserved**, and **version 1 was published as a preview** from commit `a22fe94` on `main`. Address <https://wiki.sliceos.app>; under Slice OS's bar at <https://sliceos.app/build/wiki>. Not live, not shared, Private. Slice OS accepted 17 files, the server code and all nine tools.
- Checked at Slice OS as the owner, without writing a page:
  - The tables were made in Slice OS's database, and the owner's own branch (`~ivan-chen`) was made on first use.
  - The owner's AI connection is offered all nine tools, named `wiki__search`, `wiki__read_page` and so on. `wiki__list_branches`, `wiki__list_pages`, `wiki__recent_changes` and `wiki__search` answered, and `wiki__read_page` refused a page that does not exist in the app's own words.
  - `/api/home`, `/api/branches/mine` and `/api/search` answer 200, `/api/read/…` answers 404 for a page that does not exist, and `/__slice/organization` answers.
  - Home, Search, My branch, New page, a branch at `/branch?b=…` and a page at `/page?b=…&p=…` draw at the app's own address, and each keeps its `?…` when opened directly. Home draws under Slice OS's bar.
  - Signed out, every address answers 401.
- Not checked at Slice OS: saving a page, by hand or through a tool (nothing has been written there yet, and a page cannot be deleted, only archived); history, locking and archiving; two people saving the same page; the rules with a second member; Copy link inside Slice OS's frame; a phone.
- The connection used to publish is kept outside this repository. On the owner's Mac mini, `~/.config/slice-wiki/connection-claude.json` is a link to the connection already saved for Overlap's publisher, on the owner's word that the existing access be used, so there is one pass in one place.
- **December 7, 2026: version 2, the workspace and the graph, was published as a preview** from commit `f4ed573` on `main` (pull requests 3 and 4). Not live, not shared. Slice OS accepted 29 files, the server code and all eleven tools.
- Checked at Slice OS as the owner, still without writing a page:
  - The `folder` column was added to the existing pages table. The very first load in Slice OS's frame showed "This app's server code failed" on `/api/home`; after a reload every request answered 200. That was two first requests adding the column at once, fixed afterwards in `ready()` (pull request 5).
  - Inside Slice OS the workspace fills the frame with no bar of its own; at <https://wiki.sliceos.app> it has the slim top strip.
  - `/api/home`, `/api/index`, `/api/branches/mine` and `/api/search` answered in 86 to 184 ms, timed from the browser.
  - ⌘O opens the page switcher at the app's own address, ⌘G opens the graph, and ⌘P opens the command list inside Slice OS's frame. The keys were sent by the browser tool, which may not match Chrome's own handling of ⌘P and ⌘O when a person presses them.
- Not checked at Slice OS for version 2: saving a page, history, two members, a phone, and the graph with real pages (there are none yet).
- **December 7, 2026: version 3, with that fix, was published as a preview** from commit `864cf5a` on `main`. Not live, not shared. 29 files, the server code and eleven tools. It drew on its first load inside Slice OS's frame and at its own address. `/api/home`, `/api/index`, `/api/branches/mine` and `/api/search`, asked all at once, each answered 200 in 126 to 296 ms. The database already had the `folder` column, so this load could not show the race itself; the test in `tests/server.test.mjs` covers that.
- **December 7, 2026: on the owner's word, version 4 was published live** from commit `c40c121` on `main`. Its app files are the same as preview 3's. It is still shared with no one: Slice OS's bar says it is "live, and private to its owners and editors". Sharing is the owner's choice, through Slice OS's Share button. It drew inside Slice OS's frame and at <https://wiki.sliceos.app>, the graph screen drew empty at `/graph`, and `/api/home`, `/api/index` and `/api/branches/mine` answered 200 in 109 to 122 ms.
- **December 8, 2026: the wiki holds its first real pages.** On the owner's word, 72 pages of firm knowledge were written into four shared branches (`firm`, `projects`, `recruiting`, `member-life`) through the `wiki__` tools, plus a guide page, `firm/how-to-use-this-wiki`, for members and their AI. The pages' words are the firm's and are not in this repository.
  - Pages written from the firm's shared drive carry `drive-checked`, `drive-rev` and a `## Sources` list of links. The owner's rule is "whatever is newer" wins; it was built as four cases so that a page and a document that both changed are never settled silently (see the README).
  - Run from the owner's connection, the skill's sorting step read all 73 pages and sorted them without a miss. Comparing folder names found 15 clients missing from one page; that page was refreshed (version 3 to 4, `drive-rev: 4`).
  - Not checked: the skill read and followed by another AI program; a member other than the owner; the "both changed" case on a real page.
  - Tools that take `page` want the page's short name (`saved.page` in `write_page`'s answer), not its title.
  - A link in double square brackets is counted as a link even inside backticks, so a page that explains the syntax should not write a made-up name that way.
- **December 8, 2026: the skill `wiki-drive-refresh` was created at Slice OS and version 1 published as a preview** from commit `388e9e6` on `main`: 7 files, at <https://sliceos.app/skills/wiki-drive-refresh>. Not live and not shared. Making it live, sharing it and adding it to anyone's AI are the owner's to do on that page.
