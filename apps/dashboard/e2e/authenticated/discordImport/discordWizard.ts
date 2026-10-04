import type { APIRequest, Browser, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { m } from "@reintersect/copy/messages";
import { expectAppStarted } from "$e2e/authenticated/chatImport/circlesWorkbench";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { createChatImportWorkspace } from "$e2e/fixtures/chatImport";

export const DISCORD_WIZARD_URL = "/onboarding/discord?from=settings";

export const STEP_TIMEOUT = 30_000;

export const PROPOSAL_TIMEOUT = 120_000;

const REGEXP_SPECIALS = /[.*+?^${}()|[\]\\]/g;

export const literal = (text: string) => text.replace(REGEXP_SPECIALS, "\\$&");

export const wizardProgress = (page: Page) =>
  page.getByRole("progressbar", { name: m.chat_import_discord_connect_progress_label() });

export const expectWizardPosition = (page: Page, position: number, timeout = STEP_TIMEOUT) =>
  expect(wizardProgress(page)).toHaveAttribute("aria-valuenow", String(position), { timeout });

export const stepHeading = (page: Page, title: string) =>
  page.getByRole("heading", { name: title, exact: true });

export const addToDiscordButton = (page: Page) =>
  page.getByRole("button", { name: m.chat_import_discord_connect_cta(), exact: true });

export const connectAlert = (page: Page, line: string) =>
  page.getByRole("alert").filter({ hasText: line });

export const discordExportInput = (page: Page) =>
  page.locator('input[type="file"][accept=".zip,.json"]');

interface OpenDiscordWorkspaceOptions {
  readonly browser: Browser;
  readonly apiRequest: APIRequest;
}

export const openDiscordWorkspace = async ({
  browser,
  apiRequest,
}: OpenDiscordWorkspaceOptions) => {
  const fixture = await createChatImportWorkspace({ apiRequest });
  const context = await browser.newContext({
    ...DESKTOP_CONTEXT_OPTIONS,
    storageState: fixture.storageState,
  });
  const page = await context.newPage();

  return {
    fixture,
    page,
    cleanup: async () => {
      await context.close();
      await fixture.cleanup();
    },
  };
};

export const openDiscordConnect = async (page: Page) => {
  await page.goto(DISCORD_WIZARD_URL, { waitUntil: "load" });
  await expectAppStarted(page);
  await expect(stepHeading(page, m.chat_import_discord_connect_title())).toBeVisible({
    timeout: STEP_TIMEOUT,
  });
  await expectWizardPosition(page, 1);
};
