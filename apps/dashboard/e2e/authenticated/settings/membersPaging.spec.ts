import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { WORKSPACE_MEMBERS_PAGE_SIZE } from "@reintersect/zero";
import { openWorkspaceMembers } from "$e2e/fixtures";
import {
  freshWorkspaceTest,
  revealInMainContent,
  type SeededWorkspaceMember,
  seedWorkspaceMembers,
} from "$e2e/fixtures/peopleAll";

const ACTOR_COUNT = 2;

const test = freshWorkspaceTest.extend<{ seededMembers: ReadonlyArray<SeededWorkspaceMember> }>({
  seededMembers: async ({ freshActors }, use) => {
    const { members, deleteMembers } = await seedWorkspaceMembers({
      count: WORKSPACE_MEMBERS_PAGE_SIZE + 1,
      firstName: "Rollcall",
      organizationId: freshActors.workspace.id,
    });
    await use(members);
    await deleteMembers();
  },
});

const memberRow = (page: Page, memberId: string) =>
  page
    .getByRole("list", { name: "Members", exact: true })
    .locator(`[data-member-row="${memberId}"]`);

test.describe("Settings members list at scale", () => {
  test("the list loads the next page as you scroll and counts everyone", async ({
    freshActors,
    freshAdminPage: page,
    seededMembers,
  }) => {
    const [oldest] = seededMembers;
    const newest = seededMembers.at(-1);

    if (oldest === undefined || newest === undefined) throw new Error("Expected seeded members");

    const total = seededMembers.length + ACTOR_COUNT;

    await openWorkspaceMembers(page);
    await expect(page.getByText(`${total} people`, { exact: true })).toBeVisible();

    for (const member of [oldest, newest]) {
      const row = await revealInMainContent({ page, target: memberRow(page, member.memberId) });
      await expect(row).toContainText(member.name);
    }

    const user = await revealInMainContent({
      page,
      target: memberRow(page, freshActors.user.memberId),
    });
    await expect(user).toContainText(freshActors.user.email);
  });
});
