import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  createPostNotification,
  getCircleActivityWatermark,
  getCircleSidebarBadge,
  getPostReadWatermark,
  makeComment,
  setPostNotificationPreference,
  waitForCircleSidebarItem,
} from "$e2e/fixtures";
import { circleChatOffTest as test } from "$e2e/fixtures/circleChat";

test.describe("Circle ambient activity", () => {
  test("a notification visit acknowledges only its post without advancing the circle", async ({
    userHomePage: userPage,
    workspaceActors,
  }, testInfo) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      await waitForCircleSidebarItem(userPage, circle.name);
      const circleButton = userPage.getByTestId("circleButton").filter({ hasText: circle.name });
      const sidebarBadge = getCircleSidebarBadge(userPage, circle.name);
      const initialWatermark = await getCircleActivityWatermark({
        memberId: workspaceActors.user.memberId,
        teamId: circle.id,
      });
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
      await userPage.screenshot({
        path: testInfo.outputPath("ambient-unseen-desktop.png"),
        animations: "disabled",
      });

      await userPage.setViewportSize({ width: 390, height: 844 });
      await userPage.getByRole("button", { name: "Toggle Sidebar", exact: true }).click();
      await expect(circleButton).toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).toBeVisible();
      await userPage.screenshot({
        path: testInfo.outputPath("ambient-unseen-mobile.png"),
        animations: "disabled",
      });
      await userPage.keyboard.press("Escape");

      await post.navigateTo({ page: userPage });
      await userPage.screenshot({
        path: testInfo.outputPath("ambient-post-mobile.png"),
        animations: "disabled",
      });
      await userPage.getByRole("button", { name: "Toggle Sidebar", exact: true }).click();
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(circleButton).not.toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).not.toBeVisible();
      await userPage.screenshot({
        path: testInfo.outputPath("ambient-read-mobile.png"),
        animations: "disabled",
      });
      await userPage.keyboard.press("Escape");
      await userPage.setViewportSize({ width: 1440, height: 900 });

      await awaitServerMutations(userPage);
      expect(
        await getCircleActivityWatermark({
          memberId: workspaceActors.user.memberId,
          teamId: circle.id,
        }),
      ).toMatchObject({ lastSeenActivityId: initialWatermark.lastSeenActivityId });
      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(circleButton).not.toHaveAccessibleName(/New activity/);
      await expect(sidebarBadge).not.toBeVisible();

      const olderPost = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
      });
      const latestPost = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle,
      });

      await expect(circleButton).toHaveAccessibleName(/New activity/, { timeout: 30_000 });
      const notification = await createPostNotification({
        memberId: workspaceActors.user.memberId,
        post: latestPost,
        circle,
      });

      try {
        const item = userPage.getByTestId("notificationItem").filter({ hasText: latestPost.title });
        await expect(item).toBeVisible({ timeout: 30_000 });
        await item.getByText(latestPost.title, { exact: true }).click();
        await expect(userPage).toHaveURL(latestPost.url);
        await expect(userPage.getByTestId("postTitle").getByText(latestPost.title)).toBeVisible();
        await waitForCircleSidebarItem(userPage, circle.name);
        await expect(circleButton).toHaveAccessibleName(/New activity/);
        await expect(sidebarBadge).toBeVisible();
        await awaitServerMutations(userPage);
        expect(await notification.getReadState()).toEqual({ isRead: true });
        expect(
          await getCircleActivityWatermark({
            memberId: workspaceActors.user.memberId,
            teamId: circle.id,
          }),
        ).toMatchObject({ lastSeenActivityId: initialWatermark.lastSeenActivityId });

        await olderPost.navigateTo({ page: userPage });
        await waitForCircleSidebarItem(userPage, circle.name);
        await expect(circleButton).not.toHaveAccessibleName(/New activity/);
        await expect(sidebarBadge).not.toBeVisible();
        await awaitServerMutations(userPage);
      } finally {
        await notification.deleteNotification();
      }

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

  test("muting hides only that post and unmuting restores its unseen activity", async ({
    userHomePage: userPage,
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
      const initialWatermark = await getCircleActivityWatermark({
        memberId: workspaceActors.user.memberId,
        teamId: circle.id,
      });
      const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
      const notification = await createPostNotification({
        memberId: workspaceActors.user.memberId,
        post,
        circle,
      });

      try {
        const item = userPage.getByTestId("notificationItem").filter({ hasText: post.title });
        await expect(item).toBeVisible({ timeout: 30_000 });
        await expect(circleButton).toHaveAccessibleName(/New activity/, { timeout: 30_000 });
        await setPostNotificationPreference({
          memberId: workspaceActors.user.memberId,
          postId: post.id,
          notificationPreference: "muted",
        });
        await expect(circleButton).not.toHaveAccessibleName(/New activity/);
        await expect(getCircleSidebarBadge(userPage, circle.name)).not.toBeVisible();
        await expect(item).toBeVisible();
        expect(await notification.getReadState()).toEqual({ isRead: false });

        await setPostNotificationPreference({
          memberId: workspaceActors.user.memberId,
          postId: post.id,
          notificationPreference: "default",
        });
        await expect(circleButton).toHaveAccessibleName(/New activity/);

        const otherPost = await createPost({
          authorMemberId: workspaceActors.admin.memberId,
          circle,
        });
        await setPostNotificationPreference({
          memberId: workspaceActors.user.memberId,
          postId: post.id,
          notificationPreference: "muted",
        });
        await expect(circleButton).toHaveAccessibleName(/New activity/);
        await setPostNotificationPreference({
          memberId: workspaceActors.user.memberId,
          postId: otherPost.id,
          notificationPreference: "muted",
        });
        await expect(circleButton).not.toHaveAccessibleName(/New activity/);
        expect(
          await getCircleActivityWatermark({
            memberId: workspaceActors.user.memberId,
            teamId: circle.id,
          }),
        ).toMatchObject({ lastSeenActivityId: initialWatermark.lastSeenActivityId });
        expect(
          await getPostReadWatermark({ memberId: workspaceActors.user.memberId, postId: post.id }),
        ).toMatchObject({ lastSeenActivityId: null });

        await setPostNotificationPreference({
          memberId: workspaceActors.user.memberId,
          postId: post.id,
          notificationPreference: "default",
        });
        await expect(circleButton).toHaveAccessibleName(/New activity/);
      } finally {
        await notification.deleteNotification();
      }
    } finally {
      await circle.deleteCircle();
    }
  });

  test("the conversation mute action suppresses subsequent reply activity", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      const post = await createPost({ authorMemberId: workspaceActors.admin.memberId, circle });
      await post.navigateTo({ page: userPage });
      const postActions = userPage
        .getByRole("article", { name: "Original post", exact: true })
        .getByRole("button", { name: "More options", exact: true });
      await postActions.click();
      await userPage.getByRole("menuitem", { name: "Follow conversation", exact: true }).click();
      await postActions.click();
      await userPage
        .getByRole("menuitem", {
          name: "Turn off notifications for this conversation",
          exact: true,
        })
        .click();
      await awaitServerMutations(userPage);
      expect(
        await getPostReadWatermark({ memberId: workspaceActors.user.memberId, postId: post.id }),
      ).toMatchObject({ notificationPreference: "muted" });

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circle.name);
      const circleButton = userPage.getByTestId("circleButton").filter({ hasText: circle.name });
      await post.navigateTo({ page: adminPage });
      const { content } = await makeComment({ page: adminPage });
      await awaitServerMutations(adminPage);
      await expect(circleButton).not.toHaveAccessibleName(/New activity/);

      await setPostNotificationPreference({
        memberId: workspaceActors.user.memberId,
        postId: post.id,
        notificationPreference: "default",
      });
      await expect(circleButton).toHaveAccessibleName(/New activity/, { timeout: 30_000 });
      await post.navigateTo({ page: userPage });
      await expect(userPage.getByText(content, { exact: true })).toBeVisible();
      await awaitServerMutations(userPage);
      const response = await makeComment({ page: userPage });
      await expect(adminPage.getByText(response.content, { exact: true })).toBeVisible();
    } finally {
      await circle.deleteCircle();
    }
  });
});
