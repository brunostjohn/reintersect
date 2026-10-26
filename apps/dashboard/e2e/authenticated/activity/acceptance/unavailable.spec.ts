import { expect } from "@playwright/test";
import {
  activityRowState,
  listedRow,
  openActivityAt,
  removeCircleMembership,
  seedMentionRow,
  activityAcceptanceTest as test,
  unavailableState,
} from "$e2e/fixtures/activityAcceptance";

test("losing access to the circle leaves the row in its unavailable state", async ({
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

  await removeCircleMembership({ circleId: testUserCircle.id, memberId: testUser.memberId });
  await activityJobs.revokeCircleMember({
    circleId: testUserCircle.id,
    memberId: testUser.memberId,
  });
  await expect
    .poll(async () => (await activityRowState(row.id)).unavailableAt, { timeout: 30_000 })
    .not.toBeNull();

  await openActivityAt(testUserPage, `/activity?item=${row.id}`);

  await expect(listedRow(testUserPage, row.id)).toHaveAttribute("aria-current", "true");
  await expect(unavailableState(testUserPage)).toContainText("You don't have access anymore");
  await expect(
    unavailableState(testUserPage).getByRole("button", {
      name: "Remove from Activity",
      exact: true,
    }),
  ).toBeVisible();
});
