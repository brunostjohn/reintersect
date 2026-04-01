import { expect, type Page } from "@playwright/test";

export const removeMemberFromCircle = async ({
  page,
  circleSlug,
  memberEmail = "fabia@reintersect.com",
}: {
  page: Page;
  circleSlug: string;
  memberEmail?: string;
}) => {
  await page.goto(`/circles/${circleSlug}?edit=true&editPage=members`, { waitUntil: "load" });

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  const table = dialog.getByRole("table");
  await expect(table.getByText(memberEmail)).toBeVisible();

  const row = dialog.getByRole("row").filter({ hasText: memberEmail });
  await row.getByRole("button", { name: "Open menu" }).click();

  await page.getByRole("menuitem", { name: "Remove member" }).click();

  await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();

  await expect(table.getByText(memberEmail)).not.toBeVisible();

  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog).not.toBeVisible();
};

export const addMemberToCircle = async ({
  page,
  circleSlug,
  searchTerm = "Fabia",
  expectNameInMembersTable = "Fabia Becaus",
  expectEmailInMembersTable = "fabia@reintersect.com",
}: {
  page: Page;
  circleSlug: string;
  searchTerm?: string;
  expectNameInMembersTable?: string;
  expectEmailInMembersTable?: string;
}) => {
  if (page.url() === `/circles/${circleSlug}`) {
    await page.getByTestId("circleEditSettingsTrigger").click();
    await page.getByRole("button", { name: "Members" }).click();
  } else {
    await page.goto(`/circles/${circleSlug}?edit=true&editPage=members&invite=true`, {
      waitUntil: "load",
    });
  }

  const searchInput = page.getByPlaceholder("Search for a teammate...");
  await expect(searchInput).toBeVisible();

  await searchInput.fill(searchTerm);

  const option = page.getByRole("option", { name: new RegExp(searchTerm, "i") });
  await expect(option).toBeVisible({ timeout: 10_000 });
  await option.click();

  const table = page.getByRole("dialog").getByRole("table");
  await expect(table.getByText(expectNameInMembersTable)).toBeVisible({ timeout: 15_000 });
  await expect(table.getByText(expectEmailInMembersTable)).toBeVisible();

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();

  const memberEmail = expectEmailInMembersTable;

  return {
    removeFromCircle: async () => {
      await removeMemberFromCircle({ page, circleSlug, memberEmail });
    },
  };
};

export const setCircleMemberRole = async ({
  page,
  circleSlug,
  role,
  memberEmail = "fabia@reintersect.com",
}: {
  page: Page;
  circleSlug: string;
  role: "Admin" | "Member";
  memberEmail?: string;
}) => {
  await page.goto(`/circles/${circleSlug}?edit=true&editPage=members`, {
    waitUntil: "load",
  });

  const dialog = page.getByRole("dialog");

  await expect(dialog).toBeVisible();

  const row = dialog.getByRole("row").filter({ hasText: memberEmail });
  await expect(row).toBeVisible();

  const roleCell = row.getByRole("cell").nth(2);
  await roleCell.locator("button").first().click();
  await page.getByRole("option", { name: role }).click();

  await expect(roleCell.locator("button").first()).toContainText(role);

  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog).not.toBeVisible();
};
