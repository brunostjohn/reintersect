import { expect } from "@playwright/test";
import {
  activityRowState,
  listedRow,
  memberNotifications,
  openActivityAt,
  paneAction,
  rowMenuItem,
  rowNeedsYou,
  seedMentionRow,
  activityAcceptanceTest as test,
  undoButton,
  undoLine,
  waitForRecordedRow,
} from "$e2e/fixtures/activityAcceptance";

test("Delete comes back with Undo, and replaying the same signal keeps it deleted", async ({
  activityJobs,
  testUser,
  testUserCircle,
  testUserPage,
  workspaceActors,
}) => {
  const { message, row } = await seedMentionRow({
    jobs: activityJobs,
    authorMemberId: workspaceActors.admin.memberId,
    circle: testUserCircle,
    memberId: testUser.memberId,
  });
  const listed = listedRow(testUserPage, row.id);

  await openActivityAt(testUserPage, `/activity?item=${row.id}`);
  await expect(rowNeedsYou(listed)).toBeVisible();

  await paneAction(testUserPage, "Delete").click();

  await expect(listed).toHaveCount(0);
  await expect(undoLine(testUserPage, "Deleted")).toBeVisible();
  await expect.poll(async () => (await activityRowState(row.id)).deletedAt).not.toBeNull();

  await undoButton(testUserPage, "Deleted").click();

  await expect(listed).toBeVisible();
  await expect(rowNeedsYou(listed)).toBeVisible();
  await expect.poll(async () => (await activityRowState(row.id)).deletedAt).toBeNull();
  expect((await activityRowState(row.id)).hasOpenRequest).toBe(true);

  await (await rowMenuItem({ page: testUserPage, row: listed, name: "Delete" })).click();

  await expect(listed).toHaveCount(0);
  await expect.poll(async () => (await activityRowState(row.id)).deletedAt).not.toBeNull();

  await activityJobs.mentioned({
    messageId: message.id,
    memberId: testUser.memberId,
    actorId: workspaceActors.admin.memberId,
  });
  await activityJobs.addedToCircle({
    circleId: testUserCircle.id,
    memberId: testUser.memberId,
    actorId: workspaceActors.admin.memberId,
  });
  const circleRow = await waitForRecordedRow({
    memberId: testUser.memberId,
    subjectKind: "circle",
    subjectId: testUserCircle.id,
  });
  await expect
    .poll(
      async () =>
        (
          await memberNotifications({
            memberId: testUser.memberId,
            notificationType: "person-mentioned-in-comment",
          })
        ).length,
      { timeout: 30_000 },
    )
    .toBe(2);

  expect((await activityRowState(row.id)).deletedAt).not.toBeNull();
  await openActivityAt(testUserPage);
  await expect(listedRow(testUserPage, circleRow.id)).toBeVisible();
  await expect(listed).toHaveCount(0);
});
