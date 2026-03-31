import { expect } from "@playwright/test";
import { test } from "$e2e/fixtures";

test.describe("dashboard — current user visibility", () => {
  test("user does not appear in the sidebar people list", async ({ userPage: page }) => {
    await page.goto("/", { waitUntil: "load" });

    await expect(page.getByTestId("peopleSidebar")).toBeVisible();
    await page.getByTestId("peopleEmptyState").waitFor({ state: "detached" });

    const skeletons = await page.getByTestId("personSkeleton").all();
    for (const skeleton of skeletons) {
      await skeleton?.waitFor({ state: "detached" });
    }

    await expect(
      page.getByTestId("personButton").filter({ hasText: "Austin Powers" }),
    ).toBeVisible();
    await expect(
      page.getByTestId("personButton").filter({ hasText: "Fabia Becaus" }),
    ).not.toBeVisible();
  });

  test("user appears exactly once and first in the circle member list", async ({
    userPage: page,
  }) => {
    await page.goto("/", { waitUntil: "load" });

    // Navigate to the "Bruno and Fabia" circle
    await page.getByTestId("circleButton").filter({ hasText: "Bruno and Fabia" }).click();
    await expect(page).toHaveURL(/\/circles\/bruno-and-fabia/);

    const teamWrapper = page.locator("#team-wrapper");
    await expect(teamWrapper.getByText("Members")).toBeVisible();

    const memberList = teamWrapper.locator("ul");
    const fabiaEntries = memberList.locator("li").filter({ hasText: "Fabia Becaus" });
    await expect(fabiaEntries).toHaveCount(1);

    const firstMember = memberList.locator("li").first();
    await expect(firstMember).toContainText("Fabia Becaus");
  });
});
