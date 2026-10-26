import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  activityRowState,
  bulkMenuItem,
  listedRow,
  openActivityAt,
  rowUnreadTitle,
  seedMentionRow,
  activityAcceptanceTest as test,
  undoButton,
  undoLine,
  waitForRecordedRow,
} from "$e2e/fixtures/activityAcceptance";
import { createCircle, TestRuntime } from "$e2e/fixtures/db";

const BULK_TIMEOUT_MS = 150_000;

const unreadCount = (ids: readonly string[]) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.activityItem.count({ where: { id: { in: [...ids] }, unread: true } });
  }).pipe(TestRuntime.runPromise);

const deletedCount = (ids: readonly string[]) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.activityItem.count({
      where: { id: { in: [...ids] }, deletedAt: { not: null } },
    });
  }).pipe(TestRuntime.runPromise);

test("Mark all read and Delete all read each come back with Undo", async ({
  activityJobs,
  testUser,
  testUserCircle,
  testUserPage,
  workspaceActors,
}) => {
  test.setTimeout(BULK_TIMEOUT_MS);

  const actorId = workspaceActors.admin.memberId;
  const extraCircles = await Promise.all(
    [0, 1].map(() =>
      createCircle({
        members: [{ memberId: testUser.memberId }],
        organizationId: workspaceActors.workspace.id,
        ownerMemberId: actorId,
      }),
    ),
  );

  try {
    const circles = [testUserCircle, ...extraCircles];

    for (const circle of circles) {
      await activityJobs.addedToCircle({
        circleId: circle.id,
        memberId: testUser.memberId,
        actorId,
      });
    }

    const notices = await Promise.all(
      circles.map((circle) =>
        waitForRecordedRow({
          memberId: testUser.memberId,
          subjectKind: "circle",
          subjectId: circle.id,
        }),
      ),
    );
    const mention = await seedMentionRow({
      jobs: activityJobs,
      authorMemberId: actorId,
      circle: testUserCircle,
      memberId: testUser.memberId,
    });
    const noticeIds = notices.map(({ id }) => id);
    const allIds = [...noticeIds, mention.row.id];

    await openActivityAt(testUserPage);
    for (const id of allIds) await expect(listedRow(testUserPage, id)).toBeVisible();
    await expect.poll(() => unreadCount(allIds)).toBe(allIds.length - 1);

    await (await bulkMenuItem(testUserPage, "Mark all read")).click();

    await expect(undoLine(testUserPage, "Marked all read")).toBeVisible();
    for (const id of allIds)
      await expect(rowUnreadTitle(listedRow(testUserPage, id))).toHaveCount(0);
    await expect.poll(() => unreadCount(allIds)).toBe(0);

    await undoButton(testUserPage, "Marked all read").click();

    await expect.poll(() => unreadCount(allIds)).toBe(allIds.length - 1);

    await (await bulkMenuItem(testUserPage, "Mark all read")).click();
    await expect.poll(() => unreadCount(allIds)).toBe(0);
    await (await bulkMenuItem(testUserPage, "Delete all read")).click();

    await expect(undoLine(testUserPage, "Deleted read activity")).toContainText(
      "Kept 1 that needs you",
    );
    for (const id of noticeIds) await expect(listedRow(testUserPage, id)).toHaveCount(0);
    await expect(listedRow(testUserPage, mention.row.id)).toBeVisible();
    await expect.poll(() => deletedCount(noticeIds)).toBe(noticeIds.length);
    expect((await activityRowState(mention.row.id)).deletedAt).toBeNull();

    await undoButton(testUserPage, "Deleted read activity").click();

    for (const id of noticeIds) await expect(listedRow(testUserPage, id)).toBeVisible();
    await expect.poll(() => deletedCount(noticeIds)).toBe(0);
  } finally {
    await Promise.all(extraCircles.map((circle) => circle.deleteCircle()));
  }
});
