import { expect } from "@playwright/test";
import {
  completeProfileSetup,
  completeWorkspaceSetup,
  expectOnboardingStep,
  loginAsBareUser,
  shortId,
  skipOnboardingStep,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { test } from "$e2e/fixtures/users";

test.describe("onboarding wizard", () => {
  test("an owner with a public email domain never sees the domain step", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser, `e2e-${shortId()}@gmail.com`);
    const visitedPaths: string[] = [];

    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame()) return;
      if (!frame.url().startsWith("http")) return;

      visitedPaths.push(new URL(frame.url()).pathname);
    });

    await completeProfileSetup({ page, firstName: "Public", lastName: "Owner" });
    await expect(page).toHaveURL(/\/onboarding\/workspace/, { timeout: 30_000 });

    await page.getByLabel("Your workspace's name").fill(`E2E Workspace ${shortId()}`);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL("/onboarding/team", { timeout: 30_000 });
    await expectOnboardingStep(page, 3, 5);
    expect(visitedPaths).not.toContain("/onboarding/domain");

    await page.goto("/onboarding/domain");

    await expect(page).toHaveURL("/onboarding/team", { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Invite people" })).toBeVisible();

    await context.close();
  });

  test("the owner rail counts six steps and names the next one", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser, `owner@${shortId()}.test`);

    await completeProfileSetup({ page, firstName: "Rail", lastName: "Owner" });
    await expect(page).toHaveURL(/\/onboarding\/workspace/, { timeout: 30_000 });

    await page.getByLabel("Your workspace's name").fill(`E2E Workspace ${shortId()}`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL("/onboarding/domain", { timeout: 30_000 });

    await expectOnboardingStep(page, 3, 6);
    await expect(page.getByText("Next: People")).toBeVisible();

    await skipOnboardingStep(page, /\/onboarding\/team/);

    await expectOnboardingStep(page, 4, 6);
    await expect(page.getByText("Next: Tools")).toBeVisible();

    await skipOnboardingStep(page, /\/onboarding\/tools/);

    await expectOnboardingStep(page, 5, 6);
    await expect(page.getByText("Next: Plan")).toBeVisible();

    await skipOnboardingStep(page, /\/onboarding\/plan/);

    await expectOnboardingStep(page, 6, 6);
    await expect(page.getByText("Last step")).toBeVisible();

    await context.close();
  });

  test("Back returns to the previous step", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser, `owner@${shortId()}.test`);

    await completeProfileSetup({ page, firstName: "Back", lastName: "Owner" });
    await completeWorkspaceSetup({ page, finishInviteStep: false });
    await expect(page).toHaveURL(/\/onboarding\/team/, { timeout: 30_000 });

    await page.getByRole("button", { name: "Back" }).click();

    await expect(page).toHaveURL("/onboarding/domain");
    await expect(page.getByRole("heading", { name: "Claim your domain" })).toBeVisible();
    await expectOnboardingStep(page, 3, 6);

    await context.close();
  });

  test("the tools step offers integrations and connectors before setup is finished later", async ({
    browser,
  }) => {
    const { page, context } = await loginAsBareUser(browser, `owner@${shortId()}.test`);

    await completeProfileSetup({ page, firstName: "Tools", lastName: "Owner" });
    await completeWorkspaceSetup({ page, finishInviteStep: false });
    await skipOnboardingStep(page, /\/onboarding\/tools/);

    await expect(page.getByRole("heading", { name: "Connect your tools" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Integrations", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Connectors", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse all connectors" })).toHaveAttribute(
      "href",
      "/settings/workspace/agents/connectors/add",
    );

    await skipOnboardingStep(page, /\/onboarding\/plan/);

    await expect(page.getByRole("heading", { name: "Your Claude or ChatGPT plan" })).toBeVisible();

    await page.getByRole("button", { name: "Finish setup later" }).click();

    await expect(page).toHaveURL("/circles/general", { timeout: 30_000 });
    await waitForCircleSidebar(page);

    await page.goto("/onboarding/plan");

    await expectOnboardingStep(page, 6, 6);
    await expect(page.getByText("Last step")).toBeVisible();
    await expect(page.getByRole("button", { name: "Finish setup later" })).toBeEnabled();

    await context.close();
  });
});
