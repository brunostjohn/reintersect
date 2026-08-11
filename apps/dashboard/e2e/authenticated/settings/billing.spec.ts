import { expect } from "@playwright/test";
import {
  completeProfileSetup,
  completeStripeCheckout,
  completeWorkspaceSetup,
  createTestUser,
  createTestWorkspace,
  loginAsBareUser,
  makeCircleThroughUI,
  makePostThroughUI,
  markWorkspaceStripeSubscriptionActive,
  setUserWorkspaceTrialDaysRemaining,
  test,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { loginAs } from "$e2e/fixtures/users";

test.describe("billing trials", () => {
  test("trial plan card opens the subscription signup page", async ({ browser }) => {
    const workspace = await createTestWorkspace();
    const user = await createTestUser({ organizationId: workspace.id, role: "owner" });

    const page = await loginAs(browser, user.email);
    await waitForCircleSidebar(page);

    await page.goto("/settings/workspace/billing");
    await expect(page.getByText("Cartographer Trial")).toBeVisible();

    await page.getByRole("link", { name: "Start subscription" }).click();

    await expect(page).toHaveURL(/\/settings\/workspace\/billing\/subscribe/);
    await expect(page.getByText("Your workspace trial is still active")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();

    await page.context().close();
    await user.deleteUser();
    await workspace.deleteWorkspace();
  });

  test("trial ending warning can start a paid workspace subscription", async ({ browser }) => {
    test.slow();

    const { page, context, email } = await loginAsBareUser(browser);
    await completeProfileSetup({ page });
    await completeWorkspaceSetup({ page });
    await expect(page).toHaveURL("/");
    await waitForCircleSidebar(page);
    const { organizationId } = await setUserWorkspaceTrialDaysRemaining(email, 2);
    await page.reload({ waitUntil: "load" });
    await waitForCircleSidebar(page);

    await expect(page.getByText("Trial ending soon")).toBeVisible();
    await page.getByRole("link", { name: "Start subscription" }).click();

    await expect(page).toHaveURL(/\/settings\/workspace\/billing\/subscribe/);
    await page.getByRole("button", { name: "Continue" }).click();

    await completeStripeCheckout({ page });
    await expect(page).toHaveURL(/\/settings\/workspace\/billing\?subscribed=true/);
    await markWorkspaceStripeSubscriptionActive(organizationId);
    await page.reload({ waitUntil: "load" });

    await expect(page.getByText("Cartographer Trial")).toBeHidden({ timeout: 20_000 });
    await expect(page.getByText(/Billed annually/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Go to Stripe" })).toBeVisible();

    await page.goto("/");
    await waitForCircleSidebar(page);
    await expect(page.getByText("Trial ending soon")).toBeHidden();

    const circle = await makeCircleThroughUI({ page });
    const post = await makePostThroughUI({
      page,
      circle: circle.slug,
      postTitle: "Paid trial conversion post",
      postContent: "Paid workspaces can still create conversations after subscribing from a trial.",
    });

    await post.deletePost();
    await circle.deleteCircle();

    await context.close();
  });
});
