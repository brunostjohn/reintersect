import { expect } from "@playwright/test";
import {
  CONNECT_DELIVERY_TIMEOUT,
  editReply,
  messageMentions,
  readConnectMessages,
  replyInConversation,
  startSlackConversation,
  waitForConnectMessage,
} from "$e2e/fixtures/connect";
import { createCircle } from "$e2e/fixtures/db";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("Reintersect to Slack", () => {
  test("member replies reach the Slack thread under their name, internal replies never do, and edits update", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(180_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Slack Outbound ${shortId()}`,
    });
    const shared = shortId();
    const internal = shortId();
    const followUp = shortId();
    const edited = shortId();

    try {
      const { slack, anchorTs, postId } = await startSlackConversation({
        page: adminPage,
        request,
        slug: circle.slug,
        text: `Is the rollout still on for Friday ${shortId()}`,
      });

      await adminPage.goto(`/circles/${circle.slug}/conversation/${postId}`, {
        waitUntil: "load",
      });
      await expect(adminPage.getByTestId("postAuthor")).toContainText("Ada Lovelace", {
        timeout: 30_000,
      });

      const sharedText = `Yes, we ship on Friday ${shared}`;

      await replyInConversation({ page: adminPage, content: sharedText });

      const mirrored = await waitForConnectMessage({
        channelId: slack.channelId,
        description: "the member reply is posted in the Slack thread",
        matches: (message) => message.username !== null && messageMentions(message, shared),
      });

      expect(mirrored.thread_ts).toBe(anchorTs);
      expect(mirrored.username).toBe(workspaceActors.admin.name);
      expect(mirrored.reply_broadcast, "the reply stays in the thread").toBeNull();
      expect(
        messageMentions(mirrored, `/c/${postId}|View in full on Reintersect>`),
        "the first reply links the conversation on Reintersect",
      ).toBe(true);
      expect(mirrored.blocks).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ block_id: expect.stringMatching(/^rei_mirror_\d+$/) }),
        ]),
      );

      const internalReply = await replyInConversation({
        page: adminPage,
        content: `Keep this between us ${internal}`,
        internal: true,
      });

      await expect(internalReply).toContainText("Internal");

      await replyInConversation({ page: adminPage, content: `One more thing ${followUp}` });

      const later = await waitForConnectMessage({
        channelId: slack.channelId,
        description: "a later shared reply is posted after the internal one",
        matches: (message) => messageMentions(message, followUp),
      });

      expect(later.thread_ts).toBe(anchorTs);
      expect(later.reply_broadcast).toBeNull();
      expect(
        (await readConnectMessages(slack.channelId)).some((message) =>
          messageMentions(message, internal),
        ),
        "the internal reply never reaches Slack",
      ).toBe(false);
      expect(
        (await readConnectMessages(slack.channelId)).filter(
          ({ username, thread_ts }) => username !== null && thread_ts === null,
        ),
        "no reply from Reintersect is posted at the top of the channel",
      ).toEqual([]);

      await editReply({ page: adminPage, replyText: sharedText, suffix: `edited ${edited}` });
      await expect
        .poll(
          async () => {
            const current = (await readConnectMessages(slack.channelId)).find(
              ({ ts }) => ts === mirrored.ts,
            );

            return (
              current !== undefined &&
              current.updates.length > 0 &&
              messageMentions(current, edited)
            );
          },
          { message: "the edit updates the Slack message", timeout: CONNECT_DELIVERY_TIMEOUT },
        )
        .toBe(true);
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
