import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  findInviteRow,
  inviteEmailsField,
  inviteMembersDialog,
  isolatedTest,
  openWorkspaceInvites,
  shortId,
  waitForSettingsReady,
} from "$e2e/fixtures";

const test = isolatedTest;

const cancelInvite = async (page: Page, email: string) => {
  const row = findInviteRow(page, email);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: `Actions for ${email}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Cancel invite", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Cancel invite?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel invite" }).click();
  await expect(row).toHaveCount(0);
};

test.describe("Settings — Workspace Invites", () => {
  test("regular members are redirected away from admin-only workspace settings", async ({
    userPage: page,
  }) => {
    for (const path of [
      "/settings/workspace",
      "/settings/workspace/billing",
      "/settings/workspace/members",
      "/settings/workspace/invites",
    ]) {
      await page.goto(path);
      await waitForSettingsReady(page);
      await expect(page).toHaveURL("/settings");
    }
  });

  test("the old invites and workspace profile URLs land on their new homes", async ({
    adminPage: page,
  }) => {
    await page.goto("/settings/workspace/invites?invite=true");
    await waitForSettingsReady(page);
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/settings/workspace/members" &&
        url.searchParams.get("filter") === "pending" &&
        url.searchParams.get("invite") === "true",
    );
    await expect(inviteMembersDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/settings/workspace/profile");
    await waitForSettingsReady(page);
    await expect(page).toHaveURL("/settings/profile");
    await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
  });

  test("admin can invite, see count, and cancel from invites settings", async ({
    adminPage: page,
  }) => {
    const email = `invite-${shortId()}@reintersect.com`;

    await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite people", exact: true }).click();
    await inviteEmailsField(page).fill(email);
    await page.getByRole("button", { name: "Send Invite", exact: true }).click();
    await expect(inviteMembersDialog(page)).not.toBeVisible();

    const row = findInviteRow(page, email);
    await expect(row).toBeVisible();

    const membersLink = page.getByRole("link", { name: /^Members/ });
    await expect(membersLink).toContainText(/[1-9]\d*/);

    await cancelInvite(page, email);
  });

  test("admin can invite by pressing enter in the email field", async ({ adminPage: page }) => {
    const email = `invite-${shortId()}@reintersect.com`;

    await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite people", exact: true }).click();
    await inviteEmailsField(page).fill(email);
    await inviteEmailsField(page).press("Enter");
    await expect(inviteMembersDialog(page)).not.toBeVisible();

    const row = findInviteRow(page, email);
    await expect(row).toBeVisible();

    await cancelInvite(page, email);
  });

  test("admin can invite multiple people at once", async ({ adminPage: page }) => {
    const emails = [`invite-${shortId()}@reintersect.com`, `invite-${shortId()}@reintersect.com`];

    await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite people", exact: true }).click();
    const emailInput = inviteEmailsField(page);
    await emailInput.pressSequentially(emails.join(", "));
    await emailInput.press("Tab");

    for (const email of emails) {
      await expect(page.getByText(email)).toBeVisible();
    }

    const sendInviteButton = page.getByRole("button", { name: "Send Invite", exact: true });
    await expect(sendInviteButton).toBeEnabled();
    await sendInviteButton.click();
    await expect(inviteMembersDialog(page)).not.toBeVisible();

    for (const email of emails) {
      await expect(findInviteRow(page, email)).toBeVisible();
    }

    for (const email of emails) {
      await cancelInvite(page, email);
    }
  });

  test("invite form shows validation errors for staged emails", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const pendingEmail = `invite-${shortId()}@reintersect.com`;

    await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite people", exact: true }).click();
    const emailInput = inviteEmailsField(page);

    await emailInput.fill("not-an-email");
    await emailInput.press("Tab");
    await expect(page.getByText("Please provide a valid email address")).toBeVisible();
    await page.getByRole("button", { name: "Remove invalid not-an-email" }).click();

    await emailInput.fill(workspaceActors.admin.email);
    await emailInput.press("Tab");
    await expect(page.getByText("You cannot invite yourself")).toBeVisible();
    await page
      .getByRole("button", { name: `Remove invalid ${workspaceActors.admin.email}` })
      .click();

    await emailInput.fill(pendingEmail);
    await page.getByRole("button", { name: "Send Invite", exact: true }).click();
    await expect(inviteMembersDialog(page)).not.toBeVisible();
    await expect(findInviteRow(page, pendingEmail)).toBeVisible();

    await page.getByRole("button", { name: "Invite people", exact: true }).click();
    const secondEmailInput = inviteEmailsField(page);
    await secondEmailInput.fill(pendingEmail);
    const pendingSuggestion = page.getByRole("option").filter({ hasText: pendingEmail });
    await expect(pendingSuggestion).toBeVisible();
    await expect(pendingSuggestion).toContainText("Pending Invite");
    await secondEmailInput.pressSequentially(",");
    await expect(page.getByText("This person already has a pending invite")).toBeVisible();
    await page.getByRole("button", { name: `Remove invalid ${pendingEmail}` }).click();
    await inviteMembersDialog(page).getByRole("button", { name: "Close", exact: true }).click();

    await cancelInvite(page, pendingEmail);
  });
});
