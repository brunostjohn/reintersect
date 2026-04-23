import { expect } from "@playwright/test";
import { addMemberToCircle, expectCircleMemberRole, makeCircle, test } from "$e2e/fixtures";

test.describe("Batch add members to circle", () => {
  test("admin can batch add a member via the add members dialog", async ({
    adminPage,
    userPage,
  }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({ page: adminPage, circleSlug: slug });

    // Verify Fabia can access the circle
    await userPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(userPage.locator("#team-wrapper").getByText(name, { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    await deleteCircle();
  });

  test("admin can add multiple members at once", async ({ adminPage, userPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        { searchTerm: "Fabia", expectName: "Fabia Becaus", expectEmail: "fabia@reintersect.com" },
        {
          searchTerm: "Austin",
          expectName: "Austin Powers",
          expectEmail: "austin@reintersect.com",
        },
      ],
    });

    // Verify Fabia can access the circle
    await userPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(userPage.locator("#team-wrapper").getByText(name, { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    await deleteCircle();
  });

  test("admin can change member role via add members dialog", async ({ adminPage }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({ page: adminPage, circleSlug: slug });

    // Open the add members dialog
    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(adminPage.locator("#team-wrapper")).toBeVisible();
    await adminPage.locator("#team-wrapper").getByRole("button", { name: "More actions" }).click();
    await adminPage.getByRole("menuitem", { name: "Add Member" }).click();

    const dialog = adminPage.getByRole("dialog", { name: /Add people/i });
    await expect(dialog).toBeVisible();

    // Wait for Fabia to appear, then change her role to Admin
    await expect(dialog.getByText("Fabia Becaus")).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole("button", { name: "Member", exact: true }).click();
    await adminPage.getByRole("option", { name: "Admin" }).click();

    // Close the dialog
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).not.toBeVisible({ timeout: 10_000 });

    // Verify role changed via settings page
    await expectCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      memberEmail: "fabia@reintersect.com",
      role: "admin",
    });

    await deleteCircle();
  });

  test("admin can remove member via add members dialog with confirmation", async ({
    adminPage,
  }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({ page: adminPage, circleSlug: slug });

    // Open the add members dialog
    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(adminPage.locator("#team-wrapper")).toBeVisible();
    await adminPage.locator("#team-wrapper").getByRole("button", { name: "More actions" }).click();
    await adminPage.getByRole("menuitem", { name: "Add Member" }).click();

    const dialog = adminPage.getByRole("dialog", { name: /Add people/i });
    await expect(dialog).toBeVisible();

    // Wait for Fabia to appear, then click her remove button
    await expect(dialog.getByText("Fabia Becaus")).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole("button", { name: "Remove member" }).first().click();

    // Confirmation dialog should appear
    const alertDialog = adminPage.getByRole("alertdialog");
    await expect(alertDialog).toBeVisible();
    await expect(alertDialog.getByText("Are you absolutely sure?")).toBeVisible();

    // Confirm removal
    await alertDialog.getByRole("button", { name: "Continue" }).click();
    await expect(alertDialog).not.toBeVisible();

    // Fabia should no longer be in the existing members list
    await expect(dialog.getByText("Fabia Becaus")).not.toBeVisible({ timeout: 10_000 });

    // Close dialog and verify via settings
    await dialog.getByRole("button", { name: "Close" }).click();

    await adminPage.goto(`/circles/${slug}?edit=true&editPage=members`, { waitUntil: "load" });
    const membersTable = adminPage.getByRole("dialog").getByRole("table");
    await expect(membersTable.getByText("fabia@reintersect.com")).not.toBeVisible();

    await adminPage.getByRole("button", { name: "Close" }).click();
    await deleteCircle();
  });
});
