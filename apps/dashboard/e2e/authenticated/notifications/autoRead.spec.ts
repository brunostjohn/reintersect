import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  getCircleSidebarBadge,
  makePostThroughUI,
  setCircleNotificationMode,
  test,
  waitForCircleSidebarItem,
} from "$e2e/fixtures";

test.describe("Notification auto-read", () => {
  test("direct navigation marks only matching circle notifications read", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.setTimeout(90_000);

    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await circle.navigateTo({ page: userPage });
    await setCircleNotificationMode({ mode: "all", page: userPage, slug: circle.slug });
    await awaitServerMutations(userPage);

    const { postUrl } = await makePostThroughUI({
      page: adminPage,
      circle: circle.slug,
      postTitle: "Auto-read notification test",
      postContent: "This post should stay unread until the conversation opens",
    });
    await awaitServerMutations(adminPage);

    try {
      const postPath = new URL(postUrl).pathname;

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circle.name);

      await expect(getCircleSidebarBadge(userPage, circle.name)).toHaveText("1", {
        timeout: 30_000,
      });

      await userPage.goto(`/circles/${circle.slug}`, { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circle.name);

      await expect(getCircleSidebarBadge(userPage, circle.name)).toHaveText("1", {
        timeout: 30_000,
      });

      await userPage.goto(postPath, { waitUntil: "load" });
      await expect(userPage).toHaveURL(new RegExp(`/circles/${circle.slug}/conversation/.+`));
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(getCircleSidebarBadge(userPage, circle.name)).not.toBeVisible({
        timeout: 30_000,
      });
      await awaitServerMutations(userPage);

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circle.name);
      await expect(getCircleSidebarBadge(userPage, circle.name)).not.toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await awaitServerMutations(adminPage);
      await circle.deleteCircle();
    }
  });
});
