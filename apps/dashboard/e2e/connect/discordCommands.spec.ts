import { expect } from "@playwright/test";
import { FAKE_DISCORD_CONNECT_APP_ID } from "$e2e/fakeDiscord/connectClient";
import {
  CONNECT_DELIVERY_TIMEOUT,
  findCircleConversation,
  openConnectionsPage,
} from "$e2e/fixtures/connect";
import { createCircle, createPost } from "$e2e/fixtures/db";
import {
  buttonsOf,
  buttonWithId,
  pressDiscordButton,
  runDiscordCommand,
} from "$e2e/fixtures/discordCommands";
import {
  connectDiscordCircle,
  postDiscordMessage,
  waitForDiscordMessage,
} from "$e2e/fixtures/discordConnect";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

const DISCONNECT_CONFIRM = "connect_disconnect_confirm:";

const FORGET_CONFIRM = "connect_forget_confirm:";

test.describe("The /reintersect command in Discord", () => {
  test("help, status and link answer privately with the read-only link", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(240_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Commands ${shortId()}`,
    });

    try {
      const { guild, readOnlyUrl } = await connectDiscordCircle({
        page: adminPage,
        request,
        slug: circle.slug,
      });
      const origin = { as: guild.people.grace.id, channelId: guild.channels.general };

      const help = await runDiscordCommand({ ...origin, subcommand: "help" });

      expect(help.reply.content).toContain("This channel is connected to");
      expect(help.reply.content).toContain(circle.name);
      expect(help.reply.content).toContain(
        "`/reintersect status` shows what this channel is connected to.",
      );
      expect(help.reply.content).toContain(
        "`/reintersect forget-me` removes your messages from Reintersect.",
      );

      const status = await runDiscordCommand({ ...origin, subcommand: "status" });

      expect(status.reply.content).toContain("Sharing is on.");
      expect(status.reply.content).toContain("No other workspaces are connected to this circle.");
      expect(buttonsOf(status.reply)).toEqual([
        expect.objectContaining({ label: "Open the read-only view", url: readOnlyUrl }),
      ]);

      const link = await runDiscordCommand({ ...origin, subcommand: "link" });

      expect(link.reply.content).toContain("People in this channel can sign in to read");
      expect(buttonsOf(link.reply)).toEqual([expect.objectContaining({ url: readOnlyUrl })]);
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });

  test("disconnect asks first, refuses someone without Manage Server and ends the connection for the installer", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(240_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Disconnect ${shortId()}`,
    });

    try {
      const { guild } = await connectDiscordCircle({
        page: adminPage,
        request,
        slug: circle.slug,
      });
      const { general } = guild.channels;
      const { ada, grace } = guild.people;

      const prompt = await runDiscordCommand({
        as: grace.id,
        channelId: general,
        subcommand: "disconnect",
      });
      const confirm = buttonWithId(prompt.reply, DISCONNECT_CONFIRM);

      expect(prompt.reply.content).toContain("Disconnect this channel from");
      expect(buttonsOf(prompt.reply).map(({ custom_id }) => custom_id)).toEqual([
        confirm.custom_id,
        "connect_disconnect_cancel",
      ]);

      const refused = await pressDiscordButton({
        as: grace.id,
        channelId: general,
        customId: confirm.custom_id ?? "",
        messageId: prompt.interaction.id,
      });

      expect(refused.reply.content).toBe(
        `Only <@${ada.id}> or someone with Manage Server can disconnect this channel.`,
      );

      const done = await pressDiscordButton({
        as: ada.id,
        channelId: general,
        customId: confirm.custom_id ?? "",
        messageId: prompt.interaction.id,
      });

      expect(done.reply.content).toContain("This channel is no longer connected to");

      await waitForDiscordMessage({
        channelId: general,
        description: "the bot posts the final notice in the channel",
        matches: (message) =>
          message.authorId === FAKE_DISCORD_CONNECT_APP_ID &&
          message.content.includes("This channel is no longer connected to"),
      });
      await openConnectionsPage(adminPage, circle.slug);

      const peer = adminPage
        .getByRole("list", { name: "Connected workspaces and channels" })
        .getByRole("listitem")
        .filter({ hasText: guild.name });

      await expect(peer).toContainText("Disconnected", { timeout: CONNECT_DELIVERY_TIMEOUT });
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });

  test("forget-me removes the person's messages from Reintersect once they confirm", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(240_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Forget ${shortId()}`,
    });
    const question = `Please forget I asked this ${shortId()}`;
    const kept = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: `Our own notes stay ${shortId()}`,
      content: `Nothing to forget here ${shortId()}`,
    });

    try {
      const { guild } = await connectDiscordCircle({
        page: adminPage,
        request,
        slug: circle.slug,
      });
      const { general } = guild.channels;
      const { grace } = guild.people;

      await postDiscordMessage({ as: grace.id, channelId: general, content: question });
      await findCircleConversation({ page: adminPage, slug: circle.slug, text: question });

      const prompt = await runDiscordCommand({
        as: grace.id,
        channelId: general,
        subcommand: "forget-me",
      });

      expect(prompt.reply.content).toContain("Remove your messages from Reintersect?");

      const queued = await pressDiscordButton({
        as: grace.id,
        channelId: general,
        customId: buttonWithId(prompt.reply, FORGET_CONFIRM).custom_id ?? "",
        messageId: prompt.interaction.id,
      });

      expect(queued.reply.content).toBe(
        "Removing your messages from Reintersect. It can take a few minutes.",
      );

      const cards = adminPage.locator(`a[href*="/circles/${circle.slug}/conversation/"]`);

      await expect(async () => {
        await adminPage.goto(`/circles/${circle.slug}`, { waitUntil: "load" });
        await expect(cards.filter({ hasText: kept.title })).toBeVisible({ timeout: 10_000 });
        await expect(cards.filter({ hasText: question })).toHaveCount(0);
      }).toPass({ intervals: [1000, 2000, 4000], timeout: CONNECT_DELIVERY_TIMEOUT });
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
