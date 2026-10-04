import { expect } from "@playwright/test";
import { m } from "@reintersect/copy/messages";
import { overrideNextDiscordInstall, readDiscordImport } from "$e2e/fixtures/discordImport";
import { test } from "$e2e/fixtures/users";
import {
  addToDiscordButton,
  connectAlert,
  expectWizardPosition,
  openDiscordConnect,
  openDiscordWorkspace,
  PROPOSAL_TIMEOUT,
  STEP_TIMEOUT,
} from "./discordWizard";

const VIEW_CHANNEL_ONLY = "1024";

test.describe("Discord bot install", () => {
  test("explains a missing Administrator grant and adds the bot again", async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(240_000);

    const { fixture, page, cleanup } = await openDiscordWorkspace({
      browser,
      apiRequest: playwright.request,
    });
    const missingAdministrator = connectAlert(
      page,
      m.chat_import_discord_connect_failure_missing_permissions(),
    );
    const reconnectButton = page.getByRole("button", {
      name: m.chat_import_discord_connect_reconnect_cta(),
      exact: true,
    });

    try {
      await openDiscordConnect(page);
      await overrideNextDiscordInstall({ page, permissions: VIEW_CHANNEL_ONLY });
      await addToDiscordButton(page).click();

      await expect(missingAdministrator).toBeVisible({ timeout: STEP_TIMEOUT });
      await expect(page).toHaveURL(/chatImport=missing_permissions/);
      await expect(
        page.getByText(m.chat_import_discord_connect_administrator_line()),
      ).toBeVisible();
      await expect(reconnectButton).toBeEnabled();
      await expectWizardPosition(page, 1);

      const rejected = await readDiscordImport(fixture.workspace.id);

      expect(rejected).toMatchObject({
        provider: "discord",
        status: "failed",
        failureCode: "missingPermissions",
        failedStage: "oauth",
        wizardStep: "connect",
      });
      expect(rejected.sourceWorkspaceId).not.toBeNull();
      expect(rejected.botLeftAt).not.toBeNull();

      await reconnectButton.click();

      await expectWizardPosition(page, 2, PROPOSAL_TIMEOUT);
      await expect(missingAdministrator).toHaveCount(0);

      const connected = await readDiscordImport(fixture.workspace.id);

      expect(connected.id).toBe(rejected.id);
      expect(connected.status).toBe("active");
      expect(connected.botLeftAt).toBeNull();
      expect(connected.connectedAt).not.toBeNull();
    } finally {
      await cleanup();
    }
  });
});
