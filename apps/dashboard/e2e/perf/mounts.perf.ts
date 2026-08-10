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

const DISCUSSION_LINK = 'a[href*="luhvy7bjek4hkhsqgbslzfm0"]';

const revealLink = async (page: Page, selector: string) => {
  const link = page.locator(selector).first();

  for (let attempt = 0; attempt < 60; attempt++) {
    const rendered = await page.evaluate((sel) => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      const target = document.querySelector(sel);
      if (!target) {
        main.scrollTop += main.clientHeight;
        return false;
      }
      target.scrollIntoView({ block: "center" });
      return true;
    }, selector);
    if (rendered && (await link.count()) > 0) return;

    await page.waitForTimeout(250);
  }

  throw new Error(`no rendered row matched ${selector}`);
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
    prepare: async (page) => {
      await goAllHands(page);
      await revealLink(page, DISCUSSION_LINK);
    },
    go: (page) => page.locator(DISCUSSION_LINK).first().dispatchEvent("click"),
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
        return rect.top < fillLine && rect.bottom >= fillLine;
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

interface MountSamples {
  toRows: number[];
  rowsToFilled: number[];
}

interface AddSampleOptions {
  results: Record<string, MountSamples>;
  surface: Surface;
  marks: { toRows: number; rowsToFilled: number };
}

const addSample = ({ results, surface, marks }: AddSampleOptions) => {
  results[surface.name] ??= { toRows: [], rowsToFilled: [] };
  results[surface.name].toRows.push(marks.toRows);
  results[surface.name].rowsToFilled.push(marks.rowsToFilled);
};

const summarize = (results: Record<string, MountSamples>) =>
  Object.fromEntries(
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

const expectWithinBudget = (summary: ReturnType<typeof summarize>) => {
  for (const surface of SURFACES) {
    const stats = summary[surface.name];
    expect
      .soft(stats.toRowsMedian, `${surface.name} nav->rows median`)
      .toBeLessThanOrEqual(surface.rowsCeilingMs * BUDGET_MULTIPLIER);
    expect
      .soft(stats.rowsToFilledMedian, `${surface.name} rows->filled median`)
      .toBeLessThanOrEqual(surface.fillCeilingMs * BUDGET_MULTIPLIER);
  }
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

  const results: Record<string, MountSamples> = {};
  for (const surfaces of Array.from({ length: ITERATIONS }, () => SURFACES)) {
    for (const surface of surfaces) {
      await surface.prepare(virtualPage);
      await virtualPage.waitForTimeout(400);

      await armMountMarks(virtualPage, surface.containerClass);
      await surface.go(virtualPage);
      const marks = await readMountMarks(virtualPage);

      addSample({ results, surface, marks });
    }
  }

  const summary = summarize(results);
  await testInfo.attach("mount-medians", {
    body: JSON.stringify(summary, null, 2),
    contentType: "application/json",
  });

  expectWithinBudget(summary);
});
