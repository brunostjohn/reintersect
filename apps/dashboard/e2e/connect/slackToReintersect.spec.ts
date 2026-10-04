import { expect } from "@playwright/test";
import {
  CONNECT_DELIVERY_TIMEOUT,
  nextSlackTs,
  readConnectMessages,
  readConnectReactions,
  sendSlackEvent,
  slackMessageEvent,
  startSlackConversation,
} from "$e2e/fixtures/connect";
import { createCircle } from "$e2e/fixtures/db";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { shortId } from "$e2e/fixtures/shortId";
import { test } from "$e2e/fixtures/users";

test.describe("Slack to Reintersect", () => {
  test("a Slack message opens a conversation the bot acknowledges, a burst joins it and a thread reply lands under it", async ({
    adminPage,
    request,
    workspaceActors,
  }) => {
    test.setTimeout(180_000);

    const circle = await createCircle({
      external: true,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      name: `Slack Inbound ${shortId()}`,
    });
    const opening = shortId();
    const burst = shortId();
    const threaded = shortId();

    try {
      const { slack, anchorTs, postId } = await startSlackConversation({
        page: adminPage,
        request,
        slug: circle.slug,
        text: `Can someone check the invoice ${opening}`,
      });

      await adminPage.goto(`/circles/${circle.slug}/conversation/${postId}`, {
        waitUntil: "load",
      });

      const author = adminPage.getByTestId("postAuthor");

      await expect(author).toContainText("Ada Lovelace", { timeout: 30_000 });
      await expect(author).toContainText(`${slack.teamName} · Slack`);
      await expect(adminPage.getByTestId("postContent")).toContainText(opening);

      const burstTs = nextSlackTs();

      await sendSlackEvent({
        teamId: slack.teamId,
        event: slackMessageEvent({
          channelId: slack.channelId,
          user: "U_ADA",
          text: `The purchase order number is missing ${burst}`,
          ts: burstTs,
        }),
      });

      const burstReply = adminPage.locator('[id^="reply-"]').filter({ hasText: burst });

      await expect(burstReply, "the burst message joins the same conversation").toBeVisible({
        timeout: CONNECT_DELIVERY_TIMEOUT,
      });
      await expect(burstReply).toContainText("Ada Lovelace");

      await sendSlackEvent({
        teamId: slack.teamId,
        event: slackMessageEvent({
          channelId: slack.channelId,
          user: "U_GRACE",
          text: `Replying in the thread ${threaded}`,
          ts: nextSlackTs(),
          threadTs: anchorTs,
        }),
      });

      const threadReply = adminPage.locator('[id^="reply-"]').filter({ hasText: threaded });

      await expect(threadReply).toBeVisible({ timeout: CONNECT_DELIVERY_TIMEOUT });
      await expect(threadReply).toContainText("Grace Hopper");

      const acknowledgements = (await readConnectReactions(slack.channelId)).filter(
        ({ name }) => name === "eyes",
      );

      expect(acknowledgements, "only the opening message gets the eyes reaction").toEqual([
        expect.objectContaining({ ts: anchorTs, user: slack.botUserId }),
      ]);
      expect(acknowledgements.some(({ ts }) => ts === burstTs)).toBe(false);
      expect(
        (await readConnectMessages(slack.channelId)).filter(
          ({ thread_ts }) => thread_ts === anchorTs,
        ),
        "the bot posts no text reply under the conversation",
      ).toEqual([]);
    } finally {
      await settlePendingServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
