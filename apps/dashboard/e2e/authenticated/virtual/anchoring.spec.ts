import type { Page } from "@playwright/test";
import { makePostThroughUI } from "$e2e/fixtures/posts";
import {
  AUSTIN_MEMBER_ID,
  expect,
  expectNoBoundary,
  FRENS_FEED_URL,
  newVirtualContext,
  observeParkStability,
  observeRowCls,
  settleSurface,
  smoothScrollMainTo,
  test,
  VIRTUAL_SCROLLER_SELECTOR,
} from "$e2e/fixtures/virtualLists";
import { MIGRATED_SURFACES } from "./migratedSurfaces";

const LIVE_PREPEND_POSTS = 3;

const feedMigrated = MIGRATED_SURFACES.some((surface) => surface.url === FRENS_FEED_URL);

const waitForVisibleRealRow = (page: Page) =>
  page.waitForFunction(
    () => {
      const main = document.getElementById("main-content");
      if (!main) return false;
      const bounds = main.getBoundingClientRect();
      return [...document.querySelectorAll("[data-vrow-key]")].some((wrapper) => {
        const child = wrapper.firstElementChild;
        const real =
          child !== null &&
          child.getAttribute("aria-hidden") !== "true" &&
          !child.hasAttribute("data-zero-virtual-placeholder");
        const rect = wrapper.getBoundingClientRect();
        return real && rect.bottom > bounds.top && rect.top < bounds.bottom;
      });
    },
    undefined,
    { timeout: 20_000 },
  );

const waitForFullFeedGeometry = async (page: Page) => {
  for (const _ of Array.from({ length: 40 }).keys()) {
    const deepEnough = await page.evaluate(() => {
      const main = document.getElementById("main-content");
      const sizer = document.querySelector("[data-virtual-sizer]");
      if (!(main && sizer)) return false;
      if (sizer.getBoundingClientRect().height > main.clientHeight * 10) return true;

      main.scrollTop = main.scrollHeight;
      return false;
    });
    if (deepEnough) {
      await page.evaluate(() => {
        const main = document.getElementById("main-content");
        if (main) main.scrollTop = 0;
      });
      await page.waitForTimeout(600);
      return;
    }

    await page.waitForTimeout(800);
  }
  throw new Error("feed never paged deep enough for anchoring gates");
};

const parkedFeedSyncState = (page: Page, anchorKey: string) =>
  page.evaluate((key) => {
    const bodyText = document.body.innerText;
    const wrappers = [...document.querySelectorAll("[data-vrow-index]")];
    const anchorRow = document.querySelector(`[data-vrow-key="${CSS.escape(key)}"]`);
    const sizer = document.querySelector("[data-virtual-sizer]");
    return {
      syncErrorBanner: bodyText.includes("Sync error"),
      offlineBanner: bodyText.includes("You're Offline"),
      renderedRows: wrappers.length,
      maxIndex: wrappers.reduce(
        (max, wrapper) => Math.max(max, Number(wrapper.getAttribute("data-vrow-index"))),
        -1,
      ),
      anchorIndex: anchorRow === null ? null : Number(anchorRow.getAttribute("data-vrow-index")),
      sizerHeight: sizer === null ? -1 : Math.round(sizer.getBoundingClientRect().height),
    };
  }, anchorKey);

const visibleAnchorRow = (page: Page) =>
  page.evaluate(() => {
    const main = document.getElementById("main-content");
    if (!main) throw new Error("main-content missing");
    const bounds = main.getBoundingClientRect();
    const [anchor] = [...document.querySelectorAll("[data-vrow-key]")]
      .filter((wrapper) => {
        const child = wrapper.firstElementChild;
        const real =
          child !== null &&
          child.getAttribute("aria-hidden") !== "true" &&
          !child.hasAttribute("data-zero-virtual-placeholder");
        const rect = wrapper.getBoundingClientRect();
        return real && rect.bottom > bounds.top && rect.top < bounds.bottom;
      })
      .sort(
        (a, b) =>
          Number(a.getAttribute("data-vrow-index")) - Number(b.getAttribute("data-vrow-index")),
      );
    if (!anchor) throw new Error("no visible real row");
    return {
      key: anchor.getAttribute("data-vrow-key") ?? "",
      index: Number(anchor.getAttribute("data-vrow-index")),
    };
  });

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

  test("feed holds still after paging backward to a parked viewport", async ({ virtualPage }) => {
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
      await virtualPage.evaluate((scrollerSelector) => {
        const row = document.querySelector("[data-vrow-index]");
        const scroller = row?.closest(scrollerSelector);
        if (scroller) scroller.scrollTop -= 620;
      }, VIRTUAL_SCROLLER_SELECTOR);
      await virtualPage.waitForTimeout(45);
    }
    const postStop = await observeRowCls(virtualPage, 5000);
    expect(postStop.cls).toBeLessThan(0.02);

    await expectNoBoundary(virtualPage);
  });

  if (feedMigrated) {
    test("live head arrivals keep a parked feed stationary", async ({ virtualPage, browser }) => {
      test.fixme(
        true,
        "zero-cache 1.8 ttl-eviction wedge: once the client evicts its slid-away paging queries (ttl 1m), IVM advancement stops matching new head rows into the group's retained circleFeed limit query — the reader stays connected and acks pokes past the arrival version, but the row never reaches its view until rehydration; raising the paging ttl past the arrival window makes this exact test pass (2 passed), so the client splice path is proven and the wedge is server-side",
      );
      test.setTimeout(240_000);
      await virtualPage.goto(FRENS_FEED_URL, { waitUntil: "load" });
      await settleSurface(virtualPage);
      await waitForFullFeedGeometry(virtualPage);
      await virtualPage.waitForTimeout(3000);

      const composerContext = await newVirtualContext(browser);
      const composerPage = await composerContext.newPage();

      const stability = observeParkStability(virtualPage, {
        fraction: 0.5,
        holdMs: 60_000,
        graceMs: 8000,
      });
      await virtualPage.waitForTimeout(1500);
      await waitForVisibleRealRow(virtualPage);
      const anchor = await visibleAnchorRow(virtualPage);

      const cleanups: (() => Promise<void>)[] = [];
      try {
        for (const arrival of Array.from({ length: LIVE_PREPEND_POSTS }, (_, at) => at)) {
          const { deletePost } = await makePostThroughUI({
            page: composerPage,
            circle: "frens",
            postTitle: `Live prepend ${arrival}`,
            postContent: "Head arrival while a reader is parked mid-feed.",
          });
          cleanups.push(deletePost);
          await virtualPage
            .waitForFunction(
              ({ key, minIndex }) => {
                const row = document.querySelector(`[data-vrow-key="${CSS.escape(key)}"]`);
                return row !== null && Number(row.getAttribute("data-vrow-index")) >= minIndex;
              },
              { key: anchor.key, minIndex: anchor.index + arrival + 1 },
              { timeout: 30_000 },
            )
            .catch(async (error) => {
              const state = await parkedFeedSyncState(virtualPage, anchor.key);
              const verdict =
                state.syncErrorBanner || state.offlineBanner
                  ? "the parked page lost Zero sync (sync wedge, not a splice failure)"
                  : "the parked page stayed connected but never re-indexed the anchor (head-splice failure)";
              throw new Error(
                `arrival ${arrival} never reached the parked feed: ${verdict} — ${JSON.stringify(state)}`,
                { cause: error },
              );
            });
        }

        const holdStillOpen = await Promise.race([
          stability.then(() => false),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 0)),
        ]);
        expect(holdStillOpen).toBe(true);

        const result = await stability;
        expect(result.holdFrames).toBeGreaterThan(300);
        const rogueBursts = result.shiftBursts.filter((burst) => !burst.benign);
        expect(rogueBursts).toEqual([]);
        expect(result.shiftBursts.length).toBeLessThanOrEqual(1);
        expect(result.oscillatingFlaps).toBe(0);
        expect(result.minCoverageAfterGrace).toBeGreaterThanOrEqual(0.9);
      } finally {
        for (const deletePost of cleanups) {
          await deletePost().catch(() => undefined);
        }
        await composerContext.close();
      }

      await expectNoBoundary(virtualPage);
    });
  }
});
