import { expect } from "@playwright/test";
import {
  createCircle,
  createPost,
  createTestPostDecision,
  fillEditor,
  shortId,
  type TestCircle,
  test,
} from "$e2e/fixtures";
import { makeComment, makeThreadReply } from "$e2e/fixtures/comments";

const postTitle = "Comment Test Post";
const postContent = "Post for testing comments";

test.describe
  .serial("Comments on posts", () => {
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

    test("can create a top-level comment", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content } = await makeComment({ page: adminPage });

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await post.deletePost();
    });

    test("comment is visible to another user", async ({ adminPage, userPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content } = await makeComment({ page: adminPage });

      const postUrl = adminPage.url();
      await userPage.goto(postUrl, { waitUntil: "load" });

      await expect(
        userPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await post.deletePost();
    });

    test("can create a threaded sub-reply", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content: commentContent } = await makeComment({ page: adminPage });

      const { content: replyContent } = await makeThreadReply({
        page: adminPage,
        parentCommentText: commentContent,
      });

      await expect(
        adminPage.locator('[id*="-subreply-"]').filter({ hasText: replyContent }).first(),
      ).toBeVisible();

      await post.deletePost();
    });

    test("can delete own comment", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content, deleteComment } = await makeComment({ page: adminPage });

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await deleteComment();

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).not.toBeVisible();

      await post.deletePost();
    });

    test("can delete own sub-reply", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content: commentContent } = await makeComment({ page: adminPage });

      const { content: replyContent, deleteReply } = await makeThreadReply({
        page: adminPage,
        parentCommentText: commentContent,
      });

      await expect(
        adminPage.locator('[id*="-subreply-"]').filter({ hasText: replyContent }).first(),
      ).toBeVisible();

      await deleteReply();

      await expect(
        adminPage.locator('[id*="-subreply-"]').filter({ hasText: replyContent }).first(),
      ).not.toBeVisible();

      await post.deletePost();
    });

    test("cannot delete another user's comment", async ({ adminPage, userPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content } = await makeComment({ page: adminPage });

      const postUrl = adminPage.url();
      await userPage.goto(postUrl, { waitUntil: "load" });

      const reply = userPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
      await expect(reply).toBeVisible();

      await reply.hover();

      const ellipsis = reply.getByTestId("replyMoreOptions");
      await expect(ellipsis).toBeVisible();
      await ellipsis.click();

      await userPage.getByRole("menuitem", { name: "Share…" }).click();
      await expect(userPage.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
      await expect(userPage.getByRole("menuitem", { name: "Delete reply" })).not.toBeVisible();

      await userPage.keyboard.press("Escape");

      await post.deletePost();
    });

    test("reply menu on a decided conversation offers a decision update", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await createTestPostDecision({ post, resolvedByMemberId: ownerMemberId });

      await post.navigateTo({ page: adminPage });
      await expect(adminPage.getByTestId("decisionBlock")).toBeVisible({ timeout: 30_000 });

      const { content } = await makeComment({ page: adminPage });

      const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
      await expect(reply).toBeVisible();
      await reply.hover();

      const ellipsis = reply.getByTestId("replyMoreOptions");
      await expect(ellipsis).toBeVisible();
      await ellipsis.click();

      await expect(
        adminPage.getByRole("menuitem", { name: "Update decision using this reply" }),
      ).toBeVisible();
      await expect(
        adminPage.getByRole("menuitem", { name: "Resolve using this reply" }),
      ).toHaveCount(0);
      await expect(adminPage.getByRole("menuitem", { name: "Mute notifications" })).toBeVisible();
      await expect(
        adminPage.getByRole("menuitem", { name: "Mute replies in this thread" }),
      ).toHaveCount(0);

      await adminPage.keyboard.press("Escape");

      await post.deletePost();
    });

    test("reply count updates after adding a comment", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      await makeComment({ page: adminPage });

      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await post.deletePost();
    });

    test.skip("can send a comment with keyboard shortcut", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const content = `Keyboard shortcut comment ${shortId()}`;

      const composer = adminPage.locator("svelte=CreateNewPostReply");

      await fillEditor({ locator: composer, text: content });

      const sendButton = composer.getByTestId("sendReplyButton");
      await expect(sendButton).toBeEnabled();

      await adminPage.keyboard.press("ControlOrMeta+Enter");

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await post.deletePost();
    });

    test("cannot send an empty comment", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const composer = adminPage.locator("svelte=CreateNewPostReply");
      const sendButton = composer.getByTestId("sendReplyButton");

      await expect(sendButton).toBeDisabled();

      await post.deletePost();
    });

    test("sub-reply appears under the correct parent", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content: commentA } = await makeComment({
        page: adminPage,
        content: `Comment A ${shortId()}`,
      });
      const { content: commentB } = await makeComment({
        page: adminPage,
        content: `Comment B ${shortId()}`,
      });

      const { content: threadReply } = await makeThreadReply({
        page: adminPage,
        parentCommentText: commentA,
      });

      const replyA = adminPage.locator('[id^="reply-"]').filter({ hasText: commentA }).first();
      const replyAId = await replyA.getAttribute("id");
      await expect(
        adminPage.locator(`[id^="${replyAId}-subreply-"]`).filter({ hasText: threadReply }).first(),
      ).toBeVisible();

      const replyB = adminPage.locator('[id^="reply-"]').filter({ hasText: commentB }).first();
      const replyBId = await replyB.getAttribute("id");
      await expect(
        adminPage.locator(`[id^="${replyBId}-subreply-"]`).filter({ hasText: threadReply }),
      ).toHaveCount(0);

      await post.deletePost();
    });

    test("cannot send an empty thread reply", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const { content } = await makeComment({ page: adminPage });

      const parentReply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
      await parentReply.hover();
      await parentReply.locator(".lucide-reply").click();

      const threadComposer = adminPage.locator("svelte=CreateNewThreadReply");
      const sendButton = threadComposer.getByTestId("sendReplyButton");
      await expect(sendButton).toBeDisabled();

      await post.deletePost();
    });

    test("reply count updates after adding a sub-reply", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      const { content } = await makeComment({ page: adminPage });
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await makeThreadReply({ page: adminPage, parentCommentText: content });
      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await post.deletePost();
    });

    test("reply count updates after adding multiple comments", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      await makeComment({ page: adminPage });
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await makeComment({ page: adminPage });
      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await post.deletePost();
    });

    test("reply count decrements after deleting a comment", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");

      const { deleteComment: deleteFirst } = await makeComment({ page: adminPage });
      const { deleteComment: deleteSecond } = await makeComment({ page: adminPage });

      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await deleteSecond();
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await deleteFirst();
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      await post.deletePost();
    });

    test("reply count decrements after deleting a sub-reply", async ({ adminPage }) => {
      const post = await createPost({
        authorMemberId: ownerMemberId,
        circle: circleResource,
        content: postContent,
        title: postTitle,
      });

      await post.navigateTo({ page: adminPage });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");

      const { content } = await makeComment({ page: adminPage });

      const { deleteReply } = await makeThreadReply({
        page: adminPage,
        parentCommentText: content,
      });
      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await deleteReply();
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await post.deletePost();
    });
  });
