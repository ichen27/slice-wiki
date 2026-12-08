// The wiki in a real browser, for what only a browser shows: Markdown drawn as a page, a link
// to a page nobody has written, two people saving one page, and typed markup staying text.
// The tests share one database and build on each other, so they run in order.
import { expect, test } from "@playwright/test";

/** A browser of its own for one of the preview's made-up members. */
async function being(browser, who, baseURL) {
  const context = await browser.newContext();
  await context.addCookies([{ name: "as", value: who, url: baseURL }]);
  return context.newPage();
}

test("a page written in Markdown is read formatted, and a link to an unwritten page leads to writing it", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/");
  await ana.getByRole("button", { name: "New branch" }).click();
  await ana.getByLabel("Name").fill("Recruiting");
  await ana.getByRole("button", { name: "Start branch" }).click();
  await expect(ana.getByRole("heading", { level: 1, name: "Recruiting" })).toBeVisible();

  await ana.getByRole("button", { name: "New page" }).click();
  await ana.getByLabel("Title").fill("Case interviews");
  await ana.getByLabel("The page, in Markdown").fill("## Before\n\nPick **one** case. See [[Scoring rubric]].\n\n| Part | Minutes |\n| --- | --: |\n| Structure | 5 |\n");
  // The preview beside the words shows the page as it will read.
  await expect(ana.locator(".wk-preview h3", { hasText: "Before" })).toBeVisible();
  await ana.getByRole("button", { name: "Post", exact: true }).click();

  await expect(ana).toHaveURL(/\/page\?b=recruiting&p=case-interviews$/);
  const article = ana.locator(".wk-article");
  await expect(article.locator("h3", { hasText: "Before" })).toBeVisible();
  await expect(article.locator("strong")).toHaveText("one");
  await expect(article.locator("td").first()).toHaveText("Structure");
  await expect(article).not.toContainText("**");

  // Nobody has written the rubric: the link says so, and leads to writing it, title filled in.
  const missing = article.getByRole("link", { name: "Scoring rubric" });
  await expect(missing).toHaveClass(/wk-missing/);
  await missing.click();
  await expect(ana.getByLabel("Title")).toHaveValue("Scoring rubric");
  await expect(ana.getByLabel("Branch")).toHaveValue("recruiting");
  await ana.getByLabel("The page, in Markdown").fill("Four rows. Used in [[Case interviews]].");
  await ana.getByRole("button", { name: "Post", exact: true }).click();
  await expect(ana).toHaveURL(/p=scoring-rubric$/);

  // Now the link is an ordinary one, and the first page says what links to it.
  await ana.locator(".wk-article").getByRole("link", { name: "Case interviews" }).click();
  await expect(ana.locator(".wk-article").getByRole("link", { name: "Scoring rubric" })).not.toHaveClass(/wk-missing/);
  await expect(ana.locator(".wk-aside").getByRole("link", { name: "Scoring rubric" })).toBeVisible();
  // A reload finds the same page.
  await ana.reload();
  await expect(ana.getByRole("heading", { level: 1, name: "Case interviews" })).toBeVisible();
});

test("when two people save one page, the second is asked, and nothing is lost", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  const ben = await being(browser, "ben", baseURL);
  for (const tab of [ana, ben]) {
    await tab.goto("/page?b=recruiting&p=case-interviews");
    await tab.getByRole("button", { name: "Edit" }).click();
  }
  await ben.getByLabel("The page, in Markdown").fill("Ben's version.");
  await ben.getByRole("button", { name: "Save", exact: true }).click();
  await expect(ben.locator(".wk-article")).toHaveText("Ben's version.");

  await ana.getByLabel("The page, in Markdown").fill("Ana's version.");
  await ana.getByRole("button", { name: "Save", exact: true }).click();
  await expect(ana.getByText("Ben saved a change to this page while you were writing.")).toBeVisible();
  // Her words are still there, and his can be read beside them.
  await expect(ana.getByLabel("The page, in Markdown")).toHaveValue("Ana's version.");
  await ana.getByRole("button", { name: "Show their version" }).click();
  await expect(ana.locator(".wk-preview")).toHaveText("Ben's version.");
  await ana.getByRole("button", { name: "Save mine over theirs" }).click();
  await expect(ana.locator(".wk-article")).toHaveText("Ana's version.");

  // His version is in the history, and can be put back.
  await ana.getByRole("button", { name: "History" }).click();
  const history = ana.getByRole("dialog");
  await expect(history.locator("li")).toHaveCount(3);
  await history.getByRole("button", { name: "Version 2" }).click();
  await expect(history.locator(".wk-version")).toHaveText("Ben's version.");
  await history.getByRole("button", { name: "Put this version back" }).click();
  await expect(ana.locator(".wk-article")).toHaveText("Ben's version.");
});

test("a personal branch is its owner's to write, and a draft is its author's to see", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  const ben = await being(browser, "ben", baseURL);
  await ana.goto("/mine");
  await expect(ana.getByRole("heading", { level: 1, name: "My branch" })).toBeVisible();
  await ana.getByRole("button", { name: "New post" }).click();
  await ana.getByLabel("Title").fill("What I learned");
  await ana.getByLabel("The page, in Markdown").fill("Rough notes.");
  await ana.getByRole("button", { name: "Save as draft" }).click();
  await expect(ana.getByText("This is a draft. Only you see it until you post it.")).toBeVisible();

  // Ben is told there is no page, in the same words as for a page nobody wrote.
  await ben.goto("/page?b=~ana&p=what-i-learned");
  await expect(ben.getByText("There is no page here")).toBeVisible();

  await ana.getByRole("button", { name: "Post", exact: true }).click();
  await expect(ana.getByText("This is a draft.")).toHaveCount(0);
  await ben.reload();
  await expect(ben.locator(".wk-article")).toHaveText("Rough notes.");
  await expect(ben.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(ben.getByText("Only its owner can write in a personal branch.")).toBeVisible();
  // It is on the front page for everyone.
  await ben.goto("/");
  await expect(ben.getByRole("link", { name: "What I learned" }).first()).toBeVisible();
});

test("markup typed into a page stays text, and search finds the page", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/new?b=recruiting");
  await ana.getByLabel("Title").fill("Odd page");
  await ana
    .getByLabel("The page, in Markdown")
    .fill('<img src=x onerror="window.ran = 1"><script>window.ran = 1</script>\n\n[click me](javascript:window.ran=1) zebrafish');
  await ana.getByRole("button", { name: "Post", exact: true }).click();
  const article = ana.locator(".wk-article");
  await expect(article).toContainText("<script>window.ran = 1</script>");
  await expect(article.locator("img, script")).toHaveCount(0);
  // A link that would run code is only its words.
  await expect(article.getByRole("link", { name: "click me" })).toHaveCount(0);
  expect(await ana.evaluate(() => window.ran)).toBeUndefined();

  await ana.getByRole("link", { name: "Search" }).click();
  await ana.getByLabel("Search the wiki").fill("zebrafish");
  await ana.getByRole("button", { name: "Search" }).click();
  await expect(ana.locator(".wk-rows").getByRole("link", { name: "Odd page" })).toBeVisible();
  await ana.locator(".wk-rows").getByRole("link", { name: "Odd page" }).click();
  await expect(ana.getByRole("heading", { level: 1, name: "Odd page" })).toBeVisible();
});
