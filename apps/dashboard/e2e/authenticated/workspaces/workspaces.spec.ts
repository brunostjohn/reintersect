import { expect } from "@playwright/test";
import {
  addMemberToOrganization,
  createTestUser,
  createTestWorkspace,
  createWorkspaceFromPicker,
  getCurrentWorkspaceName,
  openOrgPicker,
  switchWorkspace,
  test,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { loginAs } from "$e2e/fixtures/users";

test.describe("Workspace Switching", () => {
  test("user can switch between workspaces (no sub)", async ({ browser }) => {
    const workspace = await createTestWorkspace();
    const user = await createTestUser();
    await addMemberToOrganization({
      userId: user.userId,
      organizationId: workspace.id,
      role: "owner",
    });

    const page = await loginAs(browser, user.email);
    await waitForCircleSidebar(page);

    // Verify we start on the default workspace
    await expect(getCurrentWorkspaceName(page)).toHaveText("Reintersect");

    // Switch to the new workspace, get gated
    await switchWorkspace(page, workspace.name);

    await expect(page).toHaveURL("/auth/no-subscription");

    await page.close();
    await user.deleteUser();
    await workspace.deleteWorkspace();
  });
});

test.describe("Creating Workspaces", () => {
  test("user can create a new workspace and lands on no-subscription", async ({ adminPage }) => {
    await waitForCircleSidebar(adminPage);

    await createWorkspaceFromPicker({ page: adminPage });

    await expect(adminPage).toHaveURL("/auth/no-subscription", { timeout: 15_000 });
    await expect(adminPage.getByText("You don't have an active subscription")).toBeVisible();
  });

  test("empty workspace name keeps button disabled", async ({ adminPage }) => {
    await waitForCircleSidebar(adminPage);
    await openOrgPicker(adminPage);

    const createItem = adminPage.getByRole("menuitem", { name: "Create new workspace" });
    await expect(createItem).toBeVisible();
    await createItem.click();

    const dialog = adminPage.getByRole("dialog", { name: "Create new workspace" });
    await expect(dialog).toBeVisible();

    // Clear the name field
    const nameInput = dialog.getByLabel("Your workspace's name");
    await nameInput.fill("");

    // Button should be disabled for empty input, preventing submission
    const continueButton = dialog.getByRole("button", { name: "Continue" });
    await expect(continueButton).toBeDisabled();
  });

  test("whitespace-only workspace name keeps button disabled", async ({ adminPage }) => {
    await waitForCircleSidebar(adminPage);
    await openOrgPicker(adminPage);

    const createItem = adminPage.getByRole("menuitem", { name: "Create new workspace" });
    await createItem.click();

    const dialog = adminPage.getByRole("dialog", { name: "Create new workspace" });
    await expect(dialog).toBeVisible();

    const nameInput = dialog.getByLabel("Your workspace's name");
    await nameInput.fill("   ");

    // Button should remain disabled for whitespace-only input
    const continueButton = dialog.getByRole("button", { name: "Continue" });
    await expect(continueButton).toBeDisabled();
  });
});
