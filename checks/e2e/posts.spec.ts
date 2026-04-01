import { expect, test } from "@playwright/test";

test.describe("Posts", () => {
  test.use({ storageState: "checks/.auth/admin.json" });

  test("can see posts", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("link", { name: "Engineering" }).click();

    await expect(page.getByText("Engineering")).toBeVisible();
  });
});
