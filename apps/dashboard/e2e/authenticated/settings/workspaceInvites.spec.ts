import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { findInviteRow, openWorkspaceInvites, shortId, test } from "$e2e/fixtures";

const cancelInvite = async (page: Page, email: string) => {
  const row = findInviteRow(page, email);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Cancel invite", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Cancel invite?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel invite" }).click();
  await expect(row).not.toBeVisible();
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
      await expect(page).toHaveURL("/settings/workspace/profile");
    }
  });

  test("admin can invite, see count, and cancel from invites settings", async ({
    adminPage: page,
  }) => {
    const email = `invite-${shortId()}@reintersect.com`;

    const { closeSettings } = await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite member" }).click();
    await page.getByLabel("Emails").fill(email);
    await page.getByRole("button", { name: "Send Invite", exact: true }).click();

    const row = findInviteRow(page, email);
    await expect(row).toBeVisible();

    const invitesLink = page.getByRole("link", { name: /Invites/ });
    await expect(invitesLink).toContainText(/[1-9]\d*/);

    await cancelInvite(page, email);

    await closeSettings();
  });

  test("admin can invite by pressing enter in the email field", async ({ adminPage: page }) => {
    const email = `invite-${shortId()}@reintersect.com`;

    const { closeSettings } = await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite member" }).click();
    await page.getByLabel("Emails").fill(email);
    await page.getByLabel("Emails").press("Enter");

    const row = findInviteRow(page, email);
    await expect(row).toBeVisible();

    await cancelInvite(page, email);
    await closeSettings();
  });

  test("admin can invite multiple people at once", async ({ adminPage: page }) => {
    const emails = [`invite-${shortId()}@reintersect.com`, `invite-${shortId()}@reintersect.com`];

    const { closeSettings } = await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite member" }).click();
    const emailInput = page.getByLabel("Emails");
    await emailInput.pressSequentially(emails.join(", "));
    await emailInput.press("Tab");

    for (const email of emails) {
      await expect(page.getByText(email)).toBeVisible();
    }

    const sendInviteButton = page.getByRole("button", { name: "Send Invite", exact: true });
    await expect(sendInviteButton).toBeEnabled();
    await sendInviteButton.click();

    for (const email of emails) {
      await expect(findInviteRow(page, email)).toBeVisible();
    }

    for (const email of emails) {
      await cancelInvite(page, email);
    }

    await closeSettings();
  });

  test("invite form shows validation errors for staged emails", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const pendingEmail = `invite-${shortId()}@reintersect.com`;

    const { closeSettings } = await openWorkspaceInvites(page);

    await page.getByRole("button", { name: "Invite member" }).click();
    const emailInput = page.getByLabel("Emails");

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
    await expect(findInviteRow(page, pendingEmail)).toBeVisible();

    await page.getByRole("button", { name: "Invite member" }).click();
    const secondEmailInput = page.getByLabel("Emails");
    await secondEmailInput.fill(pendingEmail);
    await expect(page.getByText("Pending Invite")).toBeVisible();
    await secondEmailInput.pressSequentially(",");
    await expect(page.getByText("This person already has a pending invite")).toBeVisible();
    await page.getByRole("button", { name: `Remove invalid ${pendingEmail}` }).click();
    await page.getByRole("button", { name: "Close" }).click();

    await cancelInvite(page, pendingEmail);
    await closeSettings();
  });
});
