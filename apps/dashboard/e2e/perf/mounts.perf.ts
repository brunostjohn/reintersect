import type { Page } from "@playwright/test";
import { expect, settleSurface, test, waitForRealRows } from "$e2e/fixtures/virtualLists";

const ITERATIONS = 5;
const BUDGET_MULTIPLIER = Number(process.env.PERF_BUDGET_MULTIPLIER ?? 1);

interface Surface {
  name: string;
  containerClass: string;
  prepare: (page: Page) => Promise<void>;
  go: (page: Page) => Promise<void>;
  rowsCeilingMs: number;
  fillCeilingMs: number;
}

const goHome = async (page: Page) => {
  await page.getByRole("link", { name: "Home" }).click();
  await waitForRealRows(page);
};

const goFrens = async (page: Page) => {
  await page.locator('a[href="/circles/frens"]').click();
  await waitForRealRows(page);
};

const goAllHands = async (page: Page) => {
  await page.locator('a[href="/circles/all-hands"]').click();
  await waitForRealRows(page);
};

const SURFACES: Surface[] = [
  {
    name: "frens feed",
    containerClass: "spacer-tiles-feed",
    prepare: goHome,
    go: (page) => page.locator('a[href="/circles/frens"]').click(),
    rowsCeilingMs: 1500,
    fillCeilingMs: 900,
  },
  {
    name: "discussion thread",
    containerClass: "spacer-tiles-reply",
    prepare: goAllHands,
    go: (page) => page.locator('a[href*="luhvy7bjek4hkhsqgbslzfm0"]').first().click(),
    rowsCeilingMs: 1500,
    fillCeilingMs: 900,
  },
  {
    name: "dm thread",
    containerClass: "spacer-tiles-dm",
    prepare: goHome,
    go: (page) => page.getByRole("button", { name: "Austin Powers" }).click(),
    rowsCeilingMs: 1500,
    fillCeilingMs: 1200,
  },
  {
    name: "notifications",
    containerClass: "spacer-tiles-notification",
    prepare: goFrens,
    go: (page) => page.getByRole("link", { name: "Home" }).click(),
    rowsCeilingMs: 1200,
    fillCeilingMs: 900,
  },
];

const armMountMarks = (page: Page, containerClass: string) =>
  page.evaluate((cls) => {
    const marks = { start: performance.now(), rows: 0, filled: 0 };
    Object.assign(window, { __mountMarks: marks });
    const realRows = () =>
      [...document.querySelectorAll(`.${cls} [data-vrow-key]`)].filter((wrapper) => {
        const child = wrapper.firstElementChild;
        return child && child.getAttribute("aria-hidden") !== "true";
      });
    const viewportSatisfied = () => {
      const fillLine = window.innerHeight * 0.9;
      return realRows().some((wrapper) => {
        const rect = wrapper.getBoundingClientRect();
        const crossesFillLine = rect.top < fillLine && rect.bottom >= fillLine;
        const endsAboveFillLine = rect.bottom > 0 && rect.bottom < fillLine;
        return crossesFillLine || endsAboveFillLine;
      });
    };
    const probe = () => {
      if (!marks.rows && realRows().length > 0) marks.rows = performance.now();
      if (marks.rows && !marks.filled && viewportSatisfied()) marks.filled = performance.now();
      if (!(marks.rows && marks.filled)) requestAnimationFrame(probe);
    };
    requestAnimationFrame(probe);
  }, containerClass);

const readMountMarks = async (page: Page) => {
  await page.waitForFunction(
    () => {
      const marks = (window as unknown as { __mountMarks?: { rows: number; filled: number } })
        .__mountMarks;
      return marks !== undefined && marks.rows > 0 && marks.filled > 0;
    },
    undefined,
    { timeout: 20_000 },
  );
  return page.evaluate(() => {
    const marks = (
      window as unknown as { __mountMarks: { start: number; rows: number; filled: number } }
    ).__mountMarks;
    return {
      toRows: Math.round(marks.rows - marks.start),
      rowsToFilled: Math.round(marks.filled - marks.rows),
    };
  });
};

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

test.describe.configure({ mode: "serial", retries: 0 });

test("warm surface mounts stay within budget", async ({ virtualPage }, testInfo) => {
  test.setTimeout(600_000);
  await settleSurface(virtualPage);

  for (const surface of SURFACES) {
    await surface.prepare(virtualPage);
    await surface.go(virtualPage);
    await settleSurface(virtualPage);
  }

  const results: Record<string, { toRows: number[]; rowsToFilled: number[] }> = {};
  for (let iteration = 0; iteration < ITERATIONS; iteration++) {
    for (const surface of SURFACES) {
      await surface.prepare(virtualPage);
      await virtualPage.waitForTimeout(400);

      await armMountMarks(virtualPage, surface.containerClass);
      await surface.go(virtualPage);
      const marks = await readMountMarks(virtualPage);

      results[surface.name] ??= { toRows: [], rowsToFilled: [] };
      results[surface.name].toRows.push(marks.toRows);
      results[surface.name].rowsToFilled.push(marks.rowsToFilled);
    }
  }

  const summary = Object.fromEntries(
    Object.entries(results).map(([name, samples]) => [
      name,
      {
        toRowsMedian: median(samples.toRows),
        rowsToFilledMedian: median(samples.rowsToFilled),
        toRows: samples.toRows,
        rowsToFilled: samples.rowsToFilled,
      },
    ]),
  );
  await testInfo.attach("mount-medians", {
    body: JSON.stringify(summary, null, 2),
    contentType: "application/json",
  });

  for (const surface of SURFACES) {
    const stats = summary[surface.name];
    expect
      .soft(stats.toRowsMedian, `${surface.name} nav->rows median`)
      .toBeLessThanOrEqual(surface.rowsCeilingMs * BUDGET_MULTIPLIER);
    expect
      .soft(stats.rowsToFilledMedian, `${surface.name} rows->filled median`)
      .toBeLessThanOrEqual(surface.fillCeilingMs * BUDGET_MULTIPLIER);
  }
});
