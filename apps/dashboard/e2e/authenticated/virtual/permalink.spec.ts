import type { Page } from "@playwright/test";
import {
  expect,
  expectNoBoundary,
  LOADTEST_THREAD_URL,
  realRowKeys,
  settleSurface,
  smoothScrollMainTo,
  test,
  waitForRealRows,
} from "$e2e/fixtures/virtualLists";

const targetState = (page: Page, key: string) =>
  page.evaluate((rowKey) => {
    const main = document.getElementById("main-content");
    if (!main) throw new Error("main-content missing");
    const target = document.querySelector(`[data-vrow-key="${CSS.escape(rowKey)}"]`);
    const rect = target?.getBoundingClientRect();
    const viewportTop = main.getBoundingClientRect().top;
    const centerRatio = rect
      ? (rect.top + rect.height / 2 - viewportTop) / main.clientHeight
      : null;
    return {
      found: target !== null,
      real: target?.firstElementChild?.getAttribute("aria-hidden") !== "true",
      highlighted: target?.hasAttribute("data-permalink-target") ?? false,
      ringed: (target?.querySelector("[data-permalink-ring]") ?? null) !== null,
      centerRatio: centerRatio === null ? null : Math.round(centerRatio * 100) / 100,
    };
  }, key);

test.describe("reply permalinks", () => {
  test("cold permalink lands centered, highlighted, and ringed", async ({ virtualPage }) => {
    test.setTimeout(120_000);
    await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
    await settleSurface(virtualPage);
    await smoothScrollMainTo(virtualPage, 0.55);
    await waitForRealRows(virtualPage);
    const keys = await realRowKeys(virtualPage, "spacer-tiles-reply");
    const replyId = keys[Math.floor(keys.length / 2)];
    expect(replyId).toBeTruthy();

    await virtualPage.goto("/", { waitUntil: "load" });
    await virtualPage.goto(`${LOADTEST_THREAD_URL}#reply-${replyId}`, { waitUntil: "load" });
    await waitForRealRows(virtualPage);
    await expect
      .poll(async () => (await targetState(virtualPage, replyId)).found, { timeout: 15_000 })
      .toBe(true);

    const state = await targetState(virtualPage, replyId);
    expect(state.real).toBe(true);
    expect(state.highlighted).toBe(true);
    expect(state.ringed).toBe(true);
    expect(state.centerRatio).toBeGreaterThan(0.12);
    expect(state.centerRatio).toBeLessThan(0.88);

    await expectNoBoundary(virtualPage);
  });

  test("a cold permalink near the thread end lands promptly", async ({ virtualPage }) => {
    test.setTimeout(90_000);
    await virtualPage.goto(`${LOADTEST_THREAD_URL}#reply-loadtest-thread-reply-252`, {
      waitUntil: "load",
    });
    await waitForRealRows(virtualPage);

    await expect
      .poll(async () => (await targetState(virtualPage, "loadtest-thread-reply-252")).found, {
        timeout: 15_000,
      })
      .toBe(true);
    const state = await targetState(virtualPage, "loadtest-thread-reply-252");
    expect(state.real).toBe(true);
    expect(state.highlighted).toBe(true);

    await expectNoBoundary(virtualPage);
  });

  test("a missing reply shows the banner above a normally loaded list", async ({ virtualPage }) => {
    await virtualPage.goto(`${LOADTEST_THREAD_URL}#reply-nonexistent12345`, {
      waitUntil: "load",
    });
    await waitForRealRows(virtualPage);

    await expect(virtualPage.getByText("no longer available")).toBeVisible({ timeout: 15_000 });
    const rows = await virtualPage.locator(".spacer-tiles-reply [data-vrow-key]").count();
    expect(rows).toBeGreaterThan(0);
  });

  test("a deep landing keeps a stable scrollbar and paging alive both ways", async ({
    virtualPage,
  }) => {
    test.setTimeout(150_000);
    await virtualPage.goto(LOADTEST_THREAD_URL, { waitUntil: "load" });
    await settleSurface(virtualPage);
    await smoothScrollMainTo(virtualPage, 0.75);
    await waitForRealRows(virtualPage);
    const keys = await realRowKeys(virtualPage, "spacer-tiles-reply");
    const replyId = keys[Math.floor(keys.length / 2)];
    expect(replyId).toBeTruthy();

    await virtualPage.goto("/", { waitUntil: "load" });
    await virtualPage.goto(`${LOADTEST_THREAD_URL}#reply-${replyId}`, { waitUntil: "load" });
    await waitForRealRows(virtualPage);
    await virtualPage.waitForTimeout(1500);

    const heights: number[] = [];
    for (let sample = 0; sample < 10; sample++) {
      heights.push(
        await virtualPage.evaluate(() => {
          const main = document.getElementById("main-content");
          if (!main) throw new Error("main-content missing");
          return main.scrollHeight;
        }),
      );
      await virtualPage.waitForTimeout(300);
    }
    const settled = heights.slice(3);
    const drift = (Math.max(...settled) - Math.min(...settled)) / Math.max(...settled);
    expect(drift).toBeLessThan(0.05);

    const visibleKinds = await virtualPage.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      const bounds = main.getBoundingClientRect();
      return [...document.querySelectorAll("[data-vrow-key]")]
        .filter((wrapper) => {
          const rect = wrapper.getBoundingClientRect();
          return rect.bottom > bounds.top && rect.top < bounds.bottom && rect.height > 0;
        })
        .map((wrapper) => {
          const child = wrapper.firstElementChild;
          if (!child) return "empty";
          if (child.hasAttribute("data-zero-virtual-placeholder")) return "placeholder";
          if (child.getAttribute("aria-hidden") === "true") return "skeleton";
          return "real";
        });
    });
    expect(visibleKinds.length).toBeGreaterThan(0);
    expect(visibleKinds.every((kind) => kind === "real")).toBe(true);

    await virtualPage.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      main.scrollTop = 0;
    });
    await expect
      .poll(
        () =>
          virtualPage.evaluate(() => {
            const first = document.querySelector("[data-vrow-key]");
            const spacer = document.querySelector('[data-zero-virtual-spacer="before"]');
            return {
              index: Number(first?.getAttribute("data-vrow-index")),
              real: first?.firstElementChild?.getAttribute("aria-hidden") !== "true",
              spacer: Math.round(spacer?.getBoundingClientRect().height ?? -1),
            };
          }),
        { timeout: 20_000 },
      )
      .toEqual({ index: 0, real: true, spacer: 0 });

    await virtualPage.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      main.scrollTop = main.scrollHeight;
    });
    await expect
      .poll(
        () =>
          virtualPage.evaluate(() => {
            const wrappers = document.querySelectorAll("[data-vrow-key]");
            const last = wrappers[wrappers.length - 1];
            const spacer = document.querySelector('[data-zero-virtual-spacer="after"]');
            return {
              real: last?.firstElementChild?.getAttribute("aria-hidden") !== "true",
              spacer: Math.round(spacer?.getBoundingClientRect().height ?? -1),
            };
          }),
        { timeout: 20_000 },
      )
      .toEqual({ real: true, spacer: 0 });

    await expectNoBoundary(virtualPage);
  });
});
