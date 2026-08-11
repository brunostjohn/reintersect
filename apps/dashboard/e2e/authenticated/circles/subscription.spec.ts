import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  deleteCircle,
  getCircleSidebarBadge,
  makeCircleThroughUI,
  makePostThroughUI,
  subscribeToCircle,
  test,
  unsubscribeFromCircle,
  waitForCircleSidebar,
} from "$e2e/fixtures";

test.describe
  .skip("Circle subscription", () => {
    let circleEmoji = "";
    let circleName = "";
    let circleSlug = "";

    test.beforeEach(async ({ adminPage }) => {
      ({
        slug: circleSlug,
        name: circleName,
        emoji: circleEmoji,
      } = await makeCircleThroughUI({ page: adminPage }));
    });

    test.afterEach(async ({ adminPage }) => {
      await deleteCircle({ page: adminPage, name: circleName, slug: circleSlug });
    });

    test("member can unsubscribe from a circle and it persists after reload", async ({
      adminPage,
    }) => {
      await unsubscribeFromCircle({ page: adminPage, slug: circleSlug });

      await adminPage.reload({ waitUntil: "load" });
      await expect(adminPage).toHaveURL(`/circles/${circleSlug}`);
      await expect(
        adminPage.getByRole("button", {
          name: "Turn on notifications for new posts in this circle",
        }),
      ).toBeVisible();
    });

    test("member can re-subscribe after unsubscribing and it persists after reload", async ({
      adminPage,
    }) => {
      await unsubscribeFromCircle({ page: adminPage, slug: circleSlug });
      await subscribeToCircle({ page: adminPage, slug: circleSlug });

      await adminPage.reload({ waitUntil: "load" });
      await expect(adminPage).toHaveURL(`/circles/${circleSlug}`);
      await expect(
        adminPage.getByRole("button", {
          name: "Turn off notifications for new posts in this circle",
        }),
      ).toBeVisible();
    });

    test("subscribed member sees notification badge when another user posts", async ({
      adminPage,
      userPage,
    }) => {
      await addMemberToCircle({ page: adminPage, circleSlug: circleSlug });
      await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
      await subscribeToCircle({ page: userPage, slug: circleSlug });

      const { deletePost } = await makePostThroughUI({
        page: adminPage,
        circle: circleSlug,
        postTitle: "Notification Test",
        postContent: "This should trigger a notification badge",
        redirectToCircleAfterCreate: true,
      });

      // Badge is "2": 1 from "added to circle" + 1 from the new post
      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("2", {
        timeout: 30_000,
      });

      await deletePost();
    });

    test("unsubscribed member does NOT see notification badge when another user posts", async ({
      adminPage,
      userPage,
    }) => {
      await addMemberToCircle({ page: adminPage, circleSlug: circleSlug });
      await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
      await expect(
        userPage.getByRole("button", {
          name: "Turn on notifications for new posts in this circle",
        }),
      ).toBeVisible();

      // Badge starts at "1" from the "added to circle" notification
      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("1", {
        timeout: 30_000,
      });

      const { deletePost } = await makePostThroughUI({
        page: adminPage,
        circle: circleSlug,
        postTitle: "No Notification Test",
        postContent: "This should NOT trigger a notification badge",
        redirectToCircleAfterCreate: true,
      });

      // Badge should stay at "1" — no new post notification for unsubscribed member
      await userPage.waitForTimeout(10_000);
      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("1");

      await deletePost();
    });

    test("subscribed member sees notification on home page that links to the post", async ({
      adminPage,
      userPage,
    }) => {
      await addMemberToCircle({ page: adminPage, circleSlug: circleSlug });
      await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
      await subscribeToCircle({ page: userPage, slug: circleSlug });

      const { title, deletePost } = await makePostThroughUI({
        page: adminPage,
        circle: circleSlug,
        postTitle: "Home Notification Test",
        postContent: "This post should appear as a notification on the home page",
        redirectToCircleAfterCreate: true,
      });

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(userPage);

      const notificationSubject = `New conversation in ${circleEmoji}${circleName}.`;
      const notificationLink = userPage.getByRole("link").filter({ hasText: notificationSubject });
      await expect(notificationLink.first()).toBeVisible({ timeout: 30_000 });

      const href = await notificationLink.first().getAttribute("href");
      expect(href).toMatch(new RegExp(`/circles/${circleSlug}/conversation/.+`));

      await notificationLink.first().click();
      await expect(userPage).toHaveURL(new RegExp(`/circles/${circleSlug}/conversation/.+`));
      await expect(userPage.getByTestId("postTitle").getByText(title)).toBeVisible();

      await deletePost();
    });

    test("clicking a notification marks it as read and removes the circle sidebar badge", async ({
      adminPage,
      userPage,
    }) => {
      await addMemberToCircle({ page: adminPage, circleSlug: circleSlug });
      await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
      await subscribeToCircle({ page: userPage, slug: circleSlug });

      const { deletePost } = await makePostThroughUI({
        page: adminPage,
        circle: circleSlug,
        postTitle: "Badge Removal Test",
        postContent: "Clicking this notification should remove the sidebar badge",
        redirectToCircleAfterCreate: true,
      });

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(userPage);

      // Badge is "2": 1 from "added to circle" + 1 from the new post
      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("2", {
        timeout: 30_000,
      });

      const notificationSubject = `New conversation in ${circleEmoji}${circleName}.`;
      const notificationLink = userPage.getByRole("link").filter({ hasText: notificationSubject });
      await expect(notificationLink.first()).toBeVisible();
      await notificationLink.first().click();

      await expect(userPage).toHaveURL(new RegExp(`/circles/${circleSlug}/conversation/.+`));

      // Badge should drop to "1" — only the "added to circle" notification remains unread
      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(userPage);
      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("1");

      await deletePost();
    });

    test("two posts result in two notification badges and two notifications", async ({
      adminPage,
      userPage,
    }) => {
      await addMemberToCircle({ page: adminPage, circleSlug: circleSlug });
      await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
      await subscribeToCircle({ page: userPage, slug: circleSlug });

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(userPage);

      const { deletePost: deletePost1 } = await makePostThroughUI({
        page: adminPage,
        circle: circleSlug,
        postTitle: "First Post",
        postContent: "First post for badge count test",
        redirectToCircleAfterCreate: true,
      });
      const { deletePost: deletePost2 } = await makePostThroughUI({
        page: adminPage,
        circle: circleSlug,
        postTitle: "Second Post",
        postContent: "Second post for badge count test",
        redirectToCircleAfterCreate: true,
      });

      // Badge is "3": 1 from "added to circle" + 2 from posts
      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("3", {
        timeout: 30_000,
      });

      const notificationSubject = `New conversation in ${circleEmoji}${circleName}.`;
      const notifications = userPage.getByRole("link").filter({ hasText: notificationSubject });
      await expect(notifications).toHaveCount(2);

      await deletePost2();
      await deletePost1();
    });

    test("user added to a circle receives a notification that links to the circle and clears the badge", async ({
      adminPage,
      userPage,
    }) => {
      await addMemberToCircle({ page: adminPage, circleSlug: circleSlug });
      await userPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
      await subscribeToCircle({ page: userPage, slug: circleSlug });

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(userPage);

      await expect(getCircleSidebarBadge(userPage, circleName)).toHaveText("1", {
        timeout: 30_000,
      });

      const addedNotification = userPage
        .getByRole("link")
        .filter({ hasText: /added you to/ })
        .filter({ hasText: circleName });
      await expect(addedNotification.first()).toBeVisible();
      await addedNotification.first().click();

      await expect(userPage).toHaveURL(`/circles/${circleSlug}`);

      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(userPage);
      await expect(getCircleSidebarBadge(userPage, circleName)).not.toBeVisible();
    });

    test("post author does not receive a notification for their own post", async ({
      adminPage,
    }) => {
      await addMemberToCircle({ page: adminPage, circleSlug: circleSlug });
      await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });

      await expect(
        adminPage.getByRole("button", {
          name: "Turn off notifications for new posts in this circle",
        }),
      ).toBeVisible();

      const { deletePost } = await makePostThroughUI({
        page: adminPage,
        circle: circleSlug,
        postTitle: "Self Post Test",
        postContent: "The author should not get a notification for this",
        redirectToCircleAfterCreate: true,
      });

      await adminPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(adminPage);
      await adminPage.waitForTimeout(10_000);

      const notificationSubject = `New conversation in ${circleEmoji}${circleName}.`;
      await expect(
        adminPage.getByRole("link").filter({ hasText: notificationSubject }),
      ).toHaveCount(0);
      await expect(getCircleSidebarBadge(adminPage, circleName)).not.toBeVisible();

      await deletePost();
    });
  });
