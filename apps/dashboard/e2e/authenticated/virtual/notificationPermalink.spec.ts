import {
  expect,
  expectNoBoundary,
  settleSurface,
  test,
  waitForRealRows,
} from "$e2e/fixtures/virtualLists";

test("clicking a permalink notification lands on the highlighted reply", async ({
  virtualPage,
}) => {
  test.setTimeout(120_000);
  await settleSurface(virtualPage);

  const link = virtualPage
    .locator('a[href*="/conversation/loadtest-thread-post#reply-"]:not([href*="-subreply-"])')
    .first();
  await expect(link).toBeVisible({ timeout: 15_000 });
  const href = await link.getAttribute("href");
  const replyId = href?.split("#reply-")[1];
  expect(replyId).toBeTruthy();
  if (!replyId) return;

  await link.click();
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
  await link.click();
  await virtualPage.waitForURL(`**/conversation/loadtest-thread-post#reply-${replyId}`);
  await waitForRealRows(virtualPage);
  await expect(target).toHaveAttribute("data-permalink-target", "", { timeout: 15_000 });

  await expectNoBoundary(virtualPage);
});
