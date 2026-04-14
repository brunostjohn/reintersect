import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

interface CompleteStripeCheckoutInfo {
  page: Page;
  cardNumber?: string;
  expiry?: string;
  cvc?: string;
  cardholderName?: string;
  zip?: string;
  saveInfo?: boolean;
}

/** Completes Stripe's hosted checkout page with a test card.
 *  Expects the page to be on /auth/no-subscription.
 *  After completion, the page redirects to /?subscribed=true. */
export const completeStripeCheckout = async ({
  page,
  cardNumber = "4242424242424242",
  expiry = "1230",
  cvc = "123",
  cardholderName = "Test User",
  zip = "10001",
  saveInfo = false,
}: CompleteStripeCheckoutInfo) => {
  await page.waitForURL(/checkout\.stripe\.com/);

  // Select the Card payment method (not always open by default)
  const cardRadio = page.getByRole("radio", { name: "Card" });
  await cardRadio.click({ force: true });

  // Wait for card fields to render (Stripe hosted checkout uses inline fields, not iframes)
  const cardNumberField = page.getByRole("textbox", { name: "Card number" });
  await expect(cardNumberField).toBeVisible({ timeout: 10_000 });

  // Card number
  await cardNumberField.fill(cardNumber);

  // Expiry
  await page.getByRole("textbox", { name: "Expiration" }).fill(expiry);

  // CVC
  await page.getByRole("textbox", { name: "CVC" }).fill(cvc);

  // Cardholder name
  const cardholderNameField = page.getByRole("textbox", { name: "Cardholder name" });
  await expect(cardholderNameField).toBeVisible();
  await cardholderNameField.fill(cardholderName);

  // ZIP code
  const zipField = page.getByRole("textbox", { name: "ZIP" });
  await expect(zipField).toBeVisible();
  await zipField.fill(zip);

  // Uncheck "Save my information" to skip the phone number requirement
  const saveInfoCheckbox = page.getByRole("checkbox", {
    name: "Save my information for faster checkout",
  });

  await expect(saveInfoCheckbox).toBeVisible();
  await saveInfoCheckbox.scrollIntoViewIfNeeded();
  await saveInfoCheckbox.setChecked(saveInfo, { force: true });

  // Submit payment
  await page.getByRole("button", { name: /subscribe/i }).click();

  // Wait for redirect back to app through Better Auth's /auth/subscription/success handler
  await page.waitForURL(/\?subscribed=true/, { timeout: 30_000 });
};
