import type { Browser, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { createTestBareUser, formatInviteUrl, getTestInviteByEmail } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";
import { getCurrentWorkspaceName } from "$e2e/fixtures/workspace";

const TEST_OTP = "111111";
const inviteEntryState = async (page: Page) => {
  const continueButton = page.getByRole("button", { name: "Continue", exact: true });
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
 *  and asserts we land on /onboarding/you. Returns page + context for the test.
 *  Pass an email to control the domain the new account signs up with. */
export const loginAsBareUser = async (browser: Browser, email?: string) => {
  const bareUser = await createTestBareUser(email);
  const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
  const page = await context.newPage();

  await page.goto("/auth");
  await loginViaOTP(page, bareUser.email);
  await expect(page).toHaveURL(/\/onboarding\/you/, { timeout: 30_000 });

  return { page, context, email: bareUser.email };
};

/** Opens a fresh browser context on /auth and requests a sign-in code for an email that has
 *  no user row yet. Nothing is written first, so a workspace that claimed the email's domain
 *  is what admits it past the waitlist. Stops on /auth/otp so callers can assert the join
 *  badge before entering the code. */
export const requestOTPForNewEmail = async (browser: Browser, email: string) => {
  const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
  const page = await context.newPage();

  await page.goto("/auth");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForURL("/auth/otp");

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
  await page.getByRole("button", { name: "Continue", exact: true }).click();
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
  await expect(page).toHaveURL(/\/onboarding\/you/, { timeout: 30_000 });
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
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  return { firstName, lastName };
};

/** Clicks the "Skip for now" ghost action on an onboarding step and waits for the next path. */
export const skipOnboardingStep = async (page: Page, nextPath: RegExp | string) => {
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(nextPath, { timeout: 30_000 });
};

/** Waits for the segmented rail to report the given position. A member's rail stays a
 *  placeholder until the role arrives from Zero, so this is how a step becomes actionable. */
export const expectOnboardingStep = async (page: Page, position: number, total: number) => {
  await expect(page.getByText(`Step ${position} of ${total}`)).toBeVisible({ timeout: 30_000 });
};

/** Walks the joiner steps from /onboarding/plan through tools and out of onboarding, and
 *  waits for the app shell to name the joined workspace so callers do not race Zero's first
 *  sync for the new membership. */
export const completeJoinerOnboarding = async (page: Page) => {
  await expect(page).toHaveURL(/\/onboarding\/plan/, { timeout: 30_000 });

  await expectOnboardingStep(page, 2, 3);
  await skipOnboardingStep(page, /\/onboarding\/tools/);

  await expectOnboardingStep(page, 3, 3);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/onboarding"));
  if (new URL(page.url()).pathname.startsWith("/auth")) return;

  await expect(getCurrentWorkspaceName(page)).toBeVisible({ timeout: 30_000 });
};

/** Claims the signed-in user's email domain on /onboarding/domain and moves on to the team step. */
const claimDomainStep = async (page: Page) => {
  await expect(page.getByRole("switch", { name: /^Let anyone with @/ })).toBeChecked();
  await page.getByRole("button", { name: "Claim domain" }).click();
  await expect(page.getByText("joins automatically")).toBeVisible();

  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/onboarding\/team/, { timeout: 30_000 });
};

interface CompleteWorkspaceSetupInfo {
  page: Page;
  name?: string;
  logo?: string;
  claimDomain?: boolean;
  finishInviteStep?: boolean;
}
/** Fills the /onboarding/workspace form and walks the owner steps: you, workspace, domain,
 *  team, tools and plan, landing in the General circle.
 *  Optionally uploads a workspace logo (absolute path to an image file).
 *  With `claimDomain`, the domain step claims the signed-in user's email domain instead of
 *  skipping it. With `finishInviteStep` off, the walk stops on the team step so the caller
 *  can drive the invite form. */
export const completeWorkspaceSetup = async ({
  page,
  name = `E2E Workspace ${shortId()}`,
  logo,
  claimDomain = false,
  finishInviteStep = true,
}: CompleteWorkspaceSetupInfo) => {
  await expect(page).toHaveURL(/\/onboarding\/workspace/, { timeout: 30_000 });

  if (logo) {
    await uploadAndCropImage(page, logo);
  }

  await page.getByLabel("Your workspace's name").fill(name);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/onboarding\/domain/, { timeout: 30_000 });

  if (claimDomain) {
    await claimDomainStep(page);
  } else {
    await skipOnboardingStep(page, /\/onboarding\/team/);
  }

  if (!finishInviteStep) return { name };

  await skipOnboardingStep(page, /\/onboarding\/tools/);
  await skipOnboardingStep(page, /\/onboarding\/plan/);
  await skipOnboardingStep(page, "/circles/general");

  return { name };
};

interface AcceptOrgInviteInfo {
  page: Page;
  email: string;
  firstName?: string;
  lastName?: string;
}
/** Follows an invite link, logs in via OTP, completes profile onboarding if needed, walks the
 *  joiner steps the join hands off to, and lands on the home page. Handles both new users
 *  (no name) and existing users. Returns the profile names used. */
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
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL("/auth/otp");
    await completeOTP(page);
  }

  // After OTP, new users land on /onboarding/you, existing users go to /onboarding/join-workspace
  // or through the normal org/subscription pickers.
  let profile = { firstName: firstName ?? "", lastName: lastName ?? "" };
  await page.waitForURL(
    /\/(onboarding\/(you|join-workspace|plan)|auth\/(pick-org|no-subscription))?$/,
  );

  if (page.url().includes("/onboarding/you")) {
    profile = await completeProfileSetup({ page, firstName, lastName });
    await page.waitForURL(
      /\/(onboarding\/(join-workspace|plan)|auth\/(pick-org|no-subscription))?$/,
    );
  }

  if (page.url().includes("/onboarding/join-workspace")) {
    await expect(page.getByRole("button", { name: "Join workspace" })).toBeVisible();
    await page.getByRole("button", { name: "Join workspace" }).click();
    await page.waitForURL(/\/(onboarding\/plan|auth\/no-subscription)?$/);
  }

  if (page.url().includes("/auth/pick-org")) {
    // Wait for org list to load, then pick the first org button (not the sign-out button)
    await expect(page.getByText("Please pick an organisation")).toBeVisible();
    await page.locator("button.group").first().click();
    await page.waitForURL(/\/(onboarding\/plan|auth\/no-subscription)?$/);
  }

  if (page.url().includes("/onboarding/plan")) {
    await completeJoinerOnboarding(page);
  }

  await page.goto("/");
  await expect(page).toHaveURL(/\/(auth\/no-subscription)?$/, { timeout: 30_000 });

  return { ...profile };
};
