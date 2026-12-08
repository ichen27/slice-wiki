# Wiki

The wiki is Slice's knowledge base: how we recruit, how we run a client project, what worked last semester. Pages are written in Markdown and read formatted. Anyone can write a page and anyone can improve one. If you have used Obsidian, it will feel familiar.

## See the demo

**See a demo wiki** on the front page opens a made-up firm's wiki in place of the real one: two shared branches, three members' own branches, and pages with links, tags, callouts, a table, a footnote and a history. You see it as a made-up member. Everything works for reading, and you can try writing, but nothing is saved. A strip across the top says the demo is on; choose **Leave the demo** to go back to the real wiki.

## Find your way around

- **Down the left edge** are buttons for the things you do most: show or hide the files, find a page, the graph, a new page, today's note, a random page, every command, the dark look, and help.
- **The left pane** has four tabs: **Files** (every branch, with its folders and pages), **Search**, **Tags** and **Bookmarks**.
- **In the middle** is the page, with a tab for each page you have open. Hold `Ctrl` (`⌘` on a Mac) while clicking a link to open it in a new tab.
- **The right pane** is about the page you are on: the pages that link to it, the pages it links to, its headings, and its own graph.
- **Along the bottom**: how many words, and how many pages link here.

Drag the edge of a pane to make it wider, or close it to give the page the whole window. The wiki remembers how you left it, in this browser.

| Keys | Does |
| --- | --- |
| `Ctrl/⌘ O` | Find a page by a few letters of its name, or write it if there is none |
| `Ctrl/⌘ P` | Every command, by name |
| `Ctrl/⌘ E` | Switch between reading and editing |
| `Ctrl/⌘ S` | Save, while editing |
| `Ctrl/⌘ G` | The graph |

Rest the pointer on a link to see the start of the page it leads to.

## Branches and folders

A **branch** is a section of the wiki.

- A **shared branch** is a subject everyone writes about together, such as Recruiting or Client playbooks. Anyone can start one with the **New branch** button above the files, add a page to it, and change a page in it.
- Your **own branch** is yours alone, under **My branch**. Only you can post there. Everyone can read what you post, and new posts show on the front page.

Inside a branch, pages can sit in **folders**, up to four deep. Choose a folder when you write a page, drag a page onto a folder in the file list, or choose **Move to a folder** from the page's **⋯** menu.

## Write a page

Choose **Write a new page**, give it a title, pick the branch and folder, and write. The button with two columns shows the formatted page beside your words.

- **Post** makes the page visible to everyone at Slice.
- **Save as draft** keeps it visible to you alone until you post it.
- What you are writing is also kept in your browser until you save, so a closed tab does not lose it.

The buttons above the text add the common marks. You can also type them:

| To get | Type |
| --- | --- |
| A heading | `# Heading` or `## Smaller heading` |
| Bold, italic, highlighted | `**bold**`, `*italic*`, `==highlighted==` |
| A list, a to-do | `- item`, `1. item`, `- [ ] not done`, `- [x] done` |
| A link to another page | `[[Page name]]`. Type `[[` and the wiki offers pages as you type. |
| A page in another branch, at a heading | `[[recruiting/Timeline#Week one]]` |
| Other words for a link | `[[Page name\|what to show]]` |
| Another page shown inside this one | `![[Page name]]` |
| A tag | `#interviews`, or `#clients/retail` for a tag inside a tag |
| A callout | `> [!tip] Title` then `> words` on the next lines. Also note, warning, question, example, quote and more. `[!tip]-` starts it folded. |
| A footnote | `words[^1]`, and on a line of its own, `[^1]: The note.` |
| A comment only editors see | `%%like this%%` |
| A link to the web | `[words](https://example.com)` |
| Code, a quote, a table | `` `code` ``, `> quoted`, `\| A \| B \|` with `\|---\|---\|` under the first row |

Type `/` at the start of a word for a list of things to put in: headings, lists, a callout, a table and more.

**Properties** go at the very top of a page, between two lines of `---`:

```
---
tags: [interviews, recruiting]
aliases: [Case round]
---
```

`aliases` are other names the page answers to: `[[Case round]]` leads to it.

A link to a page nobody has written yet is shown faint. Open it to write that page.

**Today's note** opens a page in your branch named for today, or starts one. If a page named **Daily note** sits in a folder named **Templates**, new daily notes start from it, with `{{title}}` and `{{date}}` filled in. Any page in a Templates folder can be put into a page with the command **Page: insert a template**.

Pictures and attachments cannot be added yet. A picture written in Markdown shows as a link.

## Change a page

Open the page and choose the pencil, or press `Ctrl/⌘ E`. Say what changed if you like; the note shows in the page's history.

If someone else saves the same page while you are writing, your save stops and asks. You can look at their version, then keep yours or take theirs. Nothing is lost either way: every version is kept.

The **⋯** menu has the rest:

- **Rename.** A new title gives the page a new address. Links to the old name keep leading to it.
- **Move to a folder.**
- **Merge into another page.** Its words are added to the end of the other page, and its name leads there from now on.
- **History.** Every version, who saved it and when. Open one to read it, and **Put this version back** to restore it.
- **Copy link**, and for the people who run the wiki, **Lock** and **Archive**.

The star bookmarks a page. Your bookmarks are yours alone.

## Find connections

- **Backlinks** in the right pane lists the pages that link here. **Unlinked mentions** finds pages that name this one without linking it, and **Link** turns the name into a link.
- **The graph** shows every page as a dot, bigger the more pages link to it, coloured by branch. Rest on a dot to light up its links; click it to open the page. The cog has filters (words, `tag:name`, `branch:name`), groups in colours of your own, and how the dots pull and push. Faint dots are pages not written yet.
- **Tags** in the left pane counts every tag. Click one to see its pages.

## Who can do what

| Where | Who reads | Who writes |
| --- | --- | --- |
| A shared branch | Everyone at Slice | Everyone at Slice |
| Someone's own branch | Everyone at Slice, once posted | Its owner |
| A draft | Its author | Its author |

The people who run the wiki (its owners and editors in Slice OS) can also **lock** a page so only they change it, **archive** a page or a shared branch, and rename a shared branch. In your own branch you can archive your own posts. An archived page can be restored from its branch.

Everything posted is visible to every Slice member who can open the wiki. Do not post anything a client has asked us to keep to their team.

## Use it from your AI

If you have connected your AI to Slice OS, it can use the wiki for you: search it (also by tag), read a page, follow its links, list branches, tags and recent changes, write a page (in a folder, too), add to a page, and start a branch.

- Your AI can do what you can do, and no more.
- What it writes is marked in the page's history as written through an AI.
- Ask it to save a draft first if you want to read it before everyone else does.

Try: "Search the Slice wiki for how we run case interviews," or "Save these notes as a draft in my branch of the wiki, in a folder called Retros."
