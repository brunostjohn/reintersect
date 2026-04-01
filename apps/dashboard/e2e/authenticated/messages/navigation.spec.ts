import { expect } from "@playwright/test";
import { test, waitForPeopleSidebar } from "$e2e/fixtures";

test.describe("Navigation", () => {
  test("people sidebar shows conversation partners", async ({ adminPage }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);

    await expect(adminPage.getByTestId("personButton").filter({ hasText: "Fabia" })).toBeVisible();
  });

  test("clicking a person in sidebar navigates to conversation", async ({ adminPage }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForPeopleSidebar(adminPage);

    await adminPage.getByTestId("personButton").filter({ hasText: "Fabia" }).click();
    await expect(adminPage).toHaveURL(/\/people\/.+/);

    await expect(adminPage.locator("svelte=MessagePartner").getByText("Fabia")).toBeVisible();
  });

  test("invalid person ID shows not found state", async ({ adminPage }) => {
    await adminPage.goto("/people/nonexistent-id", { waitUntil: "load" });

    await expect(
      adminPage.getByText(/This person does not exist or has been deleted/).first(),
    ).toBeVisible();
  });
});
