import type { Page } from "@playwright/test";
import { makeComment } from "$e2e/fixtures/comments";
import { shortId } from "$e2e/fixtures/shortId";
import {
  installVirtPageCapture,
  readVirtPageEvents,
  readVirtParkEvents,
} from "$e2e/fixtures/virtPageEvents";
import {
  expect,
  expectNoBoundary,
  LOADTEST_THREAD_URL,
  newVirtualContext,
  parkAtEnd,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

const VIEW_KEEPALIVE_WAIT_MS = 65_000;

const editReply = async (page: Page, replyText: string, marker: string) => {
  const card = page.locator('[id^="reply-"]').filter({ hasText: replyText }).first();
  await card.hover();
  await card.getByRole("button", { name: "Edit", exact: true }).click();

  const editor = card.getByRole("textbox");
  await expect(editor).toBeVisible();
  await editor.click();
  await editor.pressSequentially(` ${marker}`);
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText(marker)).toBeVisible({ timeout: 10_000 });
};

const deleteReply = async (page: Page, replyText: string) => {
  const card = page.locator('[id^="reply-"]').filter({ hasText: replyText }).first();
  await card.hover();
  await card.getByTestId("replyMoreOptions").click();
  await page.getByRole("menuitem", { name: "Delete reply" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete my reply" }).click();
  await expect(card).not.toBeVisible();
};

const visibleTopOfText = (page: Page, text: string) =>
  page.evaluate((needle) => {
    for (const card of document.querySelectorAll('[id^="reply-"]')) {
      if (!card.textContent?.includes(needle)) continue;
      return Math.round(card.getBoundingClientRect().top);
    }
    return null;
  }, text);

test("a parked reader sees another session's tail edits and deletes reconcile in place", async ({
  browser,
  virtualPage,
}) => {
  test.setTimeout(300_000);
  const actorContext = await newVirtualContext(browser);
  const actorPage = await actorContext.newPage();
  await actorPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
  await settleSurface(actorPage);
  await parkAtEnd(actorPage);
  const { content: target } = await makeComment({ page: actorPage });
  const { content: closer } = await makeComment({ page: actorPage });

  await installVirtPageCapture(virtualPage);
  await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);
  await parkAtEnd(virtualPage);
  await expect(virtualPage.getByText(target)).toBeVisible({ timeout: 20_000 });
  await expect(virtualPage.getByText(closer)).toBeVisible({ timeout: 20_000 });

  await virtualPage.waitForTimeout(VIEW_KEEPALIVE_WAIT_MS);
  const pagesAtPark = (await readVirtPageEvents(virtualPage)).length;
  const closerTopBefore = await visibleTopOfText(virtualPage, closer);

  const marker = `remote-${shortId()}`;
  await editReply(actorPage, target, marker);

  await expect(virtualPage.getByText(marker)).toBeVisible({ timeout: 20_000 });

  await deleteReply(actorPage, marker);

  await expect(virtualPage.getByText(marker)).toHaveCount(0, { timeout: 20_000 });
  await expect(virtualPage.getByText(closer)).toBeVisible();

  const closerTopAfter = await visibleTopOfText(virtualPage, closer);
  expect(Math.abs((closerTopAfter ?? 0) - (closerTopBefore ?? 0))).toBeLessThanOrEqual(160);

  const parks = await readVirtParkEvents(virtualPage);
  expect(parks.length).toBeGreaterThan(0);
  const pagesAfter = (await readVirtPageEvents(virtualPage)).length;
  expect(pagesAfter).toBe(pagesAtPark);

  await expectNoBoundary(virtualPage);
  await actorContext.close();
});

test("a permalink landing older than the view keepalive still reconciles remote changes", async ({
  browser,
  virtualPage,
}) => {
  test.setTimeout(300_000);
  const actorContext = await newVirtualContext(browser);
  const actorPage = await actorContext.newPage();
  await actorPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
  await settleSurface(actorPage);
  await parkAtEnd(actorPage);
  const { content: target } = await makeComment({ page: actorPage });

  const replyId = await actorPage.evaluate((needle) => {
    for (const card of document.querySelectorAll('[id^="reply-"]')) {
      if (card.id.includes("subreply")) continue;
      if (card.textContent?.includes(needle)) return card.id.replace("reply-", "");
    }
    return null;
  }, target);
  expect(replyId).not.toBeNull();

  await virtualPage.goto(`${LOADTEST_THREAD_URL}#reply-${replyId}`, { waitUntil: "load" });
  await expect(virtualPage.getByText(target)).toBeVisible({ timeout: 30_000 });
  await expect(virtualPage.locator("[data-permalink-target]")).toHaveCount(1, {
    timeout: 30_000,
  });

  await virtualPage.waitForTimeout(VIEW_KEEPALIVE_WAIT_MS);

  const marker = `remote-permalink-${shortId()}`;
  await editReply(actorPage, target, marker);

  await expect(virtualPage.getByText(marker)).toBeVisible({ timeout: 20_000 });

  await deleteReply(actorPage, marker);

  await expect(virtualPage.getByText(marker)).toHaveCount(0, { timeout: 20_000 });
  await expect(virtualPage.locator("[data-vrow-key]").first()).toBeAttached();

  await expectNoBoundary(virtualPage);
  await actorContext.close();
});
