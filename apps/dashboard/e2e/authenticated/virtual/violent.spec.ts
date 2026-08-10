import {
  collectFailures,
  expect,
  expectNoBoundary,
  FRENS_FEED_URL,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

test("feed survives violent jump scrolling without errors", async ({ virtualPage }) => {
  test.setTimeout(120_000);
  const failures = collectFailures(virtualPage);

  await virtualPage.goto(FRENS_FEED_URL, { waitUntil: "load" });
  await settleSurface(virtualPage);

  for (let round = 0; round < 3; round++) {
    for (const fraction of [1, 0.7, 0, 0.4]) {
      await virtualPage.evaluate((target) => {
        const main = document.getElementById("main-content");
        if (!main) throw new Error("main-content missing");
        main.scrollTop = target === 1 ? main.scrollHeight : main.scrollHeight * target;
      }, fraction);
      await virtualPage.waitForTimeout(1500);
    }
  }

  await virtualPage.waitForTimeout(2000);
  await expectNoBoundary(virtualPage);
  expect(failures).toEqual([]);
});
