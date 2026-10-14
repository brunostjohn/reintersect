import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { PEOPLE_EVERYONE_PAGE_SIZE } from "@reintersect/zero";
import { Array, Duration } from "effect";
import { awaitServerMutations, createTestUser, shortId } from "$e2e/fixtures";
import { createDmThread } from "$e2e/fixtures/dmSeed";
import {
  freshWorkspaceTest,
  isPersonPinned,
  openPeopleAll,
  peopleSearch,
  peopleSection,
  personRow,
  pinnedMark,
  revealInMainContent,
  type SeededWorkspaceMember,
  seedWorkspaceMembers,
  sidebarPersonRows,
  sidebarPinnedPerson,
} from "$e2e/fixtures/peopleAll";

const SURFACE_TIMEOUT_MS = 30_000;
const RECENT_AGE = Duration.days(2);
const QUIET_AGE = Duration.days(40);

type TestPerson = Awaited<ReturnType<typeof createTestUser>>;

interface PeopleAllFixtures {
  addPerson: (firstName: string) => Promise<TestPerson>;
  everyoneMembers: ReadonlyArray<SeededWorkspaceMember>;
}

const test = freshWorkspaceTest.extend<PeopleAllFixtures>({
  addPerson: async ({ freshActors }, use) => {
    const added: TestPerson[] = [];

    await use(async (firstName) => {
      const person = await createTestUser({
        firstName,
        lastName: shortId(),
        organizationId: freshActors.workspace.id,
      });
      added.push(person);

      return person;
    });
    await Promise.all(Array.map(added, (person) => person.deleteUser()));
  },
  everyoneMembers: async ({ freshActors }, use) => {
    const { members, deleteMembers } = await seedWorkspaceMembers({
      count: PEOPLE_EVERYONE_PAGE_SIZE + 1,
      firstName: "Pagefold",
      organizationId: freshActors.workspace.id,
    });
    await use(members);
    await deleteMembers();
  },
});

const daysAgo = (age: Duration.Duration) => new Date(Date.now() - Duration.toMillis(age));

interface OpenPersonMenuOptions {
  page: Page;
  memberId: string;
  name: string;
}

const openPersonMenu = async ({ page, memberId, name }: OpenPersonMenuOptions) => {
  const menu = page.getByRole("menu");
  const row = personRow({ page, section: "everyone", memberId });

  await expect(async () => {
    await row.getByRole("button", { name: `Actions for ${name}`, exact: true }).click();
    await expect(menu).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });

  return menu;
};

interface ChoosePersonMenuItemOptions extends OpenPersonMenuOptions {
  item: string;
}

const choosePersonMenuItem = async ({ item, ...options }: ChoosePersonMenuItemOptions) => {
  const menu = await openPersonMenu(options);

  await menu.getByRole("menuitem", { name: item, exact: true }).click();
  await expect(options.page.getByRole("menu")).toHaveCount(0);
};

test.describe("All people", () => {
  test("the old People link lands here and search finds people by name", async ({
    freshActors,
    freshAdminPage: page,
  }) => {
    const { user } = freshActors;
    const userRow = personRow({ page, section: "everyone", memberId: user.memberId });
    const nobody = `Nobody ${shortId()}`;

    await page.goto("/people", { waitUntil: "load" });
    await expect(page).toHaveURL("/people/all");
    await expect(peopleSearch(page)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
    await expect(userRow).toContainText(user.name, { timeout: SURFACE_TIMEOUT_MS });

    await peopleSearch(page).fill(user.lastName);
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === user.lastName);
    await expect(userRow).toBeVisible();

    await peopleSearch(page).fill(nobody);
    await expect(page.getByText(`No one matches “${nobody}”.`, { exact: true })).toBeVisible();
    await expect(userRow).toHaveCount(0);
  });

  test("unread, recent and month-old conversations each land in their section", async ({
    addPerson,
    freshActors,
    freshAdminPage: page,
  }) => {
    const { admin, user } = freshActors;
    const recent = await addPerson("Rosa");
    const quiet = await addPerson("Quinn");

    await createDmThread({
      memberIds: [admin.memberId, user.memberId],
      messages: [{ fromMemberId: user.memberId, text: `Can you look at the deck ${shortId()}` }],
      unreadForMemberId: admin.memberId,
    });
    await createDmThread({
      memberIds: [admin.memberId, recent.memberId],
      messages: [
        {
          fromMemberId: recent.memberId,
          text: `Thanks for the intro ${shortId()}`,
          sentAt: daysAgo(RECENT_AGE),
        },
      ],
    });
    await createDmThread({
      memberIds: [admin.memberId, quiet.memberId],
      messages: [
        {
          fromMemberId: quiet.memberId,
          text: `Lunch sometime ${shortId()}`,
          sentAt: daysAgo(QUIET_AGE),
        },
      ],
    });

    await openPeopleAll(page);

    const needsYouRow = personRow({ page, section: "needsYou", memberId: user.memberId });
    await expect(needsYouRow).toContainText("1 new", { timeout: SURFACE_TIMEOUT_MS });
    await expect(personRow({ page, section: "recent", memberId: recent.memberId })).toBeVisible();

    const quietRow = personRow({ page, section: "quiet", memberId: quiet.memberId });
    await expect(quietRow).toHaveCount(0);
    await peopleSection(page, "quiet")
      .getByRole("button", { name: "Show 1 quiet person", exact: true })
      .click();
    await expect(quietRow).toBeVisible();
  });

  test("someone pinned from their row is marked and leads the sidebar until unpinned", async ({
    addPerson,
    freshActors,
    freshAdminPage: page,
  }) => {
    const person = await addPerson("Odile");
    const name = `${person.firstName} ${person.lastName}`;
    const row = personRow({ page, section: "everyone", memberId: person.memberId });
    const pin = { memberId: freshActors.admin.memberId, pinnedMemberId: person.memberId };
    const menuTarget = { page, memberId: person.memberId, name };

    await openPeopleAll(page);
    await expect(row).toContainText(name, { timeout: SURFACE_TIMEOUT_MS });
    await expect(pinnedMark(row)).toHaveCount(0);

    await choosePersonMenuItem({ ...menuTarget, item: "Pin to sidebar" });

    await expect(pinnedMark(row)).toBeVisible();
    await expect(sidebarPinnedPerson(page, person.memberId)).toBeVisible();
    await expect(sidebarPersonRows(page).first()).toHaveAttribute(
      "data-sidebar-activity",
      `person:${person.memberId}`,
    );

    await awaitServerMutations(page);
    await expect.poll(() => isPersonPinned(pin)).toBe(true);

    await choosePersonMenuItem({ ...menuTarget, item: "Unpin from sidebar" });

    await expect(pinnedMark(row)).toHaveCount(0);
    await expect(sidebarPinnedPerson(page, person.memberId)).toHaveCount(0);

    await awaitServerMutations(page);
    await expect.poll(() => isPersonPinned(pin)).toBe(false);
  });

  test("Everyone loads the next page as you scroll", async ({
    everyoneMembers,
    freshAdminPage: page,
  }) => {
    const last = everyoneMembers.at(-1);

    if (last === undefined) throw new Error("Expected the seeded members");

    const lastRow = personRow({ page, section: "everyone", memberId: last.memberId });

    await openPeopleAll(page);
    await expect(peopleSection(page, "everyone")).toContainText(
      `${PEOPLE_EVERYONE_PAGE_SIZE - 1}+`,
      { timeout: SURFACE_TIMEOUT_MS },
    );
    await expect(lastRow).toHaveCount(0);

    await revealInMainContent({ page, target: lastRow });
    await expect(lastRow).toContainText(last.name);
  });
});
