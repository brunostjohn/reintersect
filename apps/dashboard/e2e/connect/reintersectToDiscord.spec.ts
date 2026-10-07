import { expect } from "@playwright/test";
import { readDiscordMessages, readDiscordThreads } from "$e2e/fakeDiscord/connectClient";
import { CONNECT_DELIVERY_TIMEOUT, editReply, replyInConversation } from "$e2e/fixtures/connect";
import { createCircle } from "$e2e/fixtures/db";
import {
  isMirroredAs,
  startDiscordConversation,
  waitForDiscordMessage,
} from "$e2e/fixtures/discordConnect";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("Reintersect to Discord", () => {
  test("member replies reach a thread on the Discord message under their name, pinging the person they answer", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(300_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Discord Outbound ${shortId()}`,
    });
    const shared = shortId();
    const internal = shortId();
    const followUp = shortId();
    const edited = shortId();

    try {
      const { guild, anchor, postId } = await startDiscordConversation({
        page: adminPage,
        request,
        slug: circle.slug,
        text: `Is the rollout still on for Friday ${shortId()}`,
      });
      const { general } = guild.channels;
      const { ada } = guild.people;
      const memberName = workspaceActors.admin.name;

      await adminPage.goto(`/circles/${circle.slug}/conversation/${postId}`, {
        waitUntil: "load",
      });
      await expect(adminPage.getByTestId("postAuthor")).toContainText(ada.name, {
        timeout: 30_000,
      });

      const sharedText = `Yes, we ship on Friday ${shared}`;

      await replyInConversation({ page: adminPage, content: sharedText });

      const mirrored = await waitForDiscordMessage({
        channelId: general,
        description: "the member reply is posted in a thread on the Discord message",
        matches: (message) => isMirroredAs(memberName)(message) && message.content.includes(shared),
      });

      expect(mirrored.channelId, "the thread is started on the opening message").toBe(anchor.id);
      expect(mirrored.threadParentId).toBe(general);
      expect(mirrored.content, "the first reply pings the person who asked").toContain(
        `<@${ada.id}>`,
      );
      expect(mirrored.allowedMentionUsers).toContain(ada.id);
      expect((await readDiscordThreads(general)).map(({ id }) => id)).toEqual([anchor.id]);

      const internalReply = await replyInConversation({
        page: adminPage,
        content: `Keep this between us ${internal}`,
        internal: true,
      });

      await expect(internalReply).toContainText("Internal");

      await replyInConversation({ page: adminPage, content: `One more thing ${followUp}` });

      const later = await waitForDiscordMessage({
        channelId: general,
        description: "a later shared reply is posted in the same thread",
        matches: (message) =>
          isMirroredAs(memberName)(message) && message.content.includes(followUp),
      });

      expect(later.channelId).toBe(anchor.id);
      expect((await readDiscordThreads(general)).map(({ id }) => id)).toEqual([anchor.id]);

      const messages = await readDiscordMessages(general);

      expect(
        messages.some(({ content }) => content.includes(internal)),
        "the internal reply never reaches Discord",
      ).toBe(false);
      expect(
        messages.filter(
          ({ webhookUsername, threadParentId }) =>
            webhookUsername !== null && threadParentId === null,
        ),
        "nothing from Reintersect is posted at the top of the channel",
      ).toEqual([]);

      await editReply({ page: adminPage, replyText: sharedText, suffix: `edited ${edited}` });
      await expect
        .poll(
          async () =>
            (await readDiscordMessages(general)).some(
              ({ id, edited: wasEdited, content }) =>
                id === mirrored.id && wasEdited && content.includes(edited),
            ),
          { message: "the edit updates the Discord message", timeout: CONNECT_DELIVERY_TIMEOUT },
        )
        .toBe(true);
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
