import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createAppStreamViaApi,
  createCircle,
  getCircleActivityWatermark,
  getCircleSidebarBadge,
  getPostAmbientActivity,
  getPostReadWatermark,
  postAppStreamEvent,
  setPostNotificationPreference,
  shortId,
  test,
  waitForCircleSidebarItem,
} from "$e2e/fixtures";

test("promoted app conversations respect mute and acknowledge app-authored activity", async ({
  adminPage,
  request,
  userPage,
  workspaceActors,
}) => {
  const circle = await createCircle({
    kind: "posts",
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
    const stream = await createAppStreamViaApi({
      name: `Deployments ${shortId()}`,
      page: adminPage,
      slug: circle.slug,
    });
    const title = `Deployment ${shortId()}`;
    const threadKey = `ambient-${shortId()}`;
    const persona = `Release bot ${shortId()}`;
    const event = await postAppStreamEvent({
      body: "Deployment started",
      name: persona,
      request,
      threadKey,
      title,
      url: stream.url,
    });
    const postId = event.conversation_id;

    expect(await getPostAmbientActivity(postId)).toMatchObject({
      appEventCount: 1,
      feedEvent: null,
      activity: [],
    });
    await expect(circleButton).not.toHaveAccessibleName(/New activity/);
    await expect(getCircleSidebarBadge(userPage, circle.name)).not.toBeVisible();

    await adminPage.goto(`/circles/${circle.slug}/app-streams`, { waitUntil: "load" });
    const adminCard = adminPage.getByRole("link").filter({ hasText: title });
    await expect(adminCard).toBeVisible({ timeout: 30_000 });
    await adminCard.getByText(title).hover();
    await adminCard.getByRole("button", { name: "Move to circle", exact: true }).click();
    await expect(adminCard.getByText("Moved to circle", { exact: true })).toBeVisible();
    await awaitServerMutations(adminPage);
    expect(await getPostAmbientActivity(postId)).toMatchObject({
      promotedByMemberId: workspaceActors.admin.memberId,
      feedEvent: { activitySortPath: expect.any(String) },
    });
    await expect(circleButton).toHaveAccessibleName(/New activity/, { timeout: 30_000 });

    await setPostNotificationPreference({
      memberId: workspaceActors.user.memberId,
      postId,
      notificationPreference: "muted",
    });
    await expect(circleButton).not.toHaveAccessibleName(/New activity/);
    const mutedBody = `Deployment completed ${shortId()}`;
    const mutedEvent = await postAppStreamEvent({
      body: mutedBody,
      name: persona,
      request,
      threadKey,
      url: stream.url,
    });
    expect(mutedEvent).toMatchObject({ created: false, conversation_id: postId });
    const mutedActivity = await getPostAmbientActivity(postId);
    expect(mutedActivity.appEventCount).toBe(2);
    expect(mutedActivity.activity[0]).toMatchObject({
      id: mutedActivity.feedEvent?.activitySortPath,
      actor: { kind: "app", displayName: persona },
    });
    await expect(circleButton).not.toHaveAccessibleName(/New activity/);
    expect(
      await getCircleActivityWatermark({
        memberId: workspaceActors.user.memberId,
        teamId: circle.id,
      }),
    ).toMatchObject({ lastSeenActivityId: initialWatermark.lastSeenActivityId });

    await setPostNotificationPreference({
      memberId: workspaceActors.user.memberId,
      postId,
      notificationPreference: "default",
    });
    await expect(circleButton).toHaveAccessibleName(/New activity/);
    await userPage.goto(`/circles/${circle.slug}/app-streams`, { waitUntil: "load" });
    const userCard = userPage.getByRole("link").filter({ hasText: title });
    await expect(userCard).toBeVisible({ timeout: 30_000 });
    await userCard.getByText(title, { exact: true }).click();
    await expect(userPage).toHaveURL(`/circles/${circle.slug}/conversation/${postId}`);
    await expect(userPage.getByTestId("postTitle").getByText(title)).toBeVisible();
    await expect(userPage.getByText(mutedBody, { exact: true })).toBeVisible();
    await awaitServerMutations(userPage);
    expect(
      await getPostReadWatermark({ memberId: workspaceActors.user.memberId, postId }),
    ).toMatchObject({ lastSeenActivityId: mutedActivity.feedEvent?.activitySortPath });

    await userPage.goto("/", { waitUntil: "load" });
    await waitForCircleSidebarItem(userPage, circle.name);
    await expect(circleButton).not.toHaveAccessibleName(/New activity/);
    const nextBody = `Deployment verified ${shortId()}`;
    await postAppStreamEvent({
      body: nextBody,
      name: persona,
      request,
      threadKey,
      url: stream.url,
    });
    await expect(circleButton).toHaveAccessibleName(/New activity/, { timeout: 30_000 });

    await userPage.goto(`/circles/${circle.slug}/app-streams`, { waitUntil: "load" });
    await expect(userCard).toBeVisible({ timeout: 30_000 });
    await userCard.getByText(title, { exact: true }).click();
    await expect(userPage.getByText(nextBody, { exact: true })).toBeVisible();
    await awaitServerMutations(userPage);
    const latestActivity = await getPostAmbientActivity(postId);
    expect(
      await getPostReadWatermark({ memberId: workspaceActors.user.memberId, postId }),
    ).toMatchObject({ lastSeenActivityId: latestActivity.feedEvent?.activitySortPath });
    await userPage.goto("/", { waitUntil: "load" });
    await waitForCircleSidebarItem(userPage, circle.name);
    await expect(circleButton).not.toHaveAccessibleName(/New activity/);
    expect(
      await getCircleActivityWatermark({
        memberId: workspaceActors.user.memberId,
        teamId: circle.id,
      }),
    ).toMatchObject({ lastSeenActivityId: initialWatermark.lastSeenActivityId });
  } finally {
    await circle.deleteCircle();
  }
});
