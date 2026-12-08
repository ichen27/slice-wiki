// The wiki in a real browser, for what only a browser shows: Markdown drawn as a page, a link
// to a page nobody has written, two people saving one page, typed markup staying text, and the
// workspace around the page: its panes, tabs, boxes, graph and looks.
// The tests share one database and build on each other, so they run in order.
import { expect, test } from "@playwright/test";

/** A browser of its own for one of the preview's made-up members. */
async function being(browser, who, baseURL, viewport) {
  const context = await browser.newContext(viewport ? { viewport } : {});
  await context.addCookies([{ name: "as", value: who, url: baseURL }]);
  return context.newPage();
}
const WORDS = "The page, in Markdown";
const read = (tab) => tab.locator("article.wk-note .wk-prose");
const edit = (tab) => tab.getByRole("button", { name: "Edit", exact: true }).click();
const more = async (tab, what) => {
  await tab.getByRole("button", { name: "More", exact: true }).click();
  await tab.getByRole("menuitem", { name: what }).click();
};

test("a page written in Markdown is read formatted, and a link to an unwritten page leads to writing it", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/");
  await ana.getByRole("button", { name: "New branch" }).click();
  await ana.getByLabel("Name").fill("Recruiting");
  await ana.getByRole("button", { name: "Start the branch" }).click();
  await expect(ana.getByRole("heading", { level: 1, name: "Recruiting" })).toBeVisible();

  await ana.locator(".wk-note").getByRole("button", { name: "New page", exact: true }).click();
  await ana.getByLabel("Title").fill("Case interviews");
  await ana.getByLabel(WORDS).fill("## Before\n\nPick **one** case. See [[Scoring rubric]].\n\n| Part | Minutes |\n| --- | --: |\n| Structure | 5 |\n");
  // The page beside the words shows it as it will read.
  await ana.getByRole("button", { name: "Show the page beside the words" }).click();
  await expect(ana.locator(".wk-preview h3", { hasText: "Before" })).toBeVisible();
  await ana.getByRole("button", { name: "Post", exact: true }).click();

  await expect(ana).toHaveURL(/\/page\?b=recruiting&p=case-interviews$/);
  const page = read(ana);
  await expect(page.locator("h3", { hasText: "Before" })).toBeVisible();
  await expect(page.locator("strong")).toHaveText("one");
  await expect(page.locator("td").first()).toHaveText("Structure");
  await expect(page).not.toContainText("**");
  // The line along the bottom counts the page's words.
  await expect(ana.locator(".wk-status")).toContainText("11 words");

  // Nobody has written the rubric: the link says so, and leads to writing it, title filled in.
  const missing = page.getByRole("link", { name: "Scoring rubric" });
  await expect(missing).toHaveClass(/wk-missing/);
  await missing.click();
  await expect(ana.getByLabel("Title")).toHaveValue("Scoring rubric");
  await expect(ana.getByLabel("Branch", { exact: true })).toHaveValue("recruiting");
  await ana.getByLabel(WORDS).fill("Four rows. Used in [[Case interviews]].");
  await ana.getByRole("button", { name: "Post", exact: true }).click();
  await expect(ana).toHaveURL(/p=scoring-rubric$/);

  // Now the link is an ordinary one, and the pane beside the first page says what links to it.
  await read(ana).getByRole("link", { name: "Case interviews" }).click();
  await expect(read(ana).getByRole("link", { name: "Scoring rubric" })).not.toHaveClass(/wk-missing/);
  await expect(ana.locator(".wk-right").getByRole("link", { name: "Scoring rubric" })).toBeVisible();
  await expect(ana.locator(".wk-status")).toContainText("1 backlink");
  // A reload finds the same page.
  await ana.reload();
  await expect(ana.getByRole("heading", { level: 1, name: "Case interviews" })).toBeVisible();
});

test("when two people save one page, the second is asked, and nothing is lost", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  const ben = await being(browser, "ben", baseURL);
  for (const tab of [ana, ben]) {
    await tab.goto("/page?b=recruiting&p=case-interviews");
    await edit(tab);
  }
  await ben.getByLabel(WORDS).fill("Ben's version.");
  await ben.getByRole("button", { name: "Save", exact: true }).click();
  await expect(read(ben)).toHaveText("Ben's version.");

  await ana.getByLabel(WORDS).fill("Ana's version.");
  await ana.getByRole("button", { name: "Save", exact: true }).click();
  await expect(ana.getByText("Ben saved a change to this page while you were writing.")).toBeVisible();
  // Her words are still there, and his can be read beside them.
  await expect(ana.getByLabel(WORDS)).toHaveValue("Ana's version.");
  await ana.getByRole("button", { name: "Show their version" }).click();
  await expect(ana.locator(".wk-preview .wk-prose")).toHaveText("Ben's version.");
  await ana.getByRole("button", { name: "Save mine over theirs" }).click();
  await expect(read(ana)).toHaveText("Ana's version.");

  // His version is in the history, and can be put back.
  await more(ana, "History");
  const history = ana.getByRole("dialog");
  await expect(history.locator(".wk-versions li")).toHaveCount(3);
  await history.getByRole("button", { name: "Version 2" }).click();
  await expect(history.locator(".wk-version")).toHaveText("Ben's version.");
  await history.getByRole("button", { name: "Put this version back" }).click();
  await expect(read(ana)).toHaveText("Ben's version.");
});

test("a personal branch is its owner's to write, and a draft is its author's to see", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  const ben = await being(browser, "ben", baseURL);
  await ana.goto("/mine");
  await expect(ana.getByRole("heading", { level: 1, name: "My branch" })).toBeVisible();
  await ana.locator(".wk-note").getByRole("button", { name: "New page", exact: true }).click();
  await ana.getByLabel("Title").fill("What I learned");
  await ana.getByLabel(WORDS).fill("Rough notes.");
  await ana.getByRole("button", { name: "Save as draft" }).click();
  await expect(ana.getByText("A draft. Only you can see it.")).toBeVisible();

  // Ben is told there is no page, in the same words as for a page nobody wrote.
  await ben.goto("/page?b=~ana&p=what-i-learned");
  await expect(ben.getByText("Nobody has written this page, or it is a draft that is not yours")).toBeVisible();

  await edit(ana);
  await ana.getByRole("button", { name: "Post", exact: true }).click();
  await expect(ana.getByText("A draft. Only you can see it.")).toHaveCount(0);
  await ben.reload();
  await expect(read(ben)).toHaveText("Rough notes.");
  // His pencil says why it will not write.
  await expect(ben.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
  await expect(ben.getByRole("button", { name: "Only its owner can write in a personal branch." })).toBeVisible();
  // It is on the front page for everyone.
  await ben.goto("/");
  await expect(ben.locator(".wk-home").getByRole("link", { name: "What I learned" }).first()).toBeVisible();
});

test("markup typed into a page stays text, and search finds the page", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/new?b=recruiting");
  await ana.getByLabel("Title").fill("Odd page");
  await ana.getByLabel(WORDS).fill('<img src=x onerror="window.ran = 1"><script>window.ran = 1</script>\n\n[click me](javascript:window.ran=1) zebrafish');
  await ana.getByRole("button", { name: "Post", exact: true }).click();
  const page = read(ana);
  await expect(page).toContainText("<script>window.ran = 1</script>");
  await expect(page.locator("img, script")).toHaveCount(0);
  // A link that would run code is only its words.
  await expect(page.getByRole("link", { name: "click me" })).toHaveCount(0);
  expect(await ana.evaluate(() => window.ran)).toBeUndefined();

  await ana.getByRole("tab", { name: "Search" }).click();
  await ana.getByLabel("Search the wiki").fill("zebrafish");
  const found = ana.locator(".wk-left .wk-results").getByRole("link", { name: "Odd page" });
  await expect(found).toBeVisible();
  await ana.goto("/");
  await ana.getByRole("tab", { name: "Search" }).click();
  await ana.getByLabel("Search the wiki").fill("zebrafish");
  await ana.locator(".wk-left .wk-results").getByRole("link", { name: "Odd page" }).click();
  await expect(ana.getByRole("heading", { level: 1, name: "Odd page" })).toBeVisible();
});

test("folders, tags, callouts, highlights and a page shown inside another", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/new?b=recruiting&f=Guides%2FInterviews");
  await expect(ana.getByLabel("Folder (optional)")).toHaveValue("Guides/Interviews");
  await ana.getByLabel("Title").fill("Running a round");
  await ana
    .getByLabel(WORDS)
    .fill("---\ntags: [howto]\naliases: [Round guide]\n---\nDo it ==the same way== each time. #interviews/rounds\n\n> [!tip] Sit in first\n> Watch one before you run one.\n\n![[Scoring rubric]]\n\nSee note.[^1]\n\n[^1]: The footnote.");
  await ana.getByRole("button", { name: "Post", exact: true }).click();
  await expect(ana).toHaveURL(/p=running-a-round$/);
  const page = read(ana);
  await expect(page.locator("mark")).toHaveText("the same way");
  await expect(page.locator('.wk-callout[data-kind="tip"] .wk-callout-title')).toHaveText("Sit in first");
  // The rubric is shown inside this page, under its own name.
  await expect(page.locator(".wk-embed")).toContainText("Four rows.");
  await expect(page.locator(".wk-footnotes")).toContainText("The footnote.");
  await expect(page.locator(".wk-props")).toContainText("Round guide");
  // The page's place is above it and in the file list, folder inside folder.
  await expect(ana.locator(".wk-crumbs")).toHaveText(/Recruiting.*Guides.*Interviews.*Running a round/);
  const files = ana.locator(".wk-left");
  await expect(files.getByRole("button", { name: "Guides", exact: true })).toBeVisible();
  await expect(files.getByRole("link", { name: "Running a round" })).toBeVisible();

  // A tag leads to the pages that carry it, and the tags pane counts them.
  await page.getByRole("button", { name: "#interviews/rounds" }).click();
  await expect(ana.getByLabel("Search the wiki")).toHaveValue("tag:interviews/rounds");
  await expect(files.locator(".wk-results").getByRole("link", { name: "Running a round" })).toBeVisible();
  await ana.getByRole("tab", { name: "Tags" }).click();
  await expect(files.getByRole("button", { name: "#howto 1" })).toBeVisible();

  // Its other name leads to it from a link, and the address becomes the page's own.
  await ana.goto("/page?b=recruiting&p=round-guide");
  await expect(ana.getByRole("heading", { level: 1, name: "Running a round" })).toBeVisible();
  await expect(ana).toHaveURL(/p=running-a-round$/);
});

test("a page given a new title keeps the links that used its old name", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/page?b=recruiting&p=scoring-rubric");
  await edit(ana);
  await ana.getByLabel("Title").fill("Scoring sheet");
  await ana.getByRole("button", { name: "Save", exact: true }).click();
  await expect(ana).toHaveURL(/p=scoring-sheet$/);
  await expect(ana.getByRole("heading", { level: 1, name: "Scoring sheet" })).toBeVisible();
  // The old address still leads here.
  await ana.goto("/page?b=recruiting&p=scoring-rubric");
  await expect(ana.getByRole("heading", { level: 1, name: "Scoring sheet" })).toBeVisible();
  await expect(ana).toHaveURL(/p=scoring-sheet$/);
  // And so does a link written with the old name, which is not shown as unwritten.
  await ana.goto("/page?b=recruiting&p=running-a-round");
  await expect(read(ana).locator(".wk-embed")).toContainText("Four rows.");
  await expect(ana.locator(".wk-right").getByRole("tab", { name: "Outgoing links" })).toBeVisible();
  await ana.locator(".wk-right").getByRole("tab", { name: "Outgoing links" }).click();
  await expect(ana.locator(".wk-right").getByRole("link", { name: "Scoring sheet" })).toBeVisible();
});

test("the workspace: finding a page by a few letters, tabs, commands, bookmarks and the dark look", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/page?b=recruiting&p=case-interviews");
  await expect(ana.getByRole("heading", { level: 1, name: "Case interviews" })).toBeVisible();
  const tabs = ana.locator(".wk-tabs .wk-tab");
  await expect(tabs).toHaveCount(1);

  // A few letters find a page; Ctrl and Enter opens it in a tab of its own.
  await ana.keyboard.press("Control+o");
  await ana.getByRole("textbox", { name: "Find or write a page" }).fill("odd");
  await expect(ana.getByRole("option").first()).toContainText("Odd page");
  await ana.keyboard.press("Control+Enter");
  await expect(ana.getByRole("heading", { level: 1, name: "Odd page" })).toBeVisible();
  await expect(tabs).toHaveCount(2);
  await expect(ana.locator(".wk-tab-on")).toContainText("Odd page");
  // The other tab is still there, and going back to it shows its page.
  await tabs.first().getByRole("tab").click();
  await expect(ana.getByRole("heading", { level: 1, name: "Case interviews" })).toBeVisible();
  await ana.getByRole("button", { name: "Close Odd page" }).click();
  await expect(tabs).toHaveCount(1);

  // What is typed and names no page is offered as a page to write.
  await ana.keyboard.press("Control+o");
  await ana.getByRole("textbox", { name: "Find or write a page" }).fill("Offer letters");
  await ana.getByRole("option", { name: /Write this page/ }).click();
  await expect(ana.getByLabel("Title")).toHaveValue("Offer letters");
  await ana.goBack();
  await expect(ana.getByRole("heading", { level: 1, name: "Case interviews" })).toBeVisible();

  // A command by name: the star, then the bookmarks pane lists the page.
  await ana.keyboard.press("Control+p");
  await ana.getByRole("textbox", { name: "Commands" }).fill("page: bookmark");
  await ana.keyboard.press("Enter");
  await expect(ana.getByRole("button", { name: "Remove the bookmark", exact: true })).toBeVisible();
  await ana.getByRole("tab", { name: "Bookmarks" }).click();
  await expect(ana.locator(".wk-left").getByRole("link", { name: "Case interviews" })).toBeVisible();

  // Ctrl and E switches between reading and the words.
  await ana.keyboard.press("Control+e");
  await expect(ana.getByLabel(WORDS)).toBeVisible();
  await ana.keyboard.press("Control+e");
  await expect(read(ana)).toBeVisible();

  // The panes close and open, and the look is remembered by this browser.
  await ana.getByRole("button", { name: "Files, search, tags and bookmarks" }).click();
  await expect(ana.locator(".wk-left")).toHaveCount(0);
  await ana.getByRole("button", { name: "Use the dark look" }).click();
  await expect(ana.locator("html")).toHaveAttribute("data-wk-theme", "dark");
  await ana.reload();
  await expect(ana.locator("html")).toHaveAttribute("data-wk-theme", "dark");
  await expect(ana.locator(".wk-left")).toHaveCount(0);
  await expect(ana.getByRole("heading", { level: 1, name: "Case interviews" })).toBeVisible();
});

test("the graph draws the wiki, and a page's own graph sits beside it", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL);
  await ana.goto("/");
  await expect(ana.locator(".wk-home")).toBeVisible();
  await ana.keyboard.press("Control+g");
  await expect(ana).toHaveURL(/\/graph$/);
  const graph = ana.locator(".wk-graph-full canvas");
  await expect(graph).toHaveAttribute("aria-label", /A graph of [5-9] pages and \d+ links/);
  // Something is drawn: the picture is not one flat colour.
  await ana.waitForTimeout(600);
  const inks = await graph.evaluate((canvas) => {
    const dots = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    const seen = new Set();
    for (let at = 0; at < dots.length; at += 4 * 97) seen.add(`${dots[at]},${dots[at + 1]},${dots[at + 2]},${dots[at + 3]}`);
    return seen.size;
  });
  expect(inks).toBeGreaterThan(2);
  // The settings filter it.
  await ana.getByRole("button", { name: "Graph settings" }).click();
  await ana.getByLabel("Filter the graph").fill("odd");
  await expect(graph).toHaveAttribute("aria-label", /A graph of 1 page and 0 links/);

  await ana.goto("/page?b=recruiting&p=case-interviews");
  await ana.getByRole("tab", { name: "Local graph" }).click();
  await expect(ana.locator(".wk-right canvas")).toHaveAttribute("aria-label", /A graph of [2-9] pages and [1-9]\d* links?/);
});

test("on a phone the panes slide over the page and close when a page is chosen", async ({ browser, baseURL }) => {
  const ana = await being(browser, "ana", baseURL, { width: 390, height: 844 });
  await ana.goto("/page?b=recruiting&p=case-interviews");
  await expect(ana.getByRole("heading", { level: 1, name: "Case interviews" })).toBeVisible();
  await expect(ana.locator(".wk-left")).toHaveCount(0);
  // Nothing is wider than the screen.
  expect(await ana.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await ana.getByRole("button", { name: "Files, search, tags and bookmarks" }).click();
  const files = ana.locator(".wk-left");
  await expect(files).toBeVisible();
  await files.getByRole("button", { name: "Recruiting", exact: true }).click();
  await files.getByRole("link", { name: "Odd page" }).click();
  await expect(ana.getByRole("heading", { level: 1, name: "Odd page" })).toBeVisible();
  await expect(ana.locator(".wk-left")).toHaveCount(0);
});
