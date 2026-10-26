import { expect } from "@playwright/test";
import { activityLive } from "$e2e/fixtures/activity";
import {
  activityRowState,
  listedRow,
  openActivityAt,
  rowNeedsYou,
  seedConversationMessage,
  seedMentionRow,
  activityAcceptanceTest as test,
  waitForRecordedRow,
} from "$e2e/fixtures/activityAcceptance";
import { paneComposer, sendChatMessage } from "$e2e/fixtures/circleChat";
import { conversationPane } from "$e2e/fixtures/circleSurface";
import { createFollowUp } from "$e2e/fixtures/dmExtrasSeed";
import { shortId } from "$e2e/fixtures/shortId";

const FOLLOW_UP_OVERDUE_MS = 60_000;

test("replying settles a mention but keeps its row in the list", async ({
  activityJobs,
  testUser,
  testUserCircle,
  testUserPage,
  workspaceActors,
}) => {
  const { conversation, row } = await seedMentionRow({
    jobs: activityJobs,
    authorMemberId: workspaceActors.admin.memberId,
    circle: testUserCircle,
    memberId: testUser.memberId,
  });
  const listed = listedRow(testUserPage, row.id);

  await openActivityAt(testUserPage, `/activity?item=${row.id}`);
  await expect(rowNeedsYou(listed)).toHaveAttribute("aria-label", "Needs your reply");

  const pane = activityLive(testUserPage, "conversation");
  const reply = `On it ${shortId()}`;

  await expect(pane.locator(conversationPane(testUserPage, conversation.id))).toBeVisible({
    timeout: 30_000,
  });
  await sendChatMessage({ composer: paneComposer(pane), text: reply });
  await expect(pane.getByText(reply, { exact: true })).toBeVisible();

  await expect.poll(async () => (await activityRowState(row.id)).hasOpenRequest).toBe(false);
  await expect(rowNeedsYou(listed)).toHaveCount(0);
  await expect(listed).toBeVisible();

  await openActivityAt(testUserPage);
  await expect(listed).toBeVisible();
  await expect(rowNeedsYou(listed)).toHaveCount(0);
});

test("replying leaves an exact follow-up request open", async ({
  activityJobs,
  testUser,
  testUserCircle,
  testUserPage,
  workspaceActors,
}) => {
  const { conversation, message } = await seedConversationMessage({
    authorMemberId: workspaceActors.admin.memberId,
    circle: testUserCircle,
  });
  const followUp = await createFollowUp({
    dueAt: new Date(Date.now() - FOLLOW_UP_OVERDUE_MS),
    memberId: testUser.memberId,
    organizationId: workspaceActors.workspace.id,
    chat: { messageId: message.id, teamId: testUserCircle.id },
  });

  try {
    await activityJobs.followUpDue(followUp.id);

    const row = await waitForRecordedRow({
      memberId: testUser.memberId,
      subjectKind: "conversation",
      subjectId: conversation.id,
    });
    const listed = listedRow(testUserPage, row.id);

    await expect.poll(async () => (await activityRowState(row.id)).hasOpenRequest).toBe(true);
    await openActivityAt(testUserPage, `/activity?item=${row.id}`);
    await expect(rowNeedsYou(listed)).toBeVisible();

    const pane = activityLive(testUserPage, "conversation");
    const reply = `Replying, not done yet ${shortId()}`;

    await expect(pane.locator(conversationPane(testUserPage, conversation.id))).toBeVisible({
      timeout: 30_000,
    });
    await sendChatMessage({ composer: paneComposer(pane), text: reply });
    await expect(pane.getByText(reply, { exact: true })).toBeVisible();

    await expect
      .poll(async () => (await activityRowState(row.id)).lastRepliedKey, {
        message: "the reply reaches the row",
      })
      .not.toBeNull();
    expect((await activityRowState(row.id)).hasOpenRequest).toBe(true);
    await expect(rowNeedsYou(listed)).toBeVisible();
  } finally {
    await followUp.deleteFollowUp();
  }
});
