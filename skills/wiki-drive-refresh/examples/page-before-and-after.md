# Example: one page, before and after a refresh

The names and dates are made up. `ID` stands for a document's real ID.

## What `read_page` returned

Version (`rev`): 3

```
---
tags: [firm, people, executive-board]
aliases: [Executive Board, EBoard]
drive-checked: 2026-12-08
drive-rev: 3
---
The Executive Board runs the firm and does not work on projects.

| Office | Held by |
| --- | --- |
| [[President]] | Alex Kim |
| [[VP of Finance]] | Jo Park |

## Sources

- [2026-2027 Master Roster](https://docs.google.com/spreadsheets/d/ID)
- [2025-26 Slice Consulting Constitution](https://docs.google.com/document/d/ID)
```

## What the drive said

- 2026-2027 Master Roster: last changed January 14, 2027.
- 2025-26 Slice Consulting Constitution: last changed January 5, 2026.

## Sorting it

- Drive changed? Yes. The roster changed after December 8, 2026.
- Wiki changed? No. The version is 3 and `drive-rev` is 3.
- Case: **drive is newer**. Read the roster. It now lists Riya Shah as VP of Finance.

## What was saved

`write_page` with `rev: 3` and the note `Drive refresh: Riya Shah is VP of Finance from Spring 2027, from the Master Roster`.

```
---
tags: [firm, people, executive-board]
aliases: [Executive Board, EBoard]
drive-checked: 2027-01-20
drive-rev: 4
---
The Executive Board runs the firm and does not work on projects.

| Office | Held by |
| --- | --- |
| [[President]] | Alex Kim |
| [[VP of Finance]] | Riya Shah |

## Sources

- [2026-2027 Master Roster](https://docs.google.com/spreadsheets/d/ID)
- [2025-26 Slice Consulting Constitution](https://docs.google.com/document/d/ID)
```

The save reported version 4, which equals `drive-rev`. Only the one cell, the date and the number changed.

## The same page if someone had edited it

If `read_page` had returned version 5 with `drive-rev: 3`, the wiki changed too. That is **both changed**: save nothing, show the member the roster's line and the page's line, and ask.
