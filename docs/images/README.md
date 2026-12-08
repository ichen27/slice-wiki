# Pictures

Screenshots of the app in the local preview, with made-up pages and members, at a 1440 by 900 window (390 by 844 for a phone). All are PNG, taken by `node scripts/screenshots.mjs` (needs `npx playwright install chromium`), which seeds the pages and writes these files. `--out <folder>` writes them elsewhere and `--only page-desktop,graph-desktop` takes some of them.

| File | What it shows |
| --- | --- |
| [page-desktop.png](page-desktop.png) | A page being read: files on the left, the page with its properties, a callout and a highlight, backlinks on the right |
| [page-dark.png](page-dark.png) | The same in the dark look |
| [edit-desktop.png](edit-desktop.png) | Editing: the Markdown with the formatting buttons |
| [edit-split.png](edit-split.png) | Editing with the formatted page beside the words |
| [graph-desktop.png](graph-desktop.png), [graph-dark.png](graph-dark.png) | The graph of the whole wiki, coloured by branch, in both looks |
| [local-graph.png](local-graph.png) | A page with its own graph in the right pane |
| [switcher.png](switcher.png) | Finding a page by a few letters (`Ctrl/⌘ O`) |
| [commands.png](commands.png) | The command list (`Ctrl/⌘ P`), dark look |
| [home-desktop.png](home-desktop.png) | An empty tab: ways to start, drafts, recent changes |
| [search-desktop.png](search-desktop.png) | Search in the left pane, with the words near each match |
| [branch-desktop.png](branch-desktop.png) | A shared branch's own page |
| [history-desktop.png](history-desktop.png) | A page's versions |
| [page-phone.png](page-phone.png), [files-phone.png](files-phone.png), [graph-phone.png](graph-phone.png) | On a phone: a page, the files sliding over it, the graph |
