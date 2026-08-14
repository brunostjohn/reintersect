import {
  AUSTIN_MEMBER_ID,
  expect,
  expectNoBoundary,
  LOADTEST_THREAD_URL,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

interface SquishEvent {
  stop: number;
  index: string | null;
  overlapWithNext: number;
}

const settledOverlaps = (page: import("@playwright/test").Page, stop: number) =>
  page.evaluate((stopAt) => {
    let scroller = document.querySelector("[data-vrow-key]")?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== "auto") {
      scroller = scroller.parentElement;
    }
    if (!scroller) throw new Error("scroller not found");
    const bounds = scroller.getBoundingClientRect();
    const rows = [...document.querySelectorAll("[data-vrow-key]")]
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.bottom > bounds.top && rect.top < bounds.bottom && rect.height > 0)
      .sort((a, b) => a.rect.top - b.rect.top);
    return rows.flatMap((row, position) => {
      const next = rows[position + 1];
      const overlap = next ? row.rect.bottom - next.rect.top : 0;
      if (overlap <= 1.5) return [];
      return [
        {
          stop: stopAt,
          index: row.el.getAttribute("data-vrow-index"),
          overlapWithNext: Math.round(overlap * 10) / 10,
        },
      ];
    });
  }, stop);

const jumpAndSample = async (page: import("@playwright/test").Page) => {
  const violations: SquishEvent[] = [];
  const stops = [0.55, 0.15, 0.8, 0.35];
  for (const [at, fraction] of stops.entries()) {
    await page.evaluate((target) => {
      let scroller = document.querySelector("[data-vrow-key]")?.parentElement ?? null;
      while (scroller && getComputedStyle(scroller).overflowY !== "auto") {
        scroller = scroller.parentElement;
      }
      if (!scroller) throw new Error("scroller not found");
      scroller.scrollTop = scroller.scrollHeight * target;
    }, fraction);
    await page.waitForTimeout(1200);
    violations.push(...(await settledOverlaps(page, at)));
  }
  return violations;
};

test.describe("settled landings keep rows disjoint", () => {
  test("thread landings keep rows disjoint", async ({ virtualPage }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
    await settleSurface(virtualPage);

    const violations = await jumpAndSample(virtualPage);
    expect(violations).toEqual([]);
    await expectNoBoundary(virtualPage);
  });

  test("dm landings keep rows disjoint", async ({ virtualPage }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(`/people/${AUSTIN_MEMBER_ID}`, { waitUntil: "load" });
    await settleSurface(virtualPage);

    const violations = await jumpAndSample(virtualPage);
    expect(violations).toEqual([]);
    await expectNoBoundary(virtualPage);
  });
});
