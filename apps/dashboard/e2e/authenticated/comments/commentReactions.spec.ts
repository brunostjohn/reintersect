import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  makeCommentReaction,
  type TestCircle,
  isolatedTest as test,
} from "$e2e/fixtures";
import { makeComment } from "$e2e/fixtures/comments";

const postTitle = "Comment Reaction Test Post";
const postContent = "Post for testing comment reactions";

test.describe("Creating & deleting comment reactions", () => {
  let circle = "";
  let deleteCircle = () => Promise.resolve();
  let circleResource: TestCircle;
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circleResource = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    ({ slug: circle, deleteCircle } = circleResource);
    ownerMemberId = workspaceActors.admin.memberId;
  });

  test.afterAll(async () => {
    await deleteCircle();
  });

  test("comment author can react to their comment", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    await makeCommentReaction({ page: adminPage, commentContent: content });

    await post.deletePost();
  });

  test("comment author can delete a reaction from their comment", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    const { deleteReaction } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
    });
    await deleteReaction();

    await post.deletePost();
  });

  test("comment author can delete a reaction and re-react on their comment", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    const { deleteReaction } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
    });
    await deleteReaction();
    await makeCommentReaction({ page: adminPage, commentContent: content });

    await post.deletePost();
  });

  test("comment author can delete a reaction, re-react, and delete the second reaction on their comment", async ({
    adminPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    const { deleteReaction } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
    });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
    });
    await deleteSecondReaction();

    await post.deletePost();
  });

  test("non-author can react to a comment", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    await post.navigateTo({ page: userPage });

    await makeCommentReaction({ page: userPage, commentContent: content });

    await post.deletePost();
  });

  test("non-author can delete a reaction from a comment", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    await post.navigateTo({ page: userPage });

    const { deleteReaction } = await makeCommentReaction({
      page: userPage,
      commentContent: content,
    });
    await deleteReaction();

    await post.deletePost();
  });

  test("non-author can delete a reaction and re-react on a comment", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    await post.navigateTo({ page: userPage });

    const { deleteReaction } = await makeCommentReaction({
      page: userPage,
      commentContent: content,
    });
    await deleteReaction();
    await makeCommentReaction({ page: userPage, commentContent: content });

    await post.deletePost();
  });

  test("non-author can delete a reaction, re-react, and delete the second reaction on a comment", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    await post.navigateTo({ page: userPage });

    const { deleteReaction } = await makeCommentReaction({
      page: userPage,
      commentContent: content,
    });
    await deleteReaction();

    const { deleteReaction: deleteSecondReaction } = await makeCommentReaction({
      page: userPage,
      commentContent: content,
    });
    await deleteSecondReaction();

    await post.deletePost();
  });

  test("two users can react with the same emoji on a comment", async ({ adminPage, userPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    await makeCommentReaction({ page: adminPage, commentContent: content });

    await post.navigateTo({ page: userPage });

    const userReplyElement = userPage
      .locator('[id^="reply-"]')
      .filter({ hasText: content })
      .first();
    await expect(userReplyElement).toBeVisible();

    const reactionBadge = userReplyElement.getByRole("button", { name: /😂/ });
    await expect(reactionBadge).toBeVisible();

    await reactionBadge.click();
    await expect(reactionBadge).toContainText("2");

    await reactionBadge.click();
    await expect(reactionBadge).toContainText("1");

    await awaitServerMutations(userPage);
    await post.deletePost();
  });

  test("same user can react with multiple different emojis on a comment", async ({ adminPage }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    const { deleteReaction: deleteFirst } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
      emoji: "😂",
    });

    const { deleteReaction: deleteSecond } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
      emoji: "👍",
    });

    const replyElement = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await expect(replyElement.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(replyElement.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteSecond();
    await deleteFirst();
    await post.deletePost();
  });

  test("two users can react with different emojis on a comment", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    const { deleteReaction: deleteAdminReaction } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
      emoji: "😂",
    });

    await post.navigateTo({ page: userPage });

    const { deleteReaction: deleteUserReaction } = await makeCommentReaction({
      page: userPage,
      commentContent: content,
      emoji: "👍",
    });

    const userReplyElement = userPage
      .locator('[id^="reply-"]')
      .filter({ hasText: content })
      .first();
    await expect(userReplyElement.getByRole("button", { name: /😂/ })).toBeVisible();
    await expect(userReplyElement.getByRole("button", { name: /👍/ })).toBeVisible();

    await deleteUserReaction();
    await deleteAdminReaction();
    await post.deletePost();
  });

  test("admin reaction on a comment is visible to another user", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    const { deleteReaction } = await makeCommentReaction({
      page: adminPage,
      commentContent: content,
    });

    await post.navigateTo({ page: userPage });

    const userReplyElement = userPage
      .locator('[id^="reply-"]')
      .filter({ hasText: content })
      .first();
    await expect(userReplyElement).toBeVisible();
    await expect(userReplyElement.getByRole("button", { name: /😂/ })).toBeVisible();

    await deleteReaction();
    await post.deletePost();
  });

  test("reaction count updates correctly when users add and remove reactions on a comment", async ({
    adminPage,
    userPage,
  }) => {
    const post = await createPost({
      authorMemberId: ownerMemberId,
      circle: circleResource,
      content: postContent,
      title: postTitle,
    });

    await post.navigateTo({ page: adminPage });

    const { content } = await makeComment({ page: adminPage });
    await awaitServerMutations(adminPage);

    await makeCommentReaction({ page: adminPage, commentContent: content });
    const adminReplyElement = adminPage
      .locator('[id^="reply-"]')
      .filter({ hasText: content })
      .first();
    const adminBadge = adminReplyElement.getByRole("button", { name: /😂/ });
    await expect(adminBadge).toContainText("1");

    await post.navigateTo({ page: userPage });
    const userReplyElement = userPage
      .locator('[id^="reply-"]')
      .filter({ hasText: content })
      .first();
    await expect(userReplyElement).toBeVisible();
    const userBadge = userReplyElement.getByRole("button", { name: /😂/ });
    await expect(userBadge).toBeVisible();
    await userBadge.click();
    await expect(userBadge).toContainText("2");

    await expect(
      adminPage
        .locator('[id^="reply-"]')
        .filter({ hasText: content })
        .first()
        .getByRole("button", { name: /😂/ }),
    ).toContainText("2");

    await adminPage
      .locator('[id^="reply-"]')
      .filter({ hasText: content })
      .first()
      .getByRole("button", { name: /😂/ })
      .click();

    await expect(
      userPage
        .locator('[id^="reply-"]')
        .filter({ hasText: content })
        .first()
        .getByRole("button", { name: /😂/ }),
    ).toContainText("1");

    await userPage
      .locator('[id^="reply-"]')
      .filter({ hasText: content })
      .first()
      .getByRole("button", { name: /😂/ })
      .click();
    await expect(
      userPage
        .locator('[id^="reply-"]')
        .filter({ hasText: content })
        .first()
        .getByRole("button", { name: /😂/ }),
    ).not.toBeVisible();

    await awaitServerMutations(userPage);
    await post.deletePost();
  });
});
