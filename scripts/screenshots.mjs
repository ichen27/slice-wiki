// Takes the pictures in docs/images/ from the local preview, with made-up pages.
//   node scripts/screenshots.mjs [--out <folder>] [--only <name,name>]
// Needs Chromium for Playwright: npx playwright install chromium
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { ROOT } from "./app-files.mjs";
import { startPreview } from "./dev-server.mjs";

const { values: asked } = parseArgs({ options: { out: { type: "string" }, only: { type: "string" } } });
const OUT = asked.out ?? join(ROOT, "docs", "images");
const ONLY = asked.only ? asked.only.split(",") : null;
await mkdir(OUT, { recursive: true });

const preview = await startPreview({ port: 0, database: ":memory:" });
const as = (who) => async (method, path, body) => {
  const response = await fetch(preview.url + path, {
    method,
    headers: { cookie: `as=${who}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.json();
};
const [ana, ben, cy, dee] = ["ana", "ben", "cy", "dee"].map(as);

const CASE = `---
tags: [interviews, recruiting/cases]
aliases: [Case round]
owner: Ana
---
Every candidate gets the same case, so we can compare. This page is how we run it. See the [[Timeline]] for dates and the [[Scoring rubric]] for how we grade. #interviews

> [!tip] Before your first one
> Sit in on a round run by someone who has done ten. The [[Interviewer training]] page lists who.

## Before the interview

- Read the candidate's résumé once. Do not bring it into the room.
- Pick **one** case from the [[Case bank]] and stick to it for the whole round.
- [x] Book a room with a whiteboard
- [ ] Print the rubric

## In the room

1. Two minutes of introductions.
2. Read the prompt *exactly* as written.
3. Let them structure the problem ==before you say anything==.

> The best signal is how someone handles the first number that surprises them.

| Part | Minutes | What we look for |
| --- | --: | --- |
| Structure | 5 | A plan before any maths |
| Analysis | 15 | Comfort with rough numbers |
| Wrap-up | 5 | A clear recommendation |

> [!warning] Do not coach
> A hint changes the score. If they are stuck for two minutes, move on and note it.[^1]

## After

Score within the hour, on your own, using \`1–4\` for each row. Then compare notes with your partner, as [[Debriefs]] describes. The form is at [the shared drive](https://example.com/form).

[^1]: Agreed at the spring retro. See [[Retro notes]].
`;

await ana("POST", "/api/branches", { name: "Recruiting", about: "How we find, interview and welcome new members." });
await ben("POST", "/api/branches", { name: "Client playbooks", about: "What worked on past projects, by kind of client." });
await cy("POST", "/api/branches", { name: "Onboarding", about: "Start here in your first week." });
const write = (who, branch, title, body, more = {}) => who("POST", "/api/pages", { branch, title, body, ...more });

await write(ana, "recruiting", "Timeline", "Applications open in week 2. Interviews run in week 4, in two rounds: [[Behavioural interviews]] and [[Case interviews]]. Offers go out as [[Offers and welcome]] describes. #recruiting/calendar");
await write(ana, "recruiting", "Scoring rubric", "Four rows, scored 1 to 4. Used in [[Case interviews]] and [[Behavioural interviews]]. #interviews", { folder: "Interviews" });
await write(ben, "recruiting", "Case bank", "The cases we use, newest first. Each links to its numbers.\n\n- [[Coffee chain expansion]]\n- [[Campus bookstore]]\n\nRetired cases are not listed. #recruiting/cases", { folder: "Interviews" });
await write(ben, "recruiting", "Coffee chain expansion", "A regional chain wants ten more shops. Where, and should it? Uses the [[Scoring rubric]]. #recruiting/cases", { folder: "Interviews/Cases" });
await write(ben, "recruiting", "Campus bookstore", "The bookstore is losing money on textbooks. Uses the [[Scoring rubric]]. #recruiting/cases", { folder: "Interviews/Cases" });
await write(dee, "recruiting", "Behavioural interviews", "Thirty minutes, two interviewers. Questions come from the [[Question bank]]. Score with the [[Scoring rubric]]. #interviews", { folder: "Interviews" });
await write(dee, "recruiting", "Question bank", "Twelve questions in four groups. Pick one from each. See [[Behavioural interviews]].", { folder: "Interviews" });
await write(ana, "recruiting", "Interviewer training", "One evening in week 3. Everyone who will run a [[Case interviews|case round]] comes. #interviews", { folder: "Interviews" });
await write(ana, "recruiting", "Debriefs", "The same night as the round. Scores first, then talk. See [[Scoring rubric]] and [[Offers and welcome]].", { folder: "Interviews" });
await write(ben, "recruiting", "Information sessions", "Two sessions, both recorded. Slides are in [[Recruiting pitch]]. #recruiting/calendar");
await write(ben, "recruiting", "Recruiting pitch", "What we say about the firm in ten minutes. Borrows from [[client-playbooks/Kickoff meetings]].");
await write(cy, "recruiting", "Offers and welcome", "Calls go out the morning after [[Debriefs]]. New members start with [[onboarding/Your first week]].");
await write(dee, "recruiting", "Retro notes", "What we changed after each cycle. Spring: no coaching in [[Case interviews]].");
const { page } = await write(ana, "recruiting", "Case interviews", "A first pass.", { folder: "Interviews" });
await ben("PUT", `/api/pages/${page.id}`, { body: CASE, rev: 1, note: "Added the table and the checklist" });

await write(ben, "client-playbooks", "Kickoff meetings", "Bring the scope on one page. Agree the [[Weekly update]] rhythm before you leave. #clients");
await write(ben, "client-playbooks", "Weekly update", "One page, sent Friday. Three parts: done, next, stuck. See [[Kickoff meetings]] and [[Final presentations]]. #clients");
await write(cy, "client-playbooks", "Final presentations", "Lead with the answer. Rehearse twice. See [[Slide style]]. #clients");
await write(cy, "client-playbooks", "Slide style", "One message a slide. Titles are sentences. Used in [[Final presentations]] and [[recruiting/Recruiting pitch]].");
await write(dee, "client-playbooks", "Retail clients", "Margins are thin and data is messy. Start with [[Kickoff meetings]]. #clients/retail", { folder: "By kind" });
await write(dee, "client-playbooks", "Nonprofit clients", "The board decides. Find out who is on it at the [[Kickoff meetings|kickoff]]. #clients/nonprofit", { folder: "By kind" });
await write(ben, "client-playbooks", "Scoping a project", "Write what is out of scope first. Then [[Kickoff meetings]]. Planned: [[Pricing a project]].");

await write(cy, "onboarding", "Your first week", "Read [[recruiting/Case interviews]] even if you are not interviewing. Then [[Tools we use]] and [[Who does what]]. #start-here");
await write(cy, "onboarding", "Tools we use", "Slice OS for everything. The wiki for what we know. See [[Who does what]]. #start-here");
await write(dee, "onboarding", "Who does what", "Partners, project leads, analysts. See [[client-playbooks/Scoping a project]].");
await write(cy, "onboarding", "Daily note", "# {{title}}\n\n## Today\n\n- [ ] \n\n## Notes\n", { folder: "Templates" });
await write(cy, "mine", "What I learned running a workstream", "Three things I would do differently. The [[client-playbooks/Weekly update]] saved me twice.");
await write(ana, "mine", "Notes from the alumni panel", "Rough notes. Ties to [[recruiting/Information sessions]].", { draft: true });
await write(ana, "mine", "Reading list", "Books people keep recommending. #reading");
const marked = await ana("GET", "/api/index");
for (const title of ["Case interviews", "Weekly update"]) await ana("POST", "/api/marks", { page: marked.pages.find((one) => one.title === title).id, on: true });

const browser = await chromium.launch();
async function shot(name, path, { width = 1440, height = 900, dark = false, open = ["b:recruiting", "f:recruiting/Interviews"], then } = {}) {
  if (ONLY && !ONLY.includes(name)) return;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await context.addCookies([{ name: "as", value: "ana", url: preview.url }]);
  await context.addInitScript(
    ([look, folders]) => localStorage.getItem("wiki:workspace") ?? localStorage.setItem("wiki:workspace", JSON.stringify({ theme: look, open: Object.fromEntries(folders.map((one) => [one, true])) })),
    [dark ? "dark" : "light", open],
  );
  const tab = await context.newPage();
  await tab.goto(preview.url + path);
  await tab.waitForSelector(".wk-status");
  await tab.evaluate(() => document.fonts.ready);
  await tab.waitForLoadState("networkidle");
  if (then) await then(tab);
  await tab.waitForTimeout(250);
  await tab.screenshot({ path: join(OUT, `${name}.png`) });
  await context.close();
}
const CASES = "/page?b=recruiting&p=case-interviews";
const settle = (tab) => tab.waitForTimeout(2600);
await shot("page-desktop", CASES);
await shot("page-dark", CASES, { dark: true });
await shot("graph-desktop", "/graph", { then: settle });
await shot("graph-dark", "/graph", { dark: true, then: settle });
await shot("local-graph", CASES, {
  then: async (tab) => {
    await tab.getByRole("tab", { name: "Local graph" }).click();
    await settle(tab);
  },
});
await shot("edit-desktop", CASES, {
  then: async (tab) => {
    await tab.getByRole("button", { name: "Edit", exact: true }).click();
    await tab.waitForSelector(".wk-editor");
  },
});
await shot("edit-split", CASES, {
  then: async (tab) => {
    await tab.getByRole("button", { name: "Edit", exact: true }).click();
    await tab.getByRole("button", { name: "Show the page beside the words" }).click();
    await tab.waitForSelector(".wk-preview");
  },
});
await shot("switcher", CASES, {
  then: async (tab) => {
    await tab.keyboard.press("Control+o");
    await tab.getByRole("textbox", { name: "Find or write a page" }).fill("case");
  },
});
await shot("commands", CASES, { dark: true, then: (tab) => tab.keyboard.press("Control+p") });
await shot("home-desktop", "/");
await shot("search-desktop", "/search?q=rubric");
await shot("branch-desktop", "/branch?b=recruiting");
await shot("history-desktop", CASES, {
  then: async (tab) => {
    await tab.getByRole("button", { name: "More" }).click();
    await tab.getByRole("menuitem", { name: "History" }).click();
    await tab.waitForSelector(".kit-dialog .wk-versions li");
  },
});
await shot("page-phone", CASES, { width: 390, height: 844 });
await shot("files-phone", CASES, { width: 390, height: 844, then: (tab) => tab.getByRole("button", { name: "Files, search, tags and bookmarks" }).click() });
await shot("graph-phone", "/graph", { width: 390, height: 844, then: settle });
await browser.close();
await preview.close();
console.log(`Wrote ${OUT}/*.png`);
