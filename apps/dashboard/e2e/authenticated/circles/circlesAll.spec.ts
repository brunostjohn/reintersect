import type { Page } from "@playwright/test";
import type { WorkspaceActors } from "$e2e/fixtures/workspaceActors";
import { expect } from "@playwright/test";
import { CIRCLES_DISCOVER_PAGE_SIZE } from "@reintersect/zero";
import { Array, Duration } from "effect";
import { awaitServerMutations, createCircle, shortId, type TestCircle } from "$e2e/fixtures";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { setCircleMembership } from "$e2e/fixtures/circleMembershipSeed";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import {
  circlesAllRow,
  circlesBulkBar,
  circlesSearch,
  circlesSection,
  circlesSelectToggle,
} from "$e2e/fixtures/circlesAll";
import {
  freshWorkspaceTest,
  getCircleMembershipState,
  revealInMainContent,
  type SeededPeekCircle,
  seedPeekCircles,
} from "$e2e/fixtures/peopleAll";

const SURFACE_TIMEOUT_MS = 30_000;
const QUIET_AGE = Duration.days(40);

type CircleRole = "member" | "peeker";

interface MakeCircleOptions {
  name: string;
  role?: CircleRole;
}

interface CreateCircleAsOptions {
  actors: WorkspaceActors;
  name: string;
  role: CircleRole;
}

const createCircleAs = async ({ actors, name, role }: CreateCircleAsOptions) => {
  if (role === "member") {
    return createCircle({
      members: [{ memberId: actors.user.memberId }],
      name,
      organizationId: actors.workspace.id,
      ownerMemberId: actors.admin.memberId,
    });
  }

  const circle = await createCircle({
    members: [{ memberId: actors.admin.memberId }],
    name,
    organizationId: actors.workspace.id,
    ownerMemberId: actors.user.memberId,
    visibility: "public",
  });

  await setCircleMembership({ circle, memberId: actors.admin.memberId, joinedAt: null });

  return circle;
};

interface CirclesAllFixtures {
  makeCircle: (options: MakeCircleOptions) => Promise<TestCircle>;
  beaconCircles: SeededBeacons;
}

interface SeededBeacons {
  circles: ReadonlyArray<SeededPeekCircle>;
  search: string;
}

const test = freshWorkspaceTest.extend<CirclesAllFixtures>({
  makeCircle: async ({ freshActors }, use) => {
    const created: TestCircle[] = [];

    await use(async ({ name, role = "member" }) => {
      const circle = await createCircleAs({ actors: freshActors, name, role });
      created.push(circle);

      return circle;
    });
    await Promise.all(Array.map(created, (circle) => circle.deleteCircle()));
  },
  beaconCircles: async ({ freshActors }, use) => {
    const search = `Beacon ${shortId()}`;
    const { circles, deleteCircles } = await seedPeekCircles({
      count: CIRCLES_DISCOVER_PAGE_SIZE + 1,
      namePrefix: search,
      organizationId: freshActors.workspace.id,
      ownerMemberId: freshActors.user.memberId,
      peekerMemberId: freshActors.admin.memberId,
    });
    await use({ circles, search });
    await deleteCircles();
  },
});

const openCirclesAll = async (page: Page) => {
  await page.goto("/circles/all", { waitUntil: "load" });
  await expect(circlesSearch(page)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
  await waitForAppStartup(page);
};

interface SeedUnreadChatOptions {
  actors: WorkspaceActors;
  circle: TestCircle;
}

const seedUnreadChat = async ({ actors, circle }: SeedUnreadChatOptions) => {
  const [read] = await createChatMessages({
    circle,
    messages: [
      { authorMemberId: actors.user.memberId, text: `Morning ${shortId()}` },
      { authorMemberId: actors.user.memberId, text: `Notes from the sync ${shortId()}` },
    ],
  });

  if (read === undefined) throw new Error("Expected the seeded chat messages");

  await setCircleMembership({
    circle,
    memberId: actors.admin.memberId,
    chatReadEntryId: read.entryId,
  });
};

test.describe("All circles", () => {
  test("the old Circles link lands here and each circle sits in its section", async ({
    freshActors,
    freshAdminPage: page,
    makeCircle,
  }) => {
    const waiting = await makeCircle({ name: `Offsite ${shortId()}` });
    const active = await makeCircle({ name: `Design crit ${shortId()}` });
    const quiet = await makeCircle({ name: `Book club ${shortId()}` });
    const discover = await makeCircle({ name: `Podcast ${shortId()}`, role: "peeker" });
    const conversation = await createChatConversation({
      authorMemberId: freshActors.user.memberId,
      circle: waiting,
      title: `Venue shortlist ${shortId()}`,
      card: { phase: "waiting", waitingOnMemberIds: [freshActors.admin.memberId] },
    });

    await setCircleMembership({
      circle: quiet,
      memberId: freshActors.admin.memberId,
      joinedAt: new Date(Date.now() - Duration.toMillis(QUIET_AGE)),
    });

    await page.goto("/circles", { waitUntil: "load" });
    await expect(page).toHaveURL("/circles/all");
    await expect(circlesSearch(page)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });

    const waitingRow = circlesAllRow({ page, circleSlug: waiting.slug, section: "needsYou" });
    await expect(waitingRow).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(waitingRow).toContainText(`Waiting on you · ${conversation.title}`);

    await expect(circlesAllRow({ page, circleSlug: active.slug, section: "active" })).toBeVisible();

    const discoverRow = circlesAllRow({ page, circleSlug: discover.slug, section: "discover" });
    await expect(discoverRow).toBeVisible();
    await expect(discoverRow).toContainText("Not joined");

    const quietSection = circlesSection(page, "quiet");
    const quietRow = circlesAllRow({ page, circleSlug: quiet.slug, section: "quiet" });
    await expect(quietRow).toHaveCount(0);
    await quietSection.getByRole("button", { name: "Show 1 quiet circle", exact: true }).click();
    await expect(quietRow).toBeVisible();
  });

  test("search narrows every section and / jumps to it", async ({
    freshAdminPage: page,
    makeCircle,
  }) => {
    const match = await makeCircle({ name: `Lighthouse ${shortId()}` });
    const other = await makeCircle({ name: `Marmalade ${shortId()}` });
    const discover = await makeCircle({ name: `Lighthouse keepers ${shortId()}`, role: "peeker" });
    const search = circlesSearch(page);
    const otherRow = circlesAllRow({ page, circleSlug: other.slug });

    await openCirclesAll(page);
    await expect(otherRow).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });

    await page.keyboard.press("/");
    await expect(search).toBeFocused();
    await page.keyboard.type("Lighthouse");

    await expect(page).toHaveURL((url) => url.searchParams.get("q") === "Lighthouse");
    await expect(circlesAllRow({ page, circleSlug: match.slug, section: "active" })).toBeVisible();
    await expect(
      circlesAllRow({ page, circleSlug: discover.slug, section: "discover" }),
    ).toBeVisible();
    await expect(otherRow).toHaveCount(0);

    await search.fill("");
    await expect(page).toHaveURL("/circles/all");
    await expect(otherRow).toBeVisible();
  });

  test("Select marks several circles read at once", async ({
    freshActors,
    freshAdminPage: page,
    makeCircle,
  }) => {
    const circles = [
      await makeCircle({ name: `Standup ${shortId()}` }),
      await makeCircle({ name: `Launch room ${shortId()}` }),
    ];

    await Promise.all(
      Array.map(circles, (circle) => seedUnreadChat({ actors: freshActors, circle })),
    );
    await openCirclesAll(page);

    for (const circle of circles) {
      await expect(
        circlesAllRow({ page, circleSlug: circle.slug, section: "active" }),
      ).toContainText("New activity", { timeout: SURFACE_TIMEOUT_MS });
    }

    await circlesSelectToggle(page).click();
    for (const circle of circles) {
      await page.getByRole("checkbox", { name: `Select ${circle.name}`, exact: true }).click();
    }

    const bulkBar = circlesBulkBar(page);
    await expect(bulkBar).toContainText("2 selected");
    await bulkBar.getByRole("button", { name: "Mark read", exact: true }).click();
    await expect(bulkBar).toHaveCount(0);

    for (const circle of circles) {
      await expect(
        circlesAllRow({ page, circleSlug: circle.slug, section: "active" }),
      ).not.toContainText("New activity");
    }

    await awaitServerMutations(page);
    for (const circle of circles) {
      await expect
        .poll(() => getCircleMembershipState({ circle, memberId: freshActors.admin.memberId }))
        .toMatchObject({ chatCaughtUp: true });
    }
  });

  test("Discover offers a public circle you haven't joined and Join circle adds you", async ({
    freshActors,
    freshAdminPage: page,
    makeCircle,
  }) => {
    const circle = await makeCircle({ name: `Running club ${shortId()}`, role: "peeker" });
    const discoverRow = circlesAllRow({ page, circleSlug: circle.slug, section: "discover" });
    const menu = page.getByRole("menu");

    await openCirclesAll(page);
    await expect(discoverRow).toContainText("Not joined", { timeout: SURFACE_TIMEOUT_MS });

    await expect(async () => {
      await discoverRow
        .getByRole("button", { name: `${circle.name} options`, exact: true })
        .click();
      await expect(menu).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await menu.getByRole("menuitem", { name: "Join circle", exact: true }).click();
    await expect(menu).toHaveCount(0);

    await expect(discoverRow).toHaveCount(0);
    await expect(circlesAllRow({ page, circleSlug: circle.slug, section: "active" })).toBeVisible();

    await awaitServerMutations(page);
    await expect
      .poll(() => getCircleMembershipState({ circle, memberId: freshActors.admin.memberId }))
      .toMatchObject({ joined: true });
  });

  test("Discover pages past its first page once you show more", async ({
    beaconCircles: { circles, search },
    freshAdminPage: page,
  }) => {
    const [oldest] = circles;
    const newest = circles.at(-1);

    if (oldest === undefined || newest === undefined) {
      throw new Error("Expected the seeded discover circles");
    }

    const discoverSection = circlesSection(page, "discover");
    const rowOf = (circle: SeededPeekCircle) =>
      discoverSection.locator(`[data-circle-row="${circle.id}"]`);

    await openCirclesAll(page);
    await circlesSearch(page).fill(search);

    await expect(rowOf(newest)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(
      discoverSection.getByText(`${CIRCLES_DISCOVER_PAGE_SIZE - 1}+`, { exact: true }),
    ).toBeVisible();
    await expect(rowOf(oldest)).toHaveCount(0);

    await discoverSection.getByRole("button", { name: "Show more", exact: true }).click();
    await revealInMainContent({ page, target: rowOf(oldest) });
    await expect(rowOf(oldest)).toContainText(oldest.name);
  });
});
