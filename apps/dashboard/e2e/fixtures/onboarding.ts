import type { Browser, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures/shortId";
import { createTestBareUser, formatInviteUrl, getTestInviteByEmail } from "$e2e/fixtures/testUser";

const TEST_OTP = "111111";

/** Creates a bare user, opens a fresh browser context, logs in via OTP,
 *  and asserts we land on /onboarding/you. Returns page + context for the test. */
export const loginAsBareUser = async (browser: Browser) => {
  const { email } = await createTestBareUser();
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto("/auth");
  await loginViaOTP(page, email);
  await expect(page).toHaveURL(/\/onboarding\/you/);

  return { page, context, email };
};

/** Enters the test OTP code on the /auth/otp page. Assumes the page is already on /auth/otp. */
export const completeOTP = async (page: Page) => {
  await page.locator("[data-pin-input-input]").fill(TEST_OTP);
};

/** Fills the login form at /auth with the given email and navigates through OTP.
 *  Assumes the page is on /auth or a page with the login form. */
export const loginViaOTP = async (page: Page, email: string) => {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("/auth/otp");
  await completeOTP(page);
};

/** Uploads an image via the ImageCropper component and completes the crop dialog.
 *  The page must have a visible `input[type="file"][accept="image/*"]` element. */
export const uploadAndCropImage = async (page: Page, imagePath: string) => {
  const fileInput = page.locator('input[type="file"][accept="image/*"]');
  await fileInput.setInputFiles(imagePath);
  const cropButton = page.getByRole("button", { name: "Crop" });
  await expect(cropButton).toBeVisible();
  await cropButton.click();
  await expect(cropButton).toBeHidden();
};

/** Fills the /onboarding/you profile form and submits.
 *  Waits for form inputs to be enabled before filling.
 *  Optionally uploads a profile image (absolute path to an image file). */
export const completeProfileSetup = async (
  page: Page,
  {
    firstName = shortId(),
    lastName = shortId(),
    image,
  }: { firstName?: string; lastName?: string; image?: string } = {},
) => {
  await expect(page).toHaveURL(/\/onboarding\/you/);

  // Let form hydrate
  await page.waitForTimeout(200);
  await expect(page.getByLabel("Your first name")).toBeEnabled();
  await expect(page.getByLabel("Your last name")).toBeEnabled();

  if (image) {
    await uploadAndCropImage(page, image);
  }

  await page.getByLabel("Your first name").fill(firstName);
  await page.getByLabel("Your last name").fill(lastName);
  await page.getByRole("button", { name: "Continue" }).click();
  return { firstName, lastName };
};

/** Fills the /onboarding/workspace form and submits.
 *  Optionally uploads a workspace logo (absolute path to an image file). */
export const completeWorkspaceSetup = async (
  page: Page,
  { name = `E2E Workspace ${shortId()}`, logo }: { name?: string; logo?: string } = {},
) => {
  await expect(page).toHaveURL(/\/onboarding\/workspace/);

  if (logo) {
    await uploadAndCropImage(page, logo);
  }

  await page.getByLabel("Your workspace's name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  return { name };
};

/** Follows an invite link, logs in via OTP, completes profile onboarding if needed,
 *  and lands on the home page. Handles both new users (no name) and existing users.
 *  Returns the profile names used. */
export const acceptOrgInvite = async ({
  page,
  email,
  firstName,
  lastName,
}: {
  page: Page;
  email: string;
  firstName?: string;
  lastName?: string;
}) => {
  const invite = await getTestInviteByEmail({ email });
  await page.goto(formatInviteUrl(invite));

  await expect(page.getByText("invited to join")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(invite.email);

  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("/auth/otp");
  await completeOTP(page);

  // After OTP, new users land on /onboarding/you, existing users go to / or /auth/pick-org
  // (or /auth/no-subscription if the org has no active subscription)
  let profile = { firstName: firstName ?? "", lastName: lastName ?? "" };
  await page.waitForURL(/\/(onboarding\/you|auth\/(pick-org|no-subscription))?$/);

  if (page.url().includes("/onboarding/you")) {
    profile = await completeProfileSetup(page, { firstName, lastName });
    // After profile, YouForm routes to / (if orgs exist) or /onboarding/workspace.
    // AuthGuard at / may then redirect to /auth/pick-org or /auth/no-subscription.
    await page.waitForURL(/\/(auth\/(pick-org|no-subscription))?$/);
  }

  if (page.url().includes("/auth/pick-org")) {
    // Wait for org list to load, then click the first org button
    await expect(page.getByText("Please pick an organisation")).toBeVisible();
    await page.getByRole("button").filter({ hasNotText: "Sign out" }).first().click();
    await page.waitForURL(/\/(auth\/no-subscription)?$/);
  }

  await expect(page).toHaveURL(/\/(auth\/no-subscription)?$/);

  return { ...profile };
};
