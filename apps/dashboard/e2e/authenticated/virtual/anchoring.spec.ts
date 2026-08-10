import {
  AUSTIN_MEMBER_ID,
  expect,
  expectNoBoundary,
  FRENS_FEED_URL,
  observeRowCls,
  settleSurface,
  smoothScrollMainTo,
  test,
} from "$e2e/fixtures/virtualLists";

test.describe("virtual list anchoring", () => {
  test("feed holds still after parking mid-list", async ({ virtualPage }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(FRENS_FEED_URL, { waitUntil: "load" });
    await settleSurface(virtualPage);

    await smoothScrollMainTo(virtualPage, 0.35);
    const mid = await observeRowCls(virtualPage, 4500);
    expect(mid.contentCls).toBeLessThan(0.01);

    await smoothScrollMainTo(virtualPage, 0.7);
    const deep = await observeRowCls(virtualPage, 4500);
    expect(deep.contentCls).toBeLessThan(0.01);

    await expectNoBoundary(virtualPage);
  });

  test("feed holds still after paging backward to a parked viewport", async ({
    virtualPage,
  }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(FRENS_FEED_URL, { waitUntil: "load" });
    await settleSurface(virtualPage);

    await smoothScrollMainTo(virtualPage, 0.7);
    await observeRowCls(virtualPage, 3000);
    await smoothScrollMainTo(virtualPage, 0.2);
    const back = await observeRowCls(virtualPage, 4500);
    expect(back.contentCls).toBeLessThan(0.01);

    await expectNoBoundary(virtualPage);
  });

  test("dm thread holds still after an upward glide stops", async ({ virtualPage }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(`/people/${AUSTIN_MEMBER_ID}`, { waitUntil: "load" });
    await settleSurface(virtualPage);

    for (let step = 0; step < 40; step++) {
      await virtualPage.evaluate(() => {
        const row = document.querySelector("[data-vrow-index]");
        const scroller = row?.closest(".overflow-y-auto");
        if (scroller) scroller.scrollTop -= 620;
      });
      await virtualPage.waitForTimeout(45);
    }
    const postStop = await observeRowCls(virtualPage, 5000);
    expect(postStop.cls).toBeLessThan(0.02);

    await expectNoBoundary(virtualPage);
  });
});
