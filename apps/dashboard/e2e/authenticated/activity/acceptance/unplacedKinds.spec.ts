import { expect } from "@playwright/test";
import { activityRowReason, activitySurface } from "$e2e/fixtures/activity";
import {
  listedRow,
  openActivityAt,
  promoteToAdmin,
  rowNeedsYou,
  seedAppPublishRequest,
  activityAcceptanceTest as test,
  waitForRecordedRow,
} from "$e2e/fixtures/activityAcceptance";

test("being added to a circle shows a row that names who added you", async ({
  activityJobs,
  testUser,
  testUserCircle,
  testUserPage,
  workspaceActors,
}) => {
  await activityJobs.addedToCircle({
    circleId: testUserCircle.id,
    memberId: testUser.memberId,
    actorId: workspaceActors.admin.memberId,
  });

  const row = await waitForRecordedRow({
    memberId: testUser.memberId,
    subjectKind: "circle",
    subjectId: testUserCircle.id,
  });

  await openActivityAt(testUserPage);

  const listed = listedRow(testUserPage, row.id);

  await expect(listed).toBeVisible();
  await expect(listed.locator("[data-row-title]")).toHaveText(testUserCircle.name);
  await expect(activityRowReason(listed)).toHaveText(
    `${workspaceActors.admin.firstName} added you to this circle`,
  );
  await expect(listed.locator("[data-row-face]")).toBeVisible();
  await expect(rowNeedsYou(listed)).toHaveCount(0);
});

test("an app publish request needs an admin's approval", async ({
  activityJobs,
  testUser,
  testUserPage,
  workspaceActors,
}) => {
  await promoteToAdmin(testUser.memberId);

  const request = await seedAppPublishRequest({
    organizationId: workspaceActors.workspace.id,
    requesterMemberId: workspaceActors.user.memberId,
  });

  try {
    await activityJobs.publishRequested({
      requestId: request.id,
      actorId: workspaceActors.user.memberId,
    });

    const row = await waitForRecordedRow({
      memberId: testUser.memberId,
      subjectKind: "appPublishRequest",
      subjectId: request.id,
    });

    await openActivityAt(testUserPage, `/activity?item=${row.id}`);

    const listed = listedRow(testUserPage, row.id);

    await expect(listed).toBeVisible();
    await expect(listed.locator("[data-row-title]")).toHaveText(request.appName);
    await expect(activityRowReason(listed)).toHaveText(
      `${workspaceActors.user.firstName} asked to publish an app`,
    );
    await expect(rowNeedsYou(listed)).toHaveAttribute("aria-label", "Needs your approval");
    await expect(listed).toHaveAttribute("aria-current", "true");
    await expect(
      activitySurface(testUserPage).getByText(`Publish ${request.appName} version 1`, {
        exact: true,
      }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      activitySurface(testUserPage).getByText("Review the request", { exact: true }),
    ).toBeVisible();
  } finally {
    await request.deleteRequest();
  }
});

test.fixme("a Connect conversion reminder shows a circle row (no e2e seed for a Connect peer and reminder window)", async () => {});
