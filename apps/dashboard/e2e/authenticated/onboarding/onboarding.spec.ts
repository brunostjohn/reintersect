import { resolve } from "node:path";
import { expect } from "@playwright/test";
import {
  acceptOrgInvite,
  completeProfileSetup,
  completeWorkspaceSetup,
  getTestInviteByEmail,
  loginAsBareUser,
  skipOnboardingStep,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { streamMessage } from "$e2e/fixtures/circleChat";
import { accountMenuButton } from "$e2e/fixtures/identity";
import { inviteMemberToWorkspace } from "$e2e/fixtures/settings";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("onboarding flows", () => {
  test("full onboarding starts a workspace trial", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    const { name } = await completeWorkspaceSetup({ page });

    await expect(page).toHaveURL("/circles/general");
    await expect(accountMenuButton(page, "Test User")).toBeVisible({ timeout: 30_000 });
    await expect(streamMessage(page, `Welcome to ${name}`)).toBeVisible({ timeout: 30_000 });

    // Verify default "General" circle exists in sidebar and people section is empty
    await expect(page.getByTestId("circleButton").filter({ hasText: "General" })).toBeVisible();
    await expect(page.getByTestId("peopleEmptyState")).toBeVisible();
    await expect(page.getByTestId("peopleEmptyState").getByText("Invite your team")).toBeVisible();

    const setupChecklist = page.getByTestId("setupChecklist");
    await expect(setupChecklist).toBeVisible({ timeout: 30_000 });
    await expect(setupChecklist).toContainText(/\d+\s+of\s+\d+/);
    await expect(setupChecklist.locator(".setup-label")).toContainText(`Set up ${name}`);

    await context.close();
  });

  test("full onboarding can start a subscription from billing", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page });

    await expect(page).toHaveURL("/circles/general");
    await page.goto("/settings/workspace/billing");
    await expect(page.getByText("Cartographer Trial")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: "Start subscription" })).toBeEnabled();

    await context.close();
  });

  test("profile requires first name", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await expect(page.getByLabel("Your first name")).toBeEnabled();
    await page.getByLabel("Your last name").fill("User");

    // Continue should be disabled when first name is empty
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await expect(page).toHaveURL(/\/onboarding\/you/);

    await context.close();
  });

  test("profile requires last name", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await expect(page.getByLabel("Your first name")).toBeEnabled();
    await page.getByLabel("Your first name").fill("Test");

    // Continue should be disabled when last name is empty
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await expect(page).toHaveURL(/\/onboarding\/you/);

    await context.close();
  });

  test("whitespace-only names are rejected", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await expect(page.getByLabel("Your first name")).toBeEnabled();
    await page.getByLabel("Your first name").fill("   ");
    await page.getByLabel("Your last name").fill("   ");

    // Continue should be disabled when names are whitespace-only
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await expect(page).toHaveURL(/\/onboarding\/you/);

    await context.close();
  });

  test("whitespace-only workspace name is rejected", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await expect(page).toHaveURL(/\/onboarding\/workspace/);

    await page.getByLabel("Your workspace's name").fill("   ");

    // Continue should be disabled when workspace name is whitespace-only
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await expect(page).toHaveURL(/\/onboarding\/workspace/);

    await context.close();
  });

  test("workspace requires a name", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await expect(page).toHaveURL(/\/onboarding\/workspace/);

    // Continue should be disabled when name is empty
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await expect(page).toHaveURL(/\/onboarding\/workspace/);

    await context.close();
  });

  test("the team step collects invites and can be skipped", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);
    const inviteEmail = `invite-${shortId()}@reintersect.com`;

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page, finishInviteStep: false });

    await expect(page).toHaveURL(/\/onboarding\/team/);
    await expect(page.getByRole("heading", { name: "Invite people" })).toBeVisible();

    await page.getByLabel("Emails").fill(inviteEmail);
    await page.getByLabel("Emails").press(" ");

    await expect(page.getByText(inviteEmail)).toBeVisible();
    await expect(page.getByLabel("Emails")).toHaveValue("");

    await skipOnboardingStep(page, /\/onboarding\/plan/);

    await context.close();
  });

  test("onboarding can invite a teammate and enter the app", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);
    const inviteEmail = `invite-${shortId()}@reintersect.com`;

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page, finishInviteStep: false });

    await page.getByLabel("Emails").fill(inviteEmail);
    await page.getByRole("button", { name: "Send Invite", exact: true }).click();

    await expect(page).toHaveURL(/\/onboarding\/plan/);
    await expect(page.getByText("Invite sent")).toBeVisible();

    const invite = await getTestInviteByEmail(inviteEmail);
    expect(invite.email).toBe(inviteEmail);

    await skipOnboardingStep(page, /\/onboarding\/tools/);
    await skipOnboardingStep(page, "/circles/general");

    await context.close();
  });

  test("onboarding invite failures send users to workspace invite settings", async ({
    browser,
  }) => {
    const { page, context, email } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page, finishInviteStep: false });

    await page.getByLabel("Emails").fill(email);
    await page.getByRole("button", { name: "Send Invite", exact: true }).click();

    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/settings/workspace/members" &&
        url.searchParams.get("filter") === "pending",
    );
    await expect(page.getByText("No invites sent")).toBeVisible();

    await context.close();
  });

  test("bare user creates workspace then gets invited to another org (from Logout)", async ({
    browser,
    adminPage,
  }) => {
    const { page, context, email } = await loginAsBareUser(browser);

    // Complete onboarding with own workspace
    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page });
    await expect(page).toHaveURL("/circles/general");

    await context.close();

    await inviteMemberToWorkspace({
      page: adminPage,
      email,
    });
    // Accept the invite in a fresh context
    const newContext = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const newPage = await newContext.newPage();

    await acceptOrgInvite({
      page: newPage,
      email,
    });

    await newContext.close();
  });
  test("bare user creates workspace then gets invited to another org (same session)", async ({
    browser,
    adminPage,
  }) => {
    const { page, context, email } = await loginAsBareUser(browser);

    // Complete onboarding with own workspace
    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page });
    await expect(page).toHaveURL("/circles/general");

    await inviteMemberToWorkspace({
      page: adminPage,
      email,
    });

    // Accept the invite in the same context
    await acceptOrgInvite({
      page,
      email,
    });

    await context.close();
  });
  test("profile setup with image upload", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({
      page,
      firstName: "Test",
      lastName: "User",
      image: resolve("e2e/assets/gooseProfile.png"),
    });

    await completeWorkspaceSetup({ page });

    await expect(page).toHaveURL("/circles/general");

    await context.close();
  });

  test("workspace setup with logo upload", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });

    await completeWorkspaceSetup({ page, logo: resolve("e2e/assets/gooseProfile.png") });

    await expect(page).toHaveURL("/circles/general");

    await context.close();
  });

  test("profile and workspace setup both with images", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({
      page,
      firstName: "Test",
      lastName: "User",
      image: resolve("e2e/assets/gooseProfile.png"),
    });

    await completeWorkspaceSetup({ page, logo: resolve("e2e/assets/gooseProfile.png") });

    await expect(page).toHaveURL("/circles/general");

    await context.close();
  });
});
