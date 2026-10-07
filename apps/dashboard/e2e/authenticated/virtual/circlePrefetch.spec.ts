import type { Page } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS, PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import { installVirtPageCapture, readVirtPageEvents } from "$e2e/fixtures/virtPageEvents";
import {
  expect,
  expectNoBoundary,
  FRENS_FEED_URL,
  newVirtualContext,
  test,
} from "$e2e/fixtures/virtualLists";

const profiles = [
  {
    name: "desktop",
    context: DESKTOP_CONTEXT_OPTIONS,
    pageSize: 25,
    resizedViewport: PHONE_CONTEXT_OPTIONS.viewport,
  },
  {
    name: "phone",
    context: PHONE_CONTEXT_OPTIONS,
    pageSize: 15,
    resizedViewport: DESKTOP_CONTEXT_OPTIONS.viewport,
  },
] as const;

const readableViewportIndexes = (page: Page, advanceToIndex?: number) =>
  page.evaluate((targetIndex) => {
    const main = document.getElementById("main-content");
    if (main === null) throw new Error("main-content missing");

    const bounds = main.getBoundingClientRect();
    const indexes = [...main.querySelectorAll("[data-vrow-index]")]
      .filter((wrapper) => {
        const rect = wrapper.getBoundingClientRect();
        const card = wrapper.querySelector("[data-permalink-ring]");
        return (
          rect.bottom > bounds.top &&
          rect.top < bounds.bottom &&
          card?.textContent?.includes("posted...") === true &&
          getComputedStyle(wrapper).visibility !== "hidden"
        );
      })
      .map((wrapper) => Number(wrapper.getAttribute("data-vrow-index")));

    if (targetIndex !== undefined && Math.max(-1, ...indexes) < targetIndex) {
      main.scrollBy({ top: main.clientHeight / 2, behavior: "instant" });
    }
    return indexes;
  }, advanceToIndex);

const scrollPastIndex = async (page: Page, index: number) => {
  await expect(async () => {
    expect(Math.max(-1, ...(await readableViewportIndexes(page, index)))).toBeGreaterThanOrEqual(
      index,
    );
  }).toPass({ timeout: 30_000, intervals: [200] });
};

for (const profile of profiles) {
  test(`${profile.name} opens a circle immediately and keeps ${profile.pageSize}-post pages after resizing`, async ({
    browser,
  }) => {
    const context = await newVirtualContext(browser, profile.context);
    try {
      const page = await context.newPage();
      await installVirtPageCapture(page);
      await page.goto("/circles", { waitUntil: "load" });
      if (profile.context.hasTouch) {
        await page.getByRole("button", { name: "Toggle Sidebar", exact: true }).tap();
      }
      await waitForCircleSidebar(page);

      const circle = page
        .getByTestId("circleButton")
        .and(page.locator(`[href="${FRENS_FEED_URL}"]`));
      if (profile.context.hasTouch) {
        await circle.tap();
      } else {
        await circle.click();
      }
      await expect(page).toHaveURL(FRENS_FEED_URL);
      await expect(page.locator('[data-vrow-index="0"]')).toContainText("posted...");
      await expect
        .poll(async () => (await readableViewportIndexes(page)).length)
        .toBeGreaterThan(0);
      await expect
        .poll(async () =>
          (await readVirtPageEvents(page))
            .filter((event) => event.role === "live")
            .map((event) => event.limit),
        )
        .toContain(profile.pageSize);

      await scrollPastIndex(page, profile.pageSize);
      const firstPages = await readVirtPageEvents(page);
      expect(firstPages.some((event) => event.role === "away")).toBe(true);
      expect(firstPages.every((event) => event.limit === profile.pageSize)).toBe(true);
      await expectNoBoundary(page);

      const beforeResizePaging = (await readVirtPageEvents(page)).length;
      await page.setViewportSize(profile.resizedViewport);
      await scrollPastIndex(page, profile.pageSize * 2);
      const resizedPages = (await readVirtPageEvents(page)).slice(beforeResizePaging);
      expect(resizedPages.some((event) => event.role === "away")).toBe(true);
      expect(resizedPages.every((event) => event.limit === profile.pageSize)).toBe(true);
      await expectNoBoundary(page);
    } finally {
      await context.close();
    }
  });
}
