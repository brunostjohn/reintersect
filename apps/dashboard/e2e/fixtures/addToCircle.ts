import type { TeamRole } from "@reintersect/database";
import type { TestCircle } from "./db";
import { expect, type Page } from "@playwright/test";
import { expectPostsSurface } from "./circleSurface";
import { awaitServerMutations } from "./serverMutations";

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
  await page.goto(`/settings/circle/${circleSlug}/members`, { waitUntil: "load" });
  await expect(page).toHaveURL(`/settings/circle/${circleSlug}/members`);

  const row = page.locator("[data-member-row]").filter({ hasText: memberEmail });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /^Actions for / }).click();

  await page.getByRole("menuitem", { name: "Remove from circle…" }).click();

  await page.getByRole("alertdialog").getByRole("button", { name: "Remove from circle" }).click();

  await expect(row).toHaveCount(0, { timeout: 15_000 });
};

export interface MemberToAdd {
  readonly searchTerm: string;
  readonly expectName: string;
  readonly expectEmail?: string;
}

const FABIA: MemberToAdd = {
  searchTerm: "Fabia",
  expectName: "Fabia Becaus",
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
  // Navigate to the circle page and open the add-members dialog from the members list.
  await page.goto(`/circles/${circleSlug}`, { waitUntil: "load" });

  const circleHeader = await expectPostsSurface({
    page,
    postsOnly: page.locator("#team-wrapper"),
    action: "adding members from the circle header",
  });

  await circleHeader.getByRole("button", { name: "Add member" }).click();

  const dialog = page.getByRole("dialog", { name: /Add people/i });
  await expect(dialog).toBeVisible();

  const searchInput = dialog.locator('[role="combobox"] input');

  // Stage each member as a chip
  for (const member of members) {
    const option = page.getByRole("option").filter({ hasText: member.expectName });

    await expect(async () => {
      await searchInput.fill("");
      await searchInput.fill(member.searchTerm);
      await expect(option).toBeVisible({ timeout: 5000 });
    }).toPass({ timeout: 30_000 });

    await option.click();
  }

  // Click Invite to confirm
  const inviteButton = dialog.getByRole("button", { name: /Invite/i });
  await expect(inviteButton).toBeEnabled();
  await inviteButton.click();

  await expect(dialog).not.toBeVisible();

  // Verify all members were added via settings page
  await page.goto(`/settings/circle/${circleSlug}/members`, { waitUntil: "load" });
  const membersList = page.getByRole("list", { name: "Members", exact: true });
  for (const member of members) {
    if (member.expectEmail) {
      await expect(membersList.getByText(member.expectEmail)).toBeVisible({ timeout: 30_000 });
    }
  }
};

interface SetCircleMemberRoleOptions {
  page: Page;
  circle: TestCircle;
  role: TeamRole;
  memberEmail?: string;
}

export const setCircleMemberRole = async ({
  page,
  circle,
  role,
  memberEmail = "fabia@reintersect.com",
}: SetCircleMemberRoleOptions) => {
  const displayRole = role.charAt(0).toUpperCase() + role.slice(1);

  await circle.navigateToSettings({ page, section: "members" });

  const row = page.locator("[data-member-row]").filter({ hasText: memberEmail });
  await expect(row).toBeVisible({ timeout: 30_000 });

  const roleTrigger = row.getByRole("combobox", { name: /^Role for / });
  await roleTrigger.click();
  await page.getByRole("option", { name: displayRole }).click();

  if (role === "owner") {
    const alertDialog = page.getByRole("alertdialog");
    await expect(alertDialog).toBeVisible();
    await alertDialog.getByRole("button", { name: "Transfer ownership" }).click();
    await expect(alertDialog).not.toBeVisible();
  }

  await expect(row.getByText(displayRole, { exact: true }).filter({ visible: true })).toBeVisible();
  await awaitServerMutations(page);
};
