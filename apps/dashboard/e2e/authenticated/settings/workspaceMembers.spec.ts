import { expect } from "@playwright/test";
import { isolatedTest as test } from "$e2e/fixtures";
import {
  filterMembers,
  findMemberRow,
  openWorkspaceMembers,
  setWorkspaceMemberRole,
} from "$e2e/fixtures/settings";

test.describe("Settings — Workspace Members", () => {
  test("admin can see the members table", async ({ adminPage: page }) => {
    await openWorkspaceMembers(page);

    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "User" })).toBeVisible();
    await expect(table.getByText("Email")).toBeVisible();
    await expect(table.getByText("Role")).toBeVisible();

    const rows = table.locator("tbody tr");
    await expect(rows.first()).toBeVisible();
  });

  test("admin can search members by name", async ({ adminPage: page, workspaceActors }) => {
    await openWorkspaceMembers(page);

    const table = page.getByRole("table");
    const rows = table.locator("tbody tr");

    const initialRowCount = await rows.count();

    const searchInput = page.getByPlaceholder("Filter emails...");
    await searchInput.fill(workspaceActors.user.firstName);

    await expect(table.getByText(workspaceActors.user.email)).toBeVisible();

    await expect(rows).toHaveCount(1);

    await searchInput.fill("");
    await expect(rows).toHaveCount(initialRowCount);
  });

  test("admin can change a member's role and the member sees the change", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    await openWorkspaceMembers(adminPage);

    await setWorkspaceMemberRole({
      page: adminPage,
      memberText: workspaceActors.user.email,
      role: "admin",
    });

    await userPage.goto("/settings", { waitUntil: "load" });
    await expect(userPage).toHaveURL("/settings");

    await expect(userPage.getByRole("link", { name: "General", exact: true })).toBeVisible();
    await expect(userPage.getByRole("link", { name: "Members", exact: true })).toBeVisible();
    await expect(userPage.getByRole("link", { name: "Billing", exact: true })).toBeVisible();

    await setWorkspaceMemberRole({
      page: adminPage,
      memberText: workspaceActors.user.email,
      role: "member",
    });
  });

  test("admin cannot change their own role", async ({ adminPage: page, workspaceActors }) => {
    await openWorkspaceMembers(page);

    await filterMembers(page, workspaceActors.admin.email);
    const ownRow = findMemberRow(page, "You");
    await expect(ownRow).toBeVisible();

    const roleCell = ownRow.getByRole("cell").nth(2);
    const roleTrigger = roleCell.locator("button").first();
    await expect(roleTrigger).toBeDisabled();
  });

  test("admin cannot remove themselves", async ({ adminPage: page, workspaceActors }) => {
    await openWorkspaceMembers(page);

    await filterMembers(page, workspaceActors.admin.email);
    const ownRow = findMemberRow(page, "You");
    await expect(ownRow).toBeVisible();

    const actionsButton = ownRow.getByRole("button", { name: "Open menu" });
    await expect(actionsButton).toBeDisabled();
  });

  test("non-admin cannot access workspace admin settings", async ({ userPage: page }) => {
    await page.goto("/settings", { waitUntil: "load" });
    await expect(page).toHaveURL("/settings");

    await expect(page.getByRole("link", { name: "Profile", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Workspace Profile", exact: true })).toBeVisible();

    await expect(page.getByRole("link", { name: "General", exact: true })).not.toBeVisible();
    await expect(page.getByRole("link", { name: "Members", exact: true })).not.toBeVisible();
    await expect(page.getByRole("link", { name: "Billing", exact: true })).not.toBeVisible();
  });
});
