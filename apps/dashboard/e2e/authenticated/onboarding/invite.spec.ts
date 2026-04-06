import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import {
  acceptOrgInvite,
  completeOTP,
  createTestInvite,
  expireTestInvite,
  formatInviteUrl,
  getTestInviteByEmail,
} from "$e2e/fixtures";
import {
  findMemberRow,
  inviteMemberToWorkspace,
  openWorkspaceMembers,
} from "$e2e/fixtures/settings";
import { test } from "$e2e/fixtures/users";

test.describe("invite flows", () => {
  test("accept invite shows org info and completes login", async ({ browser }) => {
    const email = `e2e-${createId()}@reintersect.com`;
    const invite = await createTestInvite({ email });

    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(formatInviteUrl(invite));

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
    await expireTestInvite({ id: invite.id });

    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(formatInviteUrl(invite));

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

    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(formatInviteUrl(invite));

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
    const inviteeEmail = `e2e-${createId()}@reintersect.com`;

    // Admin opens workspace members and invites a new user
    await openWorkspaceMembers(adminPage);
    await inviteMemberToWorkspace({ page: adminPage, email: inviteeEmail });

    // Look up the invite via test API and accept it through the full flow
    const invite = await getTestInviteByEmail({ email: inviteeEmail });

    const context = await browser.newContext();
    const page = await context.newPage();

    await acceptOrgInvite({
      page,
      invite: { id: invite.id, email: inviteeEmail },
    });

    await context.close();
  });

  test("invitee invites as member from onboarding and completes onboarding", async ({
    adminPage,
    browser,
  }) => {
    const inviteeEmail = `e2e-${createId()}@reintersect.com`;

    // Admin opens workspace members and invites a new user as admin
    await openWorkspaceMembers(adminPage);
    await inviteMemberToWorkspace({ page: adminPage, email: inviteeEmail, role: "Admin" });

    // Look up the invite via test API and accept it through the full flow
    const invite = await getTestInviteByEmail({ email: inviteeEmail });

    const context = await browser.newContext();
    const page = await context.newPage();

    await acceptOrgInvite({
      page,
      invite: { id: invite.id, email: inviteeEmail },
    });

    // Verify invitee is a admin
    await openWorkspaceMembers(page);
    const row = findMemberRow(page, inviteeEmail);
    await expect(row).toBeVisible();
    await expect(row.getByRole("cell").nth(2).locator("button").first()).toContainText("Admin");

    await context.close();
  });
});
