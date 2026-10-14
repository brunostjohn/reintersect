import { expect, type Locator, type Page } from "@playwright/test";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";

export type CirclesSection = "needsYou" | "active" | "quiet" | "external" | "discover";

export const circlesSearch = (page: Page) => page.getByTestId("circlesSearch");

interface OpenAllCirclesOptions {
  page: Page;
  external?: boolean;
}

export const openAllCircles = async ({ page, external = false }: OpenAllCirclesOptions) => {
  const url = external ? "/circles/all?external=true" : "/circles/all";

  await page.goto(url, { waitUntil: "load" });
  await expect(page).toHaveURL(url);
  await expect(circlesSearch(page)).toBeVisible({ timeout: 30_000 });
  await waitForAppStartup(page);
};

export const circlesSelectToggle = (page: Page) => page.getByTestId("circlesSelectToggle");

export const circlesSection = (page: Page, section: CirclesSection) =>
  page.getByTestId(`circlesSection-${section}`);

interface CirclesAllRowOptions {
  page: Page;
  circleSlug: string;
  section?: CirclesSection;
}

export const circlesAllRow = ({ page, circleSlug, section }: CirclesAllRowOptions) =>
  (section === undefined ? page : circlesSection(page, section))
    .getByTestId("circlesAllRow")
    .filter({ has: page.locator(`a[href="/circles/${circleSlug}"]`) });

export const revealCirclesAllRow = async (options: CirclesAllRowOptions) => {
  const row = circlesAllRow(options);
  const main = options.page.locator("#main-content");

  await main.evaluate((element) => element.scrollTo({ top: 0 }));
  await expect(async () => {
    if ((await row.count()) === 0) {
      await main.evaluate((element) => element.scrollBy({ top: element.clientHeight / 2 }));
    }

    await expect(row).toHaveCount(1, { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await row.scrollIntoViewIfNeeded();

  return row;
};

export const circlesAllRowLink = (row: Locator) => row.getByRole("link");

export const circlesAllRowCheckbox = (row: Locator) => row.getByRole("checkbox");

export const circlesBulkBar = (page: Page) => page.getByTestId("circlesBulkBar");

export const sidebarCircles = (page: Page) => page.getByTestId("circlesSidebar");

export const sidebarCircleRow = (page: Page, circleId: string) =>
  sidebarCircles(page).locator(`[data-sidebar-activity="circle:${circleId}"]`);

export const sidebarCircleButton = (row: Locator) => row.getByTestId("circleButton");

export const sidebarPinnedCircleRows = (page: Page) =>
  sidebarCircles(page).locator("[data-pinned-circle]");

export const sidebarUnpinnedCircleRows = (page: Page) =>
  sidebarCircles(page).locator('[data-sidebar-activity^="circle:"]:not([data-pinned-circle])');

export const sidebarCircleJoinButton = (row: Locator) => row.getByTestId("circleJoinButton");

export const sidebarAllCirclesRow = (page: Page) =>
  sidebarCircles(page).getByTestId("allCirclesRow");

export const circlePeekHint = (page: Page) => page.getByTestId("circlePeekHint");

export const expectSidebarCircleUnread = async (row: Locator, unread: boolean) => {
  await expect(row).toHaveAttribute("data-sidebar-unread", String(unread));
};
