import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import {
  acceptOrgInvite,
  completeOTP,
  createTestInvite,
  expireTestInvite,
  formatInviteUrl,
  shortId,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { inviteMemberToWorkspace } from "$e2e/fixtures/settings";
import { test } from "$e2e/fixtures/users";

test.describe("invite flows", () => {
  test("accept invite shows org info and completes login", async ({ browser }) => {
    const email = `e2e-${createId()}@reintersect.com`;
    const invite = await createTestInvite({ email });

    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto(formatInviteUrl(invite.id, invite.email));

    // Should show org info from the invite
    await expect(page.getByText("invited to join")).toBeVisible();

    // Email should be pre-filled
    await expect(page.getByLabel("Email")).toHaveValue(email);

    // Continue through OTP
    await page.getByRole("button", { name: "Continue" }).click();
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
    await expect(page.getByRole("button", { name: "Continue" })).not.toBeVisible();

    // "Go back" button should be visible
    await expect(page.getByText("Go back")).toBeVisible();

    await context.close();
  });

  test("missing invite ID redirects to /auth with error", async ({ page }) => {
    await page.goto("/auth/accept-invite");

    await expect(page).toHaveURL(/\/auth\?er=noinvite/);
    await expect(page.getByText("Invalid invitation link")).toBeVisible();
  });

  test("mismatched email gets sent to waitlist", async ({ browser }) => {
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
    await page.getByRole("button", { name: "Continue" }).click();

    // The wrong email has no invite and no access — should land on waitlist
    await expect(page).toHaveURL(/\/auth\/waitlist/);

    await context.close();
  });
  test("admin invites member from settings and invitee can completes onboarding", async ({
    adminPage,
    browser,
  }) => {
    const inviteeEmail = `e2e-${shortId()}@reintersect.com`;

    // Admin opens workspace members and invites a new user
    await inviteMemberToWorkspace({ page: adminPage, email: inviteeEmail });

    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await acceptOrgInvite({ page, email: inviteeEmail });

    await context.close();
  });

  test("invitee joins as member from onboarding and completes onboarding", async ({
    adminPage,
    browser,
  }) => {
    const inviteeEmail = `e2e-${shortId()}@reintersect.com`;

    await inviteMemberToWorkspace({ page: adminPage, email: inviteeEmail });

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
