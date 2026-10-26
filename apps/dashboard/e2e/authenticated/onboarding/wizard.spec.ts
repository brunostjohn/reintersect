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
  for (const scenario of [
    {
      name: "owner desktop",
      domain: `${shortId()}.test`,
      firstStep: "domain",
      nextStep: "import",
      total: 7,
      width: 1280,
    },
    {
      name: "public email owner mobile",
      domain: "gmail.com",
      firstStep: "import",
      nextStep: "team",
      total: 6,
      width: 390,
    },
  ]) {
    test(`${scenario.name} cannot return to completed setup forms`, async ({
      browser,
    }, testInfo) => {
      const { page, context } = await loginAsBareUser(
        browser,
        `owner-${shortId()}@${scenario.domain}`,
      );
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.setViewportSize({ width: scenario.width, height: 844 });

      await completeProfileSetup({ page, firstName: "Back", lastName: "Boundary" });
      await expect(page).toHaveURL("/onboarding/workspace");
      await expect(page.getByRole("button", { name: "Back", exact: true })).toBeHidden();

      await page.goBack();
      await expect(page).toHaveURL("/onboarding/workspace");
      await expect(page.getByLabel("Your first name")).toBeHidden();
      await page.getByLabel("Your workspace's name").fill(`E2E Workspace ${shortId()}`);
      await page.getByRole("button", { name: "Continue", exact: true }).click();

      const firstPath = `/onboarding/${scenario.firstStep}`;
      await expect(page).toHaveURL(firstPath, { timeout: 30_000 });
      await expectOnboardingStep(page, 3, scenario.total);
      await expect(page.getByRole("button", { name: "Back", exact: true })).toBeHidden();
      await page.screenshot({ path: testInfo.outputPath("onboarding-boundary.png") });

      await page.goBack();
      await expect(page).toHaveURL(firstPath);
      await expect(page.getByLabel("Your workspace's name")).toBeHidden();
      await page.goForward();
      await expect(page).toHaveURL(firstPath);

      const nextPath = `/onboarding/${scenario.nextStep}`;
      await skipOnboardingStep(page, nextPath);
      await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(firstPath);
      await page.goForward();
      await expect(page).toHaveURL(nextPath);
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(page).toHaveURL(firstPath);

      for (const path of ["/onboarding/you", "/onboarding/workspace"]) {
        await page.goto(path);
        await expect(page).toHaveURL(firstPath);
        await page.reload();
        await expect(page).toHaveURL(firstPath);
        await expect(page.getByLabel("Your first name")).toBeHidden();
        await expect(page.getByLabel("Your workspace's name")).toBeHidden();
      }

      expect(errors).toEqual([]);
      await context.close();
    });
  }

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

    await expect(page).toHaveURL("/onboarding/import", { timeout: 30_000 });
    await expectOnboardingStep(page, 3, 6);
    await skipOnboardingStep(page, "/onboarding/team");
    await expectOnboardingStep(page, 4, 6);
    expect(visitedPaths).not.toContain("/onboarding/domain");

    await page.goto("/onboarding/domain");

    await expect(page).toHaveURL("/onboarding/import", { timeout: 30_000 });
    await expect(
      page.getByRole("heading", { name: "Where does your team talk today?" }),
    ).toBeVisible();

    await context.close();
  });

  test("the owner rail counts seven steps and names the next one", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser, `owner@${shortId()}.test`);

    await completeProfileSetup({ page, firstName: "Rail", lastName: "Owner" });
    await expect(page).toHaveURL(/\/onboarding\/workspace/, { timeout: 30_000 });

    await page.getByLabel("Your workspace's name").fill(`E2E Workspace ${shortId()}`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL("/onboarding/domain", { timeout: 30_000 });

    await expectOnboardingStep(page, 3, 7);
    await expect(page.getByText("Next: Import")).toBeVisible();

    await skipOnboardingStep(page, /\/onboarding\/import/);

    await expectOnboardingStep(page, 4, 7);
    await expect(page.getByText("Next: People")).toBeVisible();

    await skipOnboardingStep(page, /\/onboarding\/team/);

    await expectOnboardingStep(page, 5, 7);
    await expect(page.getByText("Next: Plan")).toBeVisible();

    await skipOnboardingStep(page, /\/onboarding\/plan/);

    await expectOnboardingStep(page, 6, 7);
    await expect(page.getByText("Next: Tools")).toBeVisible();

    await skipOnboardingStep(page, /\/onboarding\/tools/);

    await expectOnboardingStep(page, 7, 7);
    await expect(page.getByText("Last step")).toBeVisible();

    await context.close();
  });

  test("Back returns to the previous step", async ({ browser }) => {
    const { page, context } = await loginAsBareUser(browser, `owner@${shortId()}.test`);

    await completeProfileSetup({ page, firstName: "Back", lastName: "Owner" });
    await completeWorkspaceSetup({ page, finishInviteStep: false });
    await expect(page).toHaveURL(/\/onboarding\/team/, { timeout: 30_000 });

    await page.getByRole("button", { name: "Back" }).click();

    await expect(page).toHaveURL("/onboarding/import");
    await expect(
      page.getByRole("heading", { name: "Where does your team talk today?" }),
    ).toBeVisible();
    await expectOnboardingStep(page, 4, 7);

    await context.close();
  });

  test("the tools step offers integrations and connectors before setup is finished later", async ({
    browser,
  }) => {
    const { page, context } = await loginAsBareUser(browser, `owner@${shortId()}.test`);

    await completeProfileSetup({ page, firstName: "Tools", lastName: "Owner" });
    await completeWorkspaceSetup({ page, finishInviteStep: false });
    await skipOnboardingStep(page, /\/onboarding\/plan/);
    await expect(page.getByRole("heading", { name: "Your Claude or ChatGPT plan" })).toBeVisible();
    await expectOnboardingStep(page, 6, 7);
    await skipOnboardingStep(page, /\/onboarding\/tools/);

    await expect(page.getByRole("heading", { name: "Connect your tools" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Integrations", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Connectors", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse all connectors" })).toHaveAttribute(
      "href",
      "/settings/workspace/agents/connectors/add",
    );

    await expectOnboardingStep(page, 7, 7);

    await page.getByRole("button", { name: "Finish setup later" }).click();

    await expect(page).toHaveURL("/circles/general", { timeout: 30_000 });
    await waitForCircleSidebar(page);

    await page.goto("/onboarding/tools");

    await expectOnboardingStep(page, 7, 7);
    await expect(page.getByText("Last step")).toBeVisible();
    await expect(page.getByRole("button", { name: "Finish setup later" })).toBeEnabled();

    await context.close();
  });
});
