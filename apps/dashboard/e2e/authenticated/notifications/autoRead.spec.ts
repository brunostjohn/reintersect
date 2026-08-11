import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  getCircleSidebarBadge,
  makeCircleThroughUI,
  makePostThroughUI,
  subscribeToCircle,
  seededTest as test,
  waitForCircleSidebarItem,
} from "$e2e/fixtures";

test.describe("Notification auto-read", () => {
  test("direct navigation marks only matching circle notifications read", async ({
    adminPage,
    userPage,
  }) => {
    test.setTimeout(90_000);

    const {
      slug: circleSlug,
      name: circleName,
      deleteCircle,
    } = await makeCircleThroughUI({
      page: adminPage,
    });

    await addMemberToCircle({ page: adminPage, circleSlug });
    await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await subscribeToCircle({ page: userPage, slug: circleSlug });

    const { deletePost, postUrl } = await makePostThroughUI({
      page: adminPage,
      circle: circleSlug,
      postTitle: "Auto-read notification test",
      postContent: "This post should stay unread until the conversation opens",
    });

    try {
      const postPath = new URL(postUrl).pathname;

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circleName);

      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("1", {
        timeout: 30_000,
      });

      await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circleName);

      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("1", {
        timeout: 30_000,
      });

      await userPage.goto(postPath, { waitUntil: "load" });
      await expect(userPage).toHaveURL(new RegExp(`/circles/${circleSlug}/conversation/.+`));
      await waitForCircleSidebarItem(userPage, circleName);
      await expect(getCircleSidebarBadge(userPage, circleName)).not.toBeVisible({
        timeout: 30_000,
      });

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebarItem(userPage, circleName);
      await expect(getCircleSidebarBadge(userPage, circleName)).not.toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await deletePost();
      await deleteCircle();
    }
  });
});
