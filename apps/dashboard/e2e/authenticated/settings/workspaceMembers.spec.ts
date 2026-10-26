import { expect } from "@playwright/test";
import { isolatedTest as test } from "$e2e/fixtures";
import {
  filterMembers,
  findMemberRow,
  openWorkspaceMembers,
  setWorkspaceMemberRole,
  waitForSettingsReady,
} from "$e2e/fixtures/settings";

test.describe("Settings — Workspace Members", () => {
  test("admin sees the member list with their own row pinned first", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    await openWorkspaceMembers(page);

    const list = page.getByRole("list", { name: "Members", exact: true });
    const rows = list.locator("[data-member-row]");

    await expect(rows.first()).toHaveAttribute("data-member-row", workspaceActors.admin.memberId);
    await expect(rows.first()).toContainText("You");
    await expect(list.getByText(workspaceActors.user.email)).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search names or emails" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Filter: / })).toBeVisible();
  });

  test("admin can search members by name", async ({ adminPage: page, workspaceActors }) => {
    await openWorkspaceMembers(page);

    const rows = page.locator("[data-member-row]");
    await expect(findMemberRow(page, workspaceActors.user.email)).toBeVisible();
    const initialRowCount = await rows.count();

    await filterMembers(page, workspaceActors.user.firstName);

    await expect(findMemberRow(page, workspaceActors.user.email)).toBeVisible();
    await expect(rows).toHaveCount(1);

    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page).toHaveURL("/settings/workspace/members");
    await expect(rows).toHaveCount(initialRowCount);
  });

  test("admin can filter the list to admins", async ({ adminPage: page, workspaceActors }) => {
    await openWorkspaceMembers(page);

    await page.getByRole("button", { name: "Filter: All" }).click();
    await page.getByRole("menuitemradio", { name: /^Admins/ }).click();

    await expect(page).toHaveURL((url) => url.searchParams.get("filter") === "admins");
    await expect(findMemberRow(page, workspaceActors.admin.email)).toBeVisible();
    await expect(findMemberRow(page, workspaceActors.user.email)).toHaveCount(0);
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
    await waitForSettingsReady(userPage);
    await expect(userPage).toHaveURL("/settings");

    await expect(userPage.getByRole("link", { name: "General", exact: true })).toBeVisible();
    await expect(userPage.getByRole("link", { name: /^Members/ })).toBeVisible();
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

    await expect(ownRow.getByRole("combobox", { name: /^Role for / })).toHaveCount(0);
  });

  test("admin cannot remove themselves", async ({ adminPage: page, workspaceActors }) => {
    await openWorkspaceMembers(page);

    await filterMembers(page, workspaceActors.admin.email);
    const ownRow = findMemberRow(page, "You");
    await expect(ownRow).toBeVisible();

    await ownRow.getByRole("button", { name: /^Actions for / }).click();
    await expect(page.getByRole("menuitem", { name: "Edit profile" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Copy email" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Remove from workspace…" })).toHaveCount(0);
  });

  test("non-admin cannot access workspace admin settings", async ({ userPage: page }) => {
    await page.goto("/settings", { waitUntil: "load" });
    await waitForSettingsReady(page);
    await expect(page).toHaveURL("/settings");

    await expect(page.getByRole("link", { name: "Profile", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Workspace profile", exact: true })).toHaveCount(0);

    await expect(page.getByRole("link", { name: "General", exact: true })).not.toBeVisible();
    await expect(page.getByRole("link", { name: /^Members/ })).not.toBeVisible();
    await expect(page.getByRole("link", { name: "Billing", exact: true })).not.toBeVisible();
  });
});
