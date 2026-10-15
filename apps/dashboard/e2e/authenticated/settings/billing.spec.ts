import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  completeStripeCheckout,
  createTestUserWithoutWorkspace,
  createTestWorkspace,
  markWorkspaceStripeSubscriptionActive,
  shortId,
  isolatedTest as test,
} from "$e2e/fixtures";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  chatComposer,
  openCircleChat,
  sendChatMessage,
  streamMessage,
} from "$e2e/fixtures/circleChat";
import { expectCircleOpen, waitForAppStartup } from "$e2e/fixtures/circleSurface";

const GENERAL_CIRCLE = { url: "/circles/general" };

test.describe("billing trials", () => {
  test("trial plan card opens the subscription signup page", async ({ adminPage: page }) => {
    await page.goto("/settings/workspace/billing");
    await waitForAppStartup(page);
    await expect(page.getByText("Cartographer Trial")).toBeVisible();

    await page.getByRole("link", { name: "Start subscription" }).click();

    await expect(page).toHaveURL(/\/settings\/workspace\/billing\/subscribe/);
    await expect(page.getByText("Your workspace trial is still active")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  test("trial ending warning can start a paid workspace subscription", async ({
    browser,
    playwright,
  }) => {
    test.slow();

    const user = await createTestUserWithoutWorkspace();
    const session = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: user.email,
    });
    const workspace = await createTestWorkspace({
      provisioning: { session, type: "better-auth" },
      trialDays: 2,
    });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: await session.requestContext.storageState(),
    });
    const page = await context.newPage();

    try {
      await page.goto(GENERAL_CIRCLE.url, { waitUntil: "load" });
      await expectCircleOpen({ page, name: "General", chatCircle: true });
      await expect(page.getByText("Trial ending soon")).toBeVisible();
      await page.getByRole("link", { name: "Start subscription" }).click();

      await expect(page).toHaveURL(/\/settings\/workspace\/billing\/subscribe/);
      await page.getByRole("button", { name: "Continue" }).click();

      await completeStripeCheckout({ page });
      await expect(page).toHaveURL(/\/settings\/workspace\/billing\?subscribed=true/);
      await markWorkspaceStripeSubscriptionActive(workspace.id);
      await page.reload({ waitUntil: "load" });

      await expect(page.getByText("Cartographer Trial")).toBeHidden({ timeout: 20_000 });
      await expect(page.getByText(/Billed annually/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Go to Stripe" })).toBeVisible();

      await openCircleChat({ page, circle: GENERAL_CIRCLE });
      await expectCircleOpen({ page, name: "General", chatCircle: true });
      await expect(page.getByText("Trial ending soon")).toBeHidden();

      const message = `Paid workspaces can still write after subscribing ${shortId()}`;
      await sendChatMessage({ composer: chatComposer(page), text: message });
      await expect(streamMessage(page, message)).toBeVisible();
      await awaitServerMutations(page);

      await openCircleChat({ page, circle: GENERAL_CIRCLE });
      await expect(streamMessage(page, message)).toBeVisible({ timeout: 30_000 });
    } finally {
      await context.close();
      await signOutAuthenticatedSession(session.requestContext);
      await workspace.deleteWorkspace();
      await user.deleteUser();
    }
  });
});
