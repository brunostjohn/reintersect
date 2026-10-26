import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  awaitServerMutations,
  createCircle,
  expectCircleMemberRole,
  test,
} from "$e2e/fixtures";

test.describe("Batch add members to circle", () => {
  test("admin can batch add a member via the add members dialog", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: circle.slug,
      members: [workspaceActors.user],
    });

    // Verify Fabia can access the circle
    await userPage.goto(circle.url, { waitUntil: "load" });
    await expect(
      userPage.locator("#team-wrapper").getByText(circle.name, { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });

    await circle.deleteCircle();
  });

  test("admin can add multiple members at once", async ({
    adminPage,
    testUser,
    userPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: circle.slug,
      members: [
        workspaceActors.user,
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });

    // Verify Fabia can access the circle
    await userPage.goto(circle.url, { waitUntil: "load" });
    await expect(
      userPage.locator("#team-wrapper").getByText(circle.name, { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });

    await circle.deleteCircle();
  });

  test("admin can change member role via add members dialog", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: circle.slug,
      members: [workspaceActors.user],
    });

    // Open the add members dialog
    await adminPage.goto(circle.url, { waitUntil: "load" });
    await expect(adminPage.locator("#team-wrapper")).toBeVisible();
    await adminPage.locator("#team-wrapper").getByRole("button", { name: "Add member" }).click();

    const dialog = adminPage.getByRole("dialog", { name: /Add people/i });
    await expect(dialog).toBeVisible();

    // Wait for Fabia to appear, then change her role to Admin
    await expect(dialog.getByText(workspaceActors.user.name)).toBeVisible({ timeout: 15_000 });
    await dialog
      .getByRole("combobox", { name: `Role for ${workspaceActors.user.name}`, exact: true })
      .click();
    await adminPage.getByRole("option", { name: "Admin" }).click();

    // Close the dialog
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).not.toBeVisible({ timeout: 10_000 });
    await awaitServerMutations(adminPage);

    // Verify role changed via settings page
    await expectCircleMemberRole({
      page: adminPage,
      circleSlug: circle.slug,
      memberEmail: workspaceActors.user.email,
      role: "admin",
    });

    await circle.deleteCircle();
  });

  test("admin can remove member via add members dialog with confirmation", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: circle.slug,
      members: [workspaceActors.user],
    });

    // Open the add members dialog
    await adminPage.goto(circle.url, { waitUntil: "load" });
    await expect(adminPage.locator("#team-wrapper")).toBeVisible();
    await adminPage.locator("#team-wrapper").getByRole("button", { name: "Add member" }).click();

    const dialog = adminPage.getByRole("dialog", { name: /Add people/i });
    await expect(dialog).toBeVisible();

    // Wait for Fabia to appear, then click her remove button
    await expect(dialog.getByText(workspaceActors.user.name)).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole("button", { name: "Remove member" }).first().click();

    // Confirmation dialog should appear
    const alertDialog = adminPage.getByRole("alertdialog");
    await expect(alertDialog).toBeVisible();
    await expect(alertDialog.getByText("Are you absolutely sure?")).toBeVisible();

    // Confirm removal
    await alertDialog.getByRole("button", { name: "Continue" }).click();
    await expect(alertDialog).not.toBeVisible();

    // Fabia should no longer be in the existing members list
    await expect(dialog.getByText(workspaceActors.user.name)).not.toBeVisible({ timeout: 10_000 });

    // Close dialog and verify via settings
    await dialog.getByRole("button", { name: "Close" }).click();

    await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });
    await expect(
      adminPage.locator(`[data-member-row="${workspaceActors.admin.memberId}"]`),
    ).toBeVisible();
    await expect(
      adminPage.locator("[data-member-row]").filter({ hasText: workspaceActors.user.email }),
    ).toHaveCount(0);
    await circle.deleteCircle();
  });
});
