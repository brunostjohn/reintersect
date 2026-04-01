import { expect } from "@playwright/test";
import { test } from "$e2e/fixtures";

test.describe("dashboard", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("should be able to access the home page", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });

    await expect(page).toHaveURL("/");
  });

  test("can see seed circles", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    await expect(page.getByTestId("circlesSidebar")).toBeVisible();

    const skeletons = await page.getByTestId("circleSkeleton").all();

    for (const skeleton of skeletons) {
      await skeleton?.waitFor({ state: "detached" });
    }

    await page.getByTestId("teamsEmptyState").waitFor({ state: "detached" });

    await expect(
      page.getByTestId("circleButton").filter({ hasText: "Bruno and Fabia" }),
    ).toBeVisible();
    await expect(page.getByTestId("circleButton").filter({ hasText: "Frens" })).toBeVisible();
    await expect(page.getByTestId("circleButton").filter({ hasText: "Bruno Only" })).toBeVisible();
  });

  test("can see seed people", async ({ page }) => {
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
      page.getByTestId("personButton").filter({ hasText: "Bruno St John" }),
    ).toBeVisible();
    await expect(
      page.getByTestId("personButton").filter({ hasText: "Fabia Becaus" }),
    ).toBeVisible();
  });
});
