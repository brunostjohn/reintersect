import { test as setup } from "@playwright/test";

const adminFile = "e2e/.auth/admin.json";
const userFile = "e2e/.auth/user.json";

setup("authenticate as admin", async ({ page }) => {
  await page.goto("/auth");
  await page.getByLabel("Email").fill("brunost.john@icloud.com");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.waitForURL("/auth/otp");
  await page.locator("[data-pin-input-input]").fill("111111");
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.waitForURL("/");
  await page.context().storageState({ path: adminFile });
});

setup("authenticate as user", async ({ page }) => {
  await page.goto("/auth");
  await page.getByLabel("Email").fill("fabia@reintersect.com");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.waitForURL("/auth/otp");
  await page.locator("[data-pin-input-input]").fill("111111");
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.waitForURL("/");
  await page.context().storageState({ path: userFile });
});
