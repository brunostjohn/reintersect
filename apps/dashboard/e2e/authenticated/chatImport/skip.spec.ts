import { expect } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  countChatImportsForUser,
  createChatImportWorkspace,
  readChatImport,
  seedChatImport,
} from "$e2e/fixtures/chatImport";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import {
  completeProfileSetup,
  expectOnboardingStep,
  loginAsBareUser,
  skipOnboardingStep,
} from "$e2e/fixtures/onboarding";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("skipping the Slack import", () => {
  test("skipping the import step moves on without starting an import", async ({ browser }) => {
    const { page, context, email } = await loginAsBareUser(
      browser,
      `owner-${shortId()}@${shortId()}.test`,
    );

    try {
      await completeProfileSetup({ page, firstName: "Skip", lastName: "Slack" });
      await expect(page).toHaveURL(/\/onboarding\/workspace/, { timeout: 30_000 });
      await page.getByLabel("Your workspace's name").fill(`E2E Workspace ${shortId()}`);
      await page.getByRole("button", { name: "Continue" }).click();

      await expect(page).toHaveURL("/onboarding/domain", { timeout: 30_000 });
      await expectOnboardingStep(page, 3, 7);
      await skipOnboardingStep(page, "/onboarding/import");
      await expectOnboardingStep(page, 4, 7);
      await expect(
        page.getByRole("heading", { name: "Where does your team talk today?" }),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: /^Slack/ })).toBeVisible();
      await expect(page.getByRole("link", { name: /^Discord/ })).toBeVisible();

      await skipOnboardingStep(page, /\/onboarding\/team/);
      await expectOnboardingStep(page, 5, 7);
      expect(await countChatImportsForUser(email)).toBe(0);
    } finally {
      await context.close();
    }
  });

  test("skipping history from the Home card stops the import", async ({ browser, playwright }) => {
    const fixture = await createChatImportWorkspace({ apiRequest: playwright.request });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: fixture.storageState,
    });

    try {
      await seedChatImport({
        orgId: fixture.workspace.id,
        createdByMemberId: fixture.owner.memberId,
        wizardStep: "export",
        channels: [{ sourceChannelId: "C_GENERAL", name: "general", isGeneral: true }],
      });

      const page = await context.newPage();
      await page.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(page);

      const title = page.locator("#slack-import-home-title");
      await expect(title).toHaveText("Bring your Slack history", { timeout: 30_000 });

      await page.getByRole("button", { name: "Skip history" }).click();

      await expect(title).toBeHidden();
      await expect
        .poll(async () => (await readChatImport(fixture.workspace.id)).status)
        .toBe("cancelled");
      expect((await readChatImport(fixture.workspace.id)).activeOrganizationId).toBeNull();
    } finally {
      await context.close();
      await fixture.cleanup();
    }
  });
});
