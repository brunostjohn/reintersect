import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  completeProfileSetup,
  completeWorkspaceSetup,
  countTestWorkspacesByName,
  createTestInvite,
  createTestUserWithoutWorkspace,
  expectOnboardingStep,
  loginAsBareUser,
  loginViaOTP,
  shortId,
  skipOnboardingStep,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { test } from "$e2e/fixtures/users";

const watchMainFramePaths = (page: Page) => {
  const paths: string[] = [];

  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;

    try {
      paths.push(new URL(frame.url()).pathname);
    } catch {
      // Ignore about:blank before the app has loaded.
    }
  });

  return paths;
};

test.describe("onboarding redirect guards", () => {
  test("authenticated incomplete users visiting /auth go to profile onboarding", async ({
    browser,
  }) => {
    const { page, context } = await loginAsBareUser(browser);

    await page.goto("/auth");

    await expect(page).toHaveURL(/\/onboarding\/you/);
    await expect(page.getByLabel("Email")).not.toBeVisible();
    await expect(page.getByLabel("Your first name")).toBeVisible();

    await context.close();
  });

  test("bare users cannot skip profile onboarding", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser);

    await page.goto("/onboarding/workspace");

    await expect(page).toHaveURL(/\/onboarding\/you/);
    await expect(page.getByLabel("Your first name")).toBeVisible();
    await expect(page.getByLabel("Your workspace's name")).not.toBeVisible();

    await context.close();
  });

  test("named users without a workspace go directly to workspace onboarding", async ({
    browser,
  }) => {
    const user = await createTestUserWithoutWorkspace();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();
    const visitedPaths = watchMainFramePaths(page);

    await page.goto("/auth");
    await loginViaOTP(page, user.email);

    await expect(page).toHaveURL(/\/onboarding\/workspace/);
    expect(visitedPaths).not.toContain("/auth/pick-org");

    await page.goto("/");

    await expect(page).toHaveURL(/\/onboarding\/workspace/);
    await expect(page.getByLabel("Your workspace's name")).toBeVisible();
    expect(visitedPaths).not.toContain("/auth/pick-org");

    await context.close();
  });

  test("pending invite routes named users without a workspace to join-workspace", async ({
    browser,
  }) => {
    const user = await createTestUserWithoutWorkspace();
    const invite = await createTestInvite({ email: user.email });
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await loginViaOTP(page, user.email);
    await expect(page).toHaveURL(/\/onboarding\/workspace/);

    await page.evaluate((inviteId) => {
      localStorage.setItem("reintersect::pendingInviteId", inviteId);
    }, invite.id);
    await page.goto("/onboarding/workspace");

    await expect(page).toHaveURL(/\/onboarding\/join-workspace/);
    await expect(page.getByRole("button", { name: "Join workspace" })).toBeVisible();

    await context.close();
  });

  test("workspace creation submits once and routes through team invites", async ({ browser }) => {
    const workspaceName = `E2E Workspace ${shortId()}`;
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await expect(page).toHaveURL(/\/onboarding\/workspace/);
    await expect(await countTestWorkspacesByName(workspaceName)).toBe(0);

    await page.getByLabel("Your workspace's name").fill(workspaceName);
    await page
      .getByRole("button", { name: "Continue", exact: true })
      .dblclick()
      .catch(() => {});

    await expect(page).toHaveURL(/\/onboarding\/domain/, { timeout: 30_000 });
    await expect(await countTestWorkspacesByName(workspaceName)).toBe(1);

    await skipOnboardingStep(page, /\/onboarding\/import/);
    await skipOnboardingStep(page, /\/onboarding\/team/);
    await expect(page.getByRole("heading", { name: "Invite people" })).toBeVisible();

    await context.close();
  });

  test("ready owners reopen optional steps and finished steps forward to the domain step", async ({
    browser,
  }) => {
    const { page, context } = await loginAsBareUser(browser);

    await completeProfileSetup({ page, firstName: "Test", lastName: "User" });
    await completeWorkspaceSetup({ page });
    await expect(page).toHaveURL("/circles/general");

    await page.goto("/onboarding/plan");

    await expect(page.getByRole("heading", { name: "Your Claude or ChatGPT plan" })).toBeVisible();
    await expect(page).toHaveURL("/onboarding/plan");

    await page.goto("/onboarding/you");

    await expect(page).toHaveURL("/onboarding/domain");
    await expectOnboardingStep(page, 3, 7);

    await context.close();
  });
});
