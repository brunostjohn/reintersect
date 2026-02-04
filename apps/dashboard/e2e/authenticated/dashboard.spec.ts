import { test, expect } from "@playwright/test";

test.describe("dashboard", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("should be able to access the home page", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveURL("/");
  });

  test("can see all the circles", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("circlesSidebar")).toBeVisible();

    await page.getByTestId("circleSkeleton").waitFor({ state: "detached" });
    await page.getByTestId("teamsEmptyState").waitFor({ state: "detached" });

    const circleButtons = await page.getByTestId("circleButton").all();

    expect(circleButtons).toHaveLength(3);
    expect(circleButtons[0]).toContainText("Bruno and Fabia");
    expect(circleButtons[1]).toContainText("Frens");
    expect(circleButtons[2]).toContainText("Bruno Only");
  });

  test("can see all the people", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByTestId("peopleSidebar")).toBeVisible();

    await page.getByTestId("peopleEmptyState").waitFor({ state: "detached" });

    const personButtons = await page.getByTestId("personButton").all();

    expect(personButtons).toHaveLength(15);
    expect(personButtons[0]).toContainText("Austin Powers");
    expect(personButtons[1]).toContainText("Bruno St John");
    expect(personButtons[2]).toContainText("Fabia Becaus");
  });
});
