import type { Locator, Page } from "@playwright/test";
import type { WorkspaceActors } from "$e2e/fixtures/workspaceActors";
import { expect } from "@playwright/test";
import { CIRCLE_PIN_LIMIT } from "@reintersect/zero/mutations";
import { Array, Duration } from "effect";
import {
  awaitServerMutations,
  createCircle,
  shortId,
  type TestCircle,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { pinCircles, setCircleMembership } from "$e2e/fixtures/circleMembershipSeed";
import { circleChatShell, waitForAppStartup } from "$e2e/fixtures/circleSurface";
import {
  circlesAllRow,
  sidebarAllCirclesRow,
  sidebarCircleButton,
  sidebarCircleRow,
  sidebarCircles,
  sidebarPinnedCircleRows,
  sidebarUnpinnedCircleRows,
} from "$e2e/fixtures/circlesAll";
import {
  freshWorkspaceTest,
  getCircleMembershipState,
  pinnedMark,
  SIDEBAR_ACTIVE_CIRCLES,
} from "$e2e/fixtures/peopleAll";

const SURFACE_TIMEOUT_MS = 30_000;
const VISIT_STEP = Duration.hours(1);
const HIDDEN_NEWS = "New activity in circles not shown here";

interface ScaleCirclesOptions {
  actors: WorkspaceActors;
  count: number;
}

const createScaleCircles = ({ actors, count }: ScaleCirclesOptions) =>
  Promise.all(
    Array.makeBy(count, (index) =>
      createCircle({
        members: [{ memberId: actors.user.memberId }],
        name: `Scale ${index + 1} ${shortId()}`,
        organizationId: actors.workspace.id,
        ownerMemberId: actors.admin.memberId,
      }),
    ),
  );

const test = freshWorkspaceTest.extend<{
  scaleCircles: (count: number) => Promise<ReadonlyArray<TestCircle>>;
}>({
  scaleCircles: async ({ freshActors }, use) => {
    const created: TestCircle[] = [];

    await use(async (count) => {
      const circles = await createScaleCircles({ actors: freshActors, count });
      created.push(...circles);

      return circles;
    });
    await Promise.all(Array.map(created, (circle) => circle.deleteCircle()));
  },
});

const openSidebarHome = async (page: Page) => {
  await page.goto("/", { waitUntil: "load" });
  await waitForCircleSidebar(page);
  await waitForAppStartup(page);
};

const firstSidebarCircle = (page: Page) =>
  sidebarCircles(page).locator('[data-sidebar-activity^="circle:"]').first();

interface OpenRowMenuOptions {
  page: Page;
  row: Locator;
  circle: TestCircle;
}

const openRowMenu = async ({ page, row, circle }: OpenRowMenuOptions) => {
  const menu = page.getByRole("menu");

  await expect(async () => {
    await sidebarCircleButton(row).hover();
    await row.getByRole("button", { name: `${circle.name} options`, exact: true }).click();
    await expect(menu).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });

  return menu;
};

interface ChooseFromRowMenuOptions extends OpenRowMenuOptions {
  item: string;
}

const chooseFromRowMenu = async ({ item, ...options }: ChooseFromRowMenuOptions) => {
  const menu = await openRowMenu(options);

  await menu.getByRole("menuitem", { name: item }).click();
  await expect(options.page.getByRole("menu")).toHaveCount(0);
};

test.describe("Circles at scale in the sidebar", () => {
  test("Active keeps nine circles, See more opens the rest and marks their news", async ({
    freshActors,
    freshAdminPage: page,
    scaleCircles,
  }) => {
    const circles = await scaleCircles(SIDEBAR_ACTIVE_CIRCLES + 1);
    const nowMs = Date.now();

    await Promise.all(
      Array.map(circles, (circle, index) =>
        setCircleMembership({
          circle,
          memberId: freshActors.admin.memberId,
          lastVisitedAt: new Date(nowMs - (index + 1) * Duration.toMillis(VISIT_STEP)),
        }),
      ),
    );

    const shown = circles.slice(0, SIDEBAR_ACTIVE_CIRCLES);
    const hidden = circles[SIDEBAR_ACTIVE_CIRCLES];

    if (hidden === undefined) throw new Error("Expected a circle past the Active cap");

    await Promise.all(
      Array.map(shown, (circle, index) =>
        createChatMessages({
          circle,
          messages: [
            {
              authorMemberId: freshActors.user.memberId,
              text: `Recent activity ${shortId()}`,
              sentAt: new Date(nowMs - (index + 1) * Duration.toMillis(VISIT_STEP)),
            },
          ],
        }),
      ),
    );

    const [read] = await createChatMessages({
      circle: hidden,
      messages: [
        {
          authorMemberId: freshActors.user.memberId,
          text: `Morning ${shortId()}`,
          sentAt: new Date(nowMs - (circles.length + 1) * Duration.toMillis(VISIT_STEP)),
        },
        {
          authorMemberId: freshActors.user.memberId,
          text: `Agenda is up ${shortId()}`,
          sentAt: new Date(nowMs - circles.length * Duration.toMillis(VISIT_STEP)),
        },
      ],
    });

    if (read === undefined) throw new Error("Expected the seeded chat messages");

    await setCircleMembership({
      circle: hidden,
      memberId: freshActors.admin.memberId,
      chatReadEntryId: read.entryId,
    });

    await openSidebarHome(page);

    await expect(sidebarUnpinnedCircleRows(page)).toHaveCount(SIDEBAR_ACTIVE_CIRCLES, {
      timeout: SURFACE_TIMEOUT_MS,
    });
    for (const circle of shown) {
      await expect(sidebarCircleButton(sidebarCircleRow(page, circle.id))).toBeVisible();
    }
    await expect(sidebarCircleRow(page, hidden.id)).toHaveCount(0);

    const seeMore = sidebarAllCirclesRow(page);
    await expect(seeMore).toHaveAttribute("href", "/circles/all");
    await expect(seeMore).toContainText(HIDDEN_NEWS);

    await seeMore.click();
    await expect(page).toHaveURL("/circles/all");

    const hiddenRow = circlesAllRow({ page, circleSlug: hidden.slug, section: "active" });
    await expect(hiddenRow).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(hiddenRow).toContainText("New activity");

    await hiddenRow.getByRole("link").click();
    await expect(page).toHaveURL(hidden.url);
    await expect(circleChatShell(page, "chat")).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(sidebarCircleButton(sidebarCircleRow(page, hidden.id))).toBeVisible();
  });

  test("a circle pinned from its menu leads the sidebar until it's unpinned", async ({
    freshActors,
    freshAdminPage: page,
    scaleCircles,
  }) => {
    const [, circle] = await scaleCircles(2);

    if (circle === undefined) throw new Error("Expected two seeded circles");

    const membership = { circle, memberId: freshActors.admin.memberId };
    const row = sidebarCircleRow(page, circle.id);

    await openSidebarHome(page);
    await expect(sidebarCircleButton(row)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(sidebarPinnedCircleRows(page)).toHaveCount(0);

    await chooseFromRowMenu({ page, row, circle, item: "Pin to sidebar" });

    await expect(sidebarPinnedCircleRows(page)).toHaveCount(1);
    await expect(firstSidebarCircle(page)).toHaveAttribute(
      "data-sidebar-activity",
      `circle:${circle.id}`,
    );
    await expect(pinnedMark(row)).toBeVisible();

    await awaitServerMutations(page);
    await expect.poll(() => getCircleMembershipState(membership)).toMatchObject({ pinned: true });

    await chooseFromRowMenu({ page, row, circle, item: "Unpin from sidebar" });

    await expect(sidebarPinnedCircleRows(page)).toHaveCount(0);
    await expect(pinnedMark(row)).toHaveCount(0);

    await awaitServerMutations(page);
    await expect.poll(() => getCircleMembershipState(membership)).toMatchObject({ pinned: false });
  });

  test("with every pin taken, Pin to sidebar waits for a free slot", async ({
    freshActors,
    freshAdminPage: page,
    scaleCircles,
  }) => {
    const circles = await scaleCircles(CIRCLE_PIN_LIMIT + 1);
    const pinned = circles.slice(0, CIRCLE_PIN_LIMIT);
    const spare = circles[CIRCLE_PIN_LIMIT];

    if (spare === undefined) throw new Error("Expected a circle past the pin limit");

    await pinCircles({ circles: pinned, memberId: freshActors.admin.memberId });

    await openSidebarHome(page);
    await expect(sidebarPinnedCircleRows(page)).toHaveCount(CIRCLE_PIN_LIMIT, {
      timeout: SURFACE_TIMEOUT_MS,
    });

    const row = sidebarCircleRow(page, spare.id);
    await expect(sidebarCircleButton(row)).toBeVisible();

    const menu = await openRowMenu({ page, row, circle: spare });
    const pin = menu.getByRole("menuitem", { name: /^Pin to sidebar/ });
    await expect(pin).toBeDisabled();
    await expect(pin).toContainText("Unpin one to pin another");
  });
});
