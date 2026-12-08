// Makes app/parts/demo-wiki.js, the demo's made-up wiki. It runs the app's own server code
// (as scripts/local-slice.mjs does, over a database in memory), writes a made-up firm's pages
// into it as five made-up members, and keeps every answer the screens read, as Priya Nair would
// get them. The demo then answers the screens from that file, so it shows what the real server
// would, without ever asking it.
//
//   node scripts/demo-wiki.mjs           write app/parts/demo-wiki.js
//   node scripts/demo-wiki.mjs --check   fail if the file is not what this makes
//
// The clock and the IDs are fixed, so the file only changes when the pages or the server do.
// Everyone and everything here is made up.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { asMember, loadServer, localDatabase } from "./local-slice.mjs";
import { readAddress } from "../app/parts/api.js";

const OUT = fileURLToPath(new URL("../app/parts/demo-wiki.js", import.meta.url));

const MEMBERS = {
  maya: { id: "demo-maya", name: "Maya Chen", manager: true },
  jordan: { id: "demo-jordan", name: "Jordan Ellis", manager: false },
  priya: { id: "demo-priya", name: "Priya Nair", manager: false },
  theo: { id: "demo-theo", name: "Theo Grant", manager: false },
  sam: { id: "demo-sam", name: "Sam Okafor", manager: false },
};
/** Whose eyes the demo sees through. */
export const VIEWER = MEMBERS.priya;

const RECRUITING = [
  {
    by: "maya",
    title: "Recruiting timeline",
    body: `---
tags: [recruiting]
---
Recruiting runs for four weeks at the start of each semester. Each week has one owner on the board.

## Week one: info sessions

Two info sessions, then [[Coffee chats]] with anyone who signs up.

## Week two: applications

Applications close Friday at 5 pm. Two members read each one, without seeing the other's notes.

## Week three: interviews

Everyone invited gets one behavioral interview and one [[Case interviews|case interview]]. Score both with the [[Scoring rubric]].

## Week four: decisions

See [[Decision night]].

> [!tip] Book rooms early
> The library's group rooms go fast in week three. Book them in week one.`,
  },
  {
    by: "jordan",
    title: "Case interviews",
    body: `---
tags: [interviews, recruiting]
aliases: [Case round]
---
Every candidate gets one case, run by two members: one leads, one takes notes.

## Before

- [x] Pick a case from the case library
- [x] Read the case twice
- [ ] Print the [[Scoring rubric]]

## During

Give the candidate the prompt, then let them ask questions first. Hold the numbers back until they ask for them.

## After

Score on your own before you talk to your partner.`,
  },
  {
    by: "maya",
    title: "Scoring rubric",
    body: `---
tags: [interviews]
---
Score each part from 1 to 5.

| Part | 1 | 3 | 5 |
| --- | --- | --- | --- |
| Structure | No plan | A plan, loosely followed | A clear plan, changed when the facts change |
| Numbers | Errors left in | Right, but slow | Right, and checked aloud |
| Communication | Hard to follow | Clear | Clear and to the point |

Add the three, out of 15. Ten or more is a strong case.`,
  },
  {
    by: "theo",
    title: "Bakery pricing case",
    folder: "Case library",
    body: `---
tags: [cases]
---
**Prompt.** Elm Street Bakery sells 400 loaves a week at $6. Its owner wants to raise the price to $7. Should she?

**What a strong answer finds.** About 1 in 8 customers buy only bread. If a quarter of them leave, weekly bread revenue still rises, but pastry sales fall with them.

**Numbers to give when asked.** Flour and labor are $2.10 a loaf. Pastries bring in $1,900 a week.

Used in [[Case interviews]] for first-year candidates.`,
  },
  {
    by: "sam",
    title: "Bike co-op growth case",
    folder: "Case library",
    body: `---
tags: [cases]
---
**Prompt.** Lakeside Bike Co-op has 300 members and wants 500 by next fall. Where should the new members come from?

**What a strong answer finds.** Most members join in their first month on campus, so the fall move-in weeks matter more than the rest of the year together.

Used in [[Case interviews]] for second-round candidates.`,
  },
  {
    by: "priya",
    title: "Coffee chats",
    body: `---
tags: [recruiting]
---
A coffee chat is twenty minutes with someone thinking about applying. It is for them to learn about Slice, not for us to judge them.

- Meet somewhere on campus, and pay for the coffee.
- Talk about a project you liked working on.
- Tell them when applications close. The dates are in the [[Recruiting timeline]].`,
  },
  {
    by: "maya",
    title: "Decision night",
    body: `---
tags: [recruiting]
---
The board and every interviewer meet on the last night of recruiting. Bring everyone's scoring rubric totals and your notes.

1. Each candidate is read out with both interview scores.
2. Anyone who interviewed them speaks first.
3. The board decides; ties go to the president.

> [!warning] Keep it in the room
> What is said about a candidate tonight is not repeated outside it.`,
  },
];

const PLAYBOOKS = [
  {
    by: "jordan",
    title: "Project kickoff",
    body: `---
tags: [clients]
---
The first meeting with a client sets what we will deliver and when. Everyone on the team comes.

## Agenda

1. Introductions
2. What the client needs to decide by the end of the semester
3. What we will deliver, and when
4. Who we talk to: see [[Client interviews]]

> [!note] Send the agenda a day ahead
> Clients come readier when they have seen the questions.

Interviews with a client's customers work like [[recruiting/Case interviews|case interviews]]: listen first, and hold your own ideas back.`,
  },
  {
    by: "priya",
    title: "Client interviews",
    body: `---
tags: [clients/research]
---
Aim for eight to twelve conversations before the midpoint. Two members go to each: one asks, one writes.

## Questions that work

- Walk me through the last time you…
- What did you try before this?
- What would make you stop?

Write up each interview the same day.%%Add a question bank next semester.%%`,
  },
  {
    by: "theo",
    title: "Final presentation",
    body: `---
tags: [clients]
---
Twenty minutes, then questions. Open with the answer, not the method.

- One slide per finding, with the number that proves it.
- Rehearse twice with someone who is not on the team.
- Leave the client a [[Handoff checklist]] so the work carries on after us.`,
  },
];

/** A clock that only moves when told, so the file comes out the same every time. */
function fixClock(start) {
  const Real = Date;
  let now = Real.parse(start);
  class Fixed extends Real {
    constructor(...given) {
      if (given.length === 0) super(now);
      else super(...given);
    }
    static now() {
      return now;
    }
  }
  globalThis.Date = Fixed;
  let count = 0;
  const realUuid = crypto.randomUUID.bind(crypto);
  Object.defineProperty(crypto, "randomUUID", { configurable: true, value: () => `00000000-0000-4000-8000-${String(++count).padStart(12, "0")}` });
  return {
    later: (hours) => {
      now += hours * 60 * 60 * 1000;
    },
    at: () => new Real(now).toISOString(),
    put: () => {
      globalThis.Date = Real;
      Object.defineProperty(crypto, "randomUUID", { configurable: true, value: realUuid });
    },
  };
}

/** Every answer the demo gives, by "GET address", and when they were made. */
export async function makeDemo() {
  const clock = fixClock("2026-10-26T15:00:00.000Z");
  try {
    const server = await loadServer();
    const db = localDatabase();
    const as = Object.fromEntries(Object.entries(MEMBERS).map(([key, member]) => [key, asMember(server, db, member)]));
    const sure = async (who, method, path, body) => {
      const answer = await as[who](method, path, body);
      if (answer.status >= 300) throw new Error(`${method} ${path}: ${answer.status} ${JSON.stringify(answer.body)}`);
      return answer.body;
    };
    // Everyone opens the wiki once, which makes their own branch.
    for (const who of Object.keys(MEMBERS)) await sure(who, "GET", "/api/home");
    clock.later(2);
    await sure("maya", "POST", "/api/branches", { name: "Recruiting", about: "How we find, meet and choose new members." });
    clock.later(1);
    await sure("jordan", "POST", "/api/branches", { name: "Client playbooks", about: "How we run a client project, from kickoff to handoff." });
    const made = {};
    for (const [branch, pages] of [["recruiting", RECRUITING], ["client-playbooks", PLAYBOOKS]])
      for (const page of pages) {
        clock.later(19);
        made[page.title] = (await sure(page.by, "POST", "/api/pages", { branch, title: page.title, body: page.body, folder: page.folder ?? "" })).page;
      }

    // Case interviews is improved twice, so its history has three versions.
    const improve = async (who, title, change, note) => {
      clock.later(30);
      const now = (await sure(who, "GET", readAddress(made[title].branch, made[title].slug))).page;
      made[title] = (await sure(who, "PUT", `/api/pages/${now.id}`, { body: change(now.body), rev: now.rev, note })).page;
    };
    await improve("priya", "Case interviews", (body) => body.replace("let them ask questions first", "==let them ask questions first=="), "Marked the part people forget");
    await improve(
      "maya",
      "Case interviews",
      (body) =>
        body
          .replace("Pick a case from the case library", "Pick a case from the case library, such as the [[Bakery pricing case]]")
          .replace("Score on your own before you talk to your partner.", "Score on your own before you talk to your partner.[^1]\n\n![[Scoring rubric]]\n\n[^1]: So the first opinion in the room does not decide for both of you."),
      "Added the rubric and a case to start from",
    );
    clock.later(4);
    await sure("maya", "POST", `/api/pages/${made["Decision night"].id}/state`, { locked: true });

    // Posts in members' own branches, and Priya's draft.
    clock.later(20);
    await sure("jordan", "POST", "/api/pages", {
      branch: "mine",
      title: "What I learned running Northwind",
      body: `Five things from a semester as project manager for Northwind Outfitters:

1. The [[client-playbooks/Project kickoff|kickoff]] agenda saved us a month. Send it early.
2. Book client interviews in the first two weeks, before midterms.
3. Write down every decision the client makes, with the date.
4. Check the numbers before anyone else does.
5. Thank the team in front of the client.

Filed under #clients and #retros.`,
    });
    clock.later(26);
    await sure("maya", "POST", "/api/pages", {
      branch: "mine",
      title: "Fall recruiting retro",
      body: `---
tags: [recruiting/retro]
---
What went well: forty applications, up from thirty, and every interviewer used the [[recruiting/Scoring rubric]].

What to change: hold [[recruiting/Decision night]] a week earlier, so offers go out before other clubs'.`,
    });
    clock.later(13);
    await sure("priya", "POST", "/api/pages", {
      branch: "mine",
      title: "Notes from the store visits",
      draft: true,
      body: "Three stores so far. Managers say loyalty members come in for sales only. Ask Jordan whether to add this to the [[client-playbooks/Client interviews]] page.",
    });
    for (const title of ["Recruiting timeline", "Project kickoff"]) await sure("priya", "POST", "/api/marks", { page: made[title].id, on: true });
    clock.later(2);

    // What Priya's screens read.
    const answers = {};
    const keep = async (path) => {
      const answer = await as.priya("GET", path);
      if (answer.status !== 200) throw new Error(`GET ${path}: ${answer.status} ${JSON.stringify(answer.body)}`);
      answers[path] = answer.body;
      return answer.body;
    };
    const index = await keep("/api/index");
    await keep("/api/home");
    for (const branch of [...index.branches.map((one) => one.slug), "mine"]) await keep(`/api/branches/${encodeURIComponent(branch)}`);
    for (const page of index.pages) {
      for (const slug of [page.slug, ...page.names]) await keep(readAddress(page.branch, slug));
      await keep(`/api/pages/${page.id}/mentions`);
      const { versions } = await keep(`/api/pages/${page.id}/history`);
      for (const version of versions) await keep(`/api/pages/${page.id}/history/${version.rev}`);
    }
    const missing = (await as.priya("GET", readAddress("recruiting", "handoff-checklist"))).body.error;
    const noBranch = (await as.priya("GET", "/api/branches/nowhere")).body.error;
    // `ask` is kept for the tests, which compare the demo's search with the server's.
    return { made: clock.at(), answers, refusals: { page: missing, branch: noBranch }, ask: as.priya };
  } finally {
    clock.put();
  }
}

/** The file's words. */
export async function demoFile() {
  const { made, answers, refusals } = await makeDemo();
  const lines = Object.entries(answers).map(([path, answer]) => `  ${JSON.stringify(`GET ${path}`)}: ${JSON.stringify(answer)},`);
  return `// Made by scripts/demo-wiki.mjs from the app's own server code. Do not change it by hand:
// change the pages there and run \`node scripts/demo-wiki.mjs\`. Everyone in it is made up.

/** When these answers were made. The demo moves every time in them forward by the time since. */
export const MADE = ${JSON.stringify(made)};
/** What the server says for a page or a branch that is not there. */
export const REFUSALS = ${JSON.stringify(refusals)};
/** What the server answered Priya Nair, by "GET address". */
export const ANSWERS = {
${lines.join("\n")}
};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = await demoFile();
  if (process.argv.includes("--check")) {
    const have = await readFile(OUT, "utf8").catch(() => "");
    if (have !== words) {
      console.error("app/parts/demo-wiki.js is not what scripts/demo-wiki.mjs makes. Run: node scripts/demo-wiki.mjs");
      process.exit(1);
    }
    console.log("app/parts/demo-wiki.js is current.");
  } else {
    await writeFile(OUT, words);
    console.log(`Wrote app/parts/demo-wiki.js (${words.length.toLocaleString("en-US")} characters).`);
  }
}
