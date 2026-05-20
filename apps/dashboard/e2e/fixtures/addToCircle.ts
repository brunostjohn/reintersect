import type { TeamRole } from "@reintersect/database";
import { expect, type Page } from "@playwright/test";

interface RemoveMemberFromCircleOptions {
  page: Page;
  circleSlug: string;
  memberEmail?: string;
}

export const removeMemberFromCircle = async ({
  page,
  circleSlug,
  memberEmail = "fabia@reintersect.com",
}: RemoveMemberFromCircleOptions) => {
  await page.goto(`/circles/${circleSlug}?edit=true&editPage=members`, { waitUntil: "load" });

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  const table = dialog.getByRole("table");
  await expect(table.getByText(memberEmail)).toBeVisible();

  const row = dialog.getByRole("row").filter({ hasText: memberEmail });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Open menu" }).click();

  await page.getByRole("menuitem", { name: "Remove member" }).click();

  await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();

  await expect(row).toHaveCount(0, { timeout: 15_000 });

  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog).not.toBeVisible();
};

export interface MemberToAdd {
  searchTerm: string;
  expectName: string;
  expectEmail: string;
}

const FABIA: MemberToAdd = {
  searchTerm: "Fabia",
  expectName: "Fabia Becaus",
  expectEmail: "fabia@reintersect.com",
};

interface AddMemberToCircleOptions {
  page: Page;
  circleSlug: string;
  members?: MemberToAdd[];
}

export const addMemberToCircle = async ({
  page,
  circleSlug,
  members = [FABIA],
}: AddMemberToCircleOptions) => {
  // Navigate to the circle page and open add members dialog via the "..." menu
  await page.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
  await expect(page.locator("#team-wrapper")).toBeVisible();

  const moreActionsButton = page
    .locator("#team-wrapper")
    .getByRole("button", { name: "More actions" });
  await expect(moreActionsButton).toBeVisible();
  await moreActionsButton.click();

  await page.getByRole("menuitem", { name: "Add Member" }).click();

  const dialog = page.getByRole("dialog", { name: /Add people/i });
  await expect(dialog).toBeVisible();

  const searchInput = dialog.locator('[role="combobox"] input');

  // Stage each member as a chip
  for (const member of members) {
    await searchInput.fill(member.searchTerm);
    const option = page.getByRole("option").filter({ hasText: member.expectName });
    await expect(option).toBeVisible();
    await option.click();
  }

  // Click Invite to confirm
  const inviteButton = dialog.getByRole("button", { name: /Invite/i });
  await expect(inviteButton).toBeEnabled();
  await inviteButton.click();

  await expect(dialog).not.toBeVisible();

  // Verify all members were added via settings page
  await page.goto(`/circles/${circleSlug}?edit=true&editPage=members`, { waitUntil: "load" });
  const membersTable = page.getByRole("dialog").getByRole("table");
  for (const member of members) {
    if (member.expectEmail) {
      await expect(membersTable.getByText(member.expectEmail)).toBeVisible();
    }
  }
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
};

interface SetCircleMemberRoleOptions {
  page: Page;
  circleSlug: string;
  role: TeamRole;
  memberEmail?: string;
}

export const setCircleMemberRole = async ({
  page,
  circleSlug,
  role,
  memberEmail = "fabia@reintersect.com",
}: SetCircleMemberRoleOptions) => {
  const displayRole = role.charAt(0).toUpperCase() + role.slice(1);

  await page.goto(`/circles/${circleSlug}?edit=true&editPage=members`, {
    waitUntil: "load",
  });

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  const row = dialog.getByRole("row").filter({ hasText: memberEmail });
  await expect(row).toBeVisible();

  const roleCell = row.getByRole("cell").nth(2);
  await roleCell.locator("button").first().click();
  await page.getByRole("option", { name: displayRole }).click();

  if (role === "owner") {
    const alertDialog = page.getByRole("alertdialog");
    await expect(alertDialog).toBeVisible();
    await alertDialog.getByRole("button", { name: "Transfer ownership" }).click();
    await expect(alertDialog).not.toBeVisible();
  }

  await expect(roleCell.locator("button").first()).toContainText(displayRole);

  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog).not.toBeVisible();
};
