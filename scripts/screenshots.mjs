// Takes the pictures in docs/images/ from the local preview, with made-up pages.
//   node scripts/screenshots.mjs
// Needs Chromium for Playwright: npx playwright install chromium
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { ROOT } from "./app-files.mjs";
import { startPreview } from "./dev-server.mjs";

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
const [ana, ben, cy] = ["ana", "ben", "cy"].map(as);

const CASE = `Every candidate gets the same case, so we can compare. This page is how we run it. See the [[Timeline]] for dates and [[Scoring rubric]] for how we grade.

## Before the interview

- Read the candidate's résumé once. Do not bring it into the room.
- Pick **one** case from [[Case bank]] and stick to it for the whole round.
- [x] Book a room with a whiteboard
- [ ] Print the rubric

## In the room

1. Two minutes of introductions.
2. Read the prompt *exactly* as written.
3. Let them structure the problem before you say anything.

> The best signal is how someone handles the first number that surprises them.

| Part | Minutes | What we look for |
| --- | --: | --- |
| Structure | 5 | A plan before any maths |
| Analysis | 15 | Comfort with rough numbers |
| Wrap-up | 5 | A clear recommendation |

## After

Score within the hour, on your own, using \`1–4\` for each row. Then compare notes with your partner. The form is at [the shared drive](https://example.com/form).
`;

await ana("POST", "/api/branches", { name: "Recruiting", about: "How we find, interview and welcome new members." });
await ben("POST", "/api/branches", { name: "Client playbooks", about: "What worked on past projects, by kind of client." });
await cy("POST", "/api/branches", { name: "Onboarding", about: "Start here in your first week." });
await ana("POST", "/api/pages", { branch: "recruiting", title: "Timeline", body: "Applications open in week 2. Interviews run in week 4. See [[Case interviews]]." });
await ana("POST", "/api/pages", { branch: "recruiting", title: "Scoring rubric", body: "Four rows, scored 1 to 4. Used in [[Case interviews]]." });
await ben("POST", "/api/pages", { branch: "recruiting", title: "Information sessions", body: "Two sessions, both recorded." });
const { page } = await ana("POST", "/api/pages", { branch: "recruiting", title: "Case interviews", body: "A first pass." });
await ben("PUT", `/api/pages/${page.id}`, { body: CASE, rev: 1, note: "Added the table and the checklist" });
await ben("POST", "/api/pages", { branch: "client-playbooks", title: "Kickoff meetings", body: "Bring the scope on one page." });
await cy("POST", "/api/pages", { branch: "onboarding", title: "Your first week", body: "Read [[recruiting/Case interviews]] even if you are not interviewing." });
await cy("POST", "/api/pages", { branch: "mine", title: "What I learned running a workstream", body: "Three things I would do differently." });
await ana("POST", "/api/pages", { branch: "mine", title: "Notes from the alumni panel", body: "Rough notes.", draft: true });

const browser = await chromium.launch();
async function shot(name, path, { width = 1440, height = 900, then } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await context.addCookies([{ name: "as", value: "ana", url: preview.url }]);
  const tab = await context.newPage();
  await tab.goto(preview.url + path);
  await tab.waitForSelector(".kit-page h1");
  await tab.evaluate(() => document.fonts.ready);
  await tab.waitForLoadState("networkidle");
  if (then) await then(tab);
  await tab.screenshot({ path: join(ROOT, "docs", "images", `${name}.png`) });
  await context.close();
}
await shot("home-desktop", "/");
await shot("page-desktop", "/page?b=recruiting&p=case-interviews");
await shot("edit-desktop", "/page?b=recruiting&p=case-interviews", {
  then: async (tab) => {
    await tab.getByRole("button", { name: "Edit" }).click();
    await tab.waitForSelector(".wk-editor");
  },
});
await shot("history-desktop", "/page?b=recruiting&p=case-interviews", {
  then: async (tab) => {
    await tab.getByRole("button", { name: "History" }).click();
    await tab.waitForSelector(".kit-dialog .wk-rows li");
  },
});
await shot("branch-desktop", "/branch?b=recruiting");
await shot("search-desktop", "/search?q=case");
await shot("page-phone", "/page?b=recruiting&p=case-interviews", { width: 390, height: 844 });
await shot("home-phone", "/", { width: 390, height: 844 });
await shot("edit-phone", "/page?b=recruiting&p=case-interviews", {
  width: 390,
  height: 844,
  then: async (tab) => {
    await tab.getByRole("button", { name: "Edit" }).click();
    await tab.waitForSelector(".wk-editor");
  },
});
await browser.close();
await preview.close();
console.log("Wrote docs/images/*.png");
