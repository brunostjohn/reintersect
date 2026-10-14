import type { Browser, Page } from "@playwright/test";
import { markContextOff } from "$e2e/fixtures/circleChatSwitch";
import {
  expect,
  expectNoBoundary,
  FRENS_FEED_URL,
  interceptPicsum,
  test,
  waitForRealRows,
} from "$e2e/fixtures/virtualLists";

const withMobilePage = async (browser: Browser, run: (page: Page) => Promise<void>) => {
  const context = await browser.newContext({
    baseURL: process.env.DASHBOARD_URL ?? "http://localhost:5177",
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block",
    storageState: "e2e/.auth/admin.json",
    viewport: { width: 390, height: 844 },
  });
  await interceptPicsum(context);
  await markContextOff(context);
  const page = await context.newPage();

  try {
    await run(page);
  } finally {
    await context.close();
  }
};

test.describe("mobile viewport", () => {
  test("feed scrolls with tiles and no horizontal overflow", async ({ browser }) => {
    test.setTimeout(120_000);
    await withMobilePage(browser, async (page) => {
      await page.goto(FRENS_FEED_URL, { waitUntil: "load" });
      await waitForRealRows(page);

      await page.evaluate(() => {
        const main = document.getElementById("main-content");
        if (main) main.scrollTop = main.scrollHeight * 0.4;
      });
      await waitForRealRows(page);

      const overflow = await page.evaluate(() => {
        const main = document.getElementById("main-content");
        if (!main) return 0;
        return main.scrollWidth - main.clientWidth;
      });
      expect(overflow).toBeLessThanOrEqual(1);

      await expectNoBoundary(page);
    });
  });
});
