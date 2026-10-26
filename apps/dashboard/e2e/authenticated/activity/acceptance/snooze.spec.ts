import { expect } from "@playwright/test";
import {
  activityRowState,
  listedRow,
  openActivityAt,
  rowMenuItem,
  rowNeedsYou,
  seedMentionRow,
  activityAcceptanceTest as test,
  undoButton,
  undoLine,
} from "$e2e/fixtures/activityAcceptance";

test("snoozing hides a row, Undo wakes it, and a new request wakes it again", async ({
  activityJobs,
  testUser,
  testUserCircle,
  testUserPage,
  workspaceActors,
}) => {
  const seed = {
    jobs: activityJobs,
    authorMemberId: workspaceActors.admin.memberId,
    circle: testUserCircle,
    memberId: testUser.memberId,
  };
  const { conversation, row } = await seedMentionRow(seed);
  const listed = listedRow(testUserPage, row.id);

  await openActivityAt(testUserPage);
  await expect(listed).toBeVisible();

  await (await rowMenuItem({ page: testUserPage, row: listed, name: "Tomorrow morning" })).click();

  await expect(listed).toHaveCount(0);
  await expect(undoLine(testUserPage, "Snoozed")).toBeVisible();
  await expect.poll(async () => (await activityRowState(row.id)).snoozedUntil).not.toBeNull();

  await undoButton(testUserPage, "Snoozed").click();

  await expect(listed).toBeVisible();
  await expect.poll(async () => (await activityRowState(row.id)).snoozedUntil).toBeNull();

  await (await rowMenuItem({ page: testUserPage, row: listed, name: "Next week" })).click();

  await expect(listed).toHaveCount(0);
  await expect.poll(async () => (await activityRowState(row.id)).snoozedUntil).not.toBeNull();
  await openActivityAt(testUserPage);
  await expect(listed).toHaveCount(0);

  await seedMentionRow({ ...seed, conversation });

  await expect
    .poll(async () => (await activityRowState(row.id)).snoozedUntil, { timeout: 30_000 })
    .toBeNull();
  await openActivityAt(testUserPage);
  await expect(listed).toBeVisible();
  await expect(rowNeedsYou(listed)).toBeVisible();
});
