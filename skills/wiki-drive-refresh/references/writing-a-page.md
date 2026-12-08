# Writing a refreshed page

A refresh changes what the documents changed, and nothing else.

## What to keep

- The page's title and name. Rename only if the member asks.
- Its structure and headings, unless the document's own structure changed.
- Its links to other pages, written as the page name in double square brackets.
- Its `tags` and `aliases` properties.
- Any warning box that says two sources disagree, for as long as they still disagree.

## What to change

- Facts the documents now state differently: names in offices, dates, amounts, steps, rules.
- Facts the documents no longer state: remove them. Do not keep a fact because it used to be true.
- New facts that belong on this page. A new subject gets its own page, as a draft, only if the member asks.

## How to write

- Plain words and short sentences. Say what the firm does, not what the document is.
- People appear by name and role. Read `references/what-never-goes-in.md` for what stays out.
- When two source documents disagree, say so in a warning box and give both versions with the document each comes from. Do not pick one.
- When you changed a fact, the note on the save says which, and from which document.
- A page holds up to 50,000 characters. Most are under 3,000. If a refresh would double a page, the new material probably belongs on its own page: ask.

## The properties

They sit at the very top of the page, between two lines of three hyphens. Keep every line that is there and set these two:

```
---
tags: [policy, standards]
drive-checked: 2027-01-20
drive-rev: 6
---
```

- `drive-checked` is today's date.
- `drive-rev` is the version you read, plus one.

## The Sources section

It is the last section of the page. One line for each document the page now draws on, the document's name as the link text:

```
## Sources

- [2025-26 Slice Consulting Constitution](https://docs.google.com/document/d/ID)
- [Roles and Responsibilities](https://docs.google.com/spreadsheets/d/ID)
```

- Keep the order.
- Add a document you newly used.
- Remove one only if the page no longer draws on it at all.
- If a document was renamed, use its new name.

## Saving

- Use `write_page` with the branch, the page, the whole new text, and the `rev` you read.
- A refresh replaces a posted page, so it is saved as posted, not as a draft. The member asked for the refresh; that is the ask to post.
- Start the note with `Drive refresh:` and say what changed, for example `Drive refresh: new Executive Board for 2027-28, from the Master Roster`.
- After the save, check that the version it reports equals the `drive-rev` you wrote.
