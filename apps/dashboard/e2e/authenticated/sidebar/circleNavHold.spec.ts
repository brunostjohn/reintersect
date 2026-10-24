import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { createCircle, isolatedTest, shortId, type TestCircle } from "$e2e/fixtures";
import { circleChatViewUrl } from "$e2e/fixtures/circleChat";
import { circleSubNav, circleSubNavLink } from "$e2e/fixtures/circleChatViews";
import { circleChatShell, waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { sidebarCircleButton, sidebarCircleRow } from "$e2e/fixtures/circlesAll";

const SURFACE_TIMEOUT_MS = 30_000;

interface RouteCircles {
  first: TestCircle;
  second: TestCircle;
}

const test = isolatedTest.extend<{ routeCircles: RouteCircles }>({
  routeCircles: async ({ workspaceActors }, use) => {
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

const expectSubNav = async (row: Locator, open: boolean) => {
  await expect(sidebarCircleButton(row)).toHaveAttribute("aria-expanded", String(open));

  if (open) await expect(circleSubNav(row)).toBeVisible();
  else await expect(circleSubNav(row)).toBeHidden();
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
  test.beforeEach(async ({ adminHomePage: page, routeCircles: { first, second } }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(sidebarCircleButton(sidebarCircleRow(page, first.id))).toBeVisible({
      timeout: SURFACE_TIMEOUT_MS,
    });
    await expect(sidebarCircleButton(sidebarCircleRow(page, second.id))).toBeVisible({
      timeout: SURFACE_TIMEOUT_MS,
    });
  });

  test("the circle you're in opens its views and leaving it closes them", async ({
    adminHomePage: page,
    routeCircles: { first, second },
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

  test("clicking the current circle keeps its views expanded", async ({
    adminHomePage: page,
    routeCircles: { first, second },
  }) => {
    const firstRow = sidebarCircleRow(page, first.id);
    const secondRow = sidebarCircleRow(page, second.id);

    await visitCircle({ page, circle: first });
    await expectSubNav(firstRow, true);

    await sidebarCircleButton(firstRow).click();
    await expect(page).toHaveURL(first.url);
    await expectSubNav(firstRow, true);
    await expectSubNav(secondRow, false);
  });

  test("reloading preserves only the current circle's expanded views", async ({
    adminHomePage: page,
    routeCircles: { first, second },
  }) => {
    const firstRow = sidebarCircleRow(page, first.id);
    const secondRow = sidebarCircleRow(page, second.id);

    await visitCircle({ page, circle: first });
    await visitCircle({ page, circle: second });
    await page.reload({ waitUntil: "load" });
    await waitForAppStartup(page);

    await expect(page).toHaveURL(second.url);
    await expect(sidebarCircleButton(firstRow)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expectSubNav(firstRow, false);
    await expectSubNav(secondRow, true);
  });

  test("switching circle views keeps the current circle expanded until leaving", async ({
    adminHomePage: page,
    routeCircles: { first, second },
  }) => {
    const firstRow = sidebarCircleRow(page, first.id);

    await visitCircle({ page, circle: first });
    await circleSubNavLink(firstRow, "conversations").click();
    await expect(page).toHaveURL(circleChatViewUrl(first, "conversations"));
    await expect(circleChatShell(page, "conversations")).toBeVisible();
    await expectSubNav(firstRow, true);

    await circleSubNavLink(firstRow, "chat").click();
    await expect(page).toHaveURL(first.url);
    await expectSubNav(firstRow, true);

    await visitCircle({ page, circle: second });
    await expectSubNav(firstRow, false);
    await expectSubNav(sidebarCircleRow(page, second.id), true);
  });
});
