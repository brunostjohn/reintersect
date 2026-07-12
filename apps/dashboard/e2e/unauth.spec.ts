import { expect, test } from "@playwright/test";

test.describe("unauthenticated", () => {
  test("home should redirect to the auth page", async ({ page }) => {
    await page.goto("/");
    await page.waitForURL("/auth", {
      timeout: 3000,
    });
    await expect(page).toHaveURL("/auth");
  });

  test("onboarding routes should redirect to the auth page", async ({ page }) => {
    await page.goto("/onboarding/you");

    await expect(page).toHaveURL("/auth");
    await expect(page.getByLabel("Your first name")).not.toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("download links should redirect to the auth page", async ({ page }) => {
    await page.goto("/download/some-share-id/example.pdf");

    await expect(page).toHaveURL("/auth");
  });
});
