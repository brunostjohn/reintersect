import { test as setup } from "@playwright/test";

const adminFile = "checks/.auth/admin.json";
const userFile = "checks/.auth/user.json";

setup("authenticate as admin", async ({ page }) => {
  await page.goto("/auth");
  await page.getByLabel("Email").fill("a.mitchell.demo@outlook.com");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.waitForURL("/auth/otp");
  await page.locator("[data-pin-input-input]").fill("235678");
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.waitForURL("/");
  await page.context().storageState({ path: adminFile });
});

setup("authenticate as user", async ({ page }) => {
  await page.goto("/auth");
  await page.getByLabel("Email").fill("o.turner.demo@outlook.com");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.waitForURL("/auth/otp");
  await page.locator("[data-pin-input-input]").fill("235678");
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.waitForURL("/");
  await page.context().storageState({ path: userFile });
});
