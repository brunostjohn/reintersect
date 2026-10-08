import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import {
  acceptOrgInvite,
  completeJoinerOnboarding,
  completeOTP,
  completeProfileSetup,
  createTestInvite,
  createTestUser,
  createTestUserWithoutWorkspace,
  expireTestInvite,
  formatInviteUrl,
  loginViaOTP,
  shortId,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { test } from "$e2e/fixtures/users";

test.describe("invite flows", () => {
  test("accept invite shows org info and completes login", async ({ browser }) => {
    const email = `e2e-${createId()}@reintersect.com`;
    const invite = await createTestInvite({ email });

    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto(formatInviteUrl(invite.id, invite.email));

    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();

    // Email should be pre-filled
    await expect(page.getByLabel("Email")).toHaveValue(email);

    // Continue through OTP
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL("/auth/otp");
    await completeOTP(page);

    // New user with no name should go to onboarding
    await expect(page).toHaveURL(/\/onboarding\/you/);

    await context.close();
  });

  test("expired invite shows expiration message and hides form", async ({ browser }) => {
    const email = `e2e-${createId()}@reintersect.com`;
    const invite = await createTestInvite({ email });
    await expireTestInvite(invite.id);

    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto(formatInviteUrl(invite.id, invite.email));

    await expect(
      page.getByText("This invitation has expired. Please ask the inviter to send you a new one."),
    ).toBeVisible();

    // Form fields should be hidden when expired
    await expect(page.getByLabel("Email")).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Continue", exact: true })).not.toBeVisible();

    // "Go back" button should be visible
    await expect(page.getByText("Go back")).toBeVisible();

    await context.close();
  });

  test("missing invite ID redirects to /auth with error", async ({ page }) => {
    await page.goto("/auth/accept-invite");

    await expect(page).toHaveURL(/\/auth\?er=noinvite/);
    await expect(page.getByText("Invalid invitation link")).toBeVisible();
  });

  test("mismatched email signs in as a new account without joining", async ({ browser }) => {
    const invitedEmail = `e2e-${createId()}@reintersect.com`;
    const wrongEmail = `e2e-${createId()}@reintersect.com`;
    const invite = await createTestInvite({ email: invitedEmail });

    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto(formatInviteUrl(invite.id, invite.email));

    // Email should be pre-filled with the invited email
    await expect(page.getByLabel("Email")).toHaveValue(invitedEmail);

    // Clear and enter a different email
    await page.getByLabel("Email").fill(wrongEmail);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL("/auth/otp");
    await completeOTP(page);

    await completeProfileSetup({ page });
    await expect(page).toHaveURL(/\/onboarding\/workspace/, { timeout: 30_000 });
    await expect(page.getByLabel("Invite code")).toBeVisible();

    await context.close();
  });

  test("logged-in matching user accepts invite without OTP", async ({ browser }) => {
    const user = await createTestUserWithoutWorkspace();
    const inviter = await createTestUser({
      firstName: "Austin",
      lastName: "Powers",
      role: "admin",
    });
    const invite = await createTestInvite({ email: user.email, inviterId: inviter.userId });
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await loginViaOTP(page, user.email);
    await expect(page).toHaveURL(/\/onboarding\/workspace/);

    await page.goto(formatInviteUrl(invite.id, invite.email));

    await expect(page).toHaveURL(/\/onboarding\/join-workspace/);
    await expect(page.getByRole("heading", { name: "Reintersect" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Join workspace" })).toBeVisible();
    await expect(page.getByTestId("joinWorkspaceOrg")).toContainText("Reintersect");
    await expect(page.getByText("Austin invited you to join their workspace")).toBeVisible();
    await expect(page.getByLabel("Email")).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Create my own" })).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Use a different account" })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/onboarding\/join-workspace/);
    await expect(page.getByRole("button", { name: "Join workspace" })).toBeVisible();
    await expect(page.getByText("Austin invited you to join their workspace")).toBeVisible();

    await page.getByRole("button", { name: "Join workspace" }).click();
    await completeJoinerOnboarding(page);

    await page.goto("/");
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: "Switch workspace" })).toContainText(
      "Reintersect",
    );

    await context.close();
    await user.deleteUser();
    await inviter.deleteUser();
  });

  test("join workspace page lets the current user sign out", async ({ browser }) => {
    const user = await createTestUserWithoutWorkspace();
    const invite = await createTestInvite({ email: user.email });
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await loginViaOTP(page, user.email);
    await expect(page).toHaveURL(/\/onboarding\/workspace/);

    await page.goto(formatInviteUrl(invite.id, invite.email));
    await expect(page).toHaveURL(/\/onboarding\/join-workspace/);

    await page.getByRole("button", { name: "Use a different account" }).click();

    await expect(page).toHaveURL(/\/auth/);

    await context.close();
    await user.deleteUser();
  });

  test("logged-in mismatched user is prompted to sign out before accepting invite", async ({
    browser,
  }) => {
    const invitedEmail = `e2e-${shortId()}@reintersect.com`;
    const wrongUser = await createTestUser();
    const invite = await createTestInvite({ email: invitedEmail });
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await loginViaOTP(page, wrongUser.email);
    await expect(page).toHaveURL("/");

    await page.goto(formatInviteUrl(invite.id, invite.email));

    await expect(page.getByText("Workspace invitation")).toBeVisible();
    await expect(page.getByText("This invitation is for a different account.")).toBeVisible();
    await expect(page.getByText(invitedEmail)).not.toBeVisible();
    await expect(page.getByText(wrongUser.email)).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Accept invite" })).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out and continue" })).toBeVisible();

    await page.getByRole("button", { name: "Sign out and continue" }).click();

    await expect(page.getByLabel("Email")).toHaveValue(invitedEmail);

    await context.close();
    await wrongUser.deleteUser();
  });

  test("signed-out invitee can complete onboarding from an invite", async ({ browser }) => {
    const inviteeEmail = `e2e-${shortId()}@reintersect.com`;
    await createTestInvite({ email: inviteeEmail });

    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await acceptOrgInvite({ page, email: inviteeEmail });

    await context.close();
  });

  test("invitee joins as member from onboarding and completes onboarding", async ({ browser }) => {
    const inviteeEmail = `e2e-${shortId()}@reintersect.com`;
    await createTestInvite({ email: inviteeEmail });

    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await acceptOrgInvite({
      page,
      email: inviteeEmail,
    });

    await expect(page).toHaveURL("/");
    await expect(
      page.getByRole("button", { name: "Switch workspace" }).getByText("Reintersect"),
    ).toBeVisible();

    await context.close();
  });
});
