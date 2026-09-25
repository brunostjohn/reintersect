import { expect, test } from "@playwright/test";
import { createTestUser } from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

test.describe("OTP flows", () => {
  test("accepted OTP without a saved session explains the failure", async ({ browser }) => {
    const { email } = await createTestUser();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.route("**/auth/get-session**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
    );
    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL("/auth/otp");
    await page.locator("[data-pin-input-input]").fill("111111");

    await expect(page.getByText("Couldn't sign in. Please try again.")).toBeVisible();
    await expect(page).toHaveURL(/\/auth$/u);

    await context.close();
  });

  test("invalid OTP shows error and clears input", async ({ browser }) => {
    const { email } = await createTestUser();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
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
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL("/auth/otp");

    // Fill the correct OTP — the form should auto-submit without clicking "Sign in"
    await page.locator("[data-pin-input-input]").fill("111111");

    // Should navigate away from OTP page (to home or onboarding)
    await expect(page).not.toHaveURL(/\/auth\/otp/);

    await context.close();
  });

  test("can resend OTP and starts a cooldown", async ({ browser }) => {
    const { email } = await createTestUser();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();
    let sendOTPRequests = 0;

    await page.clock.install();

    await page.route("**/send-verification-otp**", async (route) => {
      sendOTPRequests += 1;
      await route.continue();
    });

    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL("/auth/otp");
    await expect.poll(() => sendOTPRequests).toBe(1);
    await expect(page.getByRole("button", { name: /Resend in \d+s/ })).toBeDisabled();

    await page.clock.fastForward(5000);

    await page.getByRole("button", { name: "Didn't receive a code?" }).click();

    await expect.poll(() => sendOTPRequests).toBe(2);
    await expect(page.getByRole("button", { name: "Resending..." })).toBeDisabled();

    await page.clock.fastForward(1500);
    await expect(page.getByRole("button", { name: "Sent!" })).toBeDisabled();

    await page.clock.fastForward(3000);
    await expect(page.getByRole("button", { name: /Resend in \d+s/ })).toBeDisabled();

    await context.close();
  });
});
