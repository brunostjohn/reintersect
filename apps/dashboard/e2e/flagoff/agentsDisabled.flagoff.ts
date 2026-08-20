import { expect, type Page } from "@playwright/test";
import { seededTest as test } from "$e2e/fixtures";

interface StatusFlashWindow {
  __statusFlashes: string[];
}

const recordStatusFlashes = (page: Page) =>
  page.addInitScript(() => {
    const flashes: string[] = [];
    Object.assign(window, { __statusFlashes: flashes });
    const record = (node: Node) => {
      if (!(node instanceof HTMLElement)) return;
      const status = node.matches('[role="status"]') ? node : node.querySelector('[role="status"]');
      const text = status?.textContent?.trim();
      if (text) flashes.push(text);
    };
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of Array.from(mutation.addedNodes)) record(node);
      }
    }).observe(document, { childList: true, subtree: true });
  });

const statusFlashes = (page: Page) =>
  page.evaluate(() => (window as unknown as StatusFlashWindow).__statusFlashes);

const openRecordedPage = async (page: Page, path: string) => {
  await recordStatusFlashes(page);
  await page.goto(path, { waitUntil: "load" });
};

test.describe("agents feature disabled", () => {
  test("the home shell renders without the agents sidebar group", async ({ adminPage }) => {
    await expect(adminPage.getByTestId("circlesSidebar")).toBeVisible();
    await expect(adminPage.getByTestId("agentsSidebar")).toHaveCount(0);
  });

  test("/agents announces the redirect and returns home", async ({ adminContext }) => {
    const page = await adminContext.newPage();

    await openRecordedPage(page, "/agents");
    await page.waitForURL("/");

    expect(await statusFlashes(page)).toContainEqual(expect.stringContaining("Returning home"));
  });

  test("/settings/agents announces the redirect and returns to settings", async ({
    adminContext,
  }) => {
    const page = await adminContext.newPage();

    await openRecordedPage(page, "/settings/agents");
    await page.waitForURL("/settings");

    expect(await statusFlashes(page)).toContainEqual(
      expect.stringContaining("Returning to settings"),
    );
  });

  test("the settings nav omits the agents entry", async ({ adminPage }) => {
    await adminPage.goto("/settings", { waitUntil: "load" });

    await expect(adminPage.getByRole("link", { name: "Preferences" })).toBeVisible();
    await expect(adminPage.locator('a[href="/settings/agents"]')).toHaveCount(0);
  });

  test("preferences omits the assistant terminology row", async ({ adminPage }) => {
    await adminPage.goto("/settings/preferences", { waitUntil: "load" });

    await expect(adminPage.getByRole("heading", { name: "Preferences" })).toBeVisible();
    await expect(adminPage.getByText("Assistant terminology")).toHaveCount(0);
  });
});
