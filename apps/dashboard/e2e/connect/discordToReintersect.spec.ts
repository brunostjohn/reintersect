import { expect } from "@playwright/test";
import { reactAsDiscordUser, readDiscordMessages } from "$e2e/fakeDiscord/connectClient";
import {
  CONNECT_DELIVERY_TIMEOUT,
  findCircleConversation,
  replyInConversation,
} from "$e2e/fixtures/connect";
import { createCircle } from "$e2e/fixtures/db";
import {
  connectDiscordCircle,
  DISCORD_EYES,
  hasBotReaction,
  isMirroredAs,
  locateReply,
  postDiscordForumPost,
  postDiscordMessage,
  startDiscordConversation,
  waitForDiscordMessage,
} from "$e2e/fixtures/discordConnect";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("Discord to Reintersect", () => {
  test("a message opens a conversation, a burst joins it and an inline reply finds its own conversation", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(300_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Inbound ${shortId()}`,
    });
    const opening = shortId();
    const burst = shortId();
    const answer = shortId();
    const separate = shortId();
    const inline = shortId();

    try {
      const { guild, anchor, postId } = await startDiscordConversation({
        page: adminPage,
        request,
        slug: circle.slug,
        text: `Can someone check the invoice ${opening}`,
      });
      const { general } = guild.channels;
      const { ada, grace, margaret } = guild.people;
      const conversationPath = `/circles/${circle.slug}/conversation/${postId}`;

      await adminPage.goto(conversationPath, { waitUntil: "load" });

      const author = adminPage.getByTestId("postAuthor");

      await expect(author).toContainText(ada.name, { timeout: 30_000 });
      await expect(author).toContainText(`${guild.name} · Discord`);
      await expect(adminPage.getByTestId("postContent")).toContainText(opening);

      await postDiscordMessage({
        as: ada.id,
        channelId: general,
        content: `The purchase order number is missing ${burst}`,
      });
      const burstReply = locateReply(adminPage, burst);

      await expect(burstReply, "the burst message joins the same conversation").toBeVisible({
        timeout: CONNECT_DELIVERY_TIMEOUT,
      });
      await expect(burstReply).toContainText(ada.name);

      await reactAsDiscordUser({
        as: grace.id,
        channelId: general,
        messageId: anchor.id,
        emoji: "👍",
      });
      await expect(
        adminPage.getByRole("button", { name: /👍/u }).first(),
        "a reaction on Discord shows on the conversation",
      ).toBeVisible({ timeout: CONNECT_DELIVERY_TIMEOUT });

      const answerText = `Looking at it now ${answer}`;

      await replyInConversation({ page: adminPage, content: answerText });
      await waitForDiscordMessage({
        channelId: general,
        description: "the Reintersect reply reaches the Discord thread",
        matches: (message) =>
          isMirroredAs(workspaceActors.admin.name)(message) && message.content.includes(answer),
      });

      const separateMessage = await postDiscordMessage({
        as: grace.id,
        channelId: general,
        content: `A separate question about shipping ${separate}`,
      });

      const separatePostId = await findCircleConversation({
        page: adminPage,
        slug: circle.slug,
        text: separate,
      });

      expect(separatePostId, "a reply from Reintersect closes the burst").not.toBe(postId);

      await postDiscordMessage({
        as: margaret.id,
        channelId: general,
        content: `Answering the invoice question inline ${inline}`,
        replyToId: anchor.id,
      });

      await adminPage.goto(conversationPath, { waitUntil: "load" });

      const inlineReply = locateReply(adminPage, inline);

      await expect(inlineReply, "the inline reply lands under the message it answers").toBeVisible({
        timeout: CONNECT_DELIVERY_TIMEOUT,
      });
      await expect(inlineReply).toContainText(margaret.name);

      await adminPage.goto(`/circles/${circle.slug}/conversation/${separatePostId}`, {
        waitUntil: "load",
      });
      await expect(adminPage.getByTestId("postContent")).toContainText(separate, {
        timeout: 30_000,
      });
      await expect(locateReply(adminPage, inline)).toHaveCount(0);

      await expect
        .poll(
          async () =>
            (await readDiscordMessages(general))
              .filter((message) => hasBotReaction(message, DISCORD_EYES))
              .map(({ id }) => id)
              .toSorted(),
          {
            message: "only the messages that opened a conversation get eyes, never the burst",
            timeout: CONNECT_DELIVERY_TIMEOUT,
          },
        )
        .toEqual([anchor.id, separateMessage.id].toSorted());
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });

  test("a forum post opens a conversation named after the post and its replies follow", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(300_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Forum Inbound ${shortId()}`,
    });
    const title = `The printer is on fire ${shortId()}`;
    const body = shortId();
    const followUp = shortId();
    const answer = shortId();

    try {
      const { guild } = await connectDiscordCircle({
        page: adminPage,
        request,
        slug: circle.slug,
        channel: "help",
      });
      const { grace, margaret } = guild.people;
      const post = await postDiscordForumPost({
        as: grace.id,
        channelId: guild.channels.help,
        name: title,
        content: `It started this morning ${body}`,
        appliedTags: [guild.tags.idea],
      });
      const postId = await findCircleConversation({
        page: adminPage,
        slug: circle.slug,
        text: title,
      });

      await adminPage.goto(`/circles/${circle.slug}/conversation/${postId}`, { waitUntil: "load" });
      await expect(adminPage.getByTestId("postAuthor")).toContainText(grace.name, {
        timeout: 30_000,
      });
      await expect(adminPage.getByTestId("postContent")).toContainText(body);

      await postDiscordMessage({
        as: margaret.id,
        channelId: post.threadId,
        content: `Same here on the second floor ${followUp}`,
      });

      const followUpReply = locateReply(adminPage, followUp);

      await expect(followUpReply).toBeVisible({ timeout: CONNECT_DELIVERY_TIMEOUT });
      await expect(followUpReply).toContainText(margaret.name);

      await replyInConversation({ page: adminPage, content: `Facilities are on it ${answer}` });

      const mirrored = await waitForDiscordMessage({
        channelId: guild.channels.help,
        description: "the Reintersect reply is posted inside the forum post",
        matches: (message) =>
          isMirroredAs(workspaceActors.admin.name)(message) && message.content.includes(answer),
      });

      expect(mirrored.channelId).toBe(post.threadId);
      expect(mirrored.threadParentId).toBe(guild.channels.help);
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
