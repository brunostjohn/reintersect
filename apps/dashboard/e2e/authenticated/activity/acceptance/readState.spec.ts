import { expect } from "@playwright/test";
import { sidebarActivityBadge } from "$e2e/fixtures/activity";
import {
  activityRowState,
  listedRow,
  openActivityAt,
  paneAction,
  rowMenuItem,
  rowUnreadTitle,
  seedMentionRow,
  activityAcceptanceTest as test,
} from "$e2e/fixtures/activityAcceptance";

test("opening a row reads it, and Mark unread brings back the row and the badge", async ({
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
  const older = await seedMentionRow(seed);
  const newer = await seedMentionRow(seed);
  const olderRow = listedRow(testUserPage, older.row.id);
  const newerRow = listedRow(testUserPage, newer.row.id);

  await openActivityAt(testUserPage);

  await expect(newerRow).toHaveAttribute("aria-current", "true");
  await expect(rowUnreadTitle(newerRow)).toHaveCount(0);
  await expect(rowUnreadTitle(olderRow)).toBeVisible();
  await expect(sidebarActivityBadge(testUserPage)).toHaveText("1");

  await olderRow.click();

  await expect(olderRow).toHaveAttribute("aria-current", "true");
  await expect(rowUnreadTitle(olderRow)).toHaveCount(0);
  await expect(sidebarActivityBadge(testUserPage)).toHaveCount(0);
  await expect.poll(async () => (await activityRowState(older.row.id)).unread).toBe(false);

  await (await rowMenuItem({ page: testUserPage, row: olderRow, name: "Mark unread" })).click();

  await expect(rowUnreadTitle(olderRow)).toBeVisible();
  await expect(sidebarActivityBadge(testUserPage)).toHaveText("1");
  await expect.poll(async () => (await activityRowState(older.row.id)).unread).toBe(true);

  await newerRow.click();
  await expect(newerRow).toHaveAttribute("aria-current", "true");
  await paneAction(testUserPage, "Mark unread").press("Enter");

  await expect(rowUnreadTitle(newerRow)).toBeVisible();
  await expect(sidebarActivityBadge(testUserPage)).toHaveText("2");
  await expect.poll(async () => (await activityRowState(newer.row.id)).unread).toBe(true);

  await testUserPage.reload();
  await expect(rowUnreadTitle(olderRow)).toBeVisible({ timeout: 30_000 });
});
