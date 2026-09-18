import {
  expect,
  LOADTEST_THREAD_URL,
  test,
  waitForHydratedTarget,
} from "$e2e/fixtures/virtualLists";

test("pinned post title returns from a cold reply to the original post", async ({
  virtualPage,
}) => {
  await virtualPage.goto(`${LOADTEST_THREAD_URL}#reply-loadtest-thread-reply-252`, {
    waitUntil: "load",
  });
  await waitForHydratedTarget(virtualPage);
  const main = virtualPage.locator("#main-content");
  await expect(virtualPage.locator("[data-permalink-target]")).toBeInViewport();
  await expect(virtualPage.getByTestId("postTitle")).not.toBeInViewport();
  await virtualPage.getByRole("button", { name: / — Back to top$/ }).click();
  await expect(virtualPage.locator('[data-virtual-edge-cover="start"]')).toHaveCount(0);
  await expect(virtualPage.getByTestId("postTitle")).toBeInViewport();
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeLessThan(5);
  const offsets = await main.evaluate(
    (element) =>
      new Promise<number[]>((resolve) => {
        const samples: number[] = [];
        const sample = () => {
          samples.push(element.scrollTop);
          if (samples.length === 180) resolve(samples);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
  expect(Math.max(...offsets)).toBeLessThan(5);
  await expect(virtualPage.locator('[data-vrow-key="loadtest-thread-reply-0"]')).toBeAttached();
  await expect(virtualPage.getByTestId("postTitle")).toBeInViewport();
  await expect(virtualPage.locator('[data-virtual-edge-cover="start"]')).toHaveCount(0);
});
