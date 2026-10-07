import { expect } from "@playwright/test";
import { joinDiscordGuild, leaveDiscordGuild } from "$e2e/fakeDiscord/connectClient";
import { CONNECT_DELIVERY_TIMEOUT } from "$e2e/fixtures/connect";
import { createCircle } from "$e2e/fixtures/db";
import {
  isMirroredAs,
  locateReply,
  startDiscordConversation,
  untilGatewayEffect,
  waitForDiscordMessage,
} from "$e2e/fixtures/discordConnect";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("Discord channel rosters", () => {
  test("the people who can see the channel show on the members page, in the sidebar and in mentions", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(300_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Roster ${shortId()}`,
    });
    const thanks = shortId();

    try {
      const { guild, postId } = await startDiscordConversation({
        page: adminPage,
        request,
        slug: circle.slug,
        text: `Who can look at the roster ${shortId()}`,
      });
      const { ada, grace, linus, margaret } = guild.people;

      await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });

      const roster = adminPage.getByRole("list", { name: "People on Discord" });

      await expect(
        adminPage.getByRole("heading", { name: `On Discord · ${guild.name}` }),
      ).toBeVisible({ timeout: CONNECT_DELIVERY_TIMEOUT });
      await expect(roster).toContainText(grace.name, { timeout: CONNECT_DELIVERY_TIMEOUT });
      await expect(roster).toContainText(ada.name);
      await expect(roster).toContainText(margaret.name);
      await expect(roster, "someone the channel hides from is not listed").not.toContainText(
        linus.name,
      );
      await expect(adminPage.getByText("3 people", { exact: true })).toBeVisible();

      const katherine = await joinDiscordGuild({
        guildId: guild.id,
        username: "katherine",
        globalName: "Katherine Johnson",
      });

      await untilGatewayEffect({
        redelivery: { type: "GUILD_MEMBER_ADD", id: katherine.id },
        settled: () => expect(roster).toContainText(katherine.name, { timeout: 5000 }),
      });

      await leaveDiscordGuild({ guildId: guild.id, userId: margaret.id });
      await untilGatewayEffect({
        redelivery: { type: "GUILD_MEMBER_REMOVE", id: margaret.id },
        settled: () => expect(roster).not.toContainText(margaret.name, { timeout: 5000 }),
      });

      await adminPage.goto(`/circles/${circle.slug}`, { waitUntil: "load" });

      const sidebar = adminPage.getByTestId("circle-sidebar-chat-roster");

      await expect(sidebar).toContainText(`On Discord · ${guild.name}`, {
        timeout: CONNECT_DELIVERY_TIMEOUT,
      });
      await expect(sidebar).toContainText(grace.name);
      await expect(sidebar).toContainText(katherine.name);
      await expect(sidebar).not.toContainText(linus.name);

      await adminPage.goto(`/circles/${circle.slug}/conversation/${postId}`, {
        waitUntil: "load",
      });

      const composer = adminPage.getByTestId("post-floating-composer");
      const textbox = composer.getByRole("textbox");

      await expect(textbox).toBeEditable();
      await textbox.click();
      await textbox.pressSequentially(`Thanks ${thanks} @grace`);

      const suggestions = adminPage.getByLabel("Mention suggestions");
      const graceOption = suggestions.getByText(grace.name, { exact: true });

      await expect(graceOption).toBeVisible({ timeout: 15_000 });
      await expect(suggestions).toContainText("#general on Discord");
      await graceOption.click();
      await expect(suggestions).toBeHidden();
      await textbox.pressSequentially(" can you confirm");

      const send = composer.getByTestId("sendReplyButton");

      await expect(send).toBeEnabled();
      await send.click();
      await expect(locateReply(adminPage, thanks)).toContainText(grace.name);

      const mirrored = await waitForDiscordMessage({
        channelId: guild.channels.general,
        description: "the reply pings the roster person on Discord",
        matches: (message) =>
          isMirroredAs(workspaceActors.admin.name)(message) && message.content.includes(thanks),
      });

      expect(mirrored.content).toContain(`<@${grace.id}>`);
      expect(mirrored.allowedMentionUsers).toContain(grace.id);
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
