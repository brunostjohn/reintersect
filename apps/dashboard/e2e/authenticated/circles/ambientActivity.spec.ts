import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  getCircleActivityWatermark,
  getCircleSidebarBadge,
  test,
  waitForCircleSidebarItem,
} from "$e2e/fixtures";

test.describe("Circle ambient activity", () => {
  test("shows unseen activity except for the open conversation", async ({
    userPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      await waitForCircleSidebarItem(userPage, circle.name);
      const circleButton = userPage.getByTestId("circleButton").filter({ hasText: circle.name });
      const sidebarBadge = getCircleSidebarBadge(userPage, circle.name);
      const expectActivitySeen = () =>
        expect
          .poll(
            async () => {
              const { lastSeenActivityId, team } = await getCircleActivityWatermark({
                memberId: workspaceActors.user.memberId,
                teamId: circle.id,
              });
              return team.latestActivityId !== null && lastSeenActivityId === team.latestActivityId;
            },
            { timeout: 30_000 },
          )
          .toBe(true);

      await expect(circleButton).not.toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).not.toBeVisible();

      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
      });

      await expect(circleButton).toHaveAccessibleName(/New activity/, { timeout: 30_000 });
      await expect(sidebarBadge).toBeVisible();
      await expect(sidebarBadge).toHaveAttribute("aria-hidden", "true");

      await post.navigateTo({ page: userPage });
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(circleButton).not.toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).not.toBeVisible();

      await expectActivitySeen();
      await awaitServerMutations(userPage);
      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(circleButton).not.toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).not.toBeVisible();

      await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
      });
      const latestPost = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
      });

      await expect(circleButton).toHaveAccessibleName(/New activity/, { timeout: 30_000 });
      await latestPost.navigateTo({ page: userPage });
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(circleButton).toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).toBeVisible();

      await awaitServerMutations(userPage);
      await circle.navigateTo({ page: userPage });
      await expectActivitySeen();
      await awaitServerMutations(userPage);

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(circleButton).not.toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).not.toBeVisible();
    } finally {
      await circle.deleteCircle();
    }
  });
});
