import { expect } from "@playwright/test";
import { test } from "$e2e/fixtures";
import {
  filterMembers,
  findMemberRow,
  openWorkspaceMembers,
  removeWorkspaceMember,
  setWorkspaceMemberRole,
} from "$e2e/fixtures/settings";

test.describe("Settings — Workspace Members", () => {
  test("admin can see the members table", async ({ adminPage: page }) => {
    const { closeSettings } = await openWorkspaceMembers(page);

    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "User" })).toBeVisible();
    await expect(table.getByText("Email")).toBeVisible();
    await expect(table.getByText("Role")).toBeVisible();

    const rows = table.locator("tbody tr");
    await expect(rows.first()).toBeVisible();

    await closeSettings();
  });

  test("admin can search members by name", async ({ adminPage: page }) => {
    const { closeSettings } = await openWorkspaceMembers(page);

    const table = page.getByRole("table");
    const rows = table.locator("tbody tr");

    const initialRowCount = await rows.count();

    const searchInput = page.getByPlaceholder("Filter emails...");
    await searchInput.fill("Fabia");

    await expect(table.getByText("fabia@reintersect.com")).toBeVisible();

    await expect(rows).toHaveCount(1);

    await searchInput.fill("");
    await expect(rows).toHaveCount(initialRowCount);

    await closeSettings();
  });

  test("admin can change a member's role and the member sees the change", async ({
    adminPage,
    testUser,
    testUserPage,
  }) => {
    const { closeSettings } = await openWorkspaceMembers(adminPage);

    await setWorkspaceMemberRole({
      page: adminPage,
      memberText: testUser.email,
      role: "admin",
    });

    await closeSettings();

    await testUserPage.goto("/settings", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL("/settings");

    await expect(testUserPage.getByRole("link", { name: "General", exact: true })).toBeVisible();
    await expect(testUserPage.getByRole("link", { name: "Members", exact: true })).toBeVisible();
    await expect(testUserPage.getByRole("link", { name: "Billing", exact: true })).toBeVisible();

    const { closeSettings: closeSettings2 } = await openWorkspaceMembers(adminPage);

    await setWorkspaceMemberRole({
      page: adminPage,
      memberText: testUser.email,
      role: "member",
    });

    await closeSettings2();
  });

  test("admin cannot change their own role", async ({ adminPage: page }) => {
    const { closeSettings } = await openWorkspaceMembers(page);

    await filterMembers(page, "brunost.john@icloud.com");
    const ownRow = findMemberRow(page, "You");
    await expect(ownRow).toBeVisible();

    const roleCell = ownRow.getByRole("cell").nth(2);
    const roleTrigger = roleCell.locator("button").first();
    await expect(roleTrigger).toBeDisabled();

    await closeSettings();
  });

  test.skip("admin can remove a workspace member and the member loses access", async ({
    adminPage,
    testUser,
    testUserPage,
  }) => {
    await testUserPage.goto("/", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL("/");

    const { closeSettings } = await openWorkspaceMembers(adminPage);

    await removeWorkspaceMember({
      page: adminPage,
      memberText: testUser.email,
    });

    await closeSettings();

    await testUserPage.goto("/", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(/\/auth/);
  });

  test("admin cannot remove themselves", async ({ adminPage: page }) => {
    const { closeSettings } = await openWorkspaceMembers(page);

    await filterMembers(page, "brunost.john@icloud.com");
    const ownRow = findMemberRow(page, "You");
    await expect(ownRow).toBeVisible();

    const actionsButton = ownRow.getByRole("button", { name: "Open menu" });
    await expect(actionsButton).toBeDisabled();

    await closeSettings();
  });

  test("non-admin cannot access workspace admin settings", async ({ testUserPage: page }) => {
    await page.goto("/settings", { waitUntil: "load" });
    await expect(page).toHaveURL("/settings");

    await expect(page.getByRole("link", { name: "Profile", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Workspace Profile", exact: true })).toBeVisible();

    await expect(page.getByRole("link", { name: "General", exact: true })).not.toBeVisible();
    await expect(page.getByRole("link", { name: "Members", exact: true })).not.toBeVisible();
    await expect(page.getByRole("link", { name: "Billing", exact: true })).not.toBeVisible();
  });
});
