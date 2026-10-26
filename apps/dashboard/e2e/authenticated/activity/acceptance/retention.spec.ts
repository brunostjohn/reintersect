import { expect } from "@playwright/test";
import {
  activityRowState,
  listedRow,
  markNotificationsRead,
  memberNotifications,
  openActivityAt,
  seedMentionRow,
  activityAcceptanceTest as test,
} from "$e2e/fixtures/activityAcceptance";

const MENTION_NOTIFICATION = "person-mentioned-in-comment";

test("a row stays listed after its notification is read and deleted", async ({
  activityJobs,
  testUser,
  testUserCircle,
  testUserPage,
  workspaceActors,
}) => {
  const { row } = await seedMentionRow({
    jobs: activityJobs,
    authorMemberId: workspaceActors.admin.memberId,
    circle: testUserCircle,
    memberId: testUser.memberId,
  });
  const notificationsOf = () =>
    memberNotifications({ memberId: testUser.memberId, notificationType: MENTION_NOTIFICATION });

  await expect.poll(async () => (await notificationsOf()).length).toBe(1);

  const [notification] = await notificationsOf();
  const deleteKey = notification?.deleteKeys[0];

  if (notification === undefined || deleteKey === undefined) {
    throw new Error("Expected the mention notification with a delete key");
  }

  await openActivityAt(testUserPage);
  await expect(listedRow(testUserPage, row.id)).toBeVisible();

  await markNotificationsRead([notification.id]);
  await activityJobs.removeNotifications(deleteKey);
  await expect.poll(async () => (await notificationsOf()).length, { timeout: 30_000 }).toBe(0);

  await expect(listedRow(testUserPage, row.id)).toBeVisible();
  await openActivityAt(testUserPage);
  await expect(listedRow(testUserPage, row.id)).toBeVisible();
  expect((await activityRowState(row.id)).deletedAt).toBeNull();
});
