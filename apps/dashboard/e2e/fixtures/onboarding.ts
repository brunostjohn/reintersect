import type { Browser, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { createTestBareUser, formatInviteUrl, getTestInviteByEmail } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";

const TEST_OTP = "111111";
const inviteEntryState = async (page: Page) => {
  const continueButton = page.getByRole("button", { name: "Continue" });
  const signOutAndContinueButton = page.getByRole("button", { name: "Sign out and continue" });

  await expect
    .poll(async () => {
      if (page.url().includes("/onboarding/join-workspace")) return "join-workspace";
      if (await continueButton.isVisible()) return "login";
      if (await signOutAndContinueButton.isVisible()) return "wrong-account";
      return "loading";
    })
    .not.toBe("loading");

  if (await signOutAndContinueButton.isVisible()) return "wrong-account";
  if (page.url().includes("/onboarding/join-workspace")) return "join-workspace";
  return "login";
};

/** Creates a bare user, opens a fresh browser context, logs in via OTP,
 *  and asserts we land on /onboarding/you. Returns page + context for the test. */
export const loginAsBareUser = async (browser: Browser) => {
  const { email } = await createTestBareUser();
  const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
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

interface CompleteProfileSetupInfo {
  page: Page;
  firstName?: string;
  lastName?: string;
  image?: string;
}
/** Fills the /onboarding/you profile form and submits.
 *  Waits for form inputs to be enabled before filling.
 *  Optionally uploads a profile image (absolute path to an image file). */
export const completeProfileSetup = async ({
  page,
  firstName = shortId(),
  lastName = shortId(),
  image,
}: CompleteProfileSetupInfo) => {
  await expect(page).toHaveURL(/\/onboarding\/you/);
  await expect(page.getByLabel("Your first name")).toBeEnabled();
  await expect(page.getByLabel("Your last name")).toBeEnabled();

  // Svelte Forms can't handle us clicking things 5ms after page load.
  // Poverty.
  await page.waitForTimeout(200);

  if (image) {
    await uploadAndCropImage(page, image);
  }

  await page.getByLabel("Your first name").fill(firstName);
  await page.getByLabel("Your last name").fill(lastName);
  await page.getByRole("button", { name: "Continue" }).click();
  return { firstName, lastName };
};

interface CompleteWorkspaceSetupInfo {
  page: Page;
  name?: string;
  logo?: string;
  finishInviteStep?: boolean;
}
/** Fills the /onboarding/workspace form and submits.
 *  Optionally uploads a workspace logo (absolute path to an image file). */
export const completeWorkspaceSetup = async ({
  page,
  name = `E2E Workspace ${shortId()}`,
  logo,
  finishInviteStep = true,
}: CompleteWorkspaceSetupInfo) => {
  await expect(page).toHaveURL(/\/onboarding\/workspace/);

  if (logo) {
    await uploadAndCropImage(page, logo);
  }

  await page.getByLabel("Your workspace's name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/onboarding\/invite-team/);

  if (finishInviteStep) {
    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page).toHaveURL("/");
  }

  return { name };
};

interface AcceptOrgInviteInfo {
  page: Page;
  email: string;
  firstName?: string;
  lastName?: string;
}
/** Follows an invite link, logs in via OTP, completes profile onboarding if needed,
 *  and lands on the home page. Handles both new users (no name) and existing users.
 *  Returns the profile names used. */
export const acceptOrgInvite = async ({
  page,
  email,
  firstName = shortId(),
  lastName = shortId(),
}: AcceptOrgInviteInfo) => {
  const invite = await getTestInviteByEmail(email);
  await page.goto(formatInviteUrl(invite.id, invite.email));

  const entryState = await inviteEntryState(page);
  if (entryState === "wrong-account") {
    throw new Error("Invite is for a different signed-in account.");
  }

  if (entryState === "login") {
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("/auth/otp");
    await completeOTP(page);
  }

  // After OTP, new users land on /onboarding/you, existing users go to /onboarding/join-workspace
  // or through the normal org/subscription pickers.
  let profile = { firstName: firstName ?? "", lastName: lastName ?? "" };
  await page.waitForURL(/\/(onboarding\/(you|join-workspace)|auth\/(pick-org|no-subscription))?$/);

  if (page.url().includes("/onboarding/you")) {
    profile = await completeProfileSetup({ page, firstName, lastName });
    await page.waitForURL(/\/(onboarding\/join-workspace|auth\/(pick-org|no-subscription))?$/);
  }

  if (page.url().includes("/onboarding/join-workspace")) {
    await expect(page.getByRole("button", { name: "Join workspace" })).toBeVisible();
    await page.getByRole("button", { name: "Join workspace" }).click();
    await page.waitForURL(/\/(auth\/no-subscription)?$/);
  }

  if (page.url().includes("/auth/pick-org")) {
    // Wait for org list to load, then pick the first org button (not the sign-out button)
    await expect(page.getByText("Please pick an organisation")).toBeVisible();
    await page.locator("button.group").first().click();
    await page.waitForURL(/\/(auth\/no-subscription)?$/);
  }

  await expect(page).toHaveURL(/\/(auth\/no-subscription)?$/);

  return { ...profile };
};
