import { expect } from "@playwright/test";
import { m } from "@reintersect/copy/messages";
import { dceExportFiles } from "@reintersect/discord-export/testing";
import { Array, Option } from "effect";
import { circlesNav } from "$e2e/authenticated/chatImport/circlesWorkbench";
import { readDiscordImport } from "$e2e/fixtures/discordImport";
import { test } from "$e2e/fixtures/users";
import {
  discordExportInput,
  expectWizardPosition,
  openDiscordConnect,
  openDiscordWorkspace,
  PROPOSAL_TIMEOUT,
  STEP_TIMEOUT,
  stepHeading,
} from "./discordWizard";

const EXPORT_ZIP = "e2e/assets/discord-export-small.zip";

const RENDERED_GUILD = { id: "1200000000000000002", name: "Rendered Discord" };

const RENDERED_CHANNEL = "1200000000000000102";

const ada = { id: "1046811009574916126", name: "ada", nickname: "Ada Lovelace" };

const grace = { id: "1046811009574916127", name: "grace", nickname: "Grace Hopper" };

const [renderedExport] = dceExportFiles({
  guild: RENDERED_GUILD,
  channels: [{ id: RENDERED_CHANNEL, name: "general", category: "Text Channels" }],
  messages: [
    {
      channelId: RENDERED_CHANNEL,
      id: "1415000000000000001",
      author: ada,
      content: "Thanks @Grace Hopper for the release notes",
      fields: {
        mentions: [{ id: grace.id, name: grace.name, nickname: grace.nickname, isBot: false }],
      },
    },
  ],
});

test.describe("Discord import from a DiscordChatExporter export", () => {
  test("reads an uploaded export and reaches circles", async ({ browser, playwright }) => {
    test.setTimeout(300_000);

    const { fixture, page, cleanup } = await openDiscordWorkspace({
      browser,
      apiRequest: playwright.request,
    });

    try {
      await openDiscordConnect(page);
      await page
        .getByRole("button", { name: m.chat_import_discord_connect_export_link(), exact: true })
        .click();
      await expect(page.getByText(m.chat_import_discord_connect_export_intro())).toBeVisible({
        timeout: STEP_TIMEOUT,
      });

      await discordExportInput(page).setInputFiles(EXPORT_ZIP);

      await expect(stepHeading(page, m.chat_import_circles_title())).toBeVisible({
        timeout: PROPOSAL_TIMEOUT,
      });
      await expectWizardPosition(page, 2);
      await expect(circlesNav(page)).toBeVisible({ timeout: PROPOSAL_TIMEOUT });

      const imported = await readDiscordImport(fixture.workspace.id);
      const kindOf = (name: string) =>
        Option.getOrNull(
          Option.map(
            Array.findFirst(imported.channels, (channel) => channel.name === name),
            ({ kind }) => kind,
          ),
        );

      expect(imported).toMatchObject({
        provider: "discord",
        source: "export",
        sourceWorkspaceName: "Fake Discord",
        snapshotStatus: "completed",
      });
      expect([kindOf("general"), kindOf("engineering"), kindOf("help")]).toEqual([
        "text",
        "text",
        "forum",
      ]);
      expect(Array.map(imported.exportParts, ({ status }) => status)).not.toContain("failed");
    } finally {
      await cleanup();
    }
  });

  test("asks for a fresh export when mentions were saved as plain text", async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(180_000);

    const { fixture, page, cleanup } = await openDiscordWorkspace({
      browser,
      apiRequest: playwright.request,
    });

    try {
      if (!renderedExport) throw new Error("The rendered export fixture has no file");

      await openDiscordConnect(page);
      await page
        .getByRole("button", { name: m.chat_import_discord_connect_export_link(), exact: true })
        .click();
      await discordExportInput(page).setInputFiles({
        name: renderedExport.name,
        mimeType: "application/json",
        buffer: Buffer.from(renderedExport.content),
      });

      await expect(
        page.getByText(m.chat_import_discord_connect_export_failure_markdown_rendered()).first(),
      ).toBeVisible({ timeout: PROPOSAL_TIMEOUT });
      await expectWizardPosition(page, 1);
      await expect
        .poll(async () =>
          Array.map((await readDiscordImport(fixture.workspace.id)).exportParts, (part) => ({
            status: part.status,
            failureCode: part.failureCode,
          })),
        )
        .toEqual([{ status: "failed", failureCode: "exportMarkdownRendered" }]);
    } finally {
      await cleanup();
    }
  });
});
