import { createId } from "@paralleldrive/cuid2";
import { expect, test } from "@playwright/test";
import { acceptTestWaitlist, completeOTP } from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

test.describe("waitlist flows", () => {
  test("unknown email goes to waitlist page", async ({ browser }) => {
    const email = `e2e-waitlist-${createId()}@reintersect.com`;
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();

    await expect(page).toHaveURL(/\/auth\/waitlist/);
    await expect(page.getByText("You're on the waitlist!")).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByRole("link", { name: "Return to Login" })).toBeVisible();

    await context.close();
  });

  test("already-on-waitlist email shows correct message", async ({ browser }) => {
    const email = `e2e-waitlist-${createId()}@reintersect.com`;
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    // First visit — adds to waitlist
    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/waitlist/);

    // Go back and try again
    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();

    await expect(page).toHaveURL(/\/auth\/waitlist/);
    await expect(page.getByText("already on our waitlist")).toBeVisible();

    await context.close();
  });

  test("accepted waitlist user can sign in", async ({ browser }) => {
    const email = `e2e-waitlist-${createId()}@reintersect.com`;
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    // First, trigger waitlist creation via the auth flow
    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/waitlist/);

    // Accept the waitlist entry via test API
    await acceptTestWaitlist(email);

    // Now the user should be able to proceed past the waitlist check
    await page.goto("/auth");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();

    // Should go to OTP page (not waitlist), meaning the waitlist check passed
    await expect(page).toHaveURL(/\/auth\/otp/);

    // Complete login with test OTP
    await completeOTP(page);

    // New user with no name should land on onboarding
    await expect(page).toHaveURL(/\/onboarding\/you/);

    await context.close();
  });

  test("mixed-case email is treated the same as lowercase", async ({ browser }) => {
    const id = createId();
    const mixedCaseEmail = `E2E-Waitlist-${id}@Reintersect.COM`;
    const lowerCaseEmail = mixedCaseEmail.toLowerCase();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    // First visit with mixed-case email — adds to waitlist
    await page.goto("/auth");
    await page.getByLabel("Email").fill(mixedCaseEmail);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/waitlist/);
    await expect(page.getByText("You're on the waitlist!")).toBeVisible();

    // Second visit with ALL LOWERCASE — should detect "already on waitlist"
    await page.goto("/auth");
    await page.getByLabel("Email").fill(lowerCaseEmail);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/waitlist/);
    await expect(page.getByText("already on our waitlist")).toBeVisible();

    await context.close();
  });

  test("accepted waitlist user can sign in with different casing", async ({ browser }) => {
    const id = createId();
    const mixedCaseEmail = `E2E-Waitlist-${id}@Reintersect.COM`;
    const lowerCaseEmail = `e2e-waitlist-${id}@reintersect.com`;
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    // Create waitlist entry with mixed-case email
    await page.goto("/auth");
    await page.getByLabel("Email").fill(mixedCaseEmail);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/waitlist/);

    // Accept the waitlist entry using the lowercase version
    await acceptTestWaitlist(lowerCaseEmail);

    // Log in with the original mixed-case email
    await page.goto("/auth");
    await page.getByLabel("Email").fill(mixedCaseEmail);
    await page.getByRole("button", { name: "Continue", exact: true }).click();

    // Should reach OTP page — both waitlist.add and sendVerificationOTP passed
    await expect(page).toHaveURL(/\/auth\/otp/);

    // Complete login with test OTP
    await completeOTP(page);

    // New user lands on onboarding
    await expect(page).toHaveURL(/\/onboarding\/you/);

    await context.close();
  });
});
