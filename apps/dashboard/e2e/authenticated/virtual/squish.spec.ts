import {
  AUSTIN_MEMBER_ID,
  expect,
  expectNoBoundary,
  LOADTEST_THREAD_URL,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

interface SquishEvent {
  index: string | null;
  overlapWithNext: number;
  childOverflow: number;
}

const armSquishSampler = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    let scroller = document.querySelector("[data-vrow-key]")?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== "auto") {
      scroller = scroller.parentElement;
    }
    if (!scroller) throw new Error("scroller not found");
    const worst: { index: string | null; overlapWithNext: number; childOverflow: number }[] = [];
    Object.assign(window, { __squishWorst: worst, __squishScroller: scroller });

    interface SampledRow {
      el: Element;
      rect: DOMRect;
    }

    const measure = (row: SampledRow, next: SampledRow | undefined) => {
      const overlap = next ? row.rect.bottom - next.rect.top : 0;
      const child = row.el.firstElementChild;
      const isPlaceholder = child?.getAttribute("aria-hidden") === "true";
      const childOverflow = child && isPlaceholder ? child.scrollHeight - row.rect.height : 0;
      if (overlap <= 1.5 && childOverflow <= 8) return;
      worst.push({
        index: row.el.getAttribute("data-vrow-index"),
        overlapWithNext: Math.round(overlap * 10) / 10,
        childOverflow: Math.round(childOverflow * 10) / 10,
      });
    };

    const sample = () => {
      const bounds = scroller.getBoundingClientRect();
      const rows = [...document.querySelectorAll("[data-vrow-key]")]
        .map((el) => ({ el, rect: el.getBoundingClientRect() }))
        .filter(
          ({ rect }) => rect.bottom > bounds.top && rect.top < bounds.bottom && rect.height > 0,
        )
        .sort((a, b) => a.rect.top - b.rect.top);
      rows.forEach((row, position) => {
        measure(row, rows[position + 1]);
      });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });

const jumpAround = async (page: import("@playwright/test").Page) => {
  for (const fraction of [0.55, 0.15, 0.8, 0.35]) {
    await page.evaluate((target) => {
      const scroller = (window as unknown as { __squishScroller: HTMLElement }).__squishScroller;
      scroller.scrollTop = scroller.scrollHeight * target;
    }, fraction);
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(1200);
};

test.describe("skeletons never overlap or clip", () => {
  test("thread landings keep rows disjoint", async ({ virtualPage }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
    await settleSurface(virtualPage);
    await armSquishSampler(virtualPage);
    await jumpAround(virtualPage);

    const worst: SquishEvent[] = await virtualPage.evaluate(() =>
      (window as unknown as { __squishWorst: SquishEvent[] }).__squishWorst.slice(0, 10),
    );
    expect(worst).toEqual([]);
    await expectNoBoundary(virtualPage);
  });

  test("dm landings keep rows disjoint", async ({ virtualPage }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(`/people/${AUSTIN_MEMBER_ID}`, { waitUntil: "load" });
    await settleSurface(virtualPage);
    await armSquishSampler(virtualPage);
    await jumpAround(virtualPage);

    const worst: SquishEvent[] = await virtualPage.evaluate(() =>
      (window as unknown as { __squishWorst: SquishEvent[] }).__squishWorst.slice(0, 10),
    );
    expect(worst).toEqual([]);
    await expectNoBoundary(virtualPage);
  });
});
