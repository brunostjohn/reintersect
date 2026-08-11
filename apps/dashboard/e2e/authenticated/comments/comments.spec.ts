import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  deleteCircle,
  fillEditor,
  makeCircle,
  makePost,
  shortId,
  test,
} from "$e2e/fixtures";
import { makeComment, makeThreadReply } from "$e2e/fixtures/comments";

const postTitle = "Comment Test Post";
const postContent = "Post for testing comments";

test.describe
  .serial("Comments on posts", () => {
    let circle = "";
    let circleName = "";

    test.beforeAll(async ({ adminPage, workspaceActors }) => {
      ({ slug: circle, name: circleName } = await makeCircle({ page: adminPage }));
      await addMemberToCircle({
        page: adminPage,
        circleSlug: circle,
        members: [workspaceActors.user],
      });
    });

    test.afterAll(async ({ adminPage }) => {
      await deleteCircle({ page: adminPage, name: circleName, slug: circle });
    });

    test("can create a top-level comment", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const { content } = await makeComment({ page: adminPage });

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await deletePost();
    });

    test("comment is visible to another user", async ({ adminPage, userPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const { content } = await makeComment({ page: adminPage });

      const postUrl = adminPage.url();
      await userPage.goto(postUrl, { waitUntil: "load" });

      await expect(
        userPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await deletePost();
    });

    test("can create a threaded sub-reply", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const { content: commentContent } = await makeComment({ page: adminPage });

      const { content: replyContent } = await makeThreadReply({
        page: adminPage,
        parentCommentText: commentContent,
      });

      await expect(
        adminPage.locator('[id*="-subreply-"]').filter({ hasText: replyContent }).first(),
      ).toBeVisible();

      await deletePost();
    });

    test("can delete own comment", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const { content, deleteComment } = await makeComment({ page: adminPage });

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await deleteComment();

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).not.toBeVisible();

      await deletePost();
    });

    test("can delete own sub-reply", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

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

      await deletePost();
    });

    test("cannot delete another user's comment", async ({ adminPage, userPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const { content } = await makeComment({ page: adminPage });

      const postUrl = adminPage.url();
      await userPage.goto(postUrl, { waitUntil: "load" });

      const reply = userPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
      await expect(reply).toBeVisible();

      await reply.hover();

      const ellipsis = reply.getByTestId("replyMoreOptions");
      await expect(ellipsis).toBeVisible();
      await ellipsis.click();

      await expect(userPage.getByRole("menuitem", { name: "Copy reply link" })).toBeVisible();
      await expect(userPage.getByRole("menuitem", { name: "Delete reply" })).not.toBeVisible();

      await userPage.keyboard.press("Escape");

      await deletePost();
    });

    test("reply count updates after adding a comment", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      await makeComment({ page: adminPage });

      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await deletePost();
    });

    test.skip("can send a comment with keyboard shortcut", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const content = `Keyboard shortcut comment ${shortId()}`;

      const composer = adminPage.locator("svelte=CreateNewPostReply");

      await fillEditor({ locator: composer, text: content });

      const sendButton = composer.getByTestId("sendReplyButton");
      await expect(sendButton).toBeEnabled();

      await adminPage.keyboard.press("ControlOrMeta+Enter");

      await expect(
        adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
      ).toBeVisible();

      await deletePost();
    });

    test("cannot send an empty comment", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const composer = adminPage.locator("svelte=CreateNewPostReply");
      const sendButton = composer.getByTestId("sendReplyButton");

      await expect(sendButton).toBeDisabled();

      await deletePost();
    });

    test("sub-reply appears under the correct parent", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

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

      await deletePost();
    });

    test("cannot send an empty thread reply", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const { content } = await makeComment({ page: adminPage });

      const parentReply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
      await parentReply.hover();
      await parentReply.locator(".lucide-reply").click();

      const threadComposer = adminPage.locator("svelte=CreateNewThreadReply");
      const sendButton = threadComposer.getByTestId("sendReplyButton");
      await expect(sendButton).toBeDisabled();

      await deletePost();
    });

    test("reply count updates after adding a sub-reply", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      const { content } = await makeComment({ page: adminPage });
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await makeThreadReply({ page: adminPage, parentCommentText: content });
      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await deletePost();
    });

    test("reply count updates after adding multiple comments", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      await makeComment({ page: adminPage });
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await makeComment({ page: adminPage });
      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await deletePost();
    });

    test("reply count decrements after deleting a comment", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");

      const { deleteComment: deleteFirst } = await makeComment({ page: adminPage });
      const { deleteComment: deleteSecond } = await makeComment({ page: adminPage });

      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await deleteSecond();
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await deleteFirst();
      await expect(replyCounter.getByText("0", { exact: true })).toBeVisible();

      await deletePost();
    });

    test("reply count decrements after deleting a sub-reply", async ({ adminPage }) => {
      const { deletePost } = await makePost({
        page: adminPage,
        circle,
        postTitle,
        postContent,
      });

      const replyCounter = adminPage.locator("svelte=ReplyCounter");

      const { content } = await makeComment({ page: adminPage });

      const { deleteReply } = await makeThreadReply({
        page: adminPage,
        parentCommentText: content,
      });
      await expect(replyCounter.getByText("2", { exact: true })).toBeVisible();

      await deleteReply();
      await expect(replyCounter.getByText("1", { exact: true })).toBeVisible();

      await deletePost();
    });
  });
