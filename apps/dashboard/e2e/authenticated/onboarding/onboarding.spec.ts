import { resolve } from "node:path";
import { expect } from "@playwright/test";
import {
  acceptOrgInvite,
  completeProfileSetup,
  completeWorkspaceSetup,
  loginAsBareUser,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { inviteMemberToWorkspace } from "$e2e/fixtures/settings";
import { test } from "$e2e/fixtures/users";

test.describe("onboarding flows", () => {
  test("full onboarding starts a workspace trial", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page });

    await expect(page).toHaveURL("/");
    await expect(page.locator("svelte=UserFooter").getByText("Test User")).toBeVisible();

    // Verify default "General" circle exists in sidebar and people section is empty
    await expect(page.getByTestId("circleButton").filter({ hasText: "General" })).toBeVisible();
    await expect(page.getByTestId("peopleEmptyState")).toBeVisible();
    await expect(page.getByTestId("peopleEmptyState").getByText("Invite your team")).toBeVisible();

    await context.close();
  });

  test("full onboarding can start a subscription from billing", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page });

    await expect(page).toHaveURL("/");
    await page.goto("/settings/workspace/billing");
    await expect(page.getByText("Cartographer Trial")).toBeVisible();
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

  test("completed user visiting /onboarding/you is redirected home", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    // Complete full onboarding
    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page });
    await expect(page).toHaveURL("/");

    // Try to revisit /onboarding/you — layout guard should redirect to /
    await page.goto("/onboarding/you");
    await expect(page).toHaveURL("/");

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
    await expect(page).toHaveURL("/");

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
    await expect(page).toHaveURL("/");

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

    await expect(page).toHaveURL("/");

    await context.close();
  });

  test("workspace setup with logo upload", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });

    await completeWorkspaceSetup({ page, logo: resolve("e2e/assets/gooseProfile.png") });

    await expect(page).toHaveURL("/");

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

    await expect(page).toHaveURL("/");

    await context.close();
  });
});
