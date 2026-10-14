import { expect } from "@playwright/test";
import { seededCircleChatOffTest as test } from "$e2e/fixtures/circleChat";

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

    // Navigate to the "All Hands" circle
    await page.getByTestId("circleButton").filter({ hasText: "All Hands" }).click();
    await expect(page).toHaveURL(/\/circles\/all-hands/);

    const teamWrapper = page.locator("#team-wrapper");
    const membersHeading = teamWrapper.getByText("Members", { exact: true });
    await expect(membersHeading).toBeVisible();

    const memberList = teamWrapper.getByRole("list", { name: "Circle members" });
    const fabiaEntries = memberList.getByRole("listitem").filter({ hasText: "Fabia Becaus" });
    await expect(fabiaEntries).toHaveCount(1);

    const firstMember = memberList.getByRole("listitem").first();
    await expect(firstMember).toContainText("Fabia Becaus");
  });
});
