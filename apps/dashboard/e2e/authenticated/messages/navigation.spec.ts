import { expect } from "@playwright/test";
import { test, waitForPeopleSidebar } from "$e2e/fixtures";

test.describe("Navigation", () => {
  test("mobile sidebar leaves a conversation on the first tap", async ({
    adminPage,
    workspaceActors,
  }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);
    await adminPage
      .getByTestId("personButton")
      .filter({ hasText: workspaceActors.user.firstName })
      .click();
    await adminPage.setViewportSize({ width: 393, height: 780 });
    await expect(
      adminPage.getByTestId("mobile-app-header").getByText(workspaceActors.user.firstName),
    ).toBeVisible();

    await adminPage.getByRole("button", { name: "Toggle Sidebar" }).click();
    await adminPage.getByRole("link", { name: "Home", exact: true }).click();

    await expect(adminPage).toHaveURL("/");
    await expect(adminPage.locator("svelte=MessageDisplay")).toHaveCount(0);
    await expect(adminPage.getByRole("button", { name: "Unread" })).toBeVisible();
    await expect(
      adminPage.getByTestId("mobile-app-header").getByText(workspaceActors.user.firstName),
    ).toHaveCount(0);
  });

  test("sidebar navigation shows conversation partners", async ({ adminPage, workspaceActors }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);

    await expect(
      adminPage.getByTestId("personButton").filter({ hasText: workspaceActors.user.firstName }),
    ).toBeVisible();
  });

  test("sidebar navigation opens a conversation when clicking a person", async ({
    adminPage,
    workspaceActors,
  }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);

    await adminPage
      .getByTestId("personButton")
      .filter({ hasText: workspaceActors.user.firstName })
      .click();
    await expect(adminPage).toHaveURL(/\/people\/.+/);

    await expect(
      adminPage.locator("svelte=MessagePartner").getByText(workspaceActors.user.firstName),
    ).toBeVisible();
  });

  test("invalid person ID shows not found state", async ({ adminPage }) => {
    await adminPage.goto("/people/nonexistent-id", { waitUntil: "load" });

    await expect(
      adminPage.getByText(/This person does not exist or has been deleted/).first(),
    ).toBeVisible();
  });
});
