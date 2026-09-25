import type { Browser, Page } from "@playwright/test";
import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import { createTestInvite, formatInviteUrl, waitForCircleSidebar } from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { test } from "$e2e/fixtures/users";

const GOOGLE_COMPLETE_PATH = "/auth/google/complete";
const INVITE_ID_KEY = "reintersect::googleInviteId";

interface SocialSignInBody {
  provider: string;
  callbackURL: string;
  errorCallbackURL: string;
}

const openSignedOutPage = async (browser: Browser) => {
  const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
  const page = await context.newPage();

  return { context, page };
};

const interceptSocialSignIn = async (page: Page) => {
  const { promise, resolve } = Promise.withResolvers<SocialSignInBody>();

  await page.route("**/auth/sign-in/social", async (route) => {
    resolve(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ redirect: false }),
    });
  });

  return promise;
};

const clickGoogleAndCapture = async (page: Page) => {
  const body = interceptSocialSignIn(page);
  const googleButton = page.getByRole("button", { name: "Continue with Google" });

  await googleButton.click();

  const captured = await body;

  expect(captured.provider).toBe("google");
  expect(captured.callbackURL.endsWith(GOOGLE_COMPLETE_PATH)).toBe(true);
  expect(captured.errorCallbackURL.endsWith(GOOGLE_COMPLETE_PATH)).toBe(true);
  await expect(googleButton).toBeDisabled();
};

const readInviteKey = (page: Page) =>
  page.evaluate((key) => sessionStorage.getItem(key), INVITE_ID_KEY);

test.describe("Google sign-in", () => {
  test("waitlist error lands on the waitlist page", async ({ browser }) => {
    const { context, page } = await openSignedOutPage(browser);

    try {
      await page.goto(`${GOOGLE_COMPLETE_PATH}?error=waitlist_required`);

      await expect(page).toHaveURL(/\/auth\/waitlist$/u);
      await expect(page.getByRole("heading", { name: "You're on the waitlist!" })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("generic OAuth error returns to sign-in with a toast", async ({ browser }) => {
    const { context, page } = await openSignedOutPage(browser);

    try {
      await page.goto(`${GOOGLE_COMPLETE_PATH}?error=access_denied`);

      await expect(page.getByText("Couldn't sign in with Google. Please try again.")).toBeVisible();
      await expect(page).toHaveURL(/\/auth$/u);
    } finally {
      await context.close();
    }
  });

  test("unverified Google email returns to sign-in with a toast", async ({ browser }) => {
    const { context, page } = await openSignedOutPage(browser);

    try {
      await page.goto(`${GOOGLE_COMPLETE_PATH}?error=unverified_google_email`);

      await expect(
        page.getByText(
          "Google hasn't verified that email address. Verify it with Google, or sign in with a one-time code instead.",
        ),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/auth$/u);
    } finally {
      await context.close();
    }
  });

  test("signed-in visitor finishes in the app", async ({ userPage }) => {
    await userPage.goto(GOOGLE_COMPLETE_PATH);

    await expect(userPage).not.toHaveURL(/\/auth(\/|$)/u);
    await waitForCircleSidebar(userPage);
  });

  test("invite flow button remembers the invite and starts Google sign-in", async ({ browser }) => {
    const invite = await createTestInvite({ email: `e2e-${createId()}@reintersect.com` });
    const { context, page } = await openSignedOutPage(browser);

    try {
      await page.goto(formatInviteUrl(invite.id, invite.email));
      await clickGoogleAndCapture(page);

      expect(await readInviteKey(page)).toBe(invite.id);
    } finally {
      await context.close();
    }
  });

  test("sign-in page button starts Google sign-in without an invite", async ({ browser }) => {
    const { context, page } = await openSignedOutPage(browser);

    try {
      await page.goto("/auth");
      await clickGoogleAndCapture(page);

      expect(await readInviteKey(page)).toBeNull();
    } finally {
      await context.close();
    }
  });
});
