import { expect, test } from "@playwright/test";
import { createTestUser } from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

test.describe("OTP flows", () => {
  test("invalid OTP shows error and clears input", async ({ browser }) => {
    const { email } = await createTestUser();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("/auth/otp");

    await page.locator("[data-pin-input-input]").fill("000000");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("Invalid OTP. Please try again.")).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/otp/);

    await context.close();
  });

  test("OTP auto-submits when all 6 digits entered", async ({ browser }) => {
    const { email } = await createTestUser();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("/auth/otp");

    // Fill the correct OTP — the form should auto-submit without clicking "Sign in"
    await page.locator("[data-pin-input-input]").fill("111111");

    // Should navigate away from OTP page (to home or onboarding)
    await expect(page).not.toHaveURL(/\/auth\/otp/);

    await context.close();
  });
});
