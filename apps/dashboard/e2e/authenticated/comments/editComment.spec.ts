import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  deleteCircle,
  makeCircle,
  makePost,
  shortId,
  test,
} from "$e2e/fixtures";
import { makeComment, makeThreadReply } from "$e2e/fixtures/comments";

test.describe("Editing comments", () => {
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

  test("comment owner can edit their comment", async ({ adminPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle: "Edit Comment Test",
      postContent: "Post for editing comments",
    });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();

    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editor).toBeVisible();

    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Edited comment ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();

    await expect(editor).not.toBeVisible();
    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();
    await expect(adminPage.getByText("(edited)")).toBeVisible();

    await deletePost();
  });

  test("Mod+Enter saves the comment edit", async ({ adminPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle: "Hotkey Comment Edit",
      postContent: "Post for hotkey test",
    });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Hotkey edited ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await adminPage.keyboard.press("ControlOrMeta+Enter");

    await expect(editor).not.toBeVisible();
    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();

    await deletePost();
  });

  test("Escape cancels the comment edit", async ({ adminPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle: "Cancel Comment Edit",
      postContent: "Post for cancel test",
    });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editor).toBeVisible();

    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    await adminPage.keyboard.type("This will be cancelled");

    await adminPage.keyboard.press("Escape");

    await expect(editor).not.toBeVisible();
    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first(),
    ).toBeVisible();

    await deletePost();
  });

  test("edit mode persists after navigating away and pressing browser back", async ({
    adminPage,
  }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle: "Persist Comment Edit",
      postContent: "Post for persist test",
    });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editor).toBeVisible();

    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const draftContent = `Draft comment ${shortId()}`;
    await adminPage.keyboard.type(draftContent);

    // Navigate away via sidebar link (SPA navigation preserves in-memory state)
    await adminPage.getByRole("link", { name: "Home" }).click();
    await expect(adminPage).toHaveURL("/");

    // Go back
    await adminPage.goBack();

    const editorAfterBack = adminPage.locator("svelte=EditCommentEditor").first();
    await expect(editorAfterBack).toBeVisible();
    await expect(editorAfterBack.locator("[contenteditable]")).toContainText(draftContent);

    await editorAfterBack.getByRole("button", { name: "Cancel" }).click();
    await deletePost();
  });

  test("non-owner does not see edit option on a comment", async ({ adminPage, userPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle: "No Edit For Others",
      postContent: "Post for permission test",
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
    await expect(userPage.getByRole("menuitem", { name: "Edit" })).not.toBeVisible();

    await userPage.keyboard.press("Escape");
    await deletePost();
  });

  test("edited comment is visible to other users", async ({ adminPage, userPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle: "Cross User Comment Edit",
      postContent: "Post for cross-user test",
    });

    const { content } = await makeComment({ page: adminPage });

    const reply = adminPage.locator('[id^="reply-"]').filter({ hasText: content }).first();
    await reply.hover();
    const ellipsis = reply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Cross-user edited ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();

    await expect(
      adminPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();

    const postUrl = adminPage.url();
    await userPage.goto(postUrl, { waitUntil: "load" });
    await expect(
      userPage.locator('[id^="reply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();
    await expect(userPage.getByText("(edited)")).toBeVisible();

    await deletePost();
  });

  test("can edit a sub-reply", async ({ adminPage }) => {
    const { deletePost } = await makePost({
      page: adminPage,
      circle,
      postTitle: "Edit Sub-Reply",
      postContent: "Post for sub-reply edit test",
    });

    const { content: commentContent } = await makeComment({ page: adminPage });
    const { content: replyContent } = await makeThreadReply({
      page: adminPage,
      parentCommentText: commentContent,
    });

    const subreply = adminPage
      .locator('[id*="-subreply-"]')
      .filter({ hasText: replyContent })
      .first();
    await subreply.hover();

    const ellipsis = subreply.getByTestId("replyMoreOptions");
    await ellipsis.click();
    await adminPage.getByRole("menuitem", { name: "Edit" }).click();

    const editor = adminPage.locator("svelte=EditCommentEditor").first();
    const editableArea = editor.locator("[contenteditable]");
    await editableArea.click();
    await adminPage.keyboard.press("ControlOrMeta+a");
    await adminPage.keyboard.press("Backspace");
    const newContent = `Edited sub-reply ${shortId()}`;
    await adminPage.keyboard.type(newContent);

    await editor.getByRole("button", { name: "Save" }).click();

    await expect(
      adminPage.locator('[id*="-subreply-"]').filter({ hasText: newContent }).first(),
    ).toBeVisible();
    await expect(adminPage.getByText("(edited)")).toBeVisible();

    await deletePost();
  });
});
