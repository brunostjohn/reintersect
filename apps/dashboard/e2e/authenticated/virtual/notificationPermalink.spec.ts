import {
  expect,
  expectNoBoundary,
  onscreenLinkHref,
  settleSurface,
  test,
  waitForRealRows,
} from "$e2e/fixtures/virtualLists";

const REPLY_NOTIFICATION_LINK =
  'a[href^="/open-notification?"][href*="loadtest-thread-post%23reply-"]:not([href*="-subreply-"])';

test("clicking a permalink notification lands on the highlighted reply", async ({
  virtualPage,
}) => {
  test.setTimeout(120_000);
  await settleSurface(virtualPage);

  const href = await onscreenLinkHref(virtualPage, REPLY_NOTIFICATION_LINK);
  const replyId = new URL(href ?? "", virtualPage.url()).searchParams
    .get("notificationTarget")
    ?.split("#reply-")[1];
  expect(replyId).toBeTruthy();
  if (!replyId) return;

  await virtualPage.locator(`a[href="${href}"]`).first().click();
  await virtualPage.waitForURL(`**/conversation/loadtest-thread-post#reply-${replyId}`);
  await waitForRealRows(virtualPage);

  const target = virtualPage.locator(`[data-vrow-key="${replyId}"]`);
  await expect(target).toHaveAttribute("data-permalink-target", "", { timeout: 15_000 });
  await expect(target.locator("[data-permalink-ring]").first()).toBeVisible();

  const centerRatio = await virtualPage.evaluate((key) => {
    const main = document.getElementById("main-content");
    const row = document.querySelector(`[data-vrow-key="${CSS.escape(key)}"]`);
    if (!(main && row)) return null;
    const rect = row.getBoundingClientRect();
    const viewportTop = main.getBoundingClientRect().top;
    return (rect.top + rect.height / 2 - viewportTop) / main.clientHeight;
  }, replyId);
  expect(centerRatio).not.toBeNull();
  expect(centerRatio ?? 0).toBeGreaterThan(0.12);
  expect(centerRatio ?? 1).toBeLessThan(0.88);

  await virtualPage.goBack();
  await settleSurface(virtualPage);

  const returnHref = await onscreenLinkHref(virtualPage, REPLY_NOTIFICATION_LINK);
  const returnReplyId = new URL(returnHref ?? "", virtualPage.url()).searchParams
    .get("notificationTarget")
    ?.split("#reply-")[1];
  expect(returnReplyId).toBeTruthy();
  if (!returnReplyId) return;

  await virtualPage.locator(`a[href="${returnHref}"]`).first().click();
  await virtualPage.waitForURL(`**/conversation/loadtest-thread-post#reply-${returnReplyId}`);
  await waitForRealRows(virtualPage);
  await expect(virtualPage.locator(`[data-vrow-key="${returnReplyId}"]`)).toHaveAttribute(
    "data-permalink-target",
    "",
    { timeout: 15_000 },
  );

  await expectNoBoundary(virtualPage);
});
