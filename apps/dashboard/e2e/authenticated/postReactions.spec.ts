import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  deleteCircle,
  makeCircle,
  makePost,
  makePostReaction,
  test,
} from "$e2e/fixtures";

const postTitle = "Test Post";
const postContent = "Test Content";

const FABIA = {
  searchTerm: "Fabia",
  expectNameInMembersTable: "Fabia Becaus",
  expectEmailInMembersTable: "fabia@reintersect.com",
};

test.describe("Creating & deleting reactions", () => {
  let circle = "";
  let circleName = "";

  test.beforeAll(async ({ adminPage }) => {
    ({ slug: circle, name: circleName } = await makeCircle({ page: adminPage }));
    await addMemberToCircle({ page: adminPage, circleSlug: circle, ...FABIA });
  });

  test.afterAll(async ({ adminPage }) => {
    await deleteCircle({ page: adminPage, name: circleName, slug: circle });
  });

  test("post owner can react from the post view", async ({ adminPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    await makePostReaction({ page: adminPage, title, circle });

    await deletePost();
  });

  test("post owner can delete a reaction from the post view", async ({ adminPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });
    await deleteReaction();

    await deletePost();
  });

  test("post owner can delete a reaction and re-react from the post view", async ({
    adminPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });
    await deleteReaction();
    await makePostReaction({ page: adminPage, title, circle });

    await deletePost();
  });

  test("post owner can delete a reaction, re-react, and delete the second reaction from the post view", async ({
    adminPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
    });
    await deleteSecondReaction();

    await deletePost();
  });

  test("post owner can react from the circle page", async ({ adminPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });

    await deletePost();
  });

  test("post owner can delete a reaction from the circle page", async ({ adminPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    await deletePost();
  });

  test("post owner can delete a reaction and re-react from the circle page", async ({
    adminPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();
    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });

    await deletePost();
  });

  test("post owner can delete a reaction, re-react, and delete the second reaction from the circle page", async ({
    adminPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteSecondReaction();

    await deletePost();
  });

  test("non-owner can react from the post view", async ({ adminPage, userPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    await makePostReaction({ page: userPage, title, circle });

    await deletePost();
  });

  test("non-owner can delete a reaction from the post view", async ({ adminPage, userPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction } = await makePostReaction({ page: userPage, title, circle });
    await deleteReaction();

    await deletePost();
  });

  test("non-owner can delete a reaction and re-react from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction } = await makePostReaction({ page: userPage, title, circle });
    await deleteReaction();
    await makePostReaction({ page: userPage, title, circle });

    await deletePost();
  });

  test("non-owner can delete a reaction, re-react, and delete the second reaction from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction } = await makePostReaction({ page: userPage, title, circle });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
    });
    await deleteSecondReaction();

    await deletePost();
  });

  test("non-owner can react from the circle page", async ({ adminPage, userPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    await makePostReaction({ page: userPage, title, circle, fromCircleView: true });

    await deletePost();
  });

  test("non-owner can delete a reaction from the circle page", async ({ adminPage, userPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    await deletePost();
  });

  test("non-owner can delete a reaction and re-react from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();
    await makePostReaction({ page: userPage, title, circle, fromCircleView: true });

    await deletePost();
  });

  test("non-owner can delete a reaction, re-react, and delete the second reaction from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      fromCircleView: true,
    });
    await deleteSecondReaction();

    await deletePost();
  });

  test("two users can react with the same emoji from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    await makePostReaction({ page: adminPage, title, circle });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible();
    const href = await userPostPreview.getAttribute("href");
    if (!href) throw new Error("Expected post preview link to have an href attribute");
    await userPage.goto(href, { waitUntil: "load" });

    const userPostView = userPage.locator("svelte=PostView");
    const reactionBadge = userPostView.getByRole("button", { name: /😂/ });
    await expect(reactionBadge).toBeVisible();

    await reactionBadge.click();

    await expect(reactionBadge).toContainText("2");

    await reactionBadge.click();
    await expect(reactionBadge).toContainText("1");

    await deletePost();
  });

  test("same user can react with multiple different emojis from the post view", async ({
    adminPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction: deleteFirst } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
    });

    const { deleteReaction: deleteSecond } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "👍",
    });

    const postView = adminPage.locator("svelte=PostView");
    await expect(postView.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(postView.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteSecond();
    await deleteFirst();
    await deletePost();
  });

  test("two users can react with different emojis from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction: deleteAdminReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
    });

    const { deleteReaction: deleteUserReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      emoji: "👍",
    });

    const userPostView = userPage.locator("svelte=PostView");
    await expect(userPostView.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(userPostView.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteUserReaction();
    await deleteAdminReaction();
    await deletePost();
  });

  test("admin reaction is visible to user from the post view", async ({ adminPage, userPage }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    const { deleteReaction } = await makePostReaction({ page: adminPage, title, circle });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible();
    const href = await userPostPreview.getAttribute("href");
    if (!href) throw new Error("Expected post preview link to have an href attribute");
    await userPage.goto(href, { waitUntil: "load" });

    await expect(
      userPage.locator("svelte=PostView").getByRole("button", { name: /😂/ }),
    ).toBeVisible();

    await deleteReaction();
    await deletePost();
  });

  test("reaction count updates correctly when users add and remove reactions from the post view", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
    });

    await makePostReaction({ page: adminPage, title, circle });
    const adminPostView = adminPage.locator("svelte=PostView");
    const adminBadge = adminPostView.getByRole("button", { name: /😂/ });
    await expect(adminBadge).toContainText("1");

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible();
    const href = await userPostPreview.getAttribute("href");
    if (!href) throw new Error("Expected post preview link to have an href attribute");
    await userPage.goto(href, { waitUntil: "load" });
    const userPostView = userPage.locator("svelte=PostView");
    const userBadge = userPostView.getByRole("button", { name: /😂/ });
    await expect(userBadge).toBeVisible();
    await userBadge.click();
    await expect(userBadge).toContainText("2");

    await adminPage.reload({ waitUntil: "load" });
    await expect(adminPostView.getByRole("button", { name: /😂/ })).toContainText("2");

    await adminPostView.getByRole("button", { name: /😂/ }).click();

    await userPage.reload({ waitUntil: "load" });
    await expect(userPostView.getByRole("button", { name: /😂/ })).toContainText("1");

    await userPostView.getByRole("button", { name: /😂/ }).click();
    await expect(userPostView.getByRole("button", { name: /😂/ })).not.toBeVisible();

    await deletePost();
  });
  test("two users can react with the same emoji from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible();

    const reactionBadge = userPostPreview.getByRole("button", { name: /😂/ });
    await expect(reactionBadge).toBeVisible();

    await reactionBadge.click();

    await expect(reactionBadge).toContainText("2");

    await reactionBadge.click();
    await expect(reactionBadge).toContainText("1");

    await deletePost();
  });

  test("same user can react with multiple different emojis from the circle page", async ({
    adminPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    const { deleteReaction: deleteFirst } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
      fromCircleView: true,
    });

    const { deleteReaction: deleteSecond } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "👍",
      fromCircleView: true,
    });

    const postPreview = adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(postPreview.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(postPreview.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteSecond();
    await deleteFirst();
    await deletePost();
  });

  test("two users can react with different emojis from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    const { deleteReaction: deleteAdminReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      emoji: "😂",
      fromCircleView: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const { deleteReaction: deleteUserReaction } = await makePostReaction({
      page: userPage,
      title,
      circle,
      emoji: "👍",
      fromCircleView: true,
    });

    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(userPostPreview.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteUserReaction();
    await deleteAdminReaction();
    await deletePost();
  });

  test("admin reaction is visible to user from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    const { deleteReaction } = await makePostReaction({
      page: adminPage,
      title,
      circle,
      fromCircleView: true,
    });

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible();

    await expect(userPostPreview.getByRole("button", { name: /😂/ })).toBeVisible();

    await deleteReaction();
    await deletePost();
  });

  test("reaction count updates correctly when users add and remove reactions from the circle page", async ({
    adminPage,
    userPage,
  }) => {
    const { title, deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle,
      postContent,
      redirectToCircleAfterCreate: true,
    });

    await makePostReaction({ page: adminPage, title, circle, fromCircleView: true });
    const adminPostPreview = adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    const adminBadge = adminPostPreview.getByRole("button", { name: /😂/ });
    await expect(adminBadge).toContainText("1");

    await userPage.goto(`/circles/${circle}`, { waitUntil: "load" });
    const userPostPreview = userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first();
    await expect(userPostPreview).toBeVisible();
    const userBadge = userPostPreview.getByRole("button", { name: /😂/ });
    await expect(userBadge).toBeVisible();
    await userBadge.click();
    await expect(userBadge).toContainText("2");

    await adminPage.reload({ waitUntil: "load" });
    await expect(
      adminPage
        .locator("svelte=MessageBoardPostPreview")
        .filter({ hasText: title })
        .first()
        .getByRole("button", { name: /😂/ }),
    ).toContainText("2");

    await adminPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first()
      .getByRole("button", { name: /😂/ })
      .click();

    await userPage.reload({ waitUntil: "load" });
    await expect(
      userPage
        .locator("svelte=MessageBoardPostPreview")
        .filter({ hasText: title })
        .first()
        .getByRole("button", { name: /😂/ }),
    ).toContainText("1");

    await userPage
      .locator("svelte=MessageBoardPostPreview")
      .filter({ hasText: title })
      .first()
      .getByRole("button", { name: /😂/ })
      .click();
    await expect(
      userPage
        .locator("svelte=MessageBoardPostPreview")
        .filter({ hasText: title })
        .first()
        .getByRole("button", { name: /😂/ }),
    ).not.toBeVisible();

    await deletePost();
  });
});
