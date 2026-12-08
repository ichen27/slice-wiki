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
  - `app.json` (name, the three sections of the bar, the nine tools), `guide.md` (members read it in Slice OS), `icon.svg`, `app.css` (classes prefixed `wk-`).
  - `server.ts`: tables, rules, addresses under `/api/`, and tools.
  - `screens/home.tsx` (`/`), `search.tsx` (`/search?q=`), `mine.tsx` (`/mine`), `branch.tsx` (`/branch?b=`), `page.tsx` (`/page?b=&p=`, reading, editing and history), `new.tsx` (`/new?b=&t=`).
  - `parts/` with no page in them, each tested directly: `markdown.js` (Markdown to a tree), `wiki.js` (names, addresses, words for times, the editor's buttons), `api.js` (asking the server, unsaved words in the browser).
  - `parts/` that draw: `render.tsx` (the tree as a page), `editor.tsx`, `lists.tsx` (rows of pages, one branch's screen), `nav.tsx` (links and `useQuery`).
- `scripts/`: `app-files.mjs` (a copy of Slice OS's rules for an app's files, and its build), `check-app.mjs`, `bundle.mjs`, `slice.mjs` (the publisher), `local-slice.mjs` (runs `server.ts` here against SQLite), `dev-server.mjs` (the local preview), `screenshots.mjs`.
- `vendor/slice-server/`: a copy of Slice OS's server kit. Never edited here; see `THIRD-PARTY-NOTICES.md`.
- `tests/`: `node --test`, one file per part or script. `tests/browser/`: Playwright, four tests that share one database and run in order.

## Learned while building

- **Write `\u` escapes with care.** An editor turned `/[̀-ͯ]/` into the characters themselves, which are invisible in a diff. `grep -nP "[^\x00-\x7F]"` over `app/` should show only the middle dots in sentences and the apostrophe in `wordCount`.
- **Taking a title apart to drop accents also takes apart other scripts.** Japanese sounds lost their marks until `slugify` put the text back together (`normalize("NFC")`) after dropping Latin accents.
- **Slice OS serves a screen only at its exact address, and only to a browser opening it.** `/page` and `/page?b=…&p=…` draw; `/page/a/b` is "Not found". A script's `fetch` of a screen address also gets 404, so check screens by opening them. The local preview is more forgiving than Slice OS here.
- **The kit's `useScreen()` gives the path only.** A screen that depends on `?b=` reads it with `useQuery` from `parts/nav.tsx`, and is keyed by it so moving between two pages starts the screen afresh.
- **Types are removed, not checked,** by Slice OS and by `npm run check`.
- **The local database refuses a statement with more than 100 values,** as Slice OS's does, so a test catches it. Links are written thirty to a statement.

## Setup and checks

Node 22.13 or newer.

```sh
npm ci
bash ci/run.sh     # parse, tests, Slice OS's rules, bundle, browser tests; the same as CI
npm run dev        # the app at http://127.0.0.1:4178/, saving to .local/wiki.sqlite
npm run test:browser   # four tests in Chromium against the preview, on port 4179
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
