import type { BrowserContext, Locator, Page } from "@playwright/test";
import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import {
  teamHead,
  teamHeadSelect,
  teamMemberReadState,
  teamMemberReadStateSelect,
} from "@reintersect/database/turnState";
import { Array, Duration, Effect } from "effect";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import { type TestCircle, TestRuntime } from "$e2e/fixtures/db";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { isolatedTest } from "$e2e/fixtures/users";
import { createWorkspaceActors, type WorkspaceActors } from "$e2e/fixtures/workspaceActors";

export const SIDEBAR_ACTIVE_CIRCLES = 9;

const SEED_STEP = Duration.seconds(1);
const REVEAL_TIMEOUT_MS = 30_000;
const REVEAL_ATTEMPT_MS = 500;
const SURFACE_TIMEOUT_MS = 30_000;

interface FreshWorkspaceFixtures {
  freshActors: WorkspaceActors;
  freshAdminContext: BrowserContext;
  freshAdminPage: Page;
  freshUserContext: BrowserContext;
  freshUserPage: Page;
}

export const freshWorkspaceTest = isolatedTest.extend<FreshWorkspaceFixtures>({
  freshActors: async ({ playwright }, use, testInfo) => {
    const { actors, cleanup } = await createWorkspaceActors({
      apiRequest: playwright.request,
      workerIndex: testInfo.workerIndex,
    });
    await use(actors);
    await cleanup();
  },
  freshAdminContext: async ({ browser, freshActors }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: freshActors.adminStorageState,
    });
    await use(context);
    await context.close();
  },
  freshAdminPage: async ({ freshAdminContext }, use) => {
    const page = await freshAdminContext.newPage();
    await use(page);
    await settlePendingServerMutations(page);
    await page.close();
  },
  freshUserContext: async ({ browser, freshActors }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: freshActors.userStorageState,
    });
    await use(context);
    await context.close();
  },
  freshUserPage: async ({ freshUserContext }, use) => {
    const page = await freshUserContext.newPage();
    await use(page);
    await settlePendingServerMutations(page);
    await page.close();
  },
});

const seedOrdinal = (index: number) => String(index + 1).padStart(3, "0");

const seededAt = (startMs: number, index: number, count: number) =>
  new Date(startMs - (count - index) * Duration.toMillis(SEED_STEP));

interface SeedWorkspaceMembersOptions {
  organizationId: string;
  count: number;
  firstName: string;
}

export interface SeededWorkspaceMember {
  memberId: string;
  name: string;
  userId: string;
}

export const seedWorkspaceMembers = async ({
  organizationId,
  count,
  firstName,
}: SeedWorkspaceMembersOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const startMs = Date.now();
    const seeds = Array.makeBy(count, (index) => {
      const lastName = seedOrdinal(index);
      const email = `e2e-${firstName.toLowerCase()}-${lastName}-${shortId()}@reintersect.com`;

      return {
        createdAt: seededAt(startMs, index, count),
        email,
        firstName,
        lastName,
        memberId: createId(),
        name: `${firstName} ${lastName}`,
        userId: createId(),
      };
    });

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.user.createMany({
          data: Array.map(seeds, (seed) => ({
            id: seed.userId,
            email: seed.email,
            normalizedEmail: seed.email.toLowerCase(),
            emailVerified: true,
            firstName: seed.firstName,
            lastName: seed.lastName,
            name: seed.name,
            createdAt: seed.createdAt,
          })),
        });
        yield* db.member.createMany({
          data: Array.map(seeds, (seed) => ({
            id: seed.memberId,
            organizationId,
            userId: seed.userId,
            role: "member",
            createdAt: seed.createdAt,
          })),
        });
        yield* db.actor.createMany({
          data: Array.map(seeds, (seed) => ({
            id: seed.memberId,
            kind: "member" as const,
            memberId: seed.memberId,
            createdAt: seed.createdAt,
          })),
        });
      }),
    );

    const userIds = Array.map(seeds, ({ userId }) => userId);

    return {
      deleteMembers: () =>
        db.user.deleteMany({ where: { id: { in: userIds } } }).pipe(TestRuntime.runPromise),
      members: Array.map(
        seeds,
        ({ memberId, name, userId }): SeededWorkspaceMember => ({ memberId, name, userId }),
      ),
    };
  }).pipe(TestRuntime.runPromise);

interface SeedPeekCirclesOptions {
  organizationId: string;
  ownerMemberId: string;
  peekerMemberId: string;
  count: number;
  namePrefix: string;
}

export type SeededPeekCircle = Pick<TestCircle, "id" | "name" | "slug" | "url">;

export const seedPeekCircles = async ({
  organizationId,
  ownerMemberId,
  peekerMemberId,
  count,
  namePrefix,
}: SeedPeekCirclesOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const startMs = Date.now();
    const seeds = Array.makeBy(count, (index) => {
      const ordinal = seedOrdinal(index);
      const slug = `e2e-peek-${ordinal}-${shortId()}`;

      return {
        createdAt: seededAt(startMs, index, count),
        id: createId(),
        name: `${namePrefix} ${ordinal}`,
        slug,
      };
    });

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.team.createMany({
          data: Array.map(seeds, (seed) => ({
            id: seed.id,
            emoji: "🧭",
            kind: "chat" as const,
            name: seed.name,
            orgId: organizationId,
            slug: seed.slug,
            visibility: "public" as const,
            createdAt: seed.createdAt,
          })),
        });
        yield* db.teamHead.createMany({
          data: Array.map(seeds, ({ id, createdAt }) => ({ id, createdAt })),
        });
        yield* db.teamMember.createMany({
          data: Array.flatMap(seeds, (seed) => [
            {
              id: createId(),
              teamId: seed.id,
              memberId: ownerMemberId,
              role: "owner" as const,
              notificationMode: "relevant" as const,
            },
            {
              id: createId(),
              teamId: seed.id,
              memberId: peekerMemberId,
              role: "member" as const,
              notificationMode: "relevant" as const,
              joinedAt: null,
            },
          ]),
        });
      }),
    );

    const teamIds = Array.map(seeds, ({ id }) => id);

    return {
      circles: Array.map(
        seeds,
        ({ id, name, slug }): SeededPeekCircle => ({ id, name, slug, url: `/circles/${slug}` }),
      ),
      deleteCircles: () =>
        db.team.deleteMany({ where: { id: { in: teamIds } } }).pipe(TestRuntime.runPromise),
    };
  }).pipe(TestRuntime.runPromise);

interface CircleMembershipStateOptions {
  circle: Pick<TestCircle, "id">;
  memberId: string;
}

export const getCircleMembershipState = async ({
  circle,
  memberId,
}: CircleMembershipStateOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const membership = yield* db.teamMember.findUniqueOrThrow({
      where: { teamId_memberId: { teamId: circle.id, memberId } },
      select: {
        ...teamMemberReadStateSelect,
        joinedAt: true,
        pinPosition: true,
        team: { select: teamHeadSelect },
      },
    });
    const { chatReadEntryId } = teamMemberReadState(membership);

    return {
      chatCaughtUp:
        chatReadEntryId !== null &&
        chatReadEntryId === teamHead(membership.team).latestStreamEntryId,
      joined: membership.joinedAt !== null,
      pinned: membership.pinPosition !== null,
    };
  }).pipe(TestRuntime.runPromise);

interface PersonPinnedOptions {
  memberId: string;
  pinnedMemberId: string;
}

export const isPersonPinned = async ({ memberId, pinnedMemberId }: PersonPinnedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const count = yield* db.memberPersonPin.count({ where: { memberId, pinnedMemberId } });

    return count > 0;
  }).pipe(TestRuntime.runPromise);

interface RevealInMainContentOptions {
  page: Page;
  target: Locator;
}

export const revealInMainContent = async ({ page, target }: RevealInMainContentOptions) => {
  const main = page.locator("#main-content");

  await main.evaluate((element) => element.scrollTo({ top: 0 }));
  await expect(async () => {
    if ((await target.count()) === 0) {
      await main.evaluate((element) => element.scrollBy({ top: element.clientHeight / 2 }));
    }

    await expect(target).toHaveCount(1, { timeout: REVEAL_ATTEMPT_MS });
  }).toPass({ timeout: REVEAL_TIMEOUT_MS });

  return target;
};

export type PeopleSectionKey = "needsYou" | "recent" | "quiet" | "everyone";

export const peopleSearch = (page: Page) => page.getByTestId("peopleSearch");

export const openPeopleAll = async (page: Page) => {
  await page.goto("/people/all", { waitUntil: "load" });
  await expect(page).toHaveURL("/people/all");
  await expect(peopleSearch(page)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
  await waitForAppStartup(page);
};

export const peopleSection = (page: Page, section: PeopleSectionKey) =>
  page.getByTestId(`peopleSection-${section}`);

interface PersonRowOptions {
  page: Page;
  section: PeopleSectionKey;
  memberId: string;
}

export const personRow = ({ page, section, memberId }: PersonRowOptions) =>
  peopleSection(page, section).locator(`[data-person-row="${section}:${memberId}"]`);

export const sidebarPeople = (page: Page) => page.getByTestId("peopleSidebar");

export const sidebarPersonRows = (page: Page) =>
  sidebarPeople(page).locator('[data-sidebar-activity^="person:"]');

export const sidebarPinnedPerson = (page: Page, memberId: string) =>
  sidebarPeople(page).locator(`[data-pinned-person][data-sidebar-activity="person:${memberId}"]`);

export const pinnedMark = (scope: Locator) => scope.locator('[aria-label="Pinned"]');
