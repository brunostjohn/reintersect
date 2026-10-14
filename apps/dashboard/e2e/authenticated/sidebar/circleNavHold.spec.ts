import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { createCircle, isolatedTest, shortId, type TestCircle } from "$e2e/fixtures";
import { circleSubNav } from "$e2e/fixtures/circleChatViews";
import { circleChatShell, waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { sidebarCircleButton, sidebarCircleRow } from "$e2e/fixtures/circlesAll";

const SURFACE_TIMEOUT_MS = 30_000;

interface HoldCircles {
  first: TestCircle;
  second: TestCircle;
}

const test = isolatedTest.extend<{ holdCircles: HoldCircles }>({
  holdCircles: async ({ workspaceActors }, use) => {
    const options = {
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    };
    const [first, second] = await Promise.all([
      createCircle({ ...options, name: `Harbor ${shortId()}` }),
      createCircle({ ...options, name: `Orchard ${shortId()}` }),
    ]);
    await use({ first, second });
    await Promise.all([first.deleteCircle(), second.deleteCircle()]);
  },
});

const subNavToggle = (row: Locator) => row.getByTestId("circleSubNavToggle");

const expectSubNav = async (row: Locator, open: boolean) => {
  await expect(subNavToggle(row)).toHaveAttribute("aria-expanded", String(open));

  if (open) await expect(circleSubNav(row)).toBeVisible();
};

const toggleSubNav = async (row: Locator, open: boolean) => {
  await sidebarCircleButton(row).hover();
  await subNavToggle(row).click();
  await expectSubNav(row, open);
};

interface VisitCircleOptions {
  page: Page;
  circle: TestCircle;
}

const visitCircle = async ({ page, circle }: VisitCircleOptions) => {
  await sidebarCircleButton(sidebarCircleRow(page, circle.id)).click();
  await expect(page).toHaveURL(circle.url);
  await expect(circleChatShell(page, "chat")).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
};

const goHome = async (page: Page) => {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL("/");
};

test.describe("Circle views in the sidebar", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("the circle you're in opens its views and leaving it closes them", async ({
    adminHomePage: page,
    holdCircles: { first, second },
  }) => {
    const firstRow = sidebarCircleRow(page, first.id);
    const secondRow = sidebarCircleRow(page, second.id);

    await expect(sidebarCircleButton(firstRow)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(sidebarCircleButton(secondRow)).toBeVisible();
    await expectSubNav(firstRow, false);
    await expectSubNav(secondRow, false);

    await visitCircle({ page, circle: first });
    await expectSubNav(firstRow, true);
    await expectSubNav(secondRow, false);

    await visitCircle({ page, circle: second });
    await expectSubNav(secondRow, true);
    await expectSubNav(firstRow, false);

    await goHome(page);
    await expectSubNav(secondRow, false);
    await expectSubNav(firstRow, false);
  });

  test("the chevron holds another circle open until you visit it and leave", async ({
    adminHomePage: page,
    holdCircles: { first, second },
  }) => {
    const firstRow = sidebarCircleRow(page, first.id);
    const secondRow = sidebarCircleRow(page, second.id);

    await visitCircle({ page, circle: second });
    await expectSubNav(secondRow, true);

    await toggleSubNav(firstRow, true);
    await expectSubNav(secondRow, true);

    await goHome(page);
    await expectSubNav(secondRow, false);
    await expectSubNav(firstRow, true);

    await visitCircle({ page, circle: first });
    await expectSubNav(firstRow, true);

    await goHome(page);
    await expectSubNav(firstRow, false);
  });

  test("a held circle doesn't survive a reload", async ({
    adminHomePage: page,
    holdCircles: { first },
  }) => {
    const firstRow = sidebarCircleRow(page, first.id);

    await expect(sidebarCircleButton(firstRow)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await toggleSubNav(firstRow, true);

    await page.reload({ waitUntil: "load" });
    await waitForAppStartup(page);

    await expect(sidebarCircleButton(firstRow)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expectSubNav(firstRow, false);
  });

  test("collapsing the circle you're in keeps it shut until you leave", async ({
    adminHomePage: page,
    holdCircles: { first, second },
  }) => {
    const firstRow = sidebarCircleRow(page, first.id);

    await visitCircle({ page, circle: first });
    await expectSubNav(firstRow, true);

    await toggleSubNav(firstRow, false);
    await expect(page).toHaveURL(first.url);

    await visitCircle({ page, circle: second });
    await expectSubNav(firstRow, false);

    await visitCircle({ page, circle: first });
    await expectSubNav(firstRow, true);
  });
});
