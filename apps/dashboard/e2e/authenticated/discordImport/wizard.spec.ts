import { expect } from "@playwright/test";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { circleOption, circlesNav } from "$e2e/authenticated/chatImport/circlesWorkbench";
import {
  FAKE_DISCORD_CHANNELS,
  FAKE_DISCORD_GUILD_NAME,
  FAKE_DISCORD_PEOPLE,
} from "$e2e/fakeDiscord/guild";
import { fakeDiscordLeftGuilds, fakeDiscordPosts } from "$e2e/fakeDiscord/server";
import { readDiscordArchive, readDiscordImport } from "$e2e/fixtures/discordImport";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";
import {
  addToDiscordButton,
  expectWizardPosition,
  literal,
  openDiscordWorkspace,
  PROPOSAL_TIMEOUT,
  STEP_TIMEOUT,
  stepHeading,
} from "./discordWizard";

const HISTORY_TIMEOUT = 300_000;

const HISTORY_POLL = { timeout: HISTORY_TIMEOUT, intervals: [2000] };

const CREATE_CIRCLES = /^Create [\d,]+ circles?$/;

const LET_PEOPLE_JOIN = /^Let [\d,]+ (?:person|people) join$/;

const GRACE = "Grace Hopper";

const MARGARET = "Margaret Hamilton";

const GENERAL = "#general";

test.describe("Discord import wizard", () => {
  test("adds the bot, shapes circles, lets people join, announces and brings the history over", async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(600_000);

    const { fixture, page, cleanup } = await openDiscordWorkspace({
      browser,
      apiRequest: playwright.request,
    });
    const orgId = fixture.workspace.id;
    const margaretEmail = `margaret-${shortId()}@fake-discord.test`;

    try {
      await page.goto("/settings/workspace/imports", { waitUntil: "load" });
      await page.getByRole("link", { name: m.chat_import_settings_start(), exact: true }).click();

      await expect(stepHeading(page, m.chat_import_picker_title())).toBeVisible({
        timeout: STEP_TIMEOUT,
      });
      await page
        .getByRole("list", { name: m.chat_import_picker_sources_label() })
        .getByRole("link", { name: new RegExp(`^${literal(m.chat_import_picker_discord_name())}`) })
        .click();

      await expect(stepHeading(page, m.chat_import_discord_connect_title())).toBeVisible({
        timeout: STEP_TIMEOUT,
      });
      await expectWizardPosition(page, 1);
      await addToDiscordButton(page).click();

      await expect(stepHeading(page, m.chat_import_circles_title())).toBeVisible({
        timeout: PROPOSAL_TIMEOUT,
      });
      await expectWizardPosition(page, 2);
      await expect(page).not.toHaveURL(/discordHandoff=/);
      await expect(circlesNav(page)).toBeVisible({ timeout: PROPOSAL_TIMEOUT });
      await expect(circleOption(page, "General")).toBeVisible();

      const connected = await readDiscordImport(orgId);
      const channelNamed = (name: string) =>
        Array.findFirst(connected.channels, (channel) => channel.name === name);

      expect(connected).toMatchObject({
        provider: "discord",
        source: "oauth",
        sourceWorkspaceName: FAKE_DISCORD_GUILD_NAME,
        snapshotStatus: "completed",
      });
      expect(connected.private?.sourceUserId).toBe(FAKE_DISCORD_PEOPLE.ada.id);
      expect(Option.getOrNull(channelNamed("general"))).toMatchObject({
        kind: "text",
        isGeneral: true,
        categoryName: "Text Channels",
      });
      expect(Option.getOrNull(channelNamed("help"))).toMatchObject({
        kind: "forum",
        categoryName: "Community",
      });
      expect(Option.getOrNull(channelNamed("leads"))).toMatchObject({ isPrivate: true });
      expect(Option.getOrNull(channelNamed("announcements"))).toMatchObject({
        kind: "announcement",
      });

      const guildId = connected.sourceWorkspaceId ?? "";

      await page.getByRole("button", { name: CREATE_CIRCLES }).click();

      await expect(stepHeading(page, m.chat_import_discord_people_title())).toBeVisible({
        timeout: STEP_TIMEOUT,
      });
      await expectWizardPosition(page, 3);

      const people = page.getByRole("list", { name: m.chat_import_discord_people_list_label() });

      await expect(
        people.getByRole("checkbox", { name: m.chat_import_discord_people_pick({ name: GRACE }) }),
      ).toBeChecked();
      await expect(people.getByText("Weatherly")).toHaveCount(0);

      await page
        .getByRole("button", { name: m.chat_import_discord_people_menu_label({ name: MARGARET }) })
        .click();
      await page.getByRole("menuitem", { name: m.chat_import_discord_people_add_email() }).click();

      const emailDialog = page.getByRole("dialog", {
        name: m.chat_import_discord_people_email_add_title({ name: MARGARET }),
      });

      await emailDialog.getByLabel(m.common_forms_email()).fill(margaretEmail);
      await emailDialog
        .getByRole("button", { name: m.chat_import_discord_people_add_email(), exact: true })
        .click();
      await expect(emailDialog).toBeHidden();
      await expect(
        people.getByText(margaretEmail, { exact: true }).filter({ visible: true }),
      ).toBeVisible();

      await page.getByRole("button", { name: LET_PEOPLE_JOIN }).click();

      await expect(stepHeading(page, m.chat_import_announce_title())).toBeVisible({
        timeout: STEP_TIMEOUT,
      });
      await expectWizardPosition(page, 4);

      const afterPeople = await readDiscordImport(orgId);
      const personNamed = (displayName: string) =>
        Option.getOrNull(
          Array.findFirst(afterPeople.people, (person) => person.displayName === displayName),
        );

      expect(afterPeople.joinToken).not.toBeNull();
      expect(personNamed(GRACE)).toMatchObject({ inviteDecision: "invite" });
      expect(personNamed(MARGARET)).toMatchObject({ inviteDecision: "invite" });
      expect(personNamed(MARGARET)?.contact?.email).toBe(margaretEmail);

      const announcement = m.chat_import_announce_discord_default({
        workspace: fixture.workspace.name,
      });
      const preview = page.getByRole("figure", { name: m.chat_import_announce_preview_label() });

      await expect(preview).toContainText(announcement);
      await expect(preview).toContainText(m.chat_import_discord_join_button());
      await expect(preview).toContainText("general");

      const postsBefore = (await fakeDiscordPosts()).length;

      await page
        .getByRole("button", { name: m.chat_import_announce_discord_send({ channel: GENERAL }) })
        .click();
      await expect(
        page.getByText(m.chat_import_announce_discord_sent({ channel: GENERAL }), { exact: true }),
      ).toBeVisible({ timeout: STEP_TIMEOUT });

      const posted = Array.findFirst(
        (await fakeDiscordPosts()).slice(postsBefore),
        (post) => post.channelId === FAKE_DISCORD_CHANNELS.general && post.content === announcement,
      );

      expect(Option.getOrNull(posted)?.buttons).toEqual([
        {
          label: m.chat_import_discord_join_button(),
          url: expect.stringMatching(
            new RegExp(`/auth/join/${literal(encodeURIComponent(afterPeople.joinToken ?? ""))}$`),
          ),
        },
      ]);

      await page.getByRole("button", { name: m.common_actions_continue(), exact: true }).click();

      await expect(stepHeading(page, m.chat_import_extras_title())).toBeVisible({
        timeout: STEP_TIMEOUT,
      });
      await expectWizardPosition(page, 5);
      await expect(
        page.getByRole("switch", { name: m.chat_import_extras_pins_label() }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("switch", { name: m.chat_import_extras_bookmarks_label() }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("switch", { name: m.chat_import_custom_emoji_label() }),
      ).toBeChecked();

      const memory = page.getByRole("switch", { name: m.chat_import_extras_memory_label() });

      await memory.click();
      await expect(memory).not.toBeChecked();
      await page
        .getByRole("button", { name: m.chat_import_finish_setup_cta(), exact: true })
        .click();

      await expect(stepHeading(page, m.chat_import_history_export_title())).toBeVisible({
        timeout: STEP_TIMEOUT,
      });
      await expectWizardPosition(page, 6);

      const summary = page.getByRole("region", { name: m.chat_import_handoff_summary_label() });

      await expect(summary).toContainText(m.chat_import_handoff_announced_discord());
      await expect
        .poll(async () => (await readDiscordImport(orgId)).messagesStatus, HISTORY_POLL)
        .toBe("completed");
      await expect
        .poll(async () => (await readDiscordImport(orgId)).memoryStatus, HISTORY_POLL)
        .toBe("skipped");

      const crawled = await readDiscordImport(orgId);

      expect(crawled.historyChannelsTotal).toBeGreaterThan(0);
      expect(crawled.historyChannelsDone).toBe(crawled.historyChannelsTotal);
      expect(crawled.messagesImported).toBeGreaterThan(0);

      const archive = await readDiscordArchive(crawled.id);

      expect(Array.every(archive, ({ provider }) => provider === "discord")).toBe(true);
      expect(
        Array.some(
          archive,
          ({ kind, threadTitle }) => kind === "threadParent" && threadTitle === "Release plan",
        ),
      ).toBe(true);
      expect(
        Array.some(archive, ({ replyToSourceMessageId }) => replyToSourceMessageId !== null),
      ).toBe(true);

      await expect
        .poll(async () => (await readDiscordImport(orgId)).status, HISTORY_POLL)
        .toBe("completed");
      await expect
        .poll(async () => (await readDiscordImport(orgId)).botLeftAt, HISTORY_POLL)
        .not.toBeNull();
      await expect.poll(fakeDiscordLeftGuilds).toContain(guildId);

      const finished = await readDiscordImport(orgId);

      await expect(
        summary.getByRole("listitem").filter({
          hasText: m.chat_import_count_messages({ count: finished.messagesImported }),
        }),
      ).toHaveAttribute("data-status", "done", { timeout: STEP_TIMEOUT });

      await page.getByRole("button", { name: m.common_actions_continue(), exact: true }).click();
      await expect(page).toHaveURL(/\/settings\/workspace\/imports/, { timeout: STEP_TIMEOUT });
      await expect(
        page.getByRole("link", { name: m.settings_imports_start_new_cta(), exact: true }),
      ).toBeVisible({ timeout: STEP_TIMEOUT });
    } finally {
      await cleanup();
    }
  });
});
