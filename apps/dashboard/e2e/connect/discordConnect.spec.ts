import { expect, type Page } from "@playwright/test";
import { FAKE_DISCORD_CONNECT_APP_ID, readDiscordThreads } from "$e2e/fakeDiscord/connectClient";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  CONNECT_DELIVERY_TIMEOUT,
  createConnectionThroughUi,
  openConnectionsPage,
} from "$e2e/fixtures/connect";
import { createCircle, getCircleKind } from "$e2e/fixtures/db";
import {
  beginDiscordInstall,
  connectDiscordCircle,
  createDiscordGuild,
  waitForDiscordGateway,
  waitForDiscordMessage,
} from "$e2e/fixtures/discordConnect";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

const channelRow = (page: Page, name: string) =>
  page
    .getByTestId("connect-discord-channel-picker")
    .getByTestId("connect-discord-channel-row")
    .filter({ has: page.getByText(name, { exact: true }) });

test.describe("Connect a circle to Discord", () => {
  test("an invite installs the bot and the picker connects one channel the bot can use", async ({
    adminPage,
    browser,
    workspaceActors,
  }) => {
    test.setTimeout(240_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Connect Discord ${shortId()}`,
    });
    const guestContext = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);

    try {
      await waitForDiscordGateway();

      const guild = await createDiscordGuild();
      const { inviteToken } = await createConnectionThroughUi({
        page: adminPage,
        slug: circle.slug,
      });
      const guest = await guestContext.newPage();
      const authorizeUrl = await beginDiscordInstall({
        request: guest.request,
        inviteToken,
        guildId: guild.id,
      });

      await guest.goto(authorizeUrl, { waitUntil: "load" });
      await guest.waitForURL(/\/connect\/join\/[^/]+\/discord\?install=/, { timeout: 30_000 });

      const general = channelRow(guest, "general");
      const confirm = guest.getByTestId("connect-discord-channel-picker-confirm");

      await expect(general).toBeVisible({ timeout: 30_000 });
      await expect(guest.getByTestId("connect-discord-channel-picker")).toContainText(guild.name);
      await expect(
        channelRow(guest, "hidden"),
        "a channel the bot can't see is left out",
      ).toHaveCount(0);
      await expect(channelRow(guest, "locked")).toContainText(
        "Give Reintersect Manage Webhooks here",
      );
      await expect(channelRow(guest, "locked").getByRole("radio")).toBeDisabled();
      await expect(channelRow(guest, "staff")).toContainText("Private channel");
      await expect(channelRow(guest, "help")).toContainText("Requires a tag");

      await channelRow(guest, "help").locator("label").first().click();
      await expect(channelRow(guest, "help").getByRole("radiogroup")).toContainText("Bug");
      await expect(confirm, "a forum that needs a tag waits for one").toBeDisabled();

      await general.locator("label").first().click();
      await expect(confirm).toBeEnabled();
      await confirm.click();

      const done = guest.getByTestId("connect-channel-picker-done");

      await expect(done).toContainText("Connected. Go back to Discord.", { timeout: 30_000 });
      await expect(done).toContainText("#general");
      await expect(guest.getByTestId("connect-join-read-only-url")).toBeVisible();

      const notice = await waitForDiscordMessage({
        channelId: guild.channels.general,
        description: "the bot posts and pins the channel notice",
        matches: (message) =>
          message.pinned &&
          message.authorId === FAKE_DISCORD_CONNECT_APP_ID &&
          message.content.includes("This channel is connected to") &&
          message.content.includes(circle.name),
      });

      expect(notice.webhookUsername).toBeNull();
      expect(notice.threadParentId).toBeNull();

      await openConnectionsPage(adminPage, circle.slug);

      const peer = adminPage
        .getByRole("list", { name: "Connected workspaces and channels" })
        .getByRole("listitem")
        .filter({ hasText: guild.name });

      await expect(peer).toContainText("Discord", { timeout: CONNECT_DELIVERY_TIMEOUT });
      await expect(peer).toContainText("Active");
    } finally {
      await guestContext.close();
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });

  test("a forum connects with the tag its posts need and gets a notice post", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(240_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Forum ${shortId()}`,
    });

    try {
      const { guild, channelName } = await connectDiscordCircle({
        page: adminPage,
        request,
        slug: circle.slug,
        channel: "help",
      });

      expect(channelName).toBe("help");

      await expect
        .poll(
          async () =>
            (await readDiscordThreads(guild.channels.help)).filter(
              ({ name, appliedTags, ownerId }) =>
                name.startsWith("This forum is connected to") &&
                appliedTags.includes(guild.tags.bug) &&
                ownerId === FAKE_DISCORD_CONNECT_APP_ID,
            ).length,
          {
            message: "the bot opens a notice post in the forum with the chosen tag",
            timeout: CONNECT_DELIVERY_TIMEOUT,
          },
        )
        .toBe(1);
      await expect
        .poll(() => getCircleKind(circle.id), {
          message: "a forum channel makes the circle conversations only",
        })
        .toBe("posts");
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
